// A bank of lossy string waveguides excited by the soundboard. The
// dampers open at key down and stay up through the sustained interval.
// Keep the direct strike out of the feedback return.
export function strings(audio, events, rate, amount) {
  if (!amount || !events.length) return
  const total = audio.length / 2
  const send = new Float32Array(total)
  for (let f = 0; f < total; f++) send[f] = 0.5 * (audio[2 * f] + audio[2 * f + 1])
  const rendered = new Map()
  // Only independent strings ring. Merge held pitches when the pedal
  // catches a re-strike so a repeated note cannot multiply the tail.
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.kind !== 'grand') continue
    const key = e.key + (e.pitch ?? 0)
    if (key < 26 || key > 95) continue
    const start = Math.max(0, Math.round(rate * e.at))
    const end = Math.min(total, Math.round(rate * (e.at + e.duration + (e.pedal || 0))))
    const list = rendered.get(key) ?? []
    if (list.length && list.at(-1)[1] >= start) list.at(-1)[1] = Math.max(end, list.at(-1)[1])
    else list.push([start, end])
    rendered.set(key, list)
  }
  let budget = total * 18 + rate * 18
  for (const [key, ranges] of rendered) {
    const pan = Math.max(-0.45, Math.min(0.45, (key - 60) / 65))
    for (const sign of [-1, 1]) {
      const period = rate / (440 * 2 ** ((key - 69 + sign * 0.016) / 12))
      const size = Math.floor(period - 0.16),
        alpha = period - 0.16 - size
      const line = new Float32Array(size + 1)
      const decay = Math.exp((-6.9 * period) / (rate * (1.8 - 0.009 * key)))
      const level = (0.037 * amount) / Math.sqrt(1 + key / 60)
      for (const [start, release] of ranges) {
        const end = Math.min(total, release + Math.round(0.24 * rate))
        budget -= end - start
        if (budget < 0) throw Error('Shorten overlapping sustained piano notes')
        line.fill(0)
        let cursor = 0,
          previous = 0
        for (let f = start; f < end; f++) {
          const next = (cursor + 1) % line.length
          const wave = line[next] + alpha * (line[cursor] - line[next])
          const state = 0.84 * wave + 0.16 * previous
          previous = wave
          const damp = f < release ? 1 : Math.max(0, 1 - (f - release) / (0.24 * rate))
          line[cursor] = decay * state * damp + send[f] * level * damp
          cursor = next
          audio[f * 2] += state * (1 - pan - 0.2 * sign)
          audio[f * 2 + 1] += state * (1 + pan + 0.2 * sign)
        }
      }
    }
  }
}

// Estimate off-axis arrivals at the other open microphones, with
// distance loss, fractional delay, proximity filtering and stereo pan.
// Each contribution stays with its source stem. The return cannot feed
// itself and muting a source always silences its spill.
export function micSpill(input, channel, tracks, rate, amount, scale = 1) {
  if (!amount || !channel.mic) return input
  const paths = []
  for (const t of tracks) {
    if (t === channel || !t.mic || t.mute) continue
    const dx = 2.88 * ((t.mic.position ?? 0) - (channel.mic.position ?? 0))
    const dz = 3.8 * ((t.mic.depth ?? 0.45) - (channel.mic.depth ?? 0.45))
    const range = Math.hypot(dx, dz) * scale
    // Adjacent kit and piano microphones are effectively one station.
    if (range < 0.86) continue
    const distance = Math.hypot(range, 0.44)
    const delay = (distance * rate) / 343
    const gain = (amount * 0.28) / ((0.6 + distance) * Math.sqrt(tracks.length))
    const pan = 0.85 * (t.mic.position ?? 0)
    paths.push({ offset: Math.floor(delay), mix: delay % 1, l: gain * (1 - pan), r: gain * (1 + pan) })
  }
  if (!paths.length) return input
  const output = input.slice()
  let low = 0,
    high = 0
  const bass = 1 - Math.exp((-2 * Math.PI * 145) / rate),
    treble = 1 - Math.exp((-2 * Math.PI * 4500) / rate)
  for (let i = 0; i < input.length; i += 2) {
    const x = 0.5 * (input[i] + input[i + 1])
    low += bass * (x - low)
    high += treble * (x - low - high)
    const s = high
    for (const { offset, mix, l, r } of paths) {
      const j = i + 2 * offset
      if (j + 3 >= output.length) continue
      output[j] += l * s * (1 - mix)
      output[j + 1] += r * s * (1 - mix)
      output[j + 2] += l * s * mix
      output[j + 3] += r * s * mix
    }
  }
  return output
}
