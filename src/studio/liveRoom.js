// A stereo send for a studio ensemble. The source controls change how the
// musicians excite one common room. All coefficients are constant during a
// print, so summing these returns is equivalent to feeding a shared network.
export const liveRoomControls = {
  send: [0, 1, 0.18, 0.01],
  position: [-1, 1, 0, 0.01],
  depth: [0, 1, 0.45, 0.01],
  size: [0.6, 1.8, 1, 0.01],
  decay: [0.25, 3.5, 0.96, 0.01],
  damping: [0, 1, 0.48, 0.01],
  width: [0, 1.5, 1, 0.01],
  predelay: [0, 60, 5, 1],
  lowCut: [35, 450, 125, 1],
  balance: [0, 1, 0.58, 0.01],
}

const blockSize = 2048
const invSqrt8 = 1 / Math.sqrt(8)
const { PI, round, exp, sqrt } = Math

// Two radiating points, a near-coincident 22 cm microphone pair, and mirror
// sources in an 8.6 × 10.6 × 3.72 m live room. Individual paths reference
// the dry arrival, so stage depth never slips a note behind the beat.
function reflections(rate, { size, position, depth }, pre) {
  const taps = []
  const z = (2.15 + 3.8 * depth) * size
  const y = -0.23 * size
  const front = 15.1 * size - z
  const rear = -6.1 * size - z
  const floor = -2.92 * size - y
  const ceiling = 4.52 * size - y
  let power = 0
  for (const side of [-1, 1]) {
    const x = (2.88 * position + 0.31 * side) * size
    const direct = Math.hypot(x, y, z)
    function ray(u, v, w, amplitude) {
      const distance = Math.hypot(u, v, w)
      const lateral = u / distance
      const gain = (amplitude * (1 + (0.15 * w) / distance)) / distance
      const tap = { side }
      for (const mic of [-1, 1]) {
        const d = Math.hypot(u - mic * 0.11, v, w)
        const samples = pre + Math.max(1, ((d - direct) * rate) / 343)
        const offset = Math.floor(samples)
        const fraction = samples - offset
        const g = gain * sqrt(1 + 0.84 * mic * lateral)
        const key = mic < 0 ? 'left' : 'right'
        tap[key] = { offset, a: g * (1 - fraction), b: g * fraction }
        power += g * g
      }
      taps.push(tap)
    }
    // Stronger wooden floor, absorptive ceiling cloud, rear diffuser and
    // side walls. The last eight paths include two surface encounters.
    ray(x, floor, z, 0.59)
    ray(x, ceiling, z, 0.41)
    ray(x, y, front, 0.62)
    ray(x, y, rear, 0.48)
    for (const sign of [-1, 1]) {
      const wall = sign * 8.6 * size - x
      ray(wall, y, z, 0.76)
      ray(wall, floor, z, 0.41)
      ray(wall, ceiling, z, 0.28)
      ray(wall, y, front, 0.42)
    }
    ray(x, floor, rear, 0.29)
    ray(x, ceiling, front, 0.24)
  }
  const gain = sqrt(2 / power)
  let history = 0
  for (const { left, right } of taps) {
    history = Math.max(history, left.offset + 1, right.offset + 1)
    left.a *= gain
    left.b *= gain
    right.a *= gain
    right.b *= gain
  }
  return { taps, history }
}

function early(taps, left, right, l, r, start, frames) {
  l.fill(0, 0, frames)
  r.fill(0, 0, frames)
  for (const tap of taps) {
    const src = tap.side < 0 ? left : right
    const { offset: dl, a: la, b: lb } = tap.left
    const { offset: dr, a: ra, b: rb } = tap.right
    let x = start - dl,
      y = start - dr
    for (let i = 0; i < frames; i++, x++, y++) {
      l[i] += la * src[x] + lb * src[x - 1]
      r[i] += ra * src[y] + rb * src[y - 1]
    }
  }
}

// Prime lengths keep delay ratios apart even at unusual sample rates.
function delays(lengths, scale) {
  const lines = []
  for (const length of lengths) {
    let n = round(length * scale) | 1
    find: for (; ; n += 2) {
      if (lines.includes(n)) continue
      for (let i = 3; i * i <= n; i += 2) if (n % i === 0) continue find
      lines.push(n)
      break
    }
  }
  return lines
}

// A single circular buffer split into fixed-size lanes. Advance the write
// head once for all eight paths. No allocation or modulus in the inner loop.
function bank(lengths) {
  const stride = 2 ** Math.ceil(Math.log2(Math.max(...lengths) + 1))
  return {
    memory: new Float64Array(8 * stride),
    stride,
    mask: stride - 1,
    offsets: Int32Array.from(lengths),
  }
}

function chamber(rate, { size, decay, damping }) {
  const scale = (size * rate) / 48000
  const blur = bank(delays([41, 103, 157, 283, 53, 71, 193, 239], scale))
  const lines = delays([433, 571, 683, 839, 947, 1093, 1249, 1429], scale)
  const feedback = bank(lines)
  const lo = new Float64Array(8),
    hi = new Float64Array(8)
  const a = new Float64Array(8),
    b = new Float64Array(8),
    c = new Float64Array(8)
  const low = 1 - exp((-2 * PI * 155) / rate)
  const high = 1 - exp((-2 * PI * (4300 - damping * 2450)) / rate)
  const top = 1 - high / (2 - high)
  let energy = 0
  for (let i = 0; i < 8; i++) {
    // Per-path gains for -60 dB at the requested mid-band decay time.
    // Shorter bass decay keeps the double bass and kick from lingering.
    const loss = (-Math.log(1000) * lines[i]) / (rate * decay)
    a[i] = exp(loss)
    b[i] = exp(loss / 0.79) - a[i]
    c[i] = (exp(loss / (0.92 - 0.73 * damping)) - a[i]) / top
    energy += a[i] * a[i]
  }
  const normalization = 2 * sqrt(1 - energy / 8)
  return {
    blur,
    feedback,
    lo,
    hi,
    a,
    b,
    c,
    low,
    high,
    normalization,
    state: new Float64Array(8),
  }
}

function diffuse(room, left, right, offset, earlyL, earlyR, l, r, start, frames) {
  const { blur, feedback, lo, hi, a, b, c, low, high, normalization, state: q } = room
  const { stride: s, mask: m, memory: f, offsets: lag } = feedback
  const { stride: t, mask: u, memory: d, offsets: delay } = blur
  for (let i = 0, at = start; i < frames; i++, at++) {
    // Four Schroeder sections per channel build echo density before the
    // longer feedback paths. Mix the two fields midway with a rotation.
    let x = left[offset + i] * 0.78 + earlyL[i] * 0.61
    let y = right[offset + i] * 0.78 + earlyR[i] * 0.61
    const w = at & u
    for (let j = 0; j < 4; j++) {
      const g = j & 1 ? -0.59 : 0.56
      const lPos = j * t,
        rPos = lPos + 4 * t
      const v = d[lPos + ((at - delay[j]) & u)] - x * g
      const z = d[rPos + ((at - delay[j + 4]) & u)] + y * g
      d[lPos + w] = x + g * v
      d[rPos + w] = y - g * z
      if (j === 1) {
        x = v * 0.8 + z * 0.6
        y = z * 0.8 - v * 0.6
      } else {
        x = v
        y = z
      }
    }
    // Two complementary one-pole shelves per delay. Feed back through an
    // orthonormal, row-permuted Walsh transform to distribute every return.
    const p = at & m
    for (let j = 0; j < 8; j++) {
      const v = f[j * s + ((at - lag[j]) & m)]
      lo[j] += low * (v - lo[j])
      hi[j] += high * (v - hi[j])
      q[j] = v * a[j] + lo[j] * b[j] + (v - hi[j]) * c[j]
    }
    const a0 = q[0] + q[1],
      a1 = q[0] - q[1],
      a2 = q[2] + q[3],
      a3 = q[2] - q[3]
    const a4 = q[4] + q[5],
      a5 = q[4] - q[5],
      a6 = q[6] + q[7],
      a7 = q[6] - q[7]
    const b0 = a0 + a2,
      b1 = a1 + a3,
      b2 = a0 - a2,
      b3 = a1 - a3
    const b4 = a4 + a6,
      b5 = a5 + a7,
      b6 = a4 - a6,
      b7 = a5 - a7
    const h3 = (b3 + b7) * invSqrt8,
      h6 = (b2 - b6) * invSqrt8
    const mid = (x + y) * invSqrt8,
      side = (x - y) * invSqrt8
    f[p] = h3 + mid
    f[p + s] = h6 + side
    f[p + s * 2] = (b1 + b5) * invSqrt8 - side
    f[p + s * 3] = (b0 - b4) * invSqrt8 - mid
    f[p + s * 4] = (b2 + b6) * invSqrt8 + side
    f[p + s * 5] = (b1 - b5) * invSqrt8 + mid
    f[p + s * 6] = (b3 - b7) * invSqrt8 - mid
    f[p + s * 7] = (b0 + b4) * invSqrt8 - side
    l[i] = h3 * normalization
    r[i] = h6 * normalization
  }
}

// Process one complete track in place. Supply silence at the end when a
// fully decayed release is wanted. No hidden gain rider, clipping or dither.
export function liveRoom(audio, rate, options = {}) {
  if (!(audio instanceof Float32Array) || audio.length % 2)
    throw Error('Expected interleaved stereo Float32 PCM')
  if (!Number.isInteger(rate) || rate < 16000 || rate > 192000)
    throw Error('Expected a 16000–192000 Hz sample rate')
  const settings = {}
  for (const [k, [min, max, fallback]] of Object.entries(liveRoomControls)) {
    const v = options[k] === undefined ? fallback : options[k]
    if (!Number.isFinite(v) || v < min || v > max) throw Error('Invalid live room ' + k)
    settings[k] = v
  }
  const { send, width, balance, predelay, lowCut, damping } = settings
  if (!send || !audio.length) return audio
  const pre = round(predelay * 0.001 * rate)
  const { taps, history } = reflections(rate, settings, pre)
  const room = balance > 0 ? chamber(rate, settings) : null
  const left = new Float64Array(blockSize + history),
    right = new Float64Array(blockSize + history)
  const dl = new Float64Array(blockSize),
    dr = new Float64Array(blockSize)
  const tl = new Float64Array(blockSize),
    tr = new Float64Array(blockSize)
  const earlyGain = balance === 1 ? 0 : send * Math.cos((balance * PI) / 2)
  const lateGain = send * Math.sin((balance * PI) / 2)
  // Second-order Butterworth high-pass and gentle top-end rolloff only
  // on the wet input. Retain the dry signal and its original stereo image.
  const k = Math.tan((PI * lowCut) / rate)
  const gain = 1 / (1 + Math.SQRT2 * k + k * k)
  const a1 = 2 * (k * k - 1) * gain,
    a2 = (1 - Math.SQRT2 * k + k * k) * gain
  const lp = 1 - exp((-2 * PI * (15500 - 9700 * damping)) / rate)
  const z1 = [0, 0],
    z2 = [0, 0],
    tone = [0, 0]
  const total = audio.length / 2
  for (let start = 0; start < total; start += blockSize) {
    const frames = Math.min(blockSize, total - start)
    for (let ch = 0; ch < 2; ch++) {
      const source = ch ? right : left
      let p = z1[ch],
        q = z2[ch],
        v = tone[ch]
      for (let i = 0; i < frames; i++) {
        const x = audio[2 * (start + i) + ch] * gain
        const y = x + p
        p = q - 2 * x - a1 * y
        q = x - a2 * y
        v += lp * (y - v)
        source[history + i] = v
      }
      z1[ch] = p
      z2[ch] = q
      tone[ch] = v
    }
    early(taps, left, right, dl, dr, history, frames)
    if (room) diffuse(room, left, right, history - pre, dl, dr, tl, tr, start, frames)
    for (let i = 0; i < frames; i++) {
      const l = dl[i] * earlyGain + tl[i] * lateGain
      const r = dr[i] * earlyGain + tr[i] * lateGain
      const mid = (l + r) * 0.5,
        side = (l - r) * 0.5 * width
      const j = 2 * (start + i)
      audio[j] += mid + side
      audio[j + 1] += mid - side
    }
    left.copyWithin(0, frames, frames + history)
    right.copyWithin(0, frames, frames + history)
  }
  return audio
}
