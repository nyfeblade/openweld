export function fromPCM(text) {
  const raw = atob(text),
    pcm = new Float32Array(Math.floor(raw.length / 2))
  for (let i = 0; i < pcm.length; i++)
    pcm[i] = ((raw.charCodeAt(2 * i) + raw.charCodeAt(2 * i + 1) * 256) << 16) / 2147483648
  return pcm
}
export function toPCM(samples) {
  const a = new Uint8Array(samples.length * 2),
    v = new DataView(a.buffer)
  for (let i = 0; i < samples.length; i++)
    v.setInt16(i * 2, Math.round(Math.min(1, Math.max(-1, samples[i])) * 32767), true)
  let text = ''
  for (let i = 0; i < a.length; i += 16384) text += String.fromCharCode(...a.subarray(i, i + 16384))
  return btoa(text)
}
