import { compile } from '../studio/plan.js'
import { mix, rate } from '../studio/audio.js'
import { parseCaptions, assembleCaptions } from './captions.js'
import { masterSettings, masterStereo } from './master.js'
function range(v, min, max, name) {
  if (!Number.isFinite(v) || v < min || v > max) throw Error(name + ' must be between ' + min + ' and ' + max)
  return v
}
export function dialogueCues(plan) {
  const solo = plan.tracks.some((t) => t.solo)
  return plan.tracks
    .filter((t) => t.role === 'dialogue' && !t.mute && (!solo || t.solo))
    .flatMap((t) =>
      t.cues
        .filter((q) => !q.mute && q.velocity !== 0 && q.caption)
        .map((q) => ({
          start: Math.max(0, q.time),
          end: Math.min(plan.seconds, q.time + q.duration),
          text: q.caption,
        })),
    )
}

// Calculate boundaries in frames once. Derive every sample address, title,
// caption, chapter and preview from the same integer edit.
export function timeline(spec, docs) {
  const { fps = 24, width = 1920, height = 1080, captionMode = 'track', language = 'eng' } = spec
  if (![24, 25, 30, 48, 50, 60].includes(fps)) throw Error('Choose 24, 25, 30, 48, 50 or 60 fps')
  if (
    ![width, height].every((n) => Number.isInteger(n) && n >= 240 && n <= 3840 && n % 2 === 0) ||
    width * 9 !== height * 16
  )
    throw Error('Choose an even 16:9 size up to 3840 × 2160')
  if (
    !['track', 'burn', 'off'].includes(captionMode) ||
    typeof language !== 'string' ||
    !/^[a-z]{3}$/.test(language)
  )
    throw Error('Use track, burn or off with a three-letter lowercase language code')
  const rows = spec.reels
  if (!Array.isArray(rows) || !rows.length || rows.length > 64 || docs.length !== rows.length)
    throw Error('Select 1–64 reels')
  const reels = [],
    warnings = []
  const toFrame = (t) => Math.round(t * fps)
  let frames = 0
  for (const [i, r] of rows.entries()) {
    const doc = docs[i],
      p = doc?.production
    if (!p) throw Error('Open Sound and save a production for reel ' + (i + 1))
    if (!r || typeof r !== 'object') throw Error('Choose a source for reel ' + (i + 1))
    const title = r.title ?? doc.name ?? 'Reel ' + (i + 1)
    if (typeof title !== 'string' || !title.trim() || new TextEncoder().encode(title).length > 255)
      throw Error('Use a short chapter title for reel ' + (i + 1))
    const sourceFrames = toFrame(p.seconds)
    const plan = compile(doc, { seconds: sourceFrames / fps })
    const first = toFrame(range(r.in ?? 0, 0, p.seconds, 'In point'))
    const last = toFrame(range(r.out ?? p.seconds, 0, p.seconds, 'Out point'))
    const count = last - first
    if (count < 1) throw Error('Out must be after In for ' + title)
    const overlap = toFrame(range(r.dissolve ?? 0, 0, 30, 'Dissolve'))
    const prev = reels.at(-1)
    if (overlap && (!prev || overlap >= count || overlap + prev.overlap >= prev.count))
      throw Error('Dissolve needs room on both sides of the cut at ' + title)
    const startFrame = frames - overlap
    frames = startFrame + count
    const fadeIn = range(r.fadeIn ?? 0.008, 0, 180, 'Audio fade in'),
      fadeOut = range(r.fadeOut ?? 0.018, 0, 180, 'Audio fade out')
    const gain = range(r.gain ?? 0, -90, 18, 'Reel gain')
    const cues = parseCaptions(
      r.captions === 'dialogue' ? dialogueCues(plan) : (r.captions ?? p.captions ?? []),
    )
    warnings.push(...plan.issues.map((msg) => title + ' · ' + msg))
    reels.push({
      title,
      sourceFrames,
      startFrame,
      first,
      count,
      overlap,
      in: first / fps,
      out: last / fps,
      start: startFrame / fps,
      end: frames / fps,
      dissolve: overlap / fps,
      gain,
      fadeIn,
      fadeOut,
      cues,
    })
  }
  const seconds = frames / fps
  if (seconds > 900) throw Error('Split programmes longer than 15 minutes into separate masters')
  const captions = assembleCaptions(spec.captions, reels, seconds)
  const chapters = reels.map((r) => ({ time: r.start + r.dissolve / 2, title: r.title }))
  const crowded = captions.filter(
    (c) => c.text.split('\n').length > 2 || c.text.length / (c.end - c.start) > 23,
  )
  if (crowded.length)
    warnings.push(crowded.length + ' captions may be hard to read. First at ' + crowded[0].start + ' s.')
  if (spec.captions?.length && !captions.length)
    warnings.push('All supplied captions are outside the final cut.')
  const copy = rows.some((r) => r.picture)
  if (
    copy &&
    (!rows.every((r) => r.picture) ||
      reels.some((r) => r.overlap || r.first || r.count !== r.sourceFrames) ||
      captionMode === 'burn')
  )
    throw Error(
      'Picture reuse requires one matching MP4 per complete reel with straight cuts. Clear the picture files for trims, dissolves or burned captions.',
    )
  return {
    fps,
    width,
    height,
    frames,
    seconds,
    reels,
    chapters,
    captions,
    captionMode,
    language,
    master: masterSettings(spec.master),
    warnings,
    copy,
  }
}

export function mixTimeline(cut, docs, progress = () => {}) {
  const step = rate / cut.fps
  const print = new Float32Array(cut.frames * step * 2)
  for (const [index, r] of cut.reels.entries()) {
    progress(index, docs.length)
    const plan = compile(docs[index], { seconds: r.sourceFrames / cut.fps })
    const src = mix(plan).audio
    const n = r.count * step,
      join = r.overlap * step,
      next = (cut.reels[index + 1]?.overlap ?? 0) * step
    const start = r.first * step * 2,
      dest = r.startFrame * step * 2
    const level = 10 ** (r.gain / 20)
    for (let j = 0; j < n; j++) {
      // Equal power crossfade on dissolves, short declick ramps at hard cuts.
      const rise = join
        ? Math.sin((Math.min(1, (j + 0.5) / join) * Math.PI) / 2)
        : r.fadeIn
          ? Math.min(1, j / (r.fadeIn * rate))
          : 1
      const fall = next
        ? Math.sin((Math.min(1, (n - j - 0.5) / next) * Math.PI) / 2)
        : r.fadeOut
          ? Math.min(1, (n - 1 - j) / (r.fadeOut * rate))
          : 1
      const gain = level * rise * fall
      const i = start + j * 2,
        k = dest + j * 2
      print[k] += src[i] * gain
      print[k + 1] += src[i + 1] * gain
    }
  }
  progress(docs.length, docs.length)
  return masterStereo(print, cut.master)
}
export function summary(cut, report) {
  const { width, height, frames, fps, seconds, chapters, captions, language, captionMode, copy, warnings } =
    cut
  return {
    width,
    height,
    frames,
    fps,
    seconds,
    chapters,
    captions: captions.length,
    language,
    captionMode,
    picture: copy ? 'reuse' : 'render',
    warnings,
    master: report,
  }
}
