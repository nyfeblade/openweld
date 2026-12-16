// Stereo-linked feed-forward ducking. The key is a pre-duck, post-insert
// tap. Store one control sample per millisecond, irrespective of stem count.
export function detector(audio, rate) {
  const block = Math.round(rate / 1000)
  const peaks = new Float32Array(Math.ceil(audio.length / (2 * block)))
  for (let i = 0, j = 0; i < audio.length; j++) {
    let peak = 0
    const end = Math.min(audio.length, i + 2 * block)
    for (; i < end; i++) peak = Math.max(peak, Math.abs(audio[i]))
    peaks[j] = peak
  }
  return peaks
}
export function duckFrom(layer, key, { depth = 0.55, attack = 2, release = 110 }, rate) {
  if (!key || !depth) return layer
  const out = new Float32Array(layer.length),
    block = Math.round(rate / 1000)
  const up = 1 - Math.exp(-1 / attack),
    down = 1 - Math.exp(-1 / release)
  let env = 0
  for (let k = 0, i = 0; k < key.length; k++) {
    const target = Math.min(1, key[k] * 4)
    const diff = (target - env) * (target > env ? up : down)
    let gain = 1 - depth * env
    const slope = (-depth * diff) / block,
      end = Math.min(i + 2 * block, layer.length)
    for (; i < end; i += 2) {
      gain += slope
      out[i] = layer[i] * gain
      out[i + 1] = layer[i + 1] * gain
    }
    env += diff
  }
  return out
}
// Allocate the bus transfer to individual channels of the contributing
// stems so summing the exported floats still reconstructs the exact mix.
export function saturate(audio, layers, amount) {
  if (!amount) return
  const drive = amount * 3.2
  for (let i = 0; i < audio.length; i++) {
    const x = audio[i] * drive
    const mult = Math.abs(x) < 1e-7 ? 1 : Math.tanh(x) / x
    audio[i] *= mult
    for (const l of layers) l.audio[i] *= mult
  }
}
