// All detectors use 10 ms windows. The envelope is small enough to seek
// through a long film without retaining an extra PCM buffer per actor.
export function envelope(stereo, rate) {
  const step = (2 * rate) / 100
  const levels = new Float32Array(Math.ceil(stereo.length / step))
  for (let i = 0; i < levels.length; i++) {
    let power = 0
    const end = Math.min(stereo.length, (i + 1) * step)
    for (let j = i * step; j < end; j++) power += stereo[j] * stereo[j]
    levels[i] = Math.sqrt(power / step)
  }
  return levels
}

// Gated RMS of the part of a recording that will actually play. Keep breaths,
// intentional gain staging and performance dynamics intact within each take.
export function takeGain(left, right, from, to, rate) {
  let power = 0,
    active = 0
  for (let i = from; i < Math.min(left.length, to); i += rate / 100) {
    let sum = 0
    const end = Math.min(i + rate / 100, left.length, to)
    for (let j = i; j < end; j++) sum += right ? (left[j] ** 2 + (right[j] ?? 0) ** 2) * 0.5 : left[j] ** 2
    if (sum > 0.0001 * (end - i)) {
      power += sum
      active += end - i
    }
  }
  return active ? Math.min(2, Math.max(0.5, 0.13 / Math.sqrt(power / active))) : 1
}

// Look ahead through a phrase, ride through breaths and come up gradually.
// Return linear gain for linear interpolation between block boundaries.
export function musicRide(voices, db) {
  const ride = new Float32Array(voices.length)
  let next = 0
  for (let i = ride.length - 1; i >= 0; i--) {
    const v = Math.max(0, Math.min(1, (voices[i] - 0.002) / 0.035))
    next = ride[i] = Math.max(v, next * 0.88)
  }
  let level = 0
  for (let i = 0; i < ride.length; i++) {
    level += (ride[i] - level) * (ride[i] > level ? 0.42 : 0.025)
    ride[i] = 10 ** ((-level * db) / 20)
  }
  return ride
}
export function applyRide(layer, ride, rate) {
  const out = new Float32Array(layer.length)
  const step = rate / 100
  for (let i = 0; i < ride.length; i++) {
    const start = ride[i],
      delta = ((ride[i + 1] ?? start) - start) / step
    for (let j = 0, k = i * step * 2; j < step && k < layer.length; j++, k += 2) {
      const gain = start + j * delta
      out[k] = layer[k] * gain
      out[k + 1] = layer[k + 1] * gain
    }
  }
  return out
}
