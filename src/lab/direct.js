import { Vector3 } from 'three'
import { build, dispose, pose } from '../engine.js'
import { defaultShot, applyLook } from '../director.js'
import { compile, production, validateProduction, round } from '../studio/plan.js'

// Hold the same side of the line between the two leads across reverse angles.
// Follow translates in world space. The cast can move during the take.
function coverage(scene, p) {
  const subjects = p.actors ?? [],
    list = (p.beats ?? []).filter((b) => b.frame).sort((a, b) => a.time - b.time)
  if (!list.length || list.length > 256) throw Error('Mark 1–256 beats with a shot size')
  const model = build(scene, null, true)
  try {
    const clip = scene.clips.find((c) => c.name === p.clip) ?? scene.clips[0]
    const at = (id) => {
      if (!model.objects[id]?.isObject3D) throw Error('Choose a scene node for ' + (id || 'each head'))
      return model.objects[id].getWorldPosition(new Vector3())
    }
    const shots = []
    let axis
    for (const [i, b] of list.entries()) {
      const start = i === 0 ? 0 : b.time,
        end = list[i + 1]?.time ?? p.seconds
      if (b.time >= p.seconds || end - b.time < 0.1)
        throw Error('Space framed beats at least 0.1 seconds apart inside the film')
      const actor = subjects.find((a) => a.id === b.actor)
      const partner =
        subjects.find((a) => a !== actor && b.lookAt && [a.head, a.eyes].includes(b.lookAt)) ??
        subjects.find((a) => a !== actor && a.head)
      const group = b.frame === 'pair' || b.frame === 'wide'
      const insert = b.frame === 'insert'
      const id = insert && b.lookAt ? b.lookAt : actor.head
      const eye = insert ? id : actor.eyes || id
      const height = actor.height ?? 1.7
      if (b.frame === 'pair' && !partner) throw Error('A pair needs a second head in Cast')
      const key = (time, last) => {
        pose(model, clip, (clip.end * time) / p.seconds)
        const target = at(id),
          center = at(eye)
        const other = partner ? at(partner.head) : center.clone()
        const delta = other.clone().sub(center)
        if (axis === undefined && Math.hypot(delta.x, delta.z) > 0.001) {
          axis = Math.atan2(-delta.z, delta.x)
          if (Math.cos(axis) < 0) axis += Math.PI
        }
        const side = axis ?? 0
        const sign = Math.sign(delta.x * Math.cos(side) - delta.z * Math.sin(side))
        const yaw = (side * 180) / Math.PI + (group ? 0 : sign * (b.frame === 'close' ? 27 : 16))
        let field = height * { wide: 2.55, pair: 1.38, medium: 1.22, close: 0.82, insert: 0.33 }[b.frame]
        if (group && partner) {
          field = Math.max(
            field,
            (delta.length() + height) * 0.82,
            Math.abs(delta.y) + height * 1.2,
            partner.height ?? 1.7,
          )
          center.lerp(other, 0.5)
        } else if (!insert) {
          center.x += Math.cos(side) * field * 0.175 * sign
          center.z -= Math.sin(side) * field * 0.175 * sign
        }
        if (!insert) center.y -= field * (b.frame === 'wide' ? 0.05 : 0.103)
        const push = last && ['resolve', 'concern', 'surprise'].includes(b.emotion)
        return {
          ...defaultShot(),
          time,
          follow: id,
          aim: center.sub(target).toArray().map(round),
          field: Math.max(0.001, round(field * (push ? 0.89 : 1))),
          yaw: round(yaw),
          tilt: insert ? 15 : group ? 7 : 2,
          fov: group ? 37 : 24,
          focusOn: eye,
          blur: group ? 0.009 : 0.032,
          cut: !last,
          ease: 'smooth',
        }
      }
      shots.push(key(start, false), key(end - 1 / 240, true))
    }
    return shots
  } finally {
    dispose(model)
  }
}

function dialogueLines(plan) {
  const solo = plan.tracks.some((t) => t.solo)
  return plan.tracks
    .filter((t) => !t.mute && t.role === 'dialogue' && (!solo || t.solo))
    .flatMap((t) =>
      t.cues
        .filter((c) => !c.mute && c.velocity !== 0)
        .map((c) => ({
          start: Math.max(0, c.time),
          end: Math.min(plan.seconds, c.time + c.duration),
          track: t.id,
        })),
    )
    .sort((a, b) => a.start - b.start)
}

// Dialogue pre-laps, reaction holds and wider coverage for quick exchanges.
// Timing only. Keep emotion and story interpretation in the director's hands.
function dialogueBeats(plan) {
  const cast = plan.actors.filter((a) => a.head)
  const lines = dialogueLines(plan)
    .map((l) => ({ ...l, who: cast.find((a) => a.track === l.track) }))
    .filter((l) => l.who)
  if (!lines.length) throw Error('Link a head and a dialogue channel with active cues in Cast')
  const beats = []
  let lastCut = -Infinity,
    framing
  // Hold a reaction into the reply. Two adjacent pair requests can be
  // for different speakers while still describing the same setup.
  function cut(beat, frame, other) {
    const setup = frame === 'pair' ? [beat.actor, other.id].sort().join('/') : beat.actor
    if (framing === setup && (other || beat.time - lastCut < 5)) return
    if (framing === setup && beats.findLast((b) => b.frame)?.frame === frame) return
    beat.frame = frame
    framing = setup
    lastCut = beat.time
  }
  for (const [i, line] of lines.entries()) {
    const { who, start, end } = line
    const prev = lines[i - 1],
      next = lines[i + 1]
    const other = [prev?.who, next?.who, ...cast].find((a) => a && a !== who)
    const gap = start - (prev?.end ?? 0)
    const rapid = other && next && next.start - start < 1.75
    // After a pause, let the incoming speaker take a breath on camera.
    const time = round(Math.max(0, start - (gap > 0.65 ? 0.32 : 0.12)))
    const duration = round(Math.max(0.15, Math.min(end - time + 0.2, 3.8)))
    const affect = { time, actor: who.id, duration, emotion: 'listen', strength: 0.43 }
    if (other) affect.lookAt = other.eyes || other.head
    if (!i) {
      cut(affect, other ? 'pair' : 'medium', other)
      lastCut = 0
    } else if (time - lastCut >= 1.65 && plan.seconds - time >= 0.75 && (prev.who !== who || gap > 1.1)) {
      cut(affect, rapid ? 'pair' : gap > 0.85 ? 'close' : 'medium', other)
    }
    beats.push(affect)
    const pause = (next?.start ?? plan.seconds) - end
    if (other && pause > 0.66) {
      const reaction = {
        time: round(end - 0.06),
        actor: other.id,
        lookAt: who.eyes || who.head,
        emotion: 'listen',
        duration: round(Math.min(2.3, pause + 0.14)),
        strength: 0.76,
      }
      if (pause > 1.3 && reaction.time - lastCut > 2 && reaction.time < plan.seconds - 0.5) {
        cut(reaction, 'close', who)
      }
      if (reaction.time >= 0) beats.push(reaction)
    }
  }
  if (beats.length > 512) throw Error('Split the dialogue into shorter reels before drafting beats')
  return beats.sort((a, b) => a.time - b.time)
}

export function reviewFilm(scene, options = {}) {
  const p = scene.production ?? production(scene, { tracks: [] })
  const props = {}
  if (options.actors !== undefined) props.actors = options.actors
  if (options.beats !== undefined) props.beats = options.beats
  if (options.look !== undefined) props.grade = applyLook(p.grade, options.look)
  if (options.fromDialogue === true) {
    if (options.beats !== undefined) throw Error('Choose authored beats or a draft from dialogue')
    props.beats = dialogueBeats(
      compile({ ...scene, production: { ...p, ...props, mode: 'director', beats: [] } }),
    )
  }
  if (Object.keys(props).length || options.coverage === true) {
    props.mode = 'director'
    if (!scene.production) props.tracks = []
  }
  const draft = validateProduction({ ...p, ...props })
  if (options.coverage === true) draft.shots = props.shots = coverage(scene, draft)
  const plan = compile({ ...scene, production: draft })
  const notes = [...plan.issues]
  const beats = plan.beats.slice().sort((a, b) => a.time - b.time)
  const cuts = (draft.shots ?? []).filter((k, i) => (!i || k.cut) && k.time < plan.seconds)
  const lines = dialogueLines(plan)
  if (draft.mode !== 'director' || !cuts.length)
    notes.push(
      'Block the action, then mark wide, pair, medium, close or insert on the beats that motivate cuts.',
    )
  if (!beats.length) notes.push('Mark the turning point and its consequence before deciding where to cut.')
  if (beats.length && !beats.some((b) => b.intent))
    notes.push('Describe what changes in each beat, especially at the ending.')
  if (lines.length && plan.tracks.some((t) => t.role === 'music') && !plan.duckDb)
    notes.push('Audition the quietest dialogue against the score. Try 4 dB of music ducking.')
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1],
      b = lines[i]
    if (a.end - b.start > 0.28 && a.track !== b.track)
      notes.push(b.start + 's · Check overlapping lines on ' + a.track + ' and ' + b.track + '.')
  }
  const shots = cuts.map((k, i) => {
    const start = i ? k.time : 0,
      end = cuts[i + 1]?.time ?? plan.seconds
    const duration = round(end - start),
      prev = cuts[i - 1]
    const events = beats.filter((b) => b.time >= start && b.time < end)
    const speaker = lines.find((l) => l.start <= start && l.end > start)?.track
    if (duration < 0.48) notes.push(start + 's · Check the ' + duration + ' s cut at playback speed.')
    if (duration > 10 && !events.length)
      notes.push(start + 's · Long hold. Check for a change in action or attention.')
    if (
      prev?.follow &&
      prev.follow === k.follow &&
      Math.abs((prev.yaw ?? 0) - (k.yaw ?? 0)) < 20 &&
      Math.abs(Math.log(prev.field / k.field)) < 0.19
    )
      notes.push(start + 's · Similar angle and size on ' + k.follow + '. Check for a jump cut.')
    return {
      time: start,
      duration,
      subject: k.follow || k.name || null,
      focus: k.focusOn || null,
      speaker,
      beats: events.length,
    }
  })
  if (
    shots.length > 4 &&
    Math.max(...shots.map((s) => s.duration)) - Math.min(...shots.map((s) => s.duration)) < 0.35
  )
    notes.push('Cuts are nearly metronomic. Try holding on a listener through the end of a line.')
  return {
    seconds: plan.seconds,
    lines: lines.length,
    beats: beats.length,
    shots,
    notes: [...new Set(notes)],
    ops: Object.keys(props).length ? [{ op: 'production', props }] : [],
  }
}
