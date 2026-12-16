// Two offline performance models. Each instance belongs to one strike.
const tau = 2 * Math.PI
const unit = (x) => Math.max(0, Math.min(1, x))
const vowels = {
  ah: [800, 1150, 2850, 3540],
  eh: [550, 1810, 2480, 3500],
  ee: [300, 2220, 3050, 3630],
  oh: [465, 845, 2700, 3550],
  oo: [320, 695, 2340, 3370],
  mm: [255, 975, 2220, 3120],
}
export const syllables = Object.keys(vowels)

// Use a fractional delay line with a loss filter. Pick position introduces
// comb notches in the initial displacement. Two resonances radiate the body.
function wire(hz, q, rand, rate, velocity) {
  const damping = q.damping ?? 0.34
  const period = rate / hz
  const lag = period - 0.5
  const n = Math.floor(lag),
    frac = lag - n
  const ring = new Float64Array(n + 1)
  const pick = Math.floor((q.pick ?? 0.22) * period)
  const seed = Float64Array.from(ring, () => rand() * 2)
  let dc = 0,
    lp = 0
  for (let i = 0; i < ring.length; i++) {
    const ramp = i / ring.length
    lp += (0.22 + 0.54 * unit(velocity)) * (seed[i] - seed[(i + ring.length - pick) % ring.length] - lp)
    const bend = ramp < 0.36 ? ramp / 0.36 : (1 - ramp) / 0.64
    ring[i] = lp * 0.65 + (bend - 0.5) * 1.05
    dc += ring[i]
  }
  for (let i = 0; i < ring.length; i++) ring[i] -= dc / ring.length
  const decay = Math.exp(-(1.1 + 7 * damping) / hz)
  let cursor = 0,
    last = 0
  const modes = [102, 212, 389].map((f, i) => {
    const r = Math.exp(-1 / (rate * [0.042, 0.027, 0.012][i]))
    return { a: 2 * r * Math.cos((tau * f) / rate), b: r * r, u: 0, v: 0, scale: 1 - r }
  })
  return () => {
    const next = (cursor + 1) % ring.length
    const x = ring[next] * (1 - frac) + ring[cursor] * frac
    ring[cursor] = (x + last) * 0.5 * decay
    cursor = next
    let y = x
    for (const m of modes) {
      const z = m.a * m.u - m.b * m.v + (x - last) * m.scale
      m.v = m.u
      m.u = z
      y += z * 0.52
    }
    last = x
    return y
  }
}

// Additive glottal source under a moving formant envelope. Precompute the
// vowel spectra at note onset. Interpolate them during a diphthong.
function singer(hz, q, rand, rate, vel) {
  const { syllable = 'ah', target = syllable, vibrato = 0.45, breath = 0.16, glide = 0.088, bend = -23 } = q
  const shift = 1 + 0.038 * Math.tanh((hz - 225) / 200)
  function profile(vow) {
    const fs = vowels[vow],
      num = Math.min(52, Math.floor(14200 / (hz * Math.max(1, 2 ** (bend / 1200)))))
    const a = new Float64Array(num)
    let power = 0
    for (let i = 0; i < num; i++) {
      const f = hz * (i + 1)
      let energy = 0.045 + (i === 0 ? 0.3 : 0)
      for (let j = 0; j < 4; j++) {
        const detune = (f - fs[j] * shift) / [97, 121, 163, 242][j]
        energy += [1, 0.66, 0.38, 0.19][j] / (1 + detune * detune)
      }
      a[i] = (energy / Math.pow(i + 1, 0.55 - 0.13 * unit(vel))) * (vow === 'mm' && i > 1 ? 0.2 : 1)
      power += a[i] ** 2
    }
    return a.map((v) => v / Math.sqrt(power || 1))
  }
  const a = profile(syllable),
    b = profile(target)
  let phase = 0,
    noise = 0,
    air = 0
  const speed = 5.32 + rand() * 0.58,
    init = rand() * tau,
    advance = (tau * hz) / rate
  return (t, u) => {
    const vibratoWave = Math.sin(tau * speed * t + init + 0.18 * Math.sin(tau * 1.61 * t))
    const depth = vibrato * unit((t - 0.085) * 4.3)
    const cents =
      (q.cents ?? 0) +
      (glide ? bend * Math.exp((-4.6 * t) / glide) : 0) +
      vibratoWave * depth * 47 +
      3 * Math.sin(11 * t)
    phase += Math.min(2.85, advance * 2 ** (cents / 1200))
    if (phase > tau) phase -= tau
    const k = unit((u - 0.27) * 2.1),
      mix = k * k * (3 - 2 * k)
    let x = 0,
      prev = 0,
      sample = Math.sin(phase)
    const scale = 2 * Math.cos(phase)
    for (let h = 0; h < a.length; h++) {
      x += sample * (a[h] + (b[h] - a[h]) * mix)
      const next = scale * sample - prev
      prev = sample
      sample = next
    }
    noise += 0.52 * (rand() - noise)
    air += 0.17 * (noise - air)
    return (
      (x * (0.83 + 0.15 * Math.sin(Math.PI * u) + 0.09 * depth * vibratoWave) +
        (noise - air) * breath * (1.8 + 6 * Math.exp(-32 * t))) *
      0.76
    )
  }
}

export function playModel(kind, key, at, duration, w, velocity, q, rand, voice, rate) {
  const hz = Math.min(3100, Math.max(25, w / tau))
  if (kind === 'wire') voice(at, duration, 0.43, 0, wire(hz, q, rand, rate, velocity), 0.0008, 0.055)
  else voice(at, duration, 0.235, 0, singer(hz, q, rand, rate, velocity), 0.047, 0.099)
}
