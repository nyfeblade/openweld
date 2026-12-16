// IMA ADPCM in little-endian WAV. Each block starts with one predictor
// per channel, then groups of 8 samples alternating between channels.
const indexDelta = [-1, -1, -1, -1, 2, 4, 6, 8]
const step = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
  107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724,
  796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026,
  4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500,
  20350, 22385, 24623, 27086, 29794, 32767,
]
export function decodeIMA(base64) {
  const str = atob(base64)
  if (str.slice(0, 4) !== 'RIFF' || str.slice(8, 12) !== 'WAVE') throw Error('Invalid recording')
  const data = new Uint8Array(str.length)
  for (let i = 0; i < data.length; i++) data[i] = str.charCodeAt(i)
  const view = new DataView(data.buffer),
    u16 = (i) => view.getUint16(i, true)
  let channels, rate, size
  for (let pos = 12; pos + 8 <= data.length;) {
    const header = str.slice(pos, pos + 4),
      len = view.getUint32(pos + 4, true),
      a = pos + 8
    if (a + len > data.length) break
    pos = a + len + (len % 2)
    if (header === 'fmt ' && u16(a) === 17) {
      channels = u16(a + 2)
      rate = view.getUint32(a + 4, true)
      size = u16(a + 12)
    }
    if (header !== 'data') continue
    if (![1, 2].includes(channels) || !rate || size < 8 || size % (4 * channels) || len % size)
      throw Error('Invalid sample blocks')
    const frames = (size / channels - 4) * 2 + 1
    const left = new Float32Array((len / size) * frames),
      right = channels === 1 ? left : left.slice()
    for (let block = a, offset = 0; block < a + len; block += size, offset += frames) {
      for (let c = 0; c < channels; c++) {
        const at = block + 4 * c,
          out = c ? right : left
        let index = data[at + 2],
          predictor = view.getInt16(at, true),
          i = offset
        if (index > 88) throw Error('Invalid sample predictor')
        out[i++] = predictor / 32768
        for (let group = at + 4 * channels; group < block + size; group += 4 * channels) {
          for (let b = 0; b < 8; b++) {
            const code = (data[group + (b >> 1)] >> ((b & 1) * 4)) & 15
            const delta = ((1 + 2 * (code & 7)) * step[index]) >> 3
            predictor = Math.max(-32768, Math.min(32767, predictor + (code & 8 ? -delta : delta)))
            index = Math.max(0, Math.min(88, index + indexDelta[code & 7]))
            out[i++] = predictor / 32768
          }
        }
      }
    }
    return { left, right, rate }
  }
  throw Error('Missing sample audio')
}
