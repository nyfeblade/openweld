import { cameraAt, defaultShot, defaultGrade, lensRange } from '../director.js'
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
}) {
  let index = 0,
    lighting = false
  const setup = () => {
    const center = stats?.bounds?.[0].map((x, i) => round((x + stats.bounds[1][i]) / 2))
    return defaultShot(clamp(round(Math.max(...(stats?.size ?? [3])) * 1.45), 0.1, 100000), center)
  }
  function show(i) {
    const k = project().shots?.[i]
    if (!k) return
    index = i
    lighting = false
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
        lighting = false
      },
      activate,
      activate,
    )
  }
  function action(op, arg) {
    if (op === 'pick') return show(+arg)
    if (op === 'add' || op === 'cut') return insert(op === 'cut')
    if (op === 'light' || op === 'camera') {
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
    if (!lighting && project().shots?.[index]) seek(project().shots[index].time)
  }
  function panel() {
    const p = project(),
      list = p.shots ?? []
    index = clamp(index, 0, Math.max(0, list.length - 1))
    const k = { ...defaultShot(), ...list[index] }
    const head = `<div class="psHead"><div class="psSegment">${button('dir:camera', 'Camera', 'Camera', lighting ? '' : 'on')}${button('dir:light', 'Sun', 'Lighting', lighting ? 'on' : '')}</div><span class="grow"></span>${button('dir:add', 'DiamondPlus', 'Key', 'border', 'Add camera key at playhead')}${button('dir:cut', 'Scissors', 'Cut', 'border', 'Cut to a new angle at playhead')}${list.length ? button('dir:remove', 'Trash2', '', '', 'Remove selected camera key') : ''}</div>`
    if (p.mode !== 'director')
      return `<div class="psEmpty"><strong>Direct your scene</strong><span>Animate the lens and set up cuts on the sound timeline.</span>${button('dir:activate', 'Camera', 'Use Director', 'primary')}</div>`
    if (lighting) {
      const grade = { ...defaultGrade, ...p.grade }
      return (
        head +
        `<div class="psForm">${['zenith', 'horizon', 'nadir', 'mist'].map((v, i) => `<label>${['Upper sky', 'Horizon', 'Lower sky', 'Fog'][i]}<input type="color" data-field="dir.grade.${v}" value="${grade[v]}"></label>`).join('')}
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
    ${select('dir.follow', 'Follow', nodes(), k.follow ?? '')}
    ${k.aim.map((x, i) => field('dir.aim' + i, 'Aim ' + 'XYZ'[i], x, -1e5, 1e5, 0.01)).join('')}
   </div>`
    )
  }
  function lane() {
    const p = project()
    if (p.mode !== 'director') return ''
    return `<div class="psLane psVisual psCamera" style="--ink:#f3c985"><div>${button('tab:Director', 'Camera', 'Camera')}</div><div data-seek>${(p.shots ?? []).map((k, i) => (k.time > p.seconds ? '' : `<button aria-label="Camera key ${i + 1} at ${k.time} seconds" title="${k.time} s" data-action="dir:pick:${i}" style="left:clamp(10px,${(100 * k.time) / p.seconds}%,calc(100% - 10px))" class="${k.cut ? 'cut' : ''} ${i === index ? 'chosen' : ''}">${i + 1}</button>`)).join('')}</div></div>`
  }
  function layout(root) {
    const area = root.querySelector('.psCamera [data-seek]')
    if (!area) return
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
