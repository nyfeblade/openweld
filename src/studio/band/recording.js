// Stereo-linked tape transport. Both channels and all printed stems
// share the identical capstan curve. The nonlinear stage runs per strip.
export function printTape(data, rate, amount, seed = 1) {
  if (!amount) return
  const tau = Math.PI * 2,
    phase = seed % 83
  const low = 1 - Math.exp((-tau * 108) / rate),
    high = 1 - Math.exp((-tau * 10300) / rate)
  const dc = 1 - Math.exp((-tau * 19) / rate),
    slew = 1 - Math.exp(-1 / (0.021 * rate))
  const drive = 1.5 + 4.6 * amount
  let env = 0
  const memory = new Float64Array(2),
    head = new Float64Array(2),
    treble = new Float64Array(2),
    offset = new Float64Array(2)
  const line = new Float32Array(1024)
  let lag = 0,
    slope = 0
  for (let i = 0; i < data.length; i += 2) {
    if ((i & 127) === 0) {
      const t = (i * 0.5) / rate
      const wobble = (t) =>
        amount *
        rate *
        (0.00064 +
          0.00036 * Math.sin(tau * 0.72 * t + phase + 0.29 * Math.sin(1.4 * t)) +
          0.00011 * Math.sin(tau * 1.89 * t) +
          0.000024 * Math.sin(tau * 7.14 * t + phase))
      lag = wobble(t)
      slope = (wobble(t + 64 / rate) - lag) / 64
    }
    const amp = Math.max(Math.abs(data[i]), Math.abs(data[i + 1]))
    env += (amp - env) * slew
    const age = lag | 0,
      part = lag - age
    for (let c = 0; c < 2; c++) {
      const sample = data[i + c]
      head[c] += low * (sample - head[c])
      const x = sample + amount * (0.19 * head[c] - 0.06 * memory[c])
      // Slight even-harmonic bias, level-dependent loss and hysteresis.
      const biased = x * (drive / (1 + env * 0.49)) + 0.067
      memory[c] = (Math.tanh(biased) - 0.0669) / drive
      const sat = sample + amount * (memory[c] * 1.38 - sample)
      treble[c] += high * (sat - treble[c])
      const tone = sat + amount * 0.86 * (treble[c] - sat)
      offset[c] += dc * (tone - offset[c])
      line[(i + c) & 1023] = tone - offset[c]
      const j = i + c - 2 * age
      data[i + c] = line[j & 1023] * (1 - part) + line[(j - 2) & 1023] * part
    }
    lag += slope
  }
}
