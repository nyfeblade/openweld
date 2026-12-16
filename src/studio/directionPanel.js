import {
  cameraAt,
  defaultShot,
  defaultGrade,
  lensRange,
  emotions,
  framing,
  filmLooks,
  applyLook,
  bindings,
} from '../director.js'
import { round, clamp } from './plan.js'

// UI-only selection. All persistent edits run through the desk's undo stack.
export function directionPanel({
  button,
  select,
  field,
  slide,
  toggle,
  project,
  nodes,
  seek,
  edit,
  time,
  paint,
  stats,
  esc,
}) {
  let index = 0,
    lighting = false,
    casting = false,
    actorIndex = 0,
    beatIndex = 0
  const setup = () => {
    const center = stats?.bounds?.[0].map((x, i) => round((x + stats.bounds[1][i]) / 2))
    return defaultShot(clamp(round(Math.max(...(stats?.size ?? [3])) * 1.45), 0.1, 100000), center)
  }
  function show(i) {
    const k = project().shots?.[i]
    if (!k) return
    index = i
    lighting = casting = false
    seek(k.time)
    paint()
  }
  function insert(cut) {
    const activate = project().mode !== 'director'
    edit(
      () => {
        const p = project(),
          keys = (p.shots ??= []),
          t = round(time())
        const k = cameraAt(keys, t, setup())
        if (keys.some((a) => a.time === t)) throw Error('Move the playhead to a new time')
        const row = { ...k, time: t, cut }
        keys.push(row)
        keys.sort((a, b) => a.time - b.time)
        index = keys.indexOf(row)
        p.mode = 'director'
        lighting = casting = false
      },
      activate,
      activate,
    )
  }
  function action(op, arg) {
    if (op === 'pick') return show(+arg)
    if (op === 'jump') {
      const p = project(),
        b = p.beats[+arg]
      actorIndex = p.actors.findIndex((a) => a.id === b.actor)
      beatIndex = p.beats.filter((k) => k.actor === b.actor).indexOf(b)
      casting = true
      lighting = false
      seek(b.time)
      paint()
      return
    }
    if (op === 'add' || op === 'cut') return insert(op === 'cut')
    if (op === 'look')
      return edit(
        () => {
          const p = project()
          p.grade = applyLook(p.grade, arg)
        },
        true,
        false,
      )
    if (['actor', 'beat', 'dropActor', 'dropBeat'].includes(op)) {
      return edit(
        () => {
          const p = project(),
            cast = (p.actors ??= []),
            beats = (p.beats ??= []),
            a = cast[actorIndex]
          if (op === 'actor') {
            let i = 1
            while (cast.some((a) => a.id === 'Actor' + i)) i++
            actorIndex = cast.length
            cast.push({ id: 'Actor' + i })
            beatIndex = 0
          } else if (op === 'dropActor') {
            p.beats = beats.filter((b) => b.actor !== a.id)
            cast.splice(actorIndex, 1)
            beatIndex = 0
          } else if (op === 'beat') {
            const b = {
              actor: a.id,
              time: Math.min(p.seconds - 0.08, round(time())),
              duration: 1.6,
              emotion: 'listen',
            }
            beats.push(b)
            beats.sort((a, b) => a.time - b.time)
            beatIndex = beats.filter((b) => b.actor === a.id).indexOf(b)
          } else beats.splice(beats.indexOf(beats.filter((b) => b.actor === a.id)[beatIndex]), 1)
        },
        false,
        false,
      )
    }
    if (op === 'light' || op === 'camera' || op === 'cast') {
      casting = op === 'cast'
      lighting = op === 'light'
      paint()
      return
    }
    if (op === 'remove' || op === 'activate')
      edit(
        () => {
          const p = project()
          if (op === 'activate') p.mode = 'director'
          else p.shots.splice(index, 1)
        },
        op === 'activate',
        op === 'activate',
      )
  }
  function change(k, value) {
    if (k === 'key') return show(+value)
    if (k === 'actorIndex') {
      actorIndex = +value
      beatIndex = 0
      paint()
      return
    }
    if (k === 'beatIndex') {
      beatIndex = +value
      seek(project().beats.filter((b) => b.actor === project().actors[actorIndex].id)[beatIndex].time)
      paint()
      return
    }
    if (k.startsWith('actor.') || k.startsWith('beat.')) {
      const [scope, prop] = k.split('.')
      return edit(
        () => {
          const p = project(),
            actor = p.actors[actorIndex]
          if (scope === 'actor') {
            if (prop === 'id') for (const b of p.beats ?? []) if (b.actor === actor.id) b.actor = value
            actor[prop] = value
          } else {
            const row = p.beats.filter((b) => b.actor === actor.id)[beatIndex]
            row[prop] = value
            if (prop === 'time') {
              p.beats.sort((a, b) => a.time - b.time)
              beatIndex = p.beats.filter((b) => b.actor === actor.id).indexOf(row)
            }
          }
        },
        false,
        false,
      )
    }
    edit(
      () => {
        const p = project(),
          row = p.shots?.[index]
        if (k.startsWith('grade.')) {
          p.grade = { ...defaultGrade, ...p.grade, [k.slice(6)]: value }
          return
        }
        if (k.startsWith('aim')) row.aim[+k.slice(3)] = value
        else row[k] = value
        if (k === 'time') {
          p.shots.sort((a, b) => a.time - b.time)
          index = p.shots.indexOf(row)
        }
      },
      k.startsWith('grade.'),
      false,
    )
    showTime()
  }
  function showTime() {
    if (!lighting && !casting && project().shots?.[index]) seek(project().shots[index].time)
  }
  function castPanel(p) {
    const cast = p.actors ?? []
    actorIndex = clamp(actorIndex, 0, Math.max(0, cast.length - 1))
    const a = cast[actorIndex]
    if (!a)
      return '<p>Link a head to a voice track. Add beats at the playhead for gestures and reactions, then mark the beats that need a new shot.</p>'
    const beats = (p.beats ?? []).filter((b) => b.actor === a.id)
    beatIndex = clamp(beatIndex, 0, Math.max(0, beats.length - 1))
    const b = beats[beatIndex]
    const pick = (key, name, rows, index) =>
      select(
        'dir.' + key + 'Index',
        name,
        rows.map((v, i) => [i, v]),
        index,
      )
    return (
      '<div class="psForm">' +
      pick(
        'actor',
        'Cast member',
        cast.map((a) => a.id),
        actorIndex,
      ) +
      field('dir.actor.id', 'Actor ID', a.id) +
      select(
        'dir.actor.track',
        'Voice',
        [['', 'Unlinked'], ...p.tracks.map((t) => [t.id, t.name])],
        a.track ?? '',
      ) +
      field('dir.actor.height', 'Height in scene', a.height ?? 1.7, 0.001, 10000, 0.01) +
      bindings
        .map((k) =>
          select(
            'dir.actor.' + k,
            { head: 'Head', eyes: 'Blink group', mouth: 'Mouth shape', jaw: 'Jaw pivot' }[k],
            nodes(),
            a[k] ?? '',
          ),
        )
        .join('') +
      slide('dir.actor.strength', 'Performance', a.strength ?? 1, 0, 1.5, 0.01) +
      button('dir:dropActor', 'Trash2', 'Remove actor', '', 'Remove this actor and their beats') +
      '</div><div class="psHead"><b>Acting beats</b><span class="grow"></span>' +
      button('dir:beat', 'Plus', 'At playhead', 'border') +
      (b ? button('dir:dropBeat', 'Trash2', '', '', 'Remove beat') : '') +
      '</div>' +
      (b
        ? '<div class="psForm">' +
          pick(
            'beat',
            'Beat',
            beats.map((v) => v.time + ' s · ' + (v.emotion ?? 'listen')),
            beatIndex,
          ) +
          select('dir.beat.emotion', 'Direction', emotions, b.emotion ?? 'listen') +
          field('dir.beat.time', 'Time · s', b.time, 0, p.seconds, 0.01) +
          field('dir.beat.duration', 'Duration · s', b.duration ?? 1.6, 0.08, 180, 0.01) +
          select('dir.beat.lookAt', 'Look at', nodes(), b.lookAt ?? '') +
          select('dir.beat.frame', 'Shot size', [['', 'Keep shot'], ...framing], b.frame ?? '') +
          field('dir.beat.intent', 'What changes', b.intent ?? '', null, null, 1, 'psWide') +
          slide('dir.beat.strength', 'Gesture', b.strength ?? 1, 0, 1.5, 0.01) +
          '</div>'
        : '')
    )
  }
  function panel() {
    const p = project(),
      list = p.shots ?? []
    index = clamp(index, 0, Math.max(0, list.length - 1))
    const k = { ...defaultShot(), ...list[index] }
    const head = `<div class="psHead"><div class="psSegment">${button('dir:camera', 'Camera', 'Camera', lighting || casting ? '' : 'on')}${button('dir:light', 'Sun', 'Lighting', lighting ? 'on' : '')}${button('dir:cast', '', 'Cast', casting ? 'on' : '')}</div><span class="grow"></span>${casting ? button('dir:actor', 'Plus', 'Actor', 'border') : lighting ? '' : button('dir:add', 'DiamondPlus', 'Key', 'border', 'Add camera key at playhead')}${casting || lighting ? '' : button('dir:cut', 'Scissors', 'Cut', 'border', 'Cut to a new angle at playhead')}${list.length && !casting && !lighting ? button('dir:remove', 'Trash2', '', '', 'Remove selected camera key') : ''}</div>`
    if (p.mode !== 'director')
      return `<div class="psEmpty"><strong>Direct your scene</strong><span>Animate the lens and set up cuts on the sound timeline.</span>${button('dir:activate', 'Camera', 'Use Director', 'primary')}</div>`
    if (casting) return head + castPanel(p)
    if (lighting) {
      const grade = { ...defaultGrade, ...p.grade }
      return (
        head +
        '<div class="psForm">' +
        Object.keys(filmLooks)
          .map((k) =>
            button(
              'dir:look:' + k,
              '',
              k[0].toUpperCase() + k.slice(1),
              'border',
              'Apply lighting and lens preset',
            ),
          )
          .join('') +
        toggle('dir.grade.cinema', 'Cinema lighting', grade.cinema) +
        toggle('dir.grade.shadows', 'Cast shadows', grade.shadows !== false) +
        field('dir.grade.shutter', 'Shutter · °', grade.shutter ?? 0, 0, 360, 1) +
        field('dir.grade.samples', 'Samples', grade.samples ?? 3, 1, 8, 1) +
        (grade.cinema
          ? [
              ['azimuth', 'Light angle · °', -55, -360, 360, 1],
              ['contact', 'Contact shadows', 0.94, 0, 3],
              ['contrast', 'Contrast', 1.1, 0.5, 1.8],
              ['saturation', 'Saturation', 1.06, 0, 2],
              ['temperature', 'Temperature', 0, -1, 1],
              ['split', 'Split tone', 0.48, 0, 1],
              ['streaks', 'Light streaks', 0.45, 0, 2],
              ['vignette', 'Vignette', 0.55, 0, 2],
              ['grain', 'Grain', 0.012, 0, 0.1, 0.001],
            ]
              .map(([k, name, v, min, max, step]) =>
                field('dir.grade.' + k, name, grade[k] ?? v, min, max, step),
              )
              .join('')
          : '') +
        `${['zenith', 'horizon', 'nadir', 'mist', ...(grade.cinema ? ['keyTint', 'rimTint'] : [])].map((v, i) => `<label>${['Upper sky', 'Horizon', 'Lower sky', 'Fog', 'Key tint', 'Rim tint'][i]}<input type="color" data-field="dir.grade.${v}" value="${grade[v] ?? (v === 'keyTint' ? '#ffdaa3' : '#8ae0ff')}"></label>`).join('')}
      ${[
        ['density', 'Fog density', 10, 0.001],
        ['bloom', 'Bloom', 20],
        ['shafts', 'Light shafts', 4],
        ['caustics', 'Caustics', 4],
        ['drift', 'Camera drift', 1],
        ['ambient', 'Environment', 8],
        ['key', 'Key light', 20],
        ['edge', 'Rim light', 20],
      ]
        .map(([v, name, max, step]) => field('dir.grade.' + v, name, grade[v] ?? 0, 0, max, step ?? 0.05))
        .join('')}</div>`
      )
    }
    if (!list.length)
      return (
        head +
        '<p>Set the playhead where you want the first camera key. Add another key to animate between views, or choose Cut for an instant change.</p>'
      )
    return (
      head +
      `<div class="psForm">
    ${select(
      'dir.key',
      'Camera key',
      list.map((v, i) => [i, i + 1 + '  ·  ' + v.time + ' s' + (v.cut ? '  /  Cut' : '')]),
      index,
    )}
    ${field('dir.time', 'Time · s', k.time, 0, 180, 0.001)}
    ${select('dir.ease', 'Motion out', ['smooth', 'linear', 'hold'], k.ease)}
    ${toggle('dir.cut', 'Cut in', k.cut)}
    ${['yaw', 'tilt', 'roll', 'field', 'fov', 'focus', 'blur', 'exposure'].map((v, i) => field('dir.' + v, ['Yaw · °', 'Tilt · °', 'Roll · °', 'Field height', 'Lens FOV · °', 'Focus ×', 'Lens blur', 'Exposure ×'][i], k[v], ...lensRange[v], i < 3 ? 1 : v === 'blur' ? 0.001 : 0.01)).join('')}
    ${select('dir.focusOn', 'Focus on', nodes(), k.focusOn ?? '')}
    ${select('dir.follow', 'Follow', nodes(), k.follow ?? '')}
    ${k.aim.map((x, i) => field('dir.aim' + i, 'Aim ' + 'XYZ'[i], x, -1e5, 1e5, 0.01)).join('')}
   </div>`
    )
  }
  function lane() {
    const p = project()
    if (p.mode !== 'director') return ''
    const camera = `<div class="psLane psVisual psCamera" style="--ink:#f3c985"><div>${button('dir:camera', 'Camera', 'Camera')}</div><div data-seek>${(p.shots ?? []).map((k, i) => (k.time > p.seconds ? '' : `<button aria-label="Camera key ${i + 1} at ${k.time} seconds" title="${k.time} s" data-action="dir:pick:${i}" style="left:clamp(10px,${(100 * k.time) / p.seconds}%,calc(100% - 10px))" class="${k.cut ? 'cut' : ''} ${i === index ? 'chosen' : ''}">${i + 1}</button>`)).join('')}</div></div>`
    if (!p.beats?.length) return camera
    const current = p.actors[actorIndex]?.id
    const selected = p.beats.filter((b) => b.actor === current)[beatIndex]
    const markers = p.beats
      .map((b, i) => {
        if (b.time >= p.seconds) return ''
        const label = esc(b.actor + ' · ' + b.time + ' s · ' + (b.intent || b.emotion || 'listen'))
        return `<button data-action="dir:jump:${i}" class="${casting && b === selected ? 'chosen' : ''}" title="${label}" aria-label="${label}" style="left:clamp(12px,${(100 * b.time) / p.seconds}%,calc(100% - 12px))">${esc(b.actor.slice(0, 2))}</button>`
      })
      .join('')
    return (
      camera +
      `<div class="psLane psVisual psCamera psBeats" style="--ink:#83dfcf"><div>${button('dir:cast', '', 'Acting')}</div><div data-seek>${markers}</div></div>`
    )
  }
  function layout(root) {
    for (const area of root.querySelectorAll('.psCamera [data-seek]')) stack(area)
  }
  function stack(area) {
    const ends = []
    for (const key of area.children) {
      const x = key.offsetLeft - key.offsetWidth / 2
      let row = ends.findIndex((end) => end < x)
      if (row < 0) row = ends.length
      ends[row] = x + key.offsetWidth + 2
      key.style.top = 6 + row * 24 + 'px'
    }
    area.parentElement.style.height = 11 + 24 * Math.min(4, ends.length || 1) + 'px'
    area.style.overflowY = ends.length > 4 ? 'auto' : 'hidden'
  }
  return { action, change, panel, lane, layout }
}
