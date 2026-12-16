// Read only the front-loaded sample tables of an OpenWeld AVC export.
// Keep media as slices of the source Blob, so joining reels never has to
// decode frames or keep every source file in JS memory at once.
export async function readPicture(file, { width, height, fps }, frames) {
  const fail = () => {
    throw Error(
      'Use an original OpenWeld MP4 with matching dimensions, frame rate and reel length, or clear picture reuse',
    )
  }
  const data = new Uint8Array(await file.slice(0, 4 * 1024 * 1024).arrayBuffer())
  const d = new DataView(data.buffer)
  const u = (i) => d.getUint32(i)
  function boxes(p, end) {
    const result = []
    while (p + 8 <= end) {
      const size = u(p)
      if (size < 8 || p + size > end) fail()
      const kind = String.fromCharCode(...data.subarray(p + 4, p + 8))
      result.push({ kind, p: p + 8, end: p + size })
      p += size
      if (result.length > 1024) fail()
    }
    if (p !== end) fail()
    return result
  }
  function child(box, key) {
    const item = boxes(box.p, box.end).find((b) => b.kind === key)
    if (!item) fail()
    return item
  }
  if (data.length < 64 || u(4) !== 0x66747970) fail()
  const start = u(0)
  if (start + 8 > data.length || u(start + 4) !== 0x6d6f6f76) fail()
  const end = start + u(start)
  if (end + 8 > data.length || u(end + 4) !== 0x6d646174 || end + u(end) !== file.size) fail()
  const track = child({ p: start + 8, end }, 'trak')
  const mdia = child(track, 'mdia'),
    mdhd = child(mdia, 'mdhd')
  if (u(mdhd.p + 12) !== fps || u(mdhd.p + 16) !== frames || u(child(mdia, 'hdlr').p + 8) !== 0x76696465)
    fail()
  const table = child(child(mdia, 'minf'), 'stbl')
  if (boxes(table.p, table.end).some((b) => b.kind === 'ctts')) fail()
  const desc = child(table, 'stsd')
  const entry = child({ ...desc, p: desc.p + 8 }, 'avc1')
  if (d.getUint16(entry.p + 24) !== width || d.getUint16(entry.p + 26) !== height) fail()
  const avc = child({ ...entry, p: entry.p + 78 }, 'avcC')
  const config = data.slice(avc.p, avc.end)
  const sizes = child(table, 'stsz'),
    timing = child(table, 'stts')
  if (
    u(sizes.p + 4) !== 0 ||
    u(sizes.p + 8) !== frames ||
    sizes.end - sizes.p !== 12 + 4 * frames ||
    u(timing.p + 4) !== 1 ||
    u(timing.p + 8) !== frames ||
    u(timing.p + 12) !== 1
  )
    fail()
  function rows(key, columns) {
    const b = child(table, key),
      count = u(b.p + 4)
    if (!count || count > frames || b.end - b.p !== 8 + 4 * count * columns) fail()
    return Array.from({ length: count }, (_, i) =>
      Array.from({ length: columns }, (_, j) => u(b.p + 8 + (i * columns + j) * 4)),
    )
  }
  const offsets = rows('stco', 1).flat(),
    runs = rows('stsc', 3),
    keys = rows('stss', 1).flat()
  if (keys[0] !== 1 || keys.some((k, i) => k > frames || (i && k <= keys[i - 1])) || runs[0][0] !== 1) fail()
  let last = end + 8,
    run = 0
  const samples = []
  for (let i = 0; i < offsets.length; i++) {
    if (runs[run + 1]?.[0] === i + 1) run++
    let pos = offsets[i]
    const [, count, description] = runs[run]
    if (description !== 1 || pos < last || !count || samples.length + count > frames) fail()
    for (let k = 0; k < count; k++) {
      const n = u(sizes.p + 12 + 4 * samples.length)
      if (!n || pos + n > file.size) fail()
      samples.push(file.slice(pos, pos + n))
      pos += n
    }
    last = pos
  }
  if (samples.length !== frames || run !== runs.length - 1) fail()
  return { config, keys, samples }
}
export async function joinPictures(cut, getPicture, check = () => {}) {
  const keys = [],
    samples = []
  let config,
    total = 0
  for (const [index, r] of cut.reels.entries()) {
    check()
    const file = await getPicture(index)
    total += file.size
    if (total > 1450 * 1024 * 1024) throw Error('Use up to 1,450 MB of source picture per export')
    const picture = await readPicture(file, cut, r.sourceFrames)
    if (config && (config.length !== picture.config.length || config.some((x, i) => x !== picture.config[i])))
      throw Error(
        'Incompatible H.264 settings on ' + r.title + '. Clear picture reuse to render from scenes.',
      )
    config = picture.config
    for (const k of picture.keys) keys.push(k + samples.length)
    samples.push(...picture.samples)
  }
  return { config, keys, samples }
}
