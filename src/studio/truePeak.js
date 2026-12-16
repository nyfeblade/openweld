// Three fractional phases plus the original at 48 kHz. A symmetric
// windowed sinc estimates mid-sample excursions without delaying the edit.
const phases = [0.25, 0.5, 0.75].map((f) => {
  const kernel = Float64Array.from({ length: 16 }, (_, i) => {
    const x = Math.PI * (i - 7 - f)
    return (Math.sin(x) / x) * (0.42 + 0.5 * Math.cos(x / 8) + 0.08 * Math.cos(x / 4))
  })
  const total = kernel.reduce((a, b) => a + b)
  return kernel.map((k) => k / total)
})
export function reconstructedPeaks(audio) {
  const padded = new Float32Array(audio.length + 30)
  padded.set(audio, 14)
  const peaks = new Float32Array(audio.length / 2)
  for (let i = 0; i < audio.length; i += 2) {
    let peak = Math.max(Math.abs(audio[i]), Math.abs(audio[i + 1]))
    for (let p = 0; p < 3; p++) {
      const k = phases[p]
      let l = 0,
        r = 0
      for (let j = 0; j < 16; j++) {
        l += k[j] * padded[i + 2 * j]
        r += k[j] * padded[i + 2 * j + 1]
      }
      peak = Math.max(peak, Math.abs(l), Math.abs(r))
    }
    peaks[i >> 1] = peak
  }
  return peaks
}
export function limitTruePeak(audio, layers, ceiling, rate) {
  const curve = reconstructedPeaks(audio)
  // Backward attack and forward release around a linked stereo peak.
  // Keep 0.1 dB in hand for interpolation and gain changes.
  const threshold = ceiling * 0.98855
  let gain = 1,
    worst = 1
  const step = 1 / (rate * 0.004),
    release = 1 - Math.exp(-1 / (rate * 0.055))
  for (let i = curve.length - 1; i >= 0; i--) {
    gain = Math.min(1, gain + step, threshold / Math.max(1e-8, curve[i]))
    curve[i] = gain
    worst = Math.min(worst, gain)
  }
  if (worst < 1) {
    for (let i = 0; i < curve.length; i++) {
      gain = Math.min(gain + (1 - gain) * release, curve[i])
      audio[2 * i] *= gain
      audio[2 * i + 1] *= gain
      curve[i] = gain
    }
    for (const t of layers)
      for (let i = 0; i < curve.length; i++) {
        t.audio[2 * i] *= curve[i]
        t.audio[2 * i + 1] *= curve[i]
      }
  }
  return worst
}
