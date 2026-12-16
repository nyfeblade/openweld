import { mix } from './studio/audio.js'
// Constant-rate AVC with an optional AAC-LC track. Interleave in one-second
// chunks so seeking or progressive play never requires the entire movie.
import { rate, renderScore } from './score.js'
const text = (s) => new TextEncoder().encode(s)
const u32 = (n) => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n)
const u16 = (n) => Uint8Array.of(n >>> 8, n)
const empty = (n) => new Uint8Array(n)
function concat(...items) {
  const bytes = new Uint8Array(items.reduce((sum, b) => sum + b.length, 0))
  let p = 0
  for (const b of items) {
    bytes.set(b, p)
    p += b.length
  }
  return bytes
}
const box = (id, ...bytes) => concat(u32(8 + bytes.reduce((s, b) => s + b.length, 0)), text(id), ...bytes)
const full = (id, flag, ...bytes) => box(id, u32(flag), ...bytes)
const matrix = concat(u32(65536), empty(12), u32(65536), empty(12), u32(0x40000000))
const list = (items) => concat(u32(items.length), ...items.map(u32))
const descriptor = (tag, ...data) => {
  const body = concat(...data)
  return concat(Uint8Array.of(tag, body.length), body)
}
function audioEntry(config) {
  const dec = descriptor(
    4,
    Uint8Array.of(0x40, 0x15),
    empty(3),
    u32(320000),
    u32(224000),
    descriptor(5, config),
  )
  const es = descriptor(3, u16(2), empty(1), dec, descriptor(6, Uint8Array.of(2)))
  return box(
    'mp4a',
    empty(6),
    u16(1),
    empty(8),
    u16(2),
    u16(16),
    empty(4),
    u32(rate * 65536),
    full('esds', 0, es),
  )
}
function chapterMetadata(chapters) {
  if (!chapters?.length) return empty(0)
  const items = chapters.map(({ time, title }) => {
    const ticks = Math.round(time * 1e7),
      label = text(title)
    return concat(u32(Math.floor(ticks / 4294967296)), u32(ticks), Uint8Array.of(label.length), label)
  })
  return box('udta', full('chpl', 0x01000000, empty(4), Uint8Array.of(items.length), ...items))
}

// One timed text sample per active interval, with explicit empty samples for
// silences. A separate clock preserves millisecond boundaries between frames.
function textTrack(cues, seconds, language, height) {
  const data = [],
    durations = []
  let at = 0
  function append(t, value) {
    const end = Math.round(t * 1000)
    if (end <= at) return
    const bytes = text(value)
    data.push(concat(u16(bytes.length), bytes))
    durations.push(end - at)
    at = end
  }
  for (const c of cues) {
    append(c.start, '')
    append(c.end, c.text)
  }
  append(seconds, '')
  const font = box('ftab', u16(1), u16(1), Uint8Array.of(5), text('Arial'))
  const entry = box(
    'tx3g',
    empty(6),
    u16(1),
    empty(4),
    Uint8Array.of(1, 255),
    empty(4),
    empty(8),
    empty(4),
    u16(1),
    Uint8Array.of(0, Math.round(height * 0.046)),
    u32(0xffffffff),
    font,
  )
  const code = [...language].reduce((n, c) => (n << 5) | (c.charCodeAt(0) - 96), 0)
  return { entry, clock: 1000, durations, language: code, data, offsets: [], counts: [] }
}
export function mux(options, samples, keys, config, audio) {
  const { width, height, frames, fps } = options
  const subtitles =
    options.captionMode === 'track' && options.captions?.length
      ? textTrack(options.captions, frames / fps, options.language ?? 'eng', height)
      : null
  const chapters = chapterMetadata(options.chapters)
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'))
  const mvhd = full(
    'mvhd',
    0,
    empty(8),
    u32(fps),
    u32(frames),
    u32(65536),
    u16(256),
    empty(10),
    matrix,
    empty(24),
    u32((audio ? 3 : 2) + (subtitles ? 1 : 0)),
  )
  const dinf = box('dinf', full('dref', 0, u32(1), full('url ', 1)))
  const avc = box(
    'avc1',
    empty(6),
    u16(1),
    empty(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    empty(4),
    u16(1),
    empty(32),
    u16(24),
    u16(65535),
    box('avcC', config),
  )
  const streams = [{ data: samples, clock: fps, delta: 1, entry: avc, offsets: [], counts: [] }]
  if (audio)
    streams.push({
      data: audio.data,
      clock: rate,
      delta: 1024,
      entry: audioEntry(audio.config),
      offsets: [],
      counts: [],
    })
  const payload = []
  let bytes = 0
  for (let s = 0; s < Math.ceil(frames / fps); s++) {
    for (const track of streams) {
      const { clock, delta, data, offsets, counts } = track
      const first = Math.round((s * clock) / delta)
      const end = (s + 1) * fps >= frames ? data.length : Math.round(((s + 1) * clock) / delta)
      if (end <= first) continue
      offsets.push(bytes)
      if (counts.at(-1)?.[1] !== end - first) counts.push([offsets.length, end - first, 1])
      for (let i = first; i < end; i++) {
        payload.push(data[i])
        bytes += data[i].length ?? data[i].size
      }
    }
  }
  if (subtitles) {
    streams.push(subtitles)
    subtitles.offsets.push(bytes)
    subtitles.counts.push([1, subtitles.data.length, 1])
    for (const d of subtitles.data) {
      payload.push(d)
      bytes += d.length
    }
  }
  if (bytes > 1500 * 1024 * 1024) throw Error('Movie exceeds 1,500 MB. Reduce resolution or split the cut.')
  function metadata(offset) {
    return box(
      'moov',
      mvhd,
      chapters,
      ...streams.map(({ clock, delta, entry, offsets, counts, data, durations, language }, i) => {
        const sound = i > 0 && !durations
        const tkhd = full(
          'tkhd',
          7,
          empty(8),
          u32(i + 1),
          empty(4),
          u32(frames),
          empty(12),
          u16(sound ? 256 : 0),
          empty(2),
          matrix,
          u32(i ? 0 : width * 65536),
          u32(i ? 0 : height * 65536),
        )
        const duration = durations ? Math.round((frames * clock) / fps) : delta * data.length
        const mdhd = full('mdhd', 0, empty(8), u32(clock), u32(duration), u16(language ?? 0x55c4), empty(2))
        const hdlr = full(
          'hdlr',
          0,
          empty(4),
          text(durations ? 'sbtl' : i ? 'soun' : 'vide'),
          empty(12),
          text('OpenWeld\0'),
        )
        const header = durations ? full('nmhd', 0) : i ? full('smhd', 0, empty(4)) : full('vmhd', 1, empty(8))
        const stsd = full('stsd', 0, u32(1), entry)
        const stts = durations
          ? full('stts', 0, u32(data.length), ...durations.map((d) => concat(u32(1), u32(d))))
          : full('stts', 0, u32(1), u32(data.length), u32(delta))
        const stsc = full('stsc', 0, u32(counts.length), ...counts.flat().map(u32))
        const stsz = full('stsz', 0, empty(4), list(data.map((b) => b.length ?? b.size)))
        const stss = i ? empty(0) : full('stss', 0, list(keys))
        const stco = full('stco', 0, list(offsets.map((b) => b + offset)))
        const stbl = box('stbl', stsd, stts, stss, stsc, stsz, stco)
        const mdia = box('mdia', mdhd, hdlr, box('minf', header, dinf, stbl))
        const delay = Math.max(0, Math.min(2112, duration - Math.ceil((frames * clock) / fps)))
        const edit = sound
          ? box('edts', full('elst', 0, u32(1), u32(frames), u32(delay), u32(65536)))
          : empty(0)
        return box('trak', tkhd, edit, mdia)
      }),
    )
  }
  const moov = metadata(ftyp.length + metadata(0).length + 8)
  return new Blob([ftyp, moov, u32(8 + bytes), text('mdat'), ...payload], { type: 'video/mp4' })
}
const audioConfig = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 224000 }
export async function canScore() {
  try {
    return !!globalThis.AudioEncoder && (await AudioEncoder.isConfigSupported(audioConfig)).supported
  } catch {
    return false
  }
}
async function soundtrack(options, check) {
  if (!options.pcm && (!options.sound || options.sound === 'off')) return null
  if (!(await canScore()))
    throw Error('AAC audio is unavailable here. Choose Silent or export in a browser with AAC encoding.')
  const pcm = options.pcm ?? (options.sound === 'studio' ? mix(options.plan).audio : renderScore(options)),
    data = []
  let config, err
  const encoder = new AudioEncoder({
    output(chunk, meta) {
      if (meta.decoderConfig?.description) config = new Uint8Array(meta.decoderConfig.description)
      const bytes = new Uint8Array(chunk.byteLength)
      chunk.copyTo(bytes)
      data.push(bytes)
    },
    error(e) {
      err = e
    },
  })
  try {
    encoder.configure(audioConfig)
    for (let n = 0; n < pcm.length / 2; n += 1024) {
      if (n % 65536 === 0) {
        await new Promise((ok) => setTimeout(ok, 0))
        check()
        if (err) throw err
      }
      const block = pcm.subarray(n * 2, n * 2 + 2048)
      const frame = new AudioData({
        format: 'f32',
        sampleRate: rate,
        numberOfChannels: 2,
        numberOfFrames: block.length / 2,
        timestamp: Math.round((n * 1e6) / rate),
        data: block,
      })
      try {
        encoder.encode(frame)
      } finally {
        frame.close()
      }
    }
    await encoder.flush()
    if (err) throw err
    if (!config || data.length * 2048 < pcm.length) throw Error('Incomplete AAC audio track')
    return { config, data }
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
export async function printMovie(options, picture, check) {
  const audio = await soundtrack(options, check)
  return mux(options, picture.samples, picture.keys, picture.config, audio)
}

export async function encodeFilm(film, { progress = () => {}, cancelled = () => false } = {}) {
  if (!globalThis.VideoEncoder)
    throw Error('MP4 export needs a WebCodecs browser with H.264 support. Try a current Chrome browser.')
  const { width, height, fps, frames } = film.options
  const config = {
    codec: width > 1920 && fps > 30 ? 'avc1.640034' : 'avc1.640033',
    width,
    height,
    framerate: fps,
    bitrate: Math.min(
      64000000,
      Math.floor(((film.options.pcm ? 1250e6 : 290e6) * 8 * fps) / frames),
      Math.ceil(width * height * fps * 0.415),
    ),
    latencyMode: 'realtime',
    avc: { format: 'avc' },
  }
  if (!(await VideoEncoder.isConfigSupported(config)).supported)
    throw Error('H.264 is unavailable at this size. Try a smaller size or another browser.')
  let description,
    failure,
    bytes = 0
  const samples = [],
    keys = []
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const idx = Math.round((chunk.timestamp * fps) / 1e6)
      if (idx !== samples.length)
        failure = Error('Video encoder skipped or reordered a frame. Try a lower resolution.')
      if (meta.decoderConfig?.description) description = new Uint8Array(meta.decoderConfig.description)
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      samples.push(data)
      if (chunk.type === 'key') keys.push(samples.length)
      bytes += data.length
    },
    error(e) {
      failure = e
    },
  })
  const wait = () => new Promise((ok) => setTimeout(ok, 0))
  function check() {
    if (failure) throw failure
    if (cancelled()) throw new DOMException('Cancelled', 'AbortError')
    const maxMB = film.options.pcm ? 1450 : 350
    if (bytes > maxMB * 1024 * 1024)
      throw Error('Movie exceeds ' + maxMB + ' MB. Reduce duration or resolution.')
  }
  try {
    const audio = await soundtrack(film.options, check)
    encoder.configure(config)
    for (let i = 0; i < frames; i++) {
      check()
      while (encoder.encodeQueueSize > 3) {
        await wait()
        check()
      }
      // Match the audio clock at the start of each encoded frame. Retain endpoint poses for legacy turntables.
      const canvas = film.frameAt
        ? await film.frameAt(i)
        : (film.frame ?? film.draw)(
            film.options.mode === 'director' ? i / (fps * film.options.seconds) : i / (frames - 1),
          )
      const frame = new VideoFrame(canvas, { timestamp: Math.round((1e6 * i) / fps), alpha: 'discard' })
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
      } finally {
        frame.close()
      }
      if (i % 4 === 0 || i === frames - 1) {
        progress(i + 1, frames)
        await wait()
      }
    }
    await encoder.flush()
    check()
    if (!description || frames !== samples.length || keys[0] !== 1) throw Error('Incomplete AVC stream')
    return mux(film.options, samples, keys, description, audio)
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
