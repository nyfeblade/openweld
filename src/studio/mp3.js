// LAME runs in the same worker as the mixer. Pass only a bounded block
// through the signed PCM adapter, including the final partial frame.
import { Mp3Encoder } from '@breezystack/lamejs'
import { rate } from './synth.js'
import { assert, clamp } from './plan.js'

export function mp3(audio, bitrate = 320) {
  assert([128, 192, 256, 320].includes(bitrate), 'Choose 128, 192, 256 or 320 kbps')
  assert(audio.length > 0 && !(audio.length % 2), 'Expected interleaved stereo')
  const encoder = new Mp3Encoder(2, rate, bitrate),
    size = 1152,
    l = new Int16Array(size),
    r = new Int16Array(size)
  const blocks = []
  const pcm = (v) => Math.round(clamp(v, -1, 1) * 32767)
  for (let k = 0; k < audio.length; k += 2 * size) {
    const count = Math.min(size, (audio.length - k) / 2)
    for (let i = 0; i < count; i++) {
      l[i] = pcm(audio[k + 2 * i])
      r[i] = pcm(audio[k + 2 * i + 1])
    }
    blocks.push(encoder.encodeBuffer(l.subarray(0, count), r.subarray(0, count)))
  }
  blocks.push(encoder.flush())
  const bytes = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0))
  let pos = 0
  for (const block of blocks) {
    bytes.set(block, pos)
    pos += block.length
  }
  return bytes
}
