import { reconstructionPanel } from './realism/reconstructPanel.js'
import { portraitPanel } from './realism/portraitPanel.js'
import { atlasPanel } from './realism/atlasPanel.js'
import { surfacePanel } from './realism/surfacePanel.js'
import { flightPanel } from './lab/flightPanel.js'
import * as link from './lab/connect.js'
import { labPanel } from './lab/panel.js'
import { gameFile } from './lab/game.js'
import { spriteBytes, spriteSheet } from './sprites.js'
import { panels, commands } from './workspace.js'
import { runQuality, plan } from './realism/quality.js'
import { proofSheet } from './realism/proof.js'
import { desk } from './studio/desk.js'
import { finishPanel } from './finish/panel.js'
import { gamePack } from './gamePack.js'
import { assemblyPanel, filmPanel } from './filmPanel.js'
import { resolvePose } from './performance.js'
import { simulateAsync } from './clothPanel.js'
import { prepareProfile } from '../human/portrait.js'
import { texturePanel, readMap, uvLayout, readHeight, materialFiles, readSet } from './texturePanel.js'
import * as T from 'three'
import * as E from './engine.js'
import { finishes } from './finish.js'
import { examples } from './examples.js'
import { furDefaults } from './realism/fur.js'
import { presets, View } from './view.js'
import {cadPanel,cadJob} from './cad/panel.js'
import { readAsset } from './imports.js'
import * as Icons from './icons.js'
import { zipSync, gunzipSync, strFromU8 } from 'fflate'
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)],
  put = (s, html) => ($(s).innerHTML = html)
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const icon = (n) =>
  Icons[n]
    ? '<svg viewBox="0 0 24 24" class="lucide" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      Icons[n]
        .map(
          ([tag, a]) =>
            '<' +
            tag +
            ' ' +
            Object.entries(a)
              .map(([k, v]) => k + '="' + v + '"')
              .join(' ') +
            '/>',
        )
        .join('') +
      '</svg>'
    : ''
const btn = (a, i, t = '', on = false, label = '', cl = '') =>
  '<button class="' +
  cl +
  (on ? ' on' : '') +
  '" title="' +
  esc(t) +
  '" aria-label="' +
  esc(t || a) +
  '" data-do="' +
  esc(a) +
  '">' +
  icon(i) +
  label +
  '</button>'
const grow = '<span class="grow"></span>',
  sep = '<span class="sep"></span>'
document.body.querySelectorAll('button,.iconbg').forEach((b) => {
  b.innerHTML = b.innerHTML.replace(/@([A-Za-z0-9]+)/g, (_, name) => icon(name))
})
const fmt = (x) => Number(x.toFixed(3)),
  num = (x) => x.toLocaleString('en-US'),
  opt = (a, k) => a.map((v) => '<option ' + (v === k ? 'selected' : '') + '>' + esc(v) + '</option>').join('')
let state,
  selected,
  clip = 0,
  frame = 0,
  playing = false,
  loop = true,
  tool = 'select',
  mode = 'Model',
  opened = new Set(),
  closed = new Set(),
  undo = [],
  redo = [],
  agent = false,
  matID,
  grid = true,
  filter = '',
  bones = false,
  auto = false,
  revision = '',
  connected = false,
  activity = [],
  historyLimit = 32,
  timer,
  lastSave,
  dragKey,
  changed = false,
  selectedKey,
  writing = false,
  persisted = true
let bindings = new Map(),
  group = 'Expression'
const pulses = {
  Blink: { attack: 2, hold: 1, release: 4, values: { Blink_L: 1, Blink_R: 1 } },
  'Slow blink': {
    attack: 4,
    hold: 4,
    release: 7,
    values: { Blink_L: 1, Blink_R: 1 },
    offsets: { Blink_R: 1 },
  },
  Smile: {
    attack: 11,
    hold: 10,
    release: 17,
    values: {
      Smile_L: 0.81,
      Smile_R: 0.73,
      Cheek_L: 0.54,
      Cheek_R: 0.46,
      Tighten: 0.5,
      Dimple_L: 0.4,
      Dimple_R: 0.29,
    },
    offsets: { Smile_R: 1, Cheek_L: 2, Cheek_R: 3 },
  },
  'Lip press': { attack: 5, hold: 4, release: 9, values: { Compress: 0.54, Seal: 1, Purse: 0.12 } },
  'Part lips': {
    attack: 5,
    hold: 6,
    release: 11,
    values: { Jaw: 0.32, Seal: 0, Lip_lift: 0.18, Lower_drop: 0.19 },
  },
  'Brow lift': {
    attack: 4,
    hold: 2,
    release: 10,
    values: { Brow_L: 0.61, Brow_R: 0.46 },
    offsets: { Brow_R: 1 },
  },
}
function liveWeight(id, index, value) {
  const node = find(id),
    obj = view.model.objects[id],
    w = obj.morphTargetInfluences
  w[index] = value
  if (node.correctives) w.splice(0, w.length, ...resolvePose(node, { w }).w)
}
function linkedPanel() {
  const groups = state.performance?.groups
  if (!groups || mode === 'Rig') return ''
  if (!Object.hasOwn(groups, group)) group = Object.keys(groups)[0]
  if (!Array.isArray(groups[group])) return ''
  const controls = groups[group]
    .filter((name) => bindings.has(name))
    .map((name) => {
      let [id, i] = bindings.get(name)[0],
        value = view.model.objects[id].morphTargetInfluences[i]
      return slider('link_' + esc(name), esc(name.replaceAll('_', ' ')), value)
    })
    .join('')
  const details =
    '<div class="line">' +
    (bindings.has('Pad_L')
      ? btn('recruit', 'SlidersHorizontal', 'Couple muscle timing', false, 'Muscles', 'border')
      : '') +
    (state.nodes.some((n) => n.geo?.type === 'groom')
      ? btn('groom', 'Layers', 'Groom strands', false, 'Groom', 'border')
      : '') +
    '</div>'
  const tools =
    '<div class="line">' +
    (bindings.has('Blink_L')
      ? btn('gesture', 'Clapperboard', 'Key a gesture', false, 'Gesture', 'border')
      : '') +
    (find('Eye_L') && find('Eye_R') ? btn('gaze', 'Scan', 'Set gaze target', false, 'Gaze', 'border') : '') +
    '</div>'
  const solve = state.nodes.some((n) => n.muscles)
    ? '<div class="line">' +
      btn('muscles', 'Activity', 'Simulate muscle volume', false, 'Simulate tissue', 'border') +
      '</div>'
    : ''
  const anatomy = state.performance?.skin
    ? '<div class="line">' +
      btn('animateSmile', 'Clapperboard', 'Animate a smile', false, 'Smile', 'border') +
      btn('circulation', 'Activity', 'Adjust skin response', false, 'Skin', 'border') +
      '</div>'
    : ''
  return block(
    'Performance',
    tools +
      details +
      anatomy +
      solve +
      line('Controls', '<select id="channels">' + opt(Object.keys(groups), group) + '</select>') +
      controls +
      '<small>Changing a slider keys all linked parts on this frame.</small>',
  )
}
const c = () => state.clips[clip],
  find = (id) => state.nodes.find((n) => n.id === id),
  sel = () => find(selected)
function toast(msg) {
  clearTimeout(timer)
  $('#toast').textContent = msg
  $('#toast').classList.add('show')
  timer = setTimeout(() => $('#toast').classList.remove('show'), 3600)
}
const warn = (e) => {
  let msg = e.message || String(e)
  if ($('#dialog').open && $('#modalerr')) $('#modalerr').textContent = msg
  else if (agent && $('#agenterr')) $('#agenterr').textContent = msg
  else toast(msg)
}
const view = new View($('#viewport'), {
  prepare: prepareProfile,
  pick: (id) => {
    if (mode === 'Rig') while (find(id) && find(id).kind !== 'bone') id = find(id).parent
    select(id, true)
  },
  begin: () => stop(),
  edit: (t) => {
    if (selected) editTransform(t)
  },
})
const icons = { mesh: 'Box', group: 'Boxes', light: 'Sun', bone: 'Bone', camera: 'Camera' }
function select(id, reveal = false) {
  selected = id
  selectedKey = null
  if (reveal) {
    let p = find(id)
    while (p?.parent) {
      opened.add(p.parent)
      p = find(p.parent)
    }
  }
  matID = sel()?.mat || matID
  view.select(id, tool)
  tree()
  inspect()
  tracks()
  overlay()
  if (reveal) $('#tree .active')?.scrollIntoView({ block: 'nearest' })
}
function stop() {
  if (playing) {
    playing = false
    playbar()
  }
}
function seek(f, update = true) {
  frame = Math.max(0, Math.min(c().end, f))
  E.pose(view.model, mode === 'Rig' ? null : c(), frame)
  view.frame = frame
  view.seconds = frame / c().fps
  if (update)
    for (let input of all('[data-slide^=link_]')) {
      const pair = bindings.get(input.dataset.slide.slice(5))
      if (!pair) continue
      const [id, i] = pair[0],
        v = view.model.objects[id].morphTargetInfluences[i]
      input.value = v
      input.style.setProperty('--fill', 100 * v + '%')
      input.nextElementSibling.textContent = v.toFixed(2)
    }
  if (state.follow && view.model.objects[state.follow]) {
    const pos = view.model.objects[state.follow].getWorldPosition(new T.Vector3())
    const delta = pos.clone().sub(view.followPos || pos)
    view.camera.position.add(delta)
    view.controls.target.add(delta)
    view.center.add(delta)
    view.followPos = pos
  }
  view.dirty = true
  const v = Math.round(frame)
  all('.cursor').forEach((a) => (a.style.left = (100 * frame) / c().end + '%'))
  if ($('.cursor span')) $('.cursor span').textContent = v
  if ($('#frame') && document.activeElement !== $('#frame')) $('#frame').value = v
  let n = sel()
  if (n && update) {
    const t = E.sample(n, mode === 'Rig' ? null : c(), frame)
    if (t.w)
      all('[data-slide^=shape]').forEach((i) => {
        const a = t.w[+i.dataset.slide.slice(5)]
        i.value = a
        i.style.setProperty('--fill', 100 * a + '%')
        i.nextElementSibling.textContent = a.toFixed(2)
      })
    all('[data-axis]').forEach((i) => {
      if (i !== document.activeElement) i.value = fmt(t[i.dataset.axis][i.dataset.j])
    })
  }
}
function install(doc, fit = false) {
  if (
    !fit &&
    view.model &&
    view.model.doc.nodes === doc.nodes &&
    view.model.doc.materials === doc.materials
  ) {
    view.model.doc = doc
    view.dirty = true
  } else view.load(doc, fit)
  state = doc
  bindings = E.channelBindings(state)
  if (fit) {
    view.followPos = new T.Vector3()
    clip = Math.max(
      0,
      doc.clips.findIndex((c) => c.name === doc.previewClip),
    )
    frame = 0
    grid = doc.studio?.grid !== false
    view.grid.visible = grid
    const viewCam = doc.nodes.find(n=>n.kind==='camera' && n.id===doc.studio?.camera)
    put('#viewlabel', (viewCam?.id || 'Perspective') + ' ' + icon('ChevronDown'))
    opened = new Set(doc.nodes.filter((n) => !n.parent || ['Hips', 'Spine'].includes(n.id)).map((n) => n.id))
    selected = doc.nodes[0]?.id
    matID = Object.keys(doc.materials)[0]
    filter = ''
    $('#search').value = ''
    tool = 'select'
  }
  if (!sel()) selected = doc.nodes[0]?.id
  clip = Math.min(clip, doc.clips.length - 1)
  matID = sel()?.mat || (doc.materials[matID] ? matID : Object.keys(doc.materials)[0])
  view.select(selected, tool)
  seek(frame, false)
  paint()
}
function remember(doc) {
  undo.push(doc)
  let cap = Math.min(historyLimit, Math.max(2, Math.floor(1200000 / Math.max(1, view.measure.vertices))))
  while (undo.length > cap) undo.shift()
  redo = []
}
function commit(doc, label = 'Edited scene', fit = false) {
  stop()
  const prev = state
  install(doc, fit)
  remember(prev)
  note(label)
  top()
  save()
}
const apply = (ops, label) => commit(E.applyOps(state, ops, { reuseGeometry: true }), label)
function editTransform(t) {
  if (!selected) return
  const n = sel(),
    f = Math.round(frame)
  if (mode === 'Animate' || auto) {
    const actual = E.sample(n, c(), frame)
    const edited = Object.fromEntries(
      Object.entries(t).filter(([k, v]) => v.some((x, i) => Math.abs(x - actual[k][i]) > 1e-6)),
    )
    if (Object.keys(edited).length)
      apply([{ op: 'key', clip: c().name, id: selected, key: { f, ...edited } }], 'Pose · ' + selected)
  } else {
    const doc = E.clone(state),
      node = doc.nodes.find((x) => x.id === n.id)
    const before = E.sample(n, mode === 'Rig' ? null : c(), frame)
    for (let k of ['p', 'r', 's']) {
      const delta = t[k].map((x, i) => x - before[k][i])
      if (delta.every((x) => Math.abs(x) < 1e-6)) continue
      node[k] = E.base(n)[k].map((x, i) => x + delta[i])
      for (let take of doc.clips)
        for (let key of take.keys[n.id] || []) if (key[k]) key[k] = key[k].map((x, i) => x + delta[i])
    }
    commit(doc, 'Transform · ' + selected)
  }
}
function note(msg) {
  activity.unshift(msg)
  activity.length = Math.min(25, activity.length)
  if (agent) inspect()
}
function top() {
  $('#nodecount').textContent = state.nodes.length
  document.title = state.name + ' · OpenWeld'
  put('#filename', '<span>' + esc(state.name) + '</span>' + icon('ChevronDown'))
  put(
    '#modes',
    [
      ['Model', 'Box'],
      ['Rig', 'Bone'],
      ['Animate', 'Clapperboard'],
    ]
      .map(([x, i]) => btn('mode:' + x, i, x, false, '<span>' + x + '</span>', mode === x ? 'active' : ''))
      .join(''),
  )
  put(
    '#toptools',
    btn('mobileLeft', 'Layers', 'Scene', false, '', 'mobileOnly') +
      btn('mobileRight', 'SlidersHorizontal', 'Inspector', false, '', 'mobileOnly') +
      btn('undo', 'Undo2', 'Undo (⌘ Z)') +
      btn('redo', 'Redo2', 'Redo (⌘ ⇧ Z)') +
      '<div class="divider"></div>' +
      btn('production', 'AudioWaveform', 'Sound studio', false, '<span>Sound</span>', 'border') +
      btn('film', 'Video', 'Film preview and export', false, '<span>Video</span>', 'border') +
      btn('render', 'Aperture', 'Render image', false, '<span>Render</span>', 'border') +
      btn('export', 'Download', 'Export', false, 'Export' + icon('ChevronDown'), 'primary'),
  )
  $('[data-do="undo"]').disabled = !undo.length
  $('[data-do="redo"]').disabled = !redo.length
  put(
    '#tools',
    [
      ['select', 'MousePointer2', 'Select · V'],
      ['translate', 'Move', 'Move · G'],
      ['rotate', 'Rotate3d', 'Rotate · R'],
      ['scale', 'Scaling', 'Scale · S'],
    ]
      .map(([x, i, t]) => btn('tool:' + x, i, t, tool === x))
      .join('') +
      sep +
      btn('add', 'Plus', 'Create · Shift A') +
      btn('fit', 'Scan', 'Frame selection · F') +
      btn('bones', 'Bone', 'Show skeleton · B', bones),
  )
  put(
    '#shading',
    [
      ['wire', 'Globe', 'Wireframe'],
      ['solid', 'Circle', 'Clay'],
      ['material', 'Box', 'Material preview'],
    ]
      .map(([x, i, t]) => btn('shade:' + x, i, t, view.mode === x))
      .join(''),
  )
  put('#viewextra', btn('grid', 'Grid3x3', 'Grid', grid) + btn('studio', 'Sun', 'Lighting and background'))
  const m = view.measure
  put(
    '#counts',
    num(m.vertices) +
      ' vertices &nbsp; · &nbsp; ' +
      num(m.triangles) +
      ' triangles &nbsp; · &nbsp; ' +
      m.bones +
      ' bones',
  )
}
function tree() {
  const kids = new Map()
  for (let n of state.nodes) {
    let key = n.parent || ''
    if (!kids.has(key)) kids.set(key, [])
    kids.get(key).push(n)
  }
  for (let a of kids.values()) a.sort((x, y) => Number(y.kind === 'bone') - Number(x.kind === 'bone'))
  function row(n, i) {
    const has = kids.has(n.id) && !filter,
      open = opened.has(n.id),
      v = n.visible !== false
    return (
      '<div class="row ' +
      n.kind +
      (n.id === selected ? ' active' : '') +
      (!v ? ' dim' : '') +
      '" style="padding-left:' +
      Math.min(i * 12, 78) +
      'px" data-node="' +
      n.id +
      '" draggable="true" title="' +
      esc((n.label || n.id) + ' · ' + n.kind) +
      '"><button class="twisty" data-do="fold:' +
      n.id +
      '">' +
      (has ? icon(open ? 'ChevronDown' : 'ChevronRight') : '') +
      '</button>' +
      icon(icons[n.kind]) +
      '<span class="ell">' +
      esc(n.label || n.id) +
      '</span>' +
      btn('eye:' + n.id, v ? 'Eye' : 'EyeOff', 'Toggle visibility') +
      '</div>' +
      (has && open
        ? kids
            .get(n.id)
            .map((x) => row(x, i + 1))
            .join('')
        : '')
    )
  }
  const a = filter
    ? state.nodes.filter((n) => (n.id + ' ' + (n.label || '')).toLowerCase().includes(filter))
    : kids.get('') || []
  put(
    '#tree',
    a.map((n) => row(n, 0)).join('') ||
      '<div class="agentbox small">' +
        (filter
          ? 'No matching nodes'
          : 'No objects yet' + btn('add', 'Plus', 'Add object', false, 'Add object', 'border')) +
        '</div>',
  )
}
function block(title, html, actions = '') {
  const shut = closed.has(title)
  return (
    '<div class="block ' +
    (shut ? 'closed' : '') +
    '"><div class="sectionTitle" data-title="' +
    title +
    '">' +
    icon(shut ? 'ChevronRight' : 'ChevronDown') +
    title +
    grow +
    actions +
    '</div><div class="content">' +
    html +
    '</div></div>'
  )
}
function line(k, val) {
  return '<div class="line"><label>' + k + '</label>' + val + '</div>'
}
function slider(k, label, v, min = 0, max = 1, step = 0.01) {
  return line(
    label,
    '<input data-slide="' +
      k +
      '" type="range" value="' +
      v +
      '" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" style="--fill:' +
      (100 * (v - min)) / (max - min) +
      '%"><output>' +
      Number(v).toFixed(2) +
      '</output>',
  )
}
function inspect() {
  let y = $('#ins').scrollTop
  if (agent) {
    agentPanel()
    return
  }
  const n = sel()
  put(
    '#insHead',
    icon('Settings2') + 'Inspector' + grow + btn('studio', 'SlidersHorizontal', 'Studio settings'),
  )
  let html = ''
  if (n) {
    let t = E.sample(n, mode === 'Rig' ? null : c(), frame)
    html =
      '<div class="ident"><span class="big">' +
      icon(icons[n.kind]) +
      '</span><div><b>' +
      esc(n.label || n.id) +
      '</b><small>' +
      { mesh: n.cad?.profile ? 'CAD part' : n.cadLabel ? 'Imported surface' : n.geo?.type + ' mesh',
        group: n.cadLabel ? 'CAD assembly' : 'Collection', bone: 'Joint', light: 'Light', camera: 'Camera' }[
        n.kind
      ] +
      '</small></div>' +
      grow +
      btn('nodeMenu', 'Ellipsis', 'Node options') +
      '</div>'
    if (n.cad?.profile) {
      const p = n.cad.profile
      const size = p.shape === 'rectangle' ? [p.width, p.height] : p.shape === 'circle' ? [p.diameter] : []
      const item = (key, text) => line(key, grow + esc(text))
      const measure = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 3 })
      html += block(
        'CAD dimensions',
        item('Profile', p.shape) +
          (size.length ? item(size.length === 1 ? 'Diameter' : 'Width × height', size.map(measure).join(' × ') + ' mm') : '') +
          item('Depth', measure(p.depth) + ' mm') +
          item('Through holes', p.holes?.length || 0) +
          item('Local volume', measure(n.cad.volume) + ' mm³') +
          item('Surface area', measure(n.cad.area) + ' mm²') +
          btn('cad', 'Hexagon', 'Change the saved profile and rebuild', false, 'Edit dimensions', 'border') +
          '<div class="line">' +
          btn('out:part', 'Download', 'Export solid', false, 'STEP', 'border') +
          btn('out:dxf', 'Download', 'Export profile', false, 'DXF', 'border') + '</div>',
      )
    } else if (n.cadLabel && state.cadSource) {
      html += block('CAD source',
        line('Format', grow + esc(state.cadSource.format?.toUpperCase()) + ' · mm') +
        '<small>' + esc(n.cadLabel) + '</small>' +
        (n.cadBody != null ? btn('out:part', 'Download', 'Export solid', false, 'Selected part · STEP', 'border') : ''))
    }
    if (state.figure)
      html += btn(
        'figure',
        'SlidersHorizontal',
        'Adjust body proportions',
        false,
        'Body proportions',
        'border',
      )
    const fabrics = state.nodes.filter((x) => x.simulation?.recipe)
    if (fabrics.length) {
      const item = n.simulation?.recipe ? n : fabrics[0]
      html += btn('cloth:' + item.id, 'Layers', 'Simulate cloth', false, 'Cloth physics', 'border')
      if (n.simulation)
        html += block(
          n.simulation.roots ? 'Hair guides' : 'Simulation',
          line('Samples', num(n.simulation.length / 3)) +
            line('Frames', num(n.simulation.frames)) +
            '<small>' +
            esc(n.simulation.clip) +
            ' · Baked motion</small>',
        )
    }
    if (state.performance?.groups) {
      html +=
        '<div class="line">' +
        btn(state.studio?.portraitCamera ? 'through:' + state.studio.portraitCamera : 'faceview', 'Scan', 'Frame face', false, 'Face', 'border') +
        btn(state.studio?.bodyCamera ? 'through:' + state.studio.bodyCamera : 'axis:Z', 'Box', 'Frame whole scene', false, 'Full body', 'border') +
        '</div>'
      html += linkedPanel()
    }
    html += block(
      'Transform',
      Object.entries({ p: 'Position', r: 'Rotation', s: 'Scale' })
        .map(
          ([k, label]) =>
            '<div><div class="label">' +
            label +
            (k === 'r' ? ' °' : '') +
            btn('key:' + k, 'DiamondPlus', 'Key ' + label.toLowerCase()) +
            '</div><div class="fields">' +
            t[k]
              .map(
                (v, i) =>
                  '<div class="ch"><span data-scrub="' +
                  k +
                  i +
                  '">' +
                  'XYZ'[i] +
                  '</span><input aria-label="' +
                  label +
                  ' ' +
                  'XYZ'[i] +
                  '" data-axis="' +
                  k +
                  '" data-j="' +
                  i +
                  '" value="' +
                  fmt(v) +
                  '" type="number" step="' +
                  (k === 'r' ? 1 : 0.05) +
                  '"></div>',
              )
              .join('') +
            '</div></div>',
        )
        .join(''),
      btn('reset', 'RotateCcw', 'Reset transform'),
    )
    if (n.kind === 'mesh') {
      const d = n.geo
      if (d.shapes?.length)
        html += block(
          'Shape keys',
          d.shapes
            .map((v, i) =>
              v.baked || n.correctives?.some((rule) => rule.target === v.name)
                ? ''
                : slider('shape' + i, esc(v.name || 'Shape ' + i), t.w[i]),
            )
            .join(''),
          btn('key:w', 'DiamondPlus', 'Key shapes'),
        )
      html += block(
        'Geometry',
        line('Shape', '<span class="grow"></span>' + esc(d.type)) +
          [
            'radius',
            'height',
            'tube',
            'segments',
            'detail',
            'power',
            'twist',
            'bend',
            'taper',
            'bevel','exponent','steps','boxUV',
            'fontSize',
            'depth',
            'resolution',
          ]
            .filter((k) => d[k] != null)
            .map((k) =>
              line(
                k,
                '<input type="number" data-geo="' +
                  k +
                  '" value="' +
                  d[k] +
                  '" step="' +
                  (['segments', 'detail','steps'].includes(k) ? 1 : k==='bevel'?.001:.05) +
                  '">',
              ),
            )
            .join('') +
          btn('refine', 'Triangle', 'Refine mesh', false, 'Refine mesh', 'border') +
          (!n.skin && !n.flex && !n.simulation ?
            btn('coat', 'Wind', 'Surface fur', false, n.fur ? 'Edit surface fur' : 'Surface fur', 'border') : '') +
          btn('geometry', 'Braces', 'Edit shape definition', false, 'Edit geometry', 'border'),
      )
    }
    if (mode === 'Rig' || n.kind === 'bone') {
      html += block(
        'Rigging',
        line(
          'Parent',
          '<select id="parent"><option value="">Scene root</option>' +
            state.nodes
              .filter((x) => x.id !== n.id)
              .map((x) => '<option ' + (n.parent === x.id ? 'selected' : '') + '>' + x.id + '</option>')
              .join('') +
            '</select>',
        ) +
          btn('add:bone', 'Bone', 'Add joint', false, 'Add child bone', 'border') +
          (n.kind === 'mesh'
            ? btn('bind', 'Link2', 'Bind weights', false, n.skin ? 'Edit skin' : 'Bind skin', 'border')
            : '') +
          (n.kind === 'bone' ? btn('ik', 'Target', 'Solve chain', false, 'Solve IK', 'border') : ''),
      )
    }
    if (n.kind === 'light')
      html += block(
        'Light',
        line('Color', '<input type="color" id="lightcolor" value="' + (n.color || '#ffffff') + '">') +
          slider('power', 'Power', n.power ?? 10, 0, 100, 0.1),
      )
  }
  const m = state.materials[matID]
  if (m) {
    const swatches = Object.keys(state.materials)
      .map(
        (k) =>
          '<button title="' +
          esc(k) +
          '" class="swatch ' +
          (matID === k ? 'chosen' : '') +
          '" data-do="mat:' +
          k +
          '" style="--m:' +
          state.materials[k].color +
          '"></button>',
      )
      .join('')
    if (n?.kind === 'mesh')
      html += block('Textures', texturePanel(m, n, state.nodes.filter((o) => o.mat === matID).length, view.model.objects[n.id].geometry))
    html += block(
      'Material',
      '<div class="swatches">' +
        swatches +
        '</div>' +
        line('Surface', '<select id="material">' + opt(Object.keys(state.materials), matID) + '</select>') +
        line(
          'Base color',
          '<input type="color" value="' +
            m.color +
            '" id="color"><input id="hex" value="' +
            m.color.toUpperCase() +
            '" maxlength="7">',
        ) +
        slider('roughness', 'Roughness', m.roughness ?? (m.surface ? 1 : 0.42)) +
        slider('metalness', 'Metallic', m.metalness ?? (m.surface ? 1 : 0.06)) +
        btn('material', 'SlidersHorizontal', 'Material settings', false, 'Advanced material', 'border'),
      btn('newmat', 'Plus', 'Create material'),
    )
  }
  let a = view.measure
  html += block(
    'Scene data',
    '<div class="meshInfo">' +
      [
        ['Meshes', a.meshes],
        ['Bones', a.bones],
        ['Triangles', a.triangles],
        ['Clips', a.clips.length],
      ]
        .map(([k, v]) => '<div><small>' + k + '</small><b>' + num(v) + '</b></div>')
        .join('') +
      '</div>',
  )
  put('#ins', html)
  $('#ins').scrollTop = y
}
function playbar() {
  put(
    '#playbar',
    btn('clips', 'Film', 'Clips', false, '<span>' + esc(c().name) + '</span>' + icon('ChevronDown'), 'clip') +
      btn('newclip', 'Plus', 'Create animation clip') +
      sep +
      btn('key', 'DiamondPlus', 'Set keyframe (K)', false, '', 'optional') +
      btn('auto', 'CircleDot', 'Auto-key', auto, '', 'optional') +
      '<div id="transport">' +
      btn('first', 'SkipBack', 'Start') +
      btn('prev', 'ChevronFirst', 'Previous keyframe') +
      btn('play', playing ? 'Pause' : 'Play', 'Play / pause (Space)', false, '', 'play') +
      btn('next', 'ChevronLast', 'Next keyframe') +
      btn('last', 'SkipForward', 'End') +
      '</div>' +
      grow +
      btn('loop', 'Repeat2', 'Loop playback', loop, '', 'optional') +
      '<input id="frame" type="number" value="' +
      Math.round(frame) +
      '"><span class="optional small"> / ' +
      c().end +
      '</span>' +
      btn('clipedit', 'Settings2', 'Clip settings', false, '', 'optional') +
      '<select id="fps">' +
      opt(
        [...new Set([12, 24, 25, 30, 48, 60, c().fps])].sort((a, b) => a - b).map((x) => x + ' fps'),
        c().fps + ' fps',
      ) +
      '</select>',
  )
}
function tracks() {
  const scroll = $('#tracks').scrollTop,
    end = c().end,
    step = Math.max(1, Math.ceil(end / 12))
  let ticks = ''
  for (let f = 0; f <= end; f += step)
    ticks += '<span class="tick" style="left:' + (100 * f) / end + '%">' + f + '</span>'
  function lane(id, name, content, head = false) {
    return (
      '<div class="tr ' +
      (head ? 'head' : id === selected ? 'active' : '') +
      '"><div class="name" data-track="' +
      id +
      '">' +
      icon(head ? 'ListTree' : icons[find(id)?.kind]) +
      '<span class="ell">' +
      esc(name) +
      '</span>' +
      grow +
      (head ? '' : btn('trackkey:' + id, 'Diamond', 'Key this track')) +
      '</div><div class="lane ' +
      (end >= 100 ? 'dense' : '') +
      '" style="--gap:' +
      (100 * step) / end +
      '%" data-lane="' +
      id +
      '">' +
      content +
      '<div class="cursor" style="left:' +
      (100 * frame) / end +
      '%">' +
      (head ? '<span>' + Math.round(frame) + '</span>' : '') +
      '</div></div></div>'
    )
  }
  let html = lane('', 'Timeline', ticks, true)
  const ids = Object.keys(c().keys).filter((id) => c().keys[id].length)
  if (selected && !ids.includes(selected) && mode === 'Animate') ids.unshift(selected)
  for (let id of ids)
    html += lane(
      id,
      find(id).label || id,
      c()
        .keys[id]?.map(
          (k) =>
            '<span class="diamond ' +
            (selectedKey === id + ':' + k.f || Math.round(frame) === k.f ? 'sel' : '') +
            '" title="Frame ' +
            k.f +
            '" data-f="' +
            k.f +
            '" style="left:' +
            (100 * k.f) / end +
            '%"></span>',
        )
        .join('') || '',
    )
  put('#tracks', html)
  $('#tracks').scrollTop = scroll
}
function paint() {
  top()
  tree()
  inspect()
  playbar()
  tracks()
  overlay()
}
function overlay() {
  let cam = view.camera
  cam.updateMatrixWorld()
  const m = cam.matrixWorldInverse
  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
    .map((a, i) => ({
      v: E.V(a).transformDirection(m),
      k: 'XYZ'[i],
      col: ['#f47d77', '#85d89d', '#76abff'][i],
    }))
    .sort((a, b) => a.v.z - b.v.z)
  put(
    '#axes',
    axes
      .map(({ v, k, col }) => {
        let x = v.x * 30,
          y = -v.y * 30
        return (
          '<g data-do="axis:' +
          k +
          '"><path stroke="' +
          col +
          '" stroke-width="1.8" d="M45 45 l' +
          x +
          ' ' +
          y +
          '"/><circle cx="' +
          (45 - x) +
          '" cy="' +
          (45 - y) +
          '" r="4" fill="#34353a" stroke="' +
          col +
          '"/><circle cx="' +
          (45 + x) +
          '" cy="' +
          (45 + y) +
          '" r="9" fill="' +
          col +
          '"/><text x="' +
          (45 + x) +
          '" y="' +
          (48.5 + y) +
          '" fill="#14161d" text-anchor="middle" font-size="10" font-weight="700">' +
          k +
          '</text></g>'
        )
      })
      .join(''),
  )
  let html = '',
    dots = ''
  if (bones) {
    const point = (o) => {
      let v = o.getWorldPosition(new T.Vector3()).project(cam)
      return [((v.x + 1) * view.canvas.clientWidth) / 2, ((1 - v.y) * view.canvas.clientHeight) / 2]
    }
    for (let n of state.nodes)
      if (n.kind === 'bone') {
        const o = view.model.objects[n.id],
          [x, y] = point(o),
          color = n.id === selected ? '#8aaeff' : '#90e4ff'
        if (o.parent.isBone) {
          let [a, b] = point(o.parent),
            dx = x - a,
            dy = y - b,
            h = 5 / (Math.hypot(dx, dy) || 1),
            u = a + 0.26 * dx,
            v = b + 0.26 * dy
          html +=
            '<path d="M' +
            a +
            ' ' +
            b +
            ' L' +
            (u - h * dy) +
            ' ' +
            (v + h * dx) +
            ' L' +
            x +
            ' ' +
            y +
            ' L' +
            (u + h * dy) +
            ' ' +
            (v - h * dx) +
            'Z" fill="' +
            color +
            '66" stroke="' +
            color +
            '" stroke-width="1.4"/>'
        }
        dots +=
          '<circle data-do="joint:' +
          n.id +
          '" cx="' +
          x +
          '" cy="' +
          y +
          '" r="5.5" fill="#101721" stroke-width="2.3" stroke="' +
          color +
          '"><title>' +
          n.id +
          '</title></circle>'
      }
  }
  put('#bones', html + dots)
  put(
    '#vstats',
    icon(icons[sel()?.kind] || 'Box') +
      esc(sel()?.label || selected || 'Scene') +
      ' &nbsp; / &nbsp; ' +
      (mode === 'Rig' ? 'Bind pose' : esc(c().name)),
  )
}
const dialog = $('#dialog'),
  pop = $('#pop')
let confirmAction = null,
  cancelRender = false,
  agentBuffer = ''
const short = (x) => JSON.stringify(x, null, 2)
function modal(title, body, action, done = 'Apply', wide = false) {
  stop()
  pop.hidden = true
  dialog.style.width = wide ? 'min(780px,93vw)' : ''
  dialog.innerHTML =
    '<div class="paneltitle">' +
    esc(title) +
    grow +
    btn('close', 'X', 'Close') +
    '</div><div class="modal">' +
    body +
    '<div class="err" id="modalerr"></div>' +
    (action
      ? '<div class="line">' +
        grow +
        btn('close', '', 'Cancel', false, 'Cancel', 'border') +
        btn('confirm', '', done, false, done, 'primary') +
        '</div>'
      : '') +
    '</div>'
  confirmAction = action
  if (!dialog.open) dialog.showModal()
}
function ask(title, value, fn) {
  modal(title, '<input id="answer" value="' + esc(value) + '">', () => {
    let t = $('#answer').value.trim()
    if (!t) throw Error('Enter a name')
    return fn(t)
  })
  $('#answer').select()
}
function menu(el, items) {
  pop.innerHTML = items
    .map((x) =>
      !x
        ? '<hr>'
        : typeof x === 'string'
          ? '<small>' + esc(x) + '</small>'
          : btn(x[0], x[2] || '', x[1], x[3], esc(x[1])),
    )
    .join('')
  pop.hidden = false
  let r = el.getBoundingClientRect()
  pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 9, r.left)) + 'px'
  pop.style.top = Math.max(8, Math.min(innerHeight - pop.offsetHeight - 9, r.bottom + 5)) + 'px'
}
const def = {
  panel: {
    type: 'panel',
    size: [1.6, 0.88, 0.064],
    radius: 0.1,
    bevel: 0.012,
    bend: 38,
    steps: 32,
    detail: 4,
    slots: [
      [-0.34, 0, 0.12, 0.52],
      [0, 0, 0.12, 0.52],
      [0.34, 0, 0.12, 0.52],
    ],
  },
  shell: {
    type: 'shell',
    stations: [
      [-1, 0.18, 0, 0.19],
      [-0.6, 0.51, 0.05, 0.42],
      [0.31, 0.61, 0, 0.53],
      [1, 0.4, 0, 0.32],
    ],
    segments: 56,
    steps: 5,
    exponent: 0.78,
  },
  text: { type: 'text', text: 'OPENWELD', fontSize: 0.32, depth: 0.04 },
  sculpt: {
    type: 'sculpt',
    resolution: 52,
    strokes: [
      { p: [0, -0.14, 0], radii: [0.54, 0.46, 0.42] },
      { p: [0, 0.3, 0], radius: 0.38 },
      { p: [0.27, 0.53, 0], end: [0.37, 0.72, 0], radius: 0.19, tip: 0.085, symmetric: true },
    ],
  },
  box: { type: 'box' },
  round: { type: 'round', radius: 0.14 },
  sphere: { type: 'sphere', radius: 0.5 },
  cylinder: { type: 'cylinder', height: 1, radius: 0.42 },
  torus: { type: 'torus', radius: 0.47, tube: 0.13 },
  capsule: { type: 'capsule', radius: 0.33, height: 0.69 },
  cone: { type: 'cone', radius: 0.46, height: 1 },
  plane: { type: 'plane' },
  ico: { type: 'ico', detail: 1 },
  loft: {
    type: 'loft',
    rings: [
      [-0.6, 0.3],
      [-0.35, 0.55],
      [0, 0.4],
      [0.45, 0.17],
      [0.6, 0.24],
    ],
  },
  tube: {
    type: 'tube',
    points: [
      [-0.5, 0, 0],
      [-0.2, 0.46, 0.1],
      [0.25, -0.27, 0],
      [0.6, 0.15, 0],
    ],
    radius: 0.09,
  },
  lathe: {
    type: 'lathe',
    points: [
      [0, 0],
      [0.5, 0.1],
      [0.36, 0.45],
      [0.42, 0.63],
      [0.39, 0.63],
      [0.33, 0.45],
      [0.47, 0.12],
      [0, 0.05],
    ],
  },
  extrude: {
    type: 'extrude',
    height: 0.2,
    points: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0, 0.5],
    ],
    bevel: 0.04,
  },
  boolean: {
    type: 'boolean',
    mode: 'subtract',
    a: { type: 'round' },
    b: { type: 'cylinder', height: 2, radius: 0.3 },
  },
}
const uid = (x, i = 1) => (find(x + '_' + i) ? uid(x, i + 1) : x + '_' + i)
function add(kind) {
  const id = uid(kind[0].toUpperCase() + kind.slice(1))
  const node = { kind: def[kind] ? 'mesh' : kind, id, p: [0, 0.5, 0] }
  if (def[kind]) Object.assign(node, { geo: def[kind], mat: matID })
  if (kind === 'bone' || kind === 'group') {
    node.parent = selected
    node.p = kind === 'group' ? [0, 0, 0] : [0, 0.36, 0]
  }
  if (kind === 'camera') Object.assign(node, E.readTransform(view.camera), { fov: view.camera.fov })
  if (kind === 'light') Object.assign(node, { p: [1, 2, 2], power: 10 })
  apply([{ op: 'add', node }], 'Added ' + id)
  if (kind === 'bone') setMode('Rig')
  tool = 'translate'
  select(id, true)
  top()
}
function setMode(x) {
  stop()
  mode = x
  bones = x === 'Rig'
  tool = bones ? 'rotate' : 'select'
  auto = x === 'Animate'
  if (bones && sel()?.kind !== 'bone') selected = state.nodes.find((n) => n.kind === 'bone')?.id || selected
  seek(frame, false)
  view.select(selected, tool)
  paint()
}
function setClip(i) {
  stop()
  if (mode === 'Rig') setMode('Animate')
  const leaving = c()?.assembly
  clip = i
  seek(c().assembly ? Math.round(c().end * 0.5) : 0, false)
  if (c().assembly) view.fit(null, [-1, 0.24, 0.5])
  else if (leaving) view.fit(null)
  paint()
}
const putKey = (id = selected, k) => {
  if (!id) throw Error('Select an object')
  const f = Math.round(frame),
    t = E.sample(find(id), mode === 'Rig' ? null : c(), f)
  apply(
    [{ op: 'key', id, key: { f, ...(k ? { [k]: t[k] } : t) }, clip: c().name }],
    'Key · ' + id + ' @ ' + f,
  )
  selectedKey = id + ':' + f
  toast('Keyframe set at ' + f)
}
function deleteKey() {
  if (!selectedKey) return
  const [id, f] = selectedKey.split(':')
  apply([{ op: 'unkey', id, clip: c().name, f: +f }], 'Removed key')
  selectedKey = null
}
function moveKey(f) {
  const { id, from } = dragKey
  let doc = E.clone(state),
    arr = doc.clips[clip].keys[id]
  let k = arr.find((v) => v.f === from)
  if (f !== from) {
    if (arr.some((k) => k.f === f)) throw Error('That frame already has a key')
    k.f = f
    commit(doc, 'Move keyframe')
  }
  selectedKey = id + ':' + f
  seek(f)
  tracks()
}
function material(id) {
  matID = id
  if (sel()?.kind === 'mesh' && sel().mat !== id)
    apply([{ op: 'set', id: selected, props: { mat: id } }], 'Assign ' + id)
  inspect()
}
function matEdit(props) {
  apply([{ op: 'material', id: matID, props }], 'Material · ' + matID)
}
function nodeEdit(props) {
  apply([{ op: 'set', id: selected, props }], 'Edit · ' + selected)
}
function jsonEdit(title, value, fn) {
  modal(title, '<textarea id="json" rows="16" spellcheck="false">' + esc(short(value)) + '</textarea>', () =>
    fn(JSON.parse($('#json').value)),
  )
}
function saveFile(name, body, type = 'application/octet-stream') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
async function exportFile(fmt) {
  stop()
  await Promise.all(view.pending)
  if(['step','iges','dxf','part'].includes(fmt)){
    const part = ['part', 'dxf'].includes(fmt) ? selected : undefined
    const ext=fmt==='part'?'step':fmt
    toast('Preparing CAD drawing…')
    const bytes=await cadJob(ext,state,{part})
    saveFile((part||state.name)+'.'+ext,bytes)
    toast('Exported '+ext.toUpperCase())
    return
  }
  if (fmt === 'json') {
    saveFile(state.name + '.openweld.json', JSON.stringify(state), 'application/json')
    if (!connected) {
      changed = false
      status('Project downloaded')
    }
  } else {
    toast('Preparing ' + fmt.toUpperCase() + '…')
    const old = view.mode
    view.shade('material')
    try {
      saveFile(state.name + '.' + fmt, await E.exportAsset(view.model, fmt))
    } finally {
      view.shade(old)
    }
  }
  toast('Exported ' + state.name)
}
async function loadAsset(file) {
  const cad=/\.(step|stp|iges|igs)$/i.test(file.name)
  if(cad)toast('Reading CAD assembly…')
  const source=state
  const data=cad?await cadJob('import',E.blank(),{name:file.name,bytes:new Uint8Array(await file.arrayBuffer())}):await readAsset(file)
  if(cad&&source!==state)throw Error('Scene changed while loading. Reopen the file.')
  E.validate(data)
  commit(data, 'Open ' + data.name, true)
  setMode('Model')
}
const field = (id, value, attr = '') => '<input id="' + id + '" value="' + esc(value) + '" ' + attr + '>'
const dropdown = (id, a, k) => '<select id="' + id + '">' + opt(a, k) + '</select>'
function openAssembly(source) {
  assemblyPanel({
    s: state,
    source: source ?? c(),
    model: view.model,
    modal,
    field,
    dropdown,
    line,
    esc,
    selected,
    install: (doc, name) => {
      commit(doc, 'Created ' + name)
      setMode('Animate')
      setClip(doc.clips.findIndex((t) => t.name === name))
    },
  })
}
function coatPanel() {
  const node = sel()
  const opts = { ...furDefaults, ...node.fur }
  const numeric = (k, title) => line(title,field('fur_'+k,opts[k],'type="number" step="any"'))
  modal('Surface fur',
    line('Enabled','<input id="fur_active" type="checkbox" checked>') +
    numeric('count','Strands') + numeric('length','Length') + numeric('radius','Root radius') +
    numeric('lift','Lift') + numeric('scatter','Variation') + numeric('seed','Seed') +
    (node.geo.comb ? '<p>Using the imported comb directions and length mask.</p>' :
      line('Direction XYZ',field('fur_axis',opts.direction.join(', ')))) +
    '<p>Length and radius use local mesh units. Lift and variation range from 0 to 1. The viewport previews a subset. Render with Photo for the full coat.</p>',
    () => {
      if (!$('#fur_active').checked) return nodeEdit({fur:null})
      for (const key of ['count','length','radius','lift','scatter','seed']) opts[key] = +$('#fur_'+key).value
      if (!node.geo.comb) opts.direction = $('#fur_axis').value.trim().split(/[,\s]+/).map(Number)
      nodeEdit({fur:opts})
    })
}
function studioPanel() {
  modal(
    'Studio lighting',
    line('Environment', dropdown('env', Object.keys(presets), view.themeName)) +
      line('Exposure', field('exposure', view.renderer.toneMappingExposure, 'type="number" step=".05"')) +
      line(
        'Studio lights',
        '<input type="checkbox" id="lights" ' + (state.studio?.lights === false ? '' : 'checked') + '>',
      ) +
      '<p>Turn off the studio lights to isolate your own lighting. The environment still supplies reflections.</p>',
    () => {
      let exposure = +$('#exposure').value
      if (!(exposure >= 0.01 && exposure <= 10)) throw Error('Exposure must be 0.01–10')
      apply(
        [{ op: 'scene', studio: { ...state.studio, theme: $('#env').value, exposure, lights: $('#lights').checked } }],
        'Studio lighting',
      )
    },
  )
}
function spritePanel() {
  modal(
    'Sprite sheet',
    line(
      'Cell width × height',
      field('cellW', 96, 'type="number" min="8" max="2048"') +
        ' × ' +
        field('cellH', 96, 'type="number" min="8" max="2048"'),
    ) +
      line(
        'Directions × frames',
        field('spriteRows', 8, 'type="number" min="1" max="32"') +
          ' × ' +
          field('spriteCols', 8, 'type="number" min="1" max="128"'),
      ) +
      line(
        'Yaw / elevation °',
        field('yawStart', 0, 'type="number"') + field('spriteAngle', 0, 'type="number" min="-90" max="90"'),
      ) +
      line('Projection', dropdown('spriteProjection', ['Orthographic', 'Perspective'])) +
      line('Shading', dropdown('spriteShade', ['Banded', 'Flat', 'Studio'])) +
      line('Light bands', field('spriteBands', 4, 'type="number" min="2" max="12"')) +
      line('Pixel edges', '<input type="checkbox" checked id="pixelEdge">') +
      line('Outline', '<input type="checkbox" id="spriteLine">') +
      line('Palette', field('spritePalette', '', 'placeholder="#091421 #528cb1 #a2fffe"')) +
      '<p>Each row turns the model. Columns sample one loop of ' +
      esc(c().name) +
      '. Leave the palette blank for full color.</p>',
    async () => {
      const options = {
        clip: c().name,
        width: +$('#cellW').value,
        height: +$('#cellH').value,
        directions: +$('#spriteRows').value,
        count: +$('#spriteCols').value,
        startAngle: +$('#yawStart').value,
        elevation: +$('#spriteAngle').value,
        projection: $('#spriteProjection').value.toLowerCase(),
        shading: $('#spriteShade').value.toLowerCase(),
        bands: +$('#spriteBands').value,
        pixel: $('#pixelEdge').checked,
        outline: $('#spriteLine').checked,
        palette: $('#spritePalette')
          .value.split(/[,\s]+/)
          .filter(Boolean),
      }
      const prev = view.mode,
        original = frame
      modal(
        'Rendering sprites',
        '<p id="spriteProgress">Measuring clip…</p><div id="spriteGrid"></div>',
        null,
        '',
        true,
      )
      cancelRender = false
      view.shade('material')
      try {
        const sheet = await spriteSheet(
          view,
          options,
          (canvas, i, n) => {
            if (cancelRender) return
            $('#spriteGrid').replaceChildren(canvas)
            $('#spriteProgress').textContent = 'Frame ' + i + ' of ' + n
          },
          () => cancelRender,
        )
        if (cancelRender) return false
        const { meta, canvas } = sheet
        const warning = meta.cells.some((cell) => !cell.visible || cell.edges)
          ? 'Check the edges and empty frames before using this sheet.'
          : 'Transparent background · fixed lighting'
        modal(
          'Sprite sheet',
          '<div id="spriteGrid"></div><p>' +
            meta.columns +
            ' frames × ' +
            meta.rows +
            ' directions · ' +
            meta.sheetWidth +
            ' × ' +
            meta.sheetHeight +
            ' px</p><p>' +
            warning +
            '</p><div class="line">' +
            btn('sprites', 'ChevronLeft', 'Adjust', false, 'Adjust', 'border') +
            grow +
            '<button id="spritePNG" class="border">Save PNG</button></div>',
          async () =>
            saveFile(state.name + '-sprites.zip', await spriteBytes(sheet, true), 'application/zip'),
          'Save PNG + JSON',
          true,
        )
        $('#spriteGrid').replaceChildren(canvas)
        $('#spritePNG').onclick = async () =>
          saveFile(state.name + '-sprites.png', await spriteBytes(sheet, false), 'image/png')
      } finally {
        view.shade(prev)
        seek(original)
      }
      return false
    },
    'Preview sheet',
  )
}
function renderPanel(sequence = false) {
  let cams = ['Viewport', ...state.nodes.filter((n) => n.kind === 'camera').map((n) => n.id)]
  modal(
    sequence ? 'Render PNG sequence' : 'Render image',
    line(
      'Renderer',
      dropdown('quality', [
        'Studio raster',
        'Path trace · 8 samples',
        'Path trace · 32 samples',
        'Path trace · 128 samples',
        'Photo · 12 samples',
        'Photo · 48 samples',
      ]),
    ) +
      line('Lens', dropdown('aperture', ['All in focus', 'f/16','f/8','f/4','f/2'])) +
      line('Focus distance',field('focusDist',0,'type="number" min="0" step="any" title="Metres, or 0 for the view target"')) +
      line('Photo shadows', dropdown('softness',['Soft','Diffuse','Hard'])) +
      line('GPU pacing', dropdown('pacing', ['Balanced', 'Full speed'])) +
      line(
        'Output',
        dropdown('size', [
          '1280 × 960',
          '1920 × 1080',
          '1080 × 1080',
          '1080 × 1920',
          '2560 × 1440',
          '3840 × 2160',
          '640 × 480',
          ...(sequence ? [] : ['7680 × 4320', '8192 × 8192']),
        ]),
      ) +
      line('Camera', dropdown('cam', cams)) +
      line('Projection', dropdown('projection', ['Perspective', 'Orthographic'])) +
      line('Shading', dropdown('renderShade', ['Studio', 'Flat', 'Banded'])) +
      line('Transparent', '<input type="checkbox" id="alpha">') +
      (sequence
        ? line(
            'Frames',
            field('start', 0, 'type="number"') + ' – ' + field('end', c().end - 1, 'type="number"'),
          ) + '<p>Frames are saved as a ZIP of PNGs. Large sequences need additional memory.</p>'
        : '<p>Photo samples the lens and soft shadows. Lens settings also apply to perspective path tracing. Focus uses metres, or 0 for the view target. Raster uses a sharp lens.</p>'),
    async () => {
      const balanced = $('#pacing').selectedIndex === 0,
        [width, height] = $('#size').value.split(' × ').map(Number),
        samples = [0, 8, 32, 128, 0, 0][$('#quality').selectedIndex],
        photo = [0,0,0,0,12,48][$('#quality').selectedIndex],
        fStop = [0,16,8,4,2][$('#aperture').selectedIndex],
        focusDistance = +$('#focusDist').value,
        softness = [.26,.53,0][$('#softness').selectedIndex],
        camera = $('#cam').selectedIndex ? $('#cam').value : null,
        projection = $('#projection').value.toLowerCase(),
        shading = $('#renderShade').value.toLowerCase(),
        transparent = $('#alpha').checked
      if ((samples || photo) && shading !== 'studio') throw Error('Choose Studio raster for banded or flat rendering')
      if ((samples || photo) && width > 4096) throw Error('Use Studio raster for a tiled 8K still.')
      if (sequence && mode === 'Rig') setMode('Animate')
      const a = sequence ? +$('#start').value : frame,
        b = sequence ? +$('#end').value : frame,
        old = view.mode,
        f0 = frame
      if (sequence && (!(a <= b && a >= 0 && b <= c().end) || b - a > 499 || ![a, b].every(Number.isInteger)))
        throw Error('Select up to 500 frames in the current clip')
      modal(
        'Rendering',
        '<div id="renderinfo" class="copy">Building geometry…</div><div id="preview"></div>' +
          btn('close', 'X', 'Cancel', false, 'Cancel render', 'border'),
        null,
        '',
        true,
      )
      cancelRender = false
      let out,
        files = {}
      view.shade('material')
      try {
        for (let f = a; f <= b; f++) {
          if (cancelRender) break
          if (sequence) seek(f)
          $('#renderinfo').textContent = 'Frame ' + fmt(f) + ' · ' + width + ' × ' + height
          out = await view.render({
            width,
            height,
            samples, photo, fStop, focusDistance, softness,
            camera,
            projection,
            shading,
            transparent,
            balanced,
            progress: (canvas, num, total) => {
              if (cancelRender) return
              $('#preview').replaceChildren(canvas)
              $('#renderinfo').textContent =
                'Frame ' +
                fmt(f) +
                (total ? ' · Tile ' + num + ' / ' + total : ' · Sample ' + Math.floor(num) + ' / ' + (samples || photo))
            },
            stop: () => cancelRender,
          })
          if (sequence) {
            files['frame_' + String(f).padStart(5, '0') + '.png'] = new Uint8Array(
              await (await fetch(out)).arrayBuffer(),
            )
            await new Promise((r) => setTimeout(r, 15))
          }
        }
      } finally {
        view.shade(old)
        seek(f0)
      }
      if (cancelRender) return false
      if (sequence) {
        saveFile(state.name + '-' + c().name + '.zip', zipSync(files, { level: 0 }))
        return
      }
      modal(
        'Render complete',
        '<img id="rendered" src="' +
          out +
          '"><p>' +
          width +
          ' × ' +
          height +
          ' · ' +
          (photo ? 'Photo · ' + photo + ' samples' : samples ? samples + ' samples' : 'Studio raster') +
          '</p>',
        () => {
          let a = document.createElement('a')
          a.href = out
          a.download = state.name + '.png'
          a.click()
        },
        'Save PNG',
        true,
      )
      return false
    },
    sequence ? 'Render sequence' : 'Render',
  )
}
const exampleActions = () => [
  [
    { op: 'material', id: 'Cobalt', props: { color: '#2754da', roughness: 0.24, metalness: 0.52 } },
    {
      op: 'add',
      node: {
        id: uid('Core'),
        kind: 'mesh',
        geo: { type: 'torus', radius: 0.81, tube: 0.075 },
        mat: 'Cobalt',
        p: [0, 1.68, 0],
        r: [78, 0, 0],
      },
    },
  ],
  ...(selected
    ? [
        [
          {
            op: 'key',
            id: selected,
            clip: c().name,
            keys: [
              { f: 0, r: [0, 0, 0] },
              { f: c().end, r: [0, 360, 0] },
            ],
          },
        ],
      ]
    : []),
]
function agentPanel() {
  put('#insHead', icon('Terminal') + 'Agent console' + grow + btn('agent', 'X', 'Show Inspector'))
  let example = agentBuffer || short(exampleActions()[0])
  put(
    '#ins',
    '<div class="agentbox"><div class="line"><span class="dot"></span>' +
      (connected ? 'Connected to local file' : 'Offline editor') +
      '</div><p class="copy">Apply a JSON operation batch to this scene. All operations commit together as one undo step.</p><div class="line">' +
      btn('sample:0', 'Box', 'Insert modeling example', false, 'Model', 'border') +
      (selected
        ? btn('sample:1', 'Clapperboard', 'Insert animation example', false, 'Animate', 'border')
        : '') +
      '</div><textarea id="batch" spellcheck="false" rows="16">' +
      esc(example) +
      '</textarea><div id="agenterr" class="err"></div>' +
      btn('run', 'Play', 'Apply batch', false, 'Apply batch', 'primary') +
      btn('snapshot', 'Clipboard', 'Copy selected node', false, 'Copy node JSON', 'border') +
      btn(
        'pair',
        'Terminal',
        'OpenWeld Connect',
        false,
        link.remote() || link.sharing() ? 'Stop sharing' : 'Pair with GitHub Pages',
        'border',
      ) +
      btn('connect', 'Terminal', 'Agent integration', false, 'Connect an agent', 'border') +
      '<p class="copy">Recent changes</p>' +
      activity
        .slice(0, 10)
        .map((x) => '<small>' + esc(x) + '</small>')
        .join('') +
      '</div>',
  )
}
const help =
  '<p>Agents can use the bundled command line or connect an MCP client over standard input and output. No cloud account is required.</p><pre>node agent.mjs init scene.json orbit\nnode agent.mjs serve scene.json\nnode agent.mjs mcp scene.json</pre><p>Run the server and MCP in separate processes on the same file. Open the server URL to see updates. In the standalone HTML, use Apply batch or open an exported scene file. See the included guide for the full operation schema.</p>'
async function act(action, el) {
  const [a, b] = action.split(':')
  switch (a) {
    case 'lab':
      labPanel({ doc: state, modal, esc, dialog, saveFile, selected, commit, apply, warn })
      break
    case 'playable':
      saveFile('OpenWeld-game.html', gameFile(state), 'text/html')
      break
    case 'pair':
      if (link.sharing() || link.remote()) {
        if (writing || changed) throw Error('Save outstanding changes before disconnecting.')
        if (link.remote()) connected = false
        link.disconnect()
        status('Sharing stopped')
        break
      }
      if (!connected) {
        modal(
          'Connect to an agent',
          '<p>Launch the downloaded OpenWeld app. In its local editor, open the project menu and choose <strong>Pair with GitHub Pages</strong>. Approve the connection there. A new hosted tab opens with the local project.</p><p>Keep the local editor open while your agent works. Save edits in this tab before leaving it.</p>',
        )
        break
      }
      modal(
        'Pair with GitHub Pages',
        '<p>Allow the OpenWeld editor at <strong>nyfeblade.github.io</strong> to read and edit this project in a new tab? Both tabs and your local agent will share this file. Save any pending changes first.</p><p>To end access, choose Stop sharing or close the local tab.</p>',
        () => {
          if (changed || conflict || writing) throw Error('Resolve pending edits before pairing.')
          link.share(() => status('Sharing stopped'))
          status('Sharing with Pages')
        },
        'Pair and open',
      )
      break
    case 'groom': {
      const layers = state.nodes.filter((n) => n.geo?.type === 'groom')
      const defaultLayer = layers.includes(sel()) ? selected : layers[0].id
      const num = (id, step = 1) => field(id, 0, 'type="number" min="0" step="' + step + '"')
      modal(
        'Groom strands',
        line(
          'Hair layer',
          dropdown(
            'hairLayer',
            layers.map((n) => n.id),
            defaultLayer,
          ),
        ) +
          line('Fibres per strip', num('hairCount')) +
          line('Radius in µm', num('hairWidth', 0.1)) +
          line('Clumping', num('hairClump', 0.01)) +
          line('Frizz in mm', num('hairFrizz', 0.01)) +
          line('Spread in mm', num('hairSpread', 0.01)) +
          line('Sections', num('hairSteps')) +
          '<p id="hairStats"></p><small>Rebuilds the selected layer from its original guides. Clumping ranges from 0 to 1.</small>',
        () => {
          const props = {
            density: +$('#hairCount').value,
            radius: +$('#hairWidth').value / 1e6,
            clump: +$('#hairClump').value,
            frizz: +$('#hairFrizz').value / 1000,
            spread: +$('#hairSpread').value / 1000,
            sections: +$('#hairSteps').value,
          }
          apply([{ op: 'groom', id: $('#hairLayer').value, props }], 'Groom strands')
        },
        'Rebuild layer',
      )
      const stats = () => {
        const d = find($('#hairLayer').value).geo
        const count = (d.guides.length - 1) * Number($('#hairCount').value)
        $('#hairStats').textContent =
          count.toLocaleString() +
          ' strands · ' +
          (count * 6 * Number($('#hairSteps').value)).toLocaleString() +
          ' triangles'
      }
      $('#hairLayer').onchange = () => {
        const d = find($('#hairLayer').value).geo
        for (const [k, v] of Object.entries({
          hairCount: d.density ?? 12,
          hairSteps: d.sections ?? 16,
          hairWidth: (d.radius ?? 0.000045) * 1e6,
          hairFrizz: (d.frizz ?? 0.00068) * 1000,
          hairSpread: (d.spread ?? 0.0012) * 1000,
          hairClump: d.clump ?? 0.43,
        }))
          $('#' + k).value = +v.toFixed(5)
        stats()
      }
      $('#hairCount').oninput = $('#hairSteps').oninput = stats
      $('#hairLayer').onchange()
      break
    }
    case 'animateSmile': {
      const start = Math.min(Math.round(frame), Math.max(0, c().end - 8))
      const num = (k, v, a, b, step) =>
        field('smile_' + k, v, 'type="number" min="' + a + '" max="' + b + '" step="' + step + '"')
      modal(
        'Animate a smile',
        line('First frame', num('from', start, 0, c().end, 1)) +
          line('Last frame', num('to', Math.min(start + 91, c().end), 0, c().end, 1)) +
          line('Intensity', num('intensity', 0.84, 0, 1, 0.01)) +
          line('Exhale', num('laugh', 0.54, 0, 1, 0.01)) +
          line('Right lead', num('lead', 0.023, -0.1, 0.1, 0.001)) +
          '<small>Lead is a fraction of the gesture. Negative values start on Nova’s left. This layers the smile onto existing keys. Run Simulate tissue afterwards to refresh the muscles and skin.</small>',
        () => {
          const values = Object.fromEntries(
            ['from', 'to', 'intensity', 'lead', 'laugh'].map((k) => [k, +$('#smile_' + k).value]),
          )
          apply([{ op: 'smile', clip: c().name, ...values }], 'Animate smile')
        },
        'Key smile',
      )
      break
    }
    case 'circulation': {
      const { settings, stats } = state.performance.skin
      const fields = [
        ['circulation', 'Local color'],
        ['rate', 'Pulse per minute', 35, 160],
        ['pulse', 'Pulse amount'],
        ['recovery', 'Recovery in seconds', 0.1, 4],
        ['texture', 'Pore relief'],
        ['oil', 'Surface oil'],
        ['scatter', 'Light scatter'],
      ]
      const html = fields
        .map(([k, label, a = 0, b = 2]) =>
          line(
            label,
            field('skin_' + k, settings[k], 'type="number" step="0.01" min="' + a + '" max="' + b + '"'),
          ),
        )
        .join('')
      modal(
        'Skin response',
        html +
          '<p id="skinCount">' +
          stats.triangles.toLocaleString() +
          ' sampled triangles</p><small>Rebuilds the color response from the animated mesh. Set Local color and Pulse amount to zero to isolate surface detail. The film renderer also applies depth-aware scatter.</small>',
        () => {
          const settings = Object.fromEntries(fields.map(([k]) => [k, +$('#skin_' + k).value]))
          apply([{ op: 'dermis', clip: c().name, settings }], 'Adjust skin')
        },
        'Update skin',
      )
      break
    }
    case 'muscles': {
      const surfaces = state.nodes.filter((n) => n.muscles)
      if (!surfaces.length) throw Error('Choose a rig with a muscle volume')
      const start = state,
        clipName = c().name,
        frames = c().end + 1
      const num = (id, step, min, max) =>
        field('solve_' + id, 1, 'type="number" step="' + step + '" min="' + min + '" max="' + max + '"')
      const form =
        line(
          'Surface',
          dropdown(
            'muscleSurface',
            surfaces.map((n) => n.id),
            surfaces[0].id,
          ),
        ) +
        line('Contraction', num('strength', 0.01, 0, 2)) +
        line('Stiffness', num('stiffness', 0.01, 0.15, 5)) +
        line('Damping / s', num('damping', 1, 0, 300)) +
        line('Substeps', num('substeps', 1, 1, 12)) +
        line('Iterations', num('iterations', 1, 1, 12)) +
        '<p id="coupledRig"></p><p id="lastTissue"></p><small>Recompute the secondary deformation after changing expressions. Contraction 0 isolates the original rig. Undo restores the last bake.</small><p id="tissueStatus"></p>'
      modal(
        'Simulate tissue',
        form,
        async () => {
          const id = $('#muscleSurface').value,
            settings = {}
          const fields = all('#dialog input,#dialog select')
          for (const k of ['strength', 'stiffness', 'damping', 'iterations', 'substeps'])
            settings[k] = +$('#solve_' + k).value
          fields.forEach((x) => (x.disabled = true))
          const status = $('#tissueStatus')
          status.textContent = 'Solving ' + frames + ' frames… Close to cancel.'
          try {
            const sim = await simulateAsync(start, { op: 'muscles', id, clip: clipName, settings }, dialog)
            if (!sim || !dialog.open) return false
            if (state !== start) throw Error('The project changed. Run the simulation again.')
            const tracks = {},
              updates = new Map()
            for (const { id: meshId, modes, keys } of sim.links) {
              tracks[meshId] = keys
              const source = start.nodes.find((n) => n.id === meshId)
              const lookup = new Map(modes.map(({ name, values }) => [name, values]))
              const shapes = source.geo.shapes.map((s) => {
                const a = lookup.get(s.name)
                if (!a) return s
                const delta = Array.from({ length: a.length / 3 }, (_, k) => [
                  a[k * 3],
                  a[k * 3 + 1],
                  a[k * 3 + 2],
                ])
                return { ...s, delta }
              })
              updates.set(meshId, {
                ...source,
                ...(meshId === id ? { muscles: sim.muscles } : {}),
                geo: { ...source.geo, shapes },
              })
            }
            const nodes = start.nodes.map((n) => updates.get(n.id) || n)
            const clips = start.clips.map((x) =>
              x.name === clipName ? { ...x, keys: { ...x.keys, ...tracks } } : x,
            )
            const updated = { ...start, nodes, clips }
            commit(
              updated.performance?.skin
                ? E.applyOps(updated, [{ op: 'dermis', clip: clipName }], { reuseGeometry: true })
                : updated,
              'Simulate tissue',
            )
            toast('Baked ' + frames + ' frames · ' + id)
          } finally {
            fields.forEach((x) => (x.disabled = false))
            status.textContent = ''
          }
        },
        'Bake tissue',
      )
      const choose = $('#muscleSurface')
      choose.onchange = () => {
        const { settings, stats, surfaces: links, patches } = find(choose.value).muscles
        $('#coupledRig').textContent =
          (links?.length || 1) +
          ' linked surfaces · ' +
          patches.reduce((n, t) => n + t.bands.length, 0) +
          ' muscle bands'
        for (const k of ['strength', 'stiffness', 'damping', 'substeps', 'iterations'])
          $('#solve_' + k).value = settings[k]
        $('#lastTissue').textContent = stats?.length
          ? stats.reduce((n, s) => n + s.tetrahedra, 0).toLocaleString() +
            ' tetrahedra · peak ' +
            Math.max(...stats.map((s) => s.peakMM)).toFixed(2) +
            ' mm · ' +
            frames +
            ' frames'
          : 'No bake yet'
      }
      choose.onchange()
      break
    }
    case 'recruit': {
      const choices = {
        'Cheek to pad': ['Cheek', 'Pad'],
        'Smile to cheek': ['Smile', 'Cheek'],
        'Smile to dimple': ['Smile', 'Dimple'],
        'Lip press to jaw tension': ['Compress', 'Clench'],
        'Breath to nostril': ['Breath', 'Flare'],
        'Brow to inner brow': ['Brow', 'InnerBrow'],
        'Knit to lip corner': ['Knit', 'CornerDown'],
        'Cheek to lower lid': ['Cheek', 'Orbital'],
      }
      const num = (id, v) => field(id, v, 'type="number" min="0" step="1"')
      const start = Math.round(frame)
      modal(
        'Couple muscle timing',
        line('Link', dropdown('linkName', Object.keys(choices))) +
          line('Side', dropdown('linkSide', ['Both', 'Left', 'Right'])) +
          line('First frame', num('linkFrom', start)) +
          line('Last frame', num('linkTo', Math.min(start + 48, c().end))) +
          line('Delay in ms', num('linkDelay', 27)) +
          line('Rise in ms', num('linkRise', 78)) +
          line('Release in ms', num('linkFall', 136)) +
          line('Mix in %', num('linkMix', 75)) +
          '<small>Bakes the response onto existing animation keys. A lower mix preserves more of the original target motion.</small>',
        () => {
          const [source, target] = choices[$('#linkName').value]
          const sides = { Both: ['L', 'R'], Left: ['L'], Right: ['R'] }[$('#linkSide').value]
          const links = sides.map((k) => ({
            source: bindings.has(source) ? source : source + '_' + k,
            target: target + '_' + k,
            delay: +$('#linkDelay').value,
            rise: +$('#linkRise').value,
            fall: +$('#linkFall').value,
            mix: +$('#linkMix').value / 100,
          }))
          apply(
            [{ op: 'recruit', clip: c().name, links, from: +$('#linkFrom').value, to: +$('#linkTo').value }],
            'Muscle response',
          )
        },
        'Bake response',
      )
      break
    }
    case 'gesture': {
      const names = Object.keys(pulses).filter((k) =>
        Object.keys(pulses[k].values).every((x) => bindings.has(x)),
      )
      if (!names.length) throw Error('No gesture matches this rig')
      const number = (k, v) => field(k, v, 'type="number" min="0" step="1"')
      const get = (k) => document.getElementById(k)
      modal(
        'Key a gesture',
        line('Gesture', dropdown('gestureName', names, names[0])) +
          line('Start frame', number('gf', Math.round(frame))) +
          line('Attack', number('attack', 2)) +
          line('Hold', number('hold', 1)) +
          line('Release', number('release', 4)) +
          '<p id="gestureInfo"></p><small>Times are in frames. The gesture blends back into the original performance.</small>',
        () => {
          const name = get('gestureName').value
          apply(
            [
              {
                op: 'gesture',
                clip: c().name,
                f: +get('gf').value,
                ...pulses[name],
                attack: +get('attack').value,
                hold: +get('hold').value,
                release: +get('release').value,
              },
            ],
            name,
          )
        },
        'Key gesture',
      )
      const show = () => {
        const offset = Math.max(0, ...Object.values(pulses[get('gestureName').value].offsets || {}))
        get('gestureInfo').textContent =
          'Ends at frame ' +
          ['gf', 'attack', 'hold', 'release'].reduce((s, k) => s + Number(get(k).value), offset) +
          ' of ' +
          c().end
      }
      get('gestureName').onchange = () => {
        for (const k of ['attack', 'hold', 'release']) get(k).value = pulses[get('gestureName').value][k]
        show()
      }
      for (const k of ['gf', 'attack', 'hold', 'release']) get(k).oninput = show
      get('gestureName').onchange()
      break
    }
    case 'gaze': {
      const from = Math.round(frame),
        to = Math.min(from + 24, c().end)
      const input = (k, v) => field(k, v, 'type="number" min="0" step="1"')
      modal(
        'Set gaze target',
        line('World XYZ', field('gazeXYZ', view.camera.position.toArray().map(fmt).join(', '))) +
          line('First frame', input('gazeIn', from)) +
          line('Last frame', input('gazeOut', to)) +
          line('Fade frames', input('gazeFade', Math.min(3, Math.floor((to - from) / 2)))) +
          (bindings.has('Look_down')
            ? line('Follow with lids', '<input id="lidTracking" type="checkbox" checked>')
            : '') +
          '<small>The initial target is the current camera position. Both eyes track this point through the head movement.</small>',
        () => {
          const target = $('#gazeXYZ')
            .value.split(',')
            .map((v) => (v.trim() ? Number(v) : NaN))
          const range = { clip: c().name, from: +$('#gazeIn').value, to: +$('#gazeOut').value }
          const ops = [{ op: 'focus', ...range, target, fade: +$('#gazeFade').value }]
          if ($('#lidTracking')?.checked) ops.push({ op: 'lidFollow', ...range })
          apply(ops, 'Set gaze')
        },
        'Key gaze',
      )
      break
    }
    case 'close':
      dialog.close()
      break
    case 'confirm': {
      let fn = confirmAction
      el.disabled = true
      try {
        if ((await fn()) !== false && fn === confirmAction) dialog.close()
      } finally {
        el.disabled = false
      }
      break
    }
    case 'updates': {
      modal(
        'Software updates',
        connected && !link.remote()
          ? '<div id="upgrades" aria-live="polite">Reading the installed version…</div>'
          : '<p>Standalone mode runs the HTML file you opened. To receive automatic updates, open the app with Launch OpenWeld.command or start the local server.</p><p><a target="_blank" rel="noopener" href="https://github.com/nyfeblade/openweld">Get the latest OpenWeld app</a></p>',
        null,
      )
      if (!connected || link.remote()) break
      const area = $('#upgrades')
      async function settings(action) {
        try {
          for (const b of area.querySelectorAll('button')) b.disabled = true
          const response = await fetch(
            '/updates',
            action
              ? {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action }),
                }
              : {},
          )
          if (!response.ok) throw Error((await response.text()) || 'Update unavailable')
          const r = await response.json()
          if (!area.isConnected) return
          area.innerHTML =
            '<h3>OpenWeld ' +
            esc(r.running) +
            '</h3><p>' +
            esc(r.message || 'No recent checks') +
            '</p>' +
            (r.restart
              ? '<p>Restart the local server and reconnect any agents to use ' + esc(r.installed) + '.</p>'
              : '') +
            '<p>On launch the app checks signed releases from GitHub at most twice a day. Projects stay in place.</p>' +
            '<label><input type="checkbox" id="autoUpdate" ' +
            (r.auto ? 'checked ' : '') +
            (r.disabled ? 'disabled' : '') +
            '> Automatic updates' +
            (r.disabled ? ' · paused by environment' : '') +
            '</label>' +
            '<div class="line"><button class="primary" id="checkUpdate">Check and install</button>' +
            (r.canRollback ? '<button id="rollback" class="border">Restore previous</button>' : '') +
            '</div>'
          $('#autoUpdate').onchange = (e) => settings(e.target.checked ? 'on' : 'off')
          $('#checkUpdate').onclick = () => settings('check')
          if ($('#rollback')) $('#rollback').onclick = () => settings('rollback')
          $('#modalerr').textContent = ''
        } catch (e) {
          if (area.isConnected) warn(e)
        } finally {
          for (const b of area.querySelectorAll('button')) b.disabled = false
        }
      }
      await settings()
      break
    }
    case 'commands':
      commands({ modal, icon, act, warn })
      break
    case 'reconstruct':
      reconstructionPanel({state,modal,commit})
      break
    case 'photoFit':
      portraitPanel({state,view,modal,commit,selected,warn})
      break
    case 'realism': {
      const setting = plan(state.realism ?? { subject: state.name }).brief
      modal(
        'Realism review',
        '<div id="quality"><div class="qualityLine"><label>Subject<input id="qsubject" maxlength="500" value="' +
          esc(setting.subject) +
          '"></label><label>Profile<select id="qtype">' +
          ['animal', 'human', 'plant', 'product', 'general']
            .map((n) => '<option ' + (n === setting.profile ? 'selected' : '') + '>' + n + '</option>')
            .join('') +
          '</select></label><label><input type="checkbox" id="qmotion" ' +
          (setting.motion ? 'checked' : '') +
          '> Motion</label></div><div class="line"><button type="button" id="qplan">Plan</button><button type="button" id="qreview">Review views</button><button type="button" id="qfix" class="primary">Run repairs</button></div><div id="qresult" aria-live="polite"></div></div>',
        null,
        '',
        true,
      )
      const result = $('#qresult')
      async function scan(action) {
        const buttons = all('#quality button')
        const opts = {
          action,
          subject: $('#qsubject').value,
          profile: $('#qtype').value,
          motion: $('#qmotion').checked,
          clip: c().name,
        }
        if (!state.realism?.focus && sel()?.kind === 'mesh') opts.focus = selected
        buttons.forEach((b) => (b.disabled = true))
        $('#modalerr').textContent = ''
        try {
          if (action === 'plan') {
            const { steps } = plan(opts)
            result.innerHTML =
              '<ol>' +
              steps.map((x) => '<li>' + esc(x) + '</li>').join('') +
              '</ol><p>Review is read-only. Run repairs saves this brief and applies compatible edits as one undo step. Select a surface before opening to inspect it in detail.</p>'
            return
          }
          result.textContent = 'Inspecting geometry and rendering four angles…'
          await new Promise((r) => setTimeout(r, 30))
          if (!dialog.open || !result.isConnected) return
          const { doc, result: q } = runQuality(state, opts)
          if (action === 'refine') commit(doc, 'Realism repairs')
          const m = q.metrics
          const detail = q.history
            .filter((h) => h.accepted)
            .flatMap((h) => h.operations)
            .map((o) => esc(o.id) + ' · ' + esc(JSON.stringify(o.props)))
          const rows = q.issues.map((i) => '<li><b>' + esc(i.id) + '</b> · ' + esc(i.action) + '</li>')
          result.innerHTML =
            '<div class="qmetrics">' +
            m.triangles.toLocaleString() +
            ' triangles · ' +
            m.texturedMajorSurfaces +
            ' textured surfaces · ' +
            m.bones +
            ' bones · ' +
            q.frames.length +
            ' poses</div>' +
            (detail.length ? '<p>Applied ' + detail.join('<br>') + '</p>' : '') +
            (rows.length
              ? '<ul>' + rows.join('') + '</ul>'
              : '<p>Geometry checks complete. Inspect the form and lighting below.</p>') +
            '<p>' +
            esc(q.visualChecks[0]) +
            '</p>'
          if (!m.meshes) return
          const review = await proofSheet(view, opts.focus ? opts : { ...opts, focus: q.brief.focus })
          const warnings = review.metrics.flatMap((v) => v.warnings.map((w) => v.name + ' · ' + w))
          result.innerHTML +=
            '<img alt="Four views of the scene" src="' +
            review.png +
            '"><p>' +
            warnings.map(esc).join('<br>') +
            '</p>'
        } catch (e) {
          warn(e)
        } finally {
          buttons.forEach((b) => (b.disabled = false))
          seek(frame, false)
        }
      }
      $('#qplan').onclick = () => scan('plan')
      $('#qreview').onclick = () => scan('review')
      $('#qfix').onclick = () => scan('refine')
      await scan('plan')
      break
    }
    case 'project':
      menu(el, [
        ['rename', 'Rename project', 'Pencil'],
        ['open', 'Open / import…', 'FolderOpen'],
        ['cad', 'CAD · Sketch and extrude…', 'Hexagon'],
        ['out:json', 'Save project', 'Save'],
        ['photoFit', 'Photo fit', 'Scan'],
        ['reconstruct', 'Feline reconstruction', 'Scan'],
        ['realism', 'Realism review', 'Sparkles'],
        ['lab', 'Production lab', 'Clapperboard'],
        ['pair', link.remote() || link.sharing() ? 'Stop sharing' : 'Pair with GitHub Pages', 'Terminal'],
        null,
        'Start a scene',
        ['example:blank', 'Blank scene', 'FilePlus'],
        ['example:session', 'New audio session', 'AudioWaveform'],
        ['example:trio','The Last Booth · Studio trio','AudioWaveform'],
        ['example:afterimage','Afterimage · Acid breaks','AudioWaveform'],
        ['example:undertow','Undertow · Liquid DnB','AudioWaveform'],
        ['example:breakwater', 'Breakwater · Foley scene', 'AudioWaveform'],
        ['example:vanta', 'Vanta 35 · Camera', 'Camera'],
        ['example:echoes', 'ECHOES · The lost city', 'Waves'],
        ['example:aurelia', 'Aurelia · Jellyfish', 'Waves'],
        ['example:stillwater', 'Stillwater · Landscape', 'Sun'],
        ['example:prism', 'OpenWeld · Prism', 'Diamond'],
        ['example:vesper', 'Vesper · Flight rig', 'Box'],
        ['example:anglerfish', 'Midnight · Anglerfish', 'Sparkles'],
        ['example:dandelion', 'Dandelion at dusk', 'Sparkles'],
        ['example:orbit', 'Orbit-07', 'Boxes'],
        ['example:kelp', 'Ribbon bloom', 'Sparkles'],
        ['example:vessel', 'Helix vessel', 'Cylinder'],
        ['example:meridian', 'Meridian 36', 'Disc'],
        null,
        ['updates', 'Software updates', 'RefreshCw'],
        ['keys', 'Keyboard shortcuts', 'Keyboard'],
      ])
      break
    case 'cad': {
      const source=state
      cadPanel({state,selected,modal,esc,saveFile,apply:(next,id)=>{
        if(source!==state)throw Error('Scene changed. Reopen the part first.')
        E.validate(next)
        commit(next,'Built CAD part '+id,true)
        setMode('Model')
        select(id,true)
        view.fit(id)
      }})
      break
    }
    case 'rename':
      ask('Rename project', state.name, (name) => apply([{ op: 'scene', name }], 'Rename project'))
      break
    case 'open':
      $('#file').click()
      break
    case 'example':
      commit(examples[b](), 'Open ' + b, true)
      setMode('Model')
      if (['session','breakwater','afterimage','undertow','trio'].includes(b)) await act('production')
      break
    case 'export':
      menu(el, [
        ['out:json', 'OpenWeld project', 'FileJson'],
        ['out:glb', 'Animated GLB', 'Box'],
        ['finish', 'Finish film…', 'Clapperboard'],
        ['gamepack', 'Game assets · ZIP', 'Gamepad2'],
        ['flight', 'Bake flight path…', 'Move'],
        ['out:obj', 'Wavefront OBJ', 'Hexagon'],
        ['out:stl', 'Binary STL', 'Triangle'],
        ...(state.nodes.some(n=>n.cad)||state.cadSource?.format==='step'?[['out:step','STEP assembly','Boxes']]:[]),
        ...(sel()?.cad || sel()?.cadBody != null ? [['out:part','Selected part · STEP','Box']] : []),
        ...(sel()?.cad ? [['out:dxf','Selected profile · DXF','Hexagon']] : []),
        ...(state.cadSource?.format==='iges'?[['out:iges','Original IGES','Boxes']]:[]),
        null,
        ['assembly', 'Create exploded view…', 'UnfoldHorizontal'],
        ['film', 'Film · MP4', 'Video'],
        ...(state.game ? [['playable', 'Playable game · HTML', 'Play']] : []),
        ['render', 'Still image', 'Image'],
        ['sequence', 'PNG sequence', 'Video'],
        ['sprites', 'Sprite sheet', 'Grid3x3'],
      ])
      break
    case 'out':
      await exportFile(b)
      break
    case 'mode':
      setMode(b)
      break
    case 'tool':
      tool = b
      view.select(selected, b)
      top()
      break
    case 'focus':
      document.body.classList.toggle('focus')
      break
    case 'fit':
      view.fit(selected)
      break
    case 'bones':
      bones = !bones
      overlay()
      top()
      break
    case 'joint':
      select(b, true)
      break
    case 'perspective':
      menu(el, [
        ['axis:free', 'Perspective', 'Box'],
        ['axis:Z', 'Front', 'Square'],
        ['axis:back', 'Back', 'Square'],
        ['axis:X', 'Right', 'Square'],
        ['axis:left', 'Left', 'Square'],
        ['axis:Y', 'Top', 'Square'],
        ['axis:bottom', 'Bottom', 'Square'],
        ...state.nodes.filter(n=>n.kind==='camera').map(n=>['through:'+n.id,n.id,'Camera']),
      ])
      break
    case 'through':
      view.through(b)
      put('#viewlabel', esc(b) + ' ' + icon('ChevronDown'))
      break
    case 'axis': {
      let [t, v] = {
        X: ['Right', [1, 0, 0]],
        Y: ['Top', [0, 1, 0.00001]],
        Z: ['Front', [0, 0, 1]],
        back: ['Back', [0, 0, -1]],
        left: ['Left', [-1, 0, 0]],
        bottom: ['Bottom', [0, -1, 0.00001]],
        free: ['Perspective', undefined],
      }[b]
      view.camera.fov = 33
      view.fit(null, v)
      put('#viewlabel', t + icon('ChevronDown'))
      break
    }
    case 'shade':
      view.shade(b)
      top()
      break
    case 'studio':
      studioPanel()
      break
    case 'grid':
      grid = !grid
      view.grid.visible = grid
      view.dirty = true
      top()
      break
    case 'production':
      pop.hidden = true
      desk({ s: state, selected, icon, esc, saveFile, commit, stats: view.measure, dialog, stop })
      break
    case 'film':
      filmPanel({ s: state, modal, field, dropdown, line, saveFile, current: c(), create: openAssembly })
      break
    case 'assembly':
      openAssembly()
      break
    case 'finish':
      stop()
      finishPanel({ doc: state, esc, saveFile })
      break
    case 'flight':
      flightPanel({ modal, field, line, opt, apply, state, selected, clip: c() })
      break
    case 'gamepack': {
      stop()
      modal(
        'Game assets',
        '<p>Check the exported model, rig, clips and embedded textures before packaging. Includes an import guide and a budget report.</p>' +
          line('Triangle budget', field('gameBudget', 100000, 'type="number" min="1" step="1"')) +
          '<label class="line"><input type="checkbox" id="gameReduce"> Reduce meshes toward budget</label>' +
          '<label class="line"><input type="checkbox" id="gameAtlas"> Directional sprites · 8 × 8 frames</label>' +
          (state.production
            ? '<label class="line"><input type="checkbox" id="gameSound" checked> Stereo mix · 48 kHz / 16-bit WAV</label>'
            : '') +
          '<div id="gameStatus" role="status"></div>',
        async () => {
          const old = view.mode
          const status = $('#gameStatus')
          view.shade('material')
          try {
            const pack = await gamePack(
              view,
              {
                optimize: $('#gameReduce').checked,
                clip: c().name,
                sprites: $('#gameAtlas').checked,
                audio: !!$('#gameSound')?.checked,
                triangleBudget: $('#gameBudget').valueAsNumber,
              },
              (msg) => (status.textContent = msg),
            )
            saveFile(state.name + '-game.zip', pack.bytes, 'application/zip')
            const m = pack.manifest
            setTimeout(
              () =>
                modal(
                  'Game asset report',
                  '<p>' +
                    (m.reduced ? m.sourceTriangles + ' → ' : '') +
                    m.triangles +
                    ' triangles · ' +
                    m.joints +
                    ' joints · ' +
                    m.clips.length +
                    ' clip' +
                    (m.clips.length === 1 ? '' : 's') +
                    ' · ' +
                    m.embeddedImages +
                    ' textures</p>' +
                    m.warnings.map((w) => '<p>' + esc(w) + '</p>').join('') +
                    '<p>See manifest.json in your ZIP for details.</p>',
                ),
              0,
            )
          } finally {
            view.shade(old)
            seek(frame)
          }
        },
        'Export pack',
      )
      break
    }
    case 'sprites':
      spritePanel()
      break
    case 'render':
    case 'sequence':
      renderPanel(a === 'sequence')
      break
    case 'undo':
    case 'redo': {
      let [from, to] = a === 'undo' ? [undo, redo] : [redo, undo]
      if (!from.length) break
      stop()
      to.push(state)
      let prev = from.pop()
      install(prev, prev.name !== state.name)
      note(a)
      save()
      break
    }
    case 'agent':
      agent = !agent
      inspect()
      if (agent) $('#ins').scrollTop = 0
      break
    case 'connect':
      modal('Connect an agent', help)
      break
    case 'snapshot':
      if (!sel()) throw Error('Select a node first')
      await navigator.clipboard.writeText(short(sel()))
      toast('Copied ' + selected)
      break
    case 'sample':
      agentBuffer = short(exampleActions()[+b])
      agentPanel()
      break
    case 'run': {
      let ops = JSON.parse($('#batch').value)
      apply(ops, 'Agent · ' + ops.length + ' operations')
      agentBuffer = ''
      agentPanel()
      toast('Batch applied')
      break
    }
    case 'add':
      if (b) add(b)
      else
        menu(el, [
          ['cad', 'CAD part…', 'Hexagon'],
          ['fabric', 'Cloth panel', 'Layers'],
          ['add:group', 'Group', 'Boxes'],
          ['add:bone', 'Bone', 'Bone'],
          ['add:light', 'Point light', 'Sun'],
          ['add:camera', 'Camera from view', 'Camera'],
          null,
          ...Object.keys(def).map((x) => [
            'add:' + x,
            { panel:'Formed panel',shell:'Section loft',round: 'Rounded box', boolean: 'Boolean cut' }[x] || x[0].toUpperCase() + x.slice(1),
            'Box',
          ]),
        ])
      break
    case 'search':
      $('#find').hidden = !$('#find').hidden
      $('#search').value = filter = ''
      tree()
      if (!$('#find').hidden) $('#search').focus()
      break
    case 'fold':
      opened.has(b) ? opened.delete(b) : opened.add(b)
      tree()
      break
    case 'eye':
      apply([{ op: 'set', id: b, props: { visible: find(b).visible === false } }], 'Visibility · ' + b)
      break
    case 'nodeMenu':
      menu(el, [
        ['renameNode', 'Rename', 'Pencil'],
        ['duplicate', 'Duplicate', 'Copy'],
        ['mirror', 'Mirror across X', 'UnfoldHorizontal'],
        ['fit', 'Frame node', 'Scan'],
        ['jsonnode', 'Node JSON', 'Code2'],
        null,
        ['delete', 'Delete subtree', 'Trash2'],
      ])
      break
    case 'renameNode':
      ask('Display name', sel().label || sel().id, (label) => nodeEdit({ label }))
      break
    case 'duplicate':
    case 'mirror': {
      if (!selected) break
      let to = uid(selected),
        p = E.base(sel()).p.slice()
      p[0] += 0.4
      apply(
        [
          {
            op: 'copy',
            id: selected,
            to,
            props: a === 'duplicate' ? { p, label: to } : { label: to },
            mirror: a === 'mirror' ? 'x' : undefined,
          },
        ],
        'Copy ' + selected,
      )
      select(to, true)
      break
    }
    case 'delete':
      if (selectedKey) deleteKey()
      else if (selected) {
        let count = E.descendants(state, selected).size,
          fn = () => apply([{ op: 'remove', id: selected }], 'Delete subtree')
        if (count > 1)
          modal(
            'Delete ' + selected + '?',
            '<p>This removes ' + count + ' nodes and their tracks.</p>',
            fn,
            'Delete',
          )
        else fn()
      }
      break
    case 'reset':
      editTransform({ p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] })
      break
    case 'faceview': {
      const head = view.model.objects[state.performance.anchor]
      if (!head) throw Error('Choose a valid portrait anchor')
      const p = head.localToWorld(new T.Vector3(0, 0.036, 0.017))
      view.controls.target.copy(p)
      view.camera.position.copy(p).add(new T.Vector3(0.05, 0.003, 0.507))
      view.controls.update()
      view.dirty = true
      break
    }
    case 'figure': {
      const items = Object.entries(E.measures)
      modal(
        'Body proportions',
        items
          .map(([k, v]) =>
            line(
              v,
              field(
                'fit_' + k,
                Math.round(100 * (state.figure.values?.[k] || 1)),
                'type="number" min="85" max="115" step="1"',
              ) + ' %',
            ),
          )
          .join('') +
          '<p>100% is the authored fit. Adjust between 85% and 115%. The rig and suit move together. Check the animated pose after large changes.</p>',
        () => {
          const values = Object.fromEntries(items.map(([k]) => [k, +$('#fit_' + k).value / 100]))
          apply([{ op: 'proportions', values }], 'Fit figure')
        },
        'Apply fit',
      )
      break
    }
    case 'fabric': {
      const id = uid('Fabric')
      let mat = 'Thread'
      while (Object.hasOwn(state.materials, mat)) mat += '_'
      modal(
        'Create cloth panel',
        line('Width (m)', field('pw', 0.6, 'type="number" step=".01"')) +
          line('Length (m)', field('pl', 0.42, 'type="number" step=".01"')) +
          line('Wind (m/s)', field('pz', 2.2, 'type="number" step=".1"')) +
          line('Pins', dropdown('pinEdge', ['Top edge', 'Two corners'], 'Top edge')) +
          '<p>A 17 × 13 grid starts one metre above the origin. The wind blows along Z.</p><p id="bakeStatus"></p>',
        async () => {
          const wind = +$('#pz').value,
            pins = $('#pinEdge').selectedIndex ? [0, 16] : Array.from({ length: 17 }, (_, i) => i)
          let start = state
          const next = E.applyOps(start, [
            {
              op: 'material',
              id: mat,
              props: { color: '#fff9ec', finish: 'Silk twill', roughness: 0.65, double: true },
            },
            { op: 'fabric', id, mat, width: +$('#pw').value, length: +$('#pl').value },
          ])
          const op = {
            op: 'drape',
            id,
            clip: c().name,
            recipe: {
              cols: 17,
              rows: 13,
              pins,
              wind: [
                [0, 0, 0, wind * 0.62],
                [c().end * 0.57, 0.22 * wind, 0, wind],
                [c().end, 0, 0, wind * 0.62],
              ],
              noise: 0.48,
              material: { drag: 2.4 },
              stiffness: { bend: 2.8 },
              self: true,
            },
          }
          const label = $('#bakeStatus')
          label.textContent = 'Simulating fabric… Close to cancel.'
          try {
            const sim = await simulateAsync(next, op, dialog)
            if (!sim || !dialog.open) return false
            if (state !== start) throw Error('Project changed while baking')
            next.nodes.at(-1).simulation = sim
            commit(next, 'Create cloth', !state.nodes.length)
            select(id, true)
          } finally {
            label.textContent = ''
          }
        },
        'Create and simulate',
      )
      break
    }
    case 'cloth': {
      const fabrics = state.nodes.filter((x) => x.simulation?.recipe)
      const item = find(b),
        { recipe, clip: clipName, frames } = item.simulation
      const info =
        recipe.cols +
        ' × ' +
        recipe.rows +
        ' particles · ' +
        frames +
        ' frames · ' +
        (recipe.colliders || []).length +
        ' colliders'
      const form =
        line(
          'Surface',
          dropdown(
            'clothSurface',
            fabrics.map((x) => x.id),
            b,
          ),
        ) +
        '<p>' +
        info +
        '</p>' +
        line('Wind multiplier', field('airScale', 1, 'type="number" min="0" max="10" step=".1"')) +
        line('Air drag', field('damping', recipe.material?.drag ?? 2.4, 'type="number" min="0" step=".1"')) +
        line('Substeps', field('substeps', recipe.substeps ?? 6, 'type="number" min="1" max="48"')) +
        line('Iterations', field('iterations', recipe.iterations ?? 7, 'type="number" min="1" max="40"')) +
        line('Self contacts', '<input id="self" type="checkbox" ' + (recipe.self ? 'checked' : '') + '>') +
        '<p>Rebuild the motion on ' +
        esc(clipName) +
        ' with the current rig. A wind multiplier of 1 keeps the existing gusts. The previous motion stays available through Undo.</p><p id="bakeStatus"></p>'
      modal(
        'Cloth physics',
        form,
        async () => {
          const op = {
            op: 'drape',
            id: b,
            clip: clipName,
            windScale: +$('#airScale').value,
            recipe: {
              substeps: +$('#substeps').value,
              iterations: +$('#iterations').value,
              self: $('#self').checked,
              material: { drag: +$('#damping').value },
            },
          }
          const start = state,
            fields = all('#dialog input,#dialog select')
          fields.forEach((x) => (x.disabled = true))
          const status = $('#bakeStatus')
          status.textContent = 'Simulating ' + frames + ' frames… Close to cancel.'
          try {
            const sim = await simulateAsync(start, op, dialog)
            if (!sim || !dialog.open) return false
            if (state !== start) throw Error('The project changed. Run the simulation again.')
            const next = {
              ...state,
              nodes: state.nodes.map((n) => (n.id === b ? { ...n, simulation: sim } : n)),
            }
            commit(next, 'Simulate ' + b)
            toast('Baked ' + frames + ' frames · ' + b)
          } finally {
            fields.forEach((x) => (x.disabled = false))
            status.textContent = ''
          }
        },
        'Simulate',
      )
      $('#clothSurface').onchange = () => act('cloth:' + $('#clothSurface').value)
      break
    }
    case 'refine': {
      const g = view.model.objects[selected].geometry,
        total = (g.index || g.attributes.position).count / 3
      const m = state.materials[matID]
      const help = m.bumpMap
        ? line('Bake height', '<input id="relief" type="checkbox" checked>') +
          line('Depth', field('depthAmount', 0.001, 'type="number" step=".0001"')) +
          line('Midlevel', field('midlevel', 0.5, 'type="number" step=".05"'))
        : '<p>Apply an image to Textures → Height to displace the surface.</p>'
      const center =
          view.picked?.name === selected ? view.picked.center : g.boundingBox.getCenter(new T.Vector3()),
        radius = g.boundingSphere.radius * 0.19
      const regionUI =
        line('Scope', dropdown('scope', ['Whole mesh', 'Local sphere'], 'Whole mesh')) +
        '<div id="sphereFields" hidden>' +
        line(
          'Center XYZ',
          field(
            'xyz',
            center
              .toArray()
              .map((x) => x.toFixed(5))
              .join(','),
          ),
        ) +
        line('Radius', field('rad', radius.toFixed(5), 'type="number" step="0.001"')) +
        '<p>Center and radius use the mesh’s local units in its rest pose. Fine triangles join coarse neighbors across the boundary.</p></div>'
      modal(
        'Refine mesh',
        regionUI +
          line(
            'Passes',
            dropdown('passes', m.bumpMap ? ['0', '1', '2', '3', '4'] : ['1', '2', '3', '4'], '1'),
          ) +
          line('Triangles', '<output id="triangleEstimate"></output>') +
          help +
          '<p>Each pass splits triangles into four. This converts the current shape to editable vertices and keeps explicit skin weights, UVs and shape keys. Displacement is measured in local units. Undo restores the previous geometry.</p>',
        async () => {
          const levels = +$('#passes').value
          const relief = $('#relief')?.checked
            ? {
                height: await readHeight(m.bumpMap),
                strength: +$('#depthAmount').value,
                midlevel: +$('#midlevel').value,
              }
            : {}
          const region = $('#scope').selectedIndex
            ? { center: $('#xyz').value.split(',').map(Number), radius: +$('#rad').value }
            : undefined
          apply([{ op: 'refine', id: selected, levels, region, ...relief }], 'Refined ' + selected)
        },
        'Refine',
      )
      const update = () =>
        ($('#triangleEstimate').textContent =
          ($('#scope').selectedIndex ? '≤ ' : '') + num(total * 4 ** +$('#passes').value))
      $('#scope').onchange = () => {
        const local = $('#scope').selectedIndex > 0
        $('#sphereFields').hidden = !local
        const passes = $('#passes'),
          value = +passes.value
        const choices = Array.from({ length: local ? 8 : 5 }, (_, i) => String(i)).slice(m.bumpMap ? 0 : 1)
        passes.innerHTML = opt(choices, String(Math.min(local ? 7 : 4, value)))
        update()
      }
      $('#passes').onchange = update
      update()
      break
    }
    case 'coat':
      coatPanel()
      break
    case 'geometry':
      jsonEdit('Geometry · ' + selected, sel().geo, (geo) => nodeEdit({ geo }))
      break
    case 'jsonnode': {
      let { id, ...rest } = sel()
      jsonEdit(id, rest, nodeEdit)
      break
    }
    case 'mat':
      material(b)
      break
    case 'newmat':
      ask('Material ID', 'Surface' + Object.keys(state.materials).length, (id) => {
        apply([{ op: 'material', id, props: { color: '#a9aecc', roughness: 0.38 } }], 'New material')
        material(id)
      })
      break
    case 'material':
      advanced()
      break
    case 'atlas':
      atlasPanel({ modal, line, field, opt, node: sel(), mesh: view.model.objects[selected].geometry, apply })
      break
    case 'removeAtlas':
      apply([{ op: 'atlas', id: selected, remove: true }], 'Restore original UVs')
      break
    case 'detailBake': {
      const target = sel()
      const choices = state.nodes.filter((n) => n.kind === 'mesh' && n !== target && !n.skin).map((n) => n.id)
      if (!choices.length || !target?.geo)
        throw Error('Select a target and create a high-resolution source first.')
      modal(
        'Bake mesh detail',
        '<p>Project a dense mesh onto the selected UV-mapped surface. A new material receives the maps. The source stays in the scene.</p>' +
          line('Source', '<select id="hiMesh">' + opt(choices, choices[0]) + '</select>') +
          line(
            'Alignment',
            '<select id="bakeSpace"><option value="world">Scene placement</option><option value="local">Local origins</option></select>',
          ) +
          line(
            'Texture size',
            '<select id="bakeSize">' + opt(['128', '256', '512', '1024'], '256') + '</select>',
          ) +
          line('Cage distance', field('bakeCage', 0.1, 'type="number" step=".01"')) +
          line('AO rays per pixel', field('bakeSamples', 4, 'type="number" step="1"')) +
          '<label><input type="checkbox" id="bakeReplace"> Replace existing detail on the copy</label>',
        () =>
          apply(
            [
              {
                op: 'bakeDetail',
                id: target.id,
                source: $('#hiMesh').value,
                space: $('#bakeSpace').value,
                size: +$('#bakeSize').value,
                cage: +$('#bakeCage').value,
                samples: +$('#bakeSamples').value,
                overwrite: $('#bakeReplace').checked,
                to: nextMaterial(),
              },
            ],
            'Bake mesh detail',
          ),
        'Bake maps',
      )
      function nextMaterial() {
        let i = 1
        while ('Baked_' + i in state.materials) i++
        return 'Baked_' + i
      }
      break
    }
    case 'surface':
      surfacePanel({ modal, line, field, opt, matEdit, m: state.materials[matID] })
      break
    case 'removeSurface': {
      const atlas = sel()?.geo?.atlas
      if (atlas?.weather) {
        const { angle, gutter } = atlas
        apply([
          { op: 'geo', id: selected, props: { atlas: { angle, gutter } } },
          { op: 'material', id: matID, props: { surface: null } },
        ], 'Remove surface and weathering')
      } else matEdit({ surface: null })
      break
    }
    case 'texture':
      textureInput(b)
      break
    case 'cleartex':
      matEdit({ [b]: null })
      break
    case 'loadset': {
      const file = document.createElement('input'),
        target = sel()
      file.type = 'file'
      file.accept = '.zip'
      file.onchange = async () => {
        try {
          const f = file.files[0]
          if (!f) return
          const props = await readSet(f)
          let id =
            'Finish_' +
            f.name
              .replace(/-textures\.zip$/i, '')
              .replace(/[^a-z0-9_]/gi, '_')
              .slice(0, 74)
          while (state.materials[id]) id += '_'
          const ops = [
            { op: 'material', id, props },
            { op: 'set', id: target.id, props: { mat: id } },
          ]
          if (target.geo.atlas?.weather) {
            const { angle, gutter } = target.geo.atlas
            ops.push({ op: 'geo', id: target.id, props: { atlas: { angle, gutter } } })
          }
          if (!view.model.objects[target.id].geometry.attributes.uv)
            ops.push({ op: 'geo', id: target.id, props: { project: 'spherical' } })
          apply(ops, 'Applied texture set')
          view.shade('material')
          top()
          toast('Applied to ' + target.id)
        } catch (e) {
          warn(e)
        }
      }
      file.click()
      break
    }
    case 'maps':
      saveFile(
        matID + '-textures.zip',
        zipSync(materialFiles(matID, state.materials[matID], view.model.objects[selected].geometry), { level: 0 }),
        'application/zip',
      )
      break
    case 'uvguide': {
      let a = document.createElement('a')
      a.download = selected + '-UV.png'
      a.href = uvLayout(sel())
      a.click()
      break
    }
    case 'unique': {
      let id = matID + '_copy',
        m = state.materials[matID]
      while (state.materials[id]) id += '_'
      apply(
        [
          { op: 'material', id, props: m },
          { op: 'set', id: selected, props: { mat: id } },
        ],
        'Make material unique',
      )
      break
    }
    case 'bind': {
      let names = state.nodes.filter((n) => n.kind === 'bone').map((n) => n.id)
      if (!names.length) throw Error('Create a bone chain first')
      modal(
        'Skin binding',
        '<p>Enter bone IDs in chain order, separated by commas. A blank list removes the binding. Rebinding replaces painted weights.</p><textarea id="bind">' +
          esc((sel().skin?.bones || names).join(', ')) +
          '</textarea>' +
          line('Falloff', field('fall', sel().skin?.falloff || 2, 'type="number" step=".25"')),
        () => {
          const bones = $('#bind')
            .value.split(',')
            .map((x) => x.trim())
            .filter(Boolean)
          nodeEdit({ skin: bones.length ? { bones, falloff: +$('#fall').value } : null })
        },
      )
      break
    }
    case 'ik': {
      let p = view.model.objects[selected].getWorldPosition(new T.Vector3())
      modal(
        'Inverse kinematics',
        '<p>Move this joint toward a world-space target by rotating its ancestors.</p>' +
          line('Target XYZ', field('target', p.toArray().map(fmt).join(', '))) +
          line('Chain length', field('chain', 2, 'type="number"')) +
          line('Key current clip', '<input id="bakeik" type="checkbox" checked>'),
        () => {
          let id = selected,
            target = $('#target').value.split(',').map(Number),
            bake = $('#bakeik').checked
          if (!E.vec(target)) throw Error('Expected three numbers')
          let doc = E.clone(state),
            err = E.solveIK(doc, {
              id,
              target,
              chain: +$('#chain').value,
              clip: bake ? c().name : null,
              f: Math.round(frame),
            })
          commit(doc, 'Solve IK')
          if (bake) setMode('Animate')
          toast('Target distance · ' + fmt(err))
        },
        'Solve',
      )
      break
    }
    case 'play':
      if (mode === 'Rig') setMode('Animate')
      if (frame >= c().end) seek(0)
      playing = !playing
      playbar()
      break
    case 'first':
    case 'last':
    case 'prev':
    case 'next': {
      stop()
      let fs = Object.values(c().keys)
        .flat()
        .map((k) => k.f)
      seek(
        a === 'first'
          ? 0
          : a === 'last'
            ? c().end
            : a === 'prev'
              ? Math.max(0, ...fs.filter((f) => f < frame - 0.001))
              : Math.min(c().end, ...fs.filter((f) => f > frame + 0.001)),
      )
      break
    }
    case 'loop':
      loop = !loop
      playbar()
      break
    case 'auto':
      auto = !auto
      if (mode === 'Animate' && !auto) mode = 'Model'
      paint()
      break
    case 'clips':
      menu(el, [
        ...state.clips.map((x, i) => ['clip:' + i, x.name, 'Film', i === clip]),
        null,
        ['clipedit', 'Clip settings', 'Settings2'],
        ['newclip', 'New clip', 'Plus'],
      ])
      break
    case 'clip':
      setClip(+b)
      break
    case 'newclip':
      ask('New animation clip', 'Take ' + (state.clips.length + 1), (name) => {
        if (state.clips.some((x) => x.name === name)) throw Error('Clip already exists')
        apply([{ op: 'clip', name }], 'New clip')
        setClip(state.clips.length - 1)
      })
      break
    case 'clipedit':
      modal(
        'Clip settings',
        line('Name', field('clipname', c().name)) +
          line('Last frame', field('duration', c().end, 'type="number"')) +
          line('Interpolation', dropdown('ease', ['linear', 'smooth', 'step'], c().ease)) +
          '<p>Changing the duration scales all key times proportionally.</p>',
        () => {
          const d = E.clone(state),
            k = d.clips[clip],
            end = +$('#duration').value
          for (let list of Object.values(k.keys)) for (let x of list) x.f = Math.round((x.f * end) / k.end)
          Object.assign(k, { end, ease: $('#ease').value, name: $('#clipname').value })
          commit(d, 'Clip settings')
        },
      )
      break
    case 'key':
      putKey(selected, b)
      break
    case 'trackkey':
      putKey(b)
      break
    case 'mobileLeft':
    case 'mobileRight': {
      const l = a === 'mobileLeft'
      $(l ? '#right' : '#left').classList.remove('mobile')
      $(l ? '#left' : '#right').classList.toggle('mobile')
      break
    }
    case 'keys':
      modal(
        'Keyboard shortcuts',
        [
          ['Select / Move / Rotate / Scale', 'V · G · R · S'],
          ['Frame selection / scene', 'F · Home'],
          ['Add an object', 'Shift A'],
          ['Show bones', 'B'],
          ['Toggle fullscreen viewport', 'Tab'],
          ['Play / pause', 'Space'],
          ['Insert key / remove selection', 'K · Delete'],
          ['Previous / next frame', '← · →'],
          ['Save project', '⌘ S'],
          ['Undo / redo', '⌘ Z · ⌘ ⇧ Z'],
          ['Find command', '/'],
          ['Agent console', '⌘ K'],
        ]
          .map(([n, k]) => '<div class="line">' + n + grow + '<kbd>' + k + '</kbd></div>')
          .join('') +
          '<p>Drag a node onto a parent to reparent. Drag diamonds to retime keys. Scrub a colored axis label to adjust its value. Rig edits change the bind pose. Animate edits write keys.</p>',
      )
      break
  }
}
async function setMap(channel, file, target = sel()) {
  const url = await readMap(file),
    id = target?.mat || matID,
    m = state.materials[id],
    props = { [channel]: url }
  if (channel === 'map') props.color = '#ffffff'
  if (channel === 'emissiveMap' && (!m.emissive || m.emissive === '#000000')) props.emissive = '#ffffff'
  if (channel === 'metalnessMap') props.metalness = 1
  if (channel === 'roughnessMap') props.roughness = 1
  let ops = [{ op: 'material', id, props }]
  if (target?.geo && !view.model.objects[target.id].geometry.attributes.uv)
    ops.push({ op: 'geo', id: target.id, props: { project: 'spherical' } })
  apply(ops, 'Applied ' + channel + ' · ' + id)
  view.shade('material')
  top()
  toast('Applied ' + file.name + ' to ' + id)
}
function textureInput(k) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/webp'
  input.onchange = () => setMap(k, input.files[0]).catch(warn)
  input.click()
}
function textureChange(i) {
  let k = i.dataset.texField,
    v = i.type === 'number' ? +i.value : i.type === 'checkbox' ? i.checked : i.value
  if (k === 'project') {
    apply([{ op: 'geo', id: selected, props: { project: v === 'Original' ? null : v } }], 'UV projection')
    return
  }
  if (/^(offset|repeat)[01]$/.test(k)) {
    let j = +k.slice(-1)
    k = k.slice(0, -1)
    let pair = (state.materials[matID][k] || (k === 'repeat' ? [1, 1] : [0, 0])).slice()
    pair[j] = v
    v = pair
  }
  matEdit({ [k]: v })
}
for (let ev of ['dragover', 'dragleave', 'drop'])
  $('#ins').addEventListener(ev, (e) => {
    let slot = e.target.closest('[data-slot]')
    if (!slot) return
    e.preventDefault()
    slot.classList.toggle('drag', ev === 'dragover')
    if (ev === 'drop') setMap(slot.dataset.slot, e.dataTransfer.files[0]).catch(warn)
  })

function advanced() {
  let m = state.materials[matID],
    props = [
      'clearcoat',
      'clearcoatRoughness',
      'transmission',
      'ior',
      'opacity',
      'sheen',
      'glow',
      'bumpScale',
    ],
    defaults = [0, 0.15, 0, 1.5, 1, 0, 1, 0.05]
  const maps = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']
  modal(
    'Material · ' + matID,
    props.map((k, i) => line(k, field(k, m[k] ?? defaults[i], 'type="number" step=".05"'))).join('') +
      line('Finish', dropdown('finish', finishes, m.finish)) +
      line('Emissive', field('emissive', m.emissive || '#000000', 'type="color"')) +
      line('Double-sided', '<input id="double" type="checkbox" ' + (m.double ? 'checked' : '') + '>') +
      '<p>Embed PBR textures in this project. Existing maps can be cleared using the checkboxes.</p>' +
      maps
        .map((k) =>
          line(
            k,
            '<input id="' +
              k +
              '" type="file" accept="image/png,image/jpeg,image/webp">' +
              (m[k] ? '<input title="Clear map" id="rm' + k + '" type="checkbox">' : ''),
          ),
        )
        .join(''),
    async () => {
      const edit = Object.fromEntries(props.map((k) => [k, +$('#' + k).value]))
      edit.finish = $('#finish').value
      edit.double = $('#double').checked
      edit.emissive = $('#emissive').value
      for (let k of maps) {
        let f = $('#' + k).files[0]
        if (f) {
          edit[k] = await new Promise((ok, no) => {
            let r = new FileReader()
            r.onload = () => ok(r.result)
            r.onerror = no
            r.readAsDataURL(f)
          })
        } else if ($('#rm' + k)?.checked) edit[k] = null
      }
      matEdit(edit)
    },
  )
}
dialog.addEventListener('close', () => {
  cancelRender = true
})
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]'),
    r = e.target.closest('[data-node]'),
    h = e.target.closest('[data-title]'),
    tr = e.target.closest('[data-track]')
  if (el) {
    pop.hidden = true
    act(el.dataset.do, el).catch(warn)
  } else if (r) select(r.dataset.node)
  else if (tr && tr.dataset.track) select(tr.dataset.track, true)
  else if (h) {
    let t = h.dataset.title
    closed.has(t) ? closed.delete(t) : closed.add(t)
    inspect()
  }
})
document.addEventListener('pointerdown', (e) => {
  if (!pop.contains(e.target)) pop.hidden = true
  const lane = e.target.closest('.lane')
  if (lane) {
    if (mode === 'Rig') setMode('Animate')
    stop()
    const { left, width } = lane.getBoundingClientRect(),
      frameAt = (x) => Math.min(c().end, Math.max(0, Math.round(((x - left) * c().end) / width)))
    let id = lane.dataset.lane,
      from = e.target.dataset.f
    const go = (e) => {
      let f = frameAt(e.clientX)
      seek(f)
      if (from != null) e.preventDefault()
    }
    if (from != null) {
      dragKey = { id, from: +from }
      select(id, true)
      selectedKey = id + ':' + from
      seek(+from)
      tracks()
    } else {
      selectedKey = null
      go(e)
    }
    document.addEventListener('pointermove', go)
    document.addEventListener(
      'pointerup',
      (end) => {
        document.removeEventListener('pointermove', go)
        if (dragKey) {
          try {
            moveKey(Math.abs(e.clientX - end.clientX) < 3 ? +from : frameAt(end.clientX))
          } catch (err) {
            warn(err)
          }
          dragKey = null
        }
      },
      { once: true },
    )
  }
  if (e.target.dataset?.scrub) {
    let i = e.target.nextElementSibling,
      v = +i.value
    const move = (ev) => (i.value = fmt(v + (ev.clientX - e.clientX) * (i.dataset.axis === 'r' ? 0.5 : 0.01)))
    document.addEventListener('pointermove', move)
    document.addEventListener(
      'pointerup',
      () => {
        document.removeEventListener('pointermove', move)
        i.dispatchEvent(new Event('change', { bubbles: true }))
      },
      { once: true },
    )
  }
})
$('#tree').ondragstart = (e) =>
  e.dataTransfer.setData('text/plain', e.target.closest('[data-node]').dataset.node)
$('#tree').ondragover = (e) => e.preventDefault()
$('#tree').ondrop = (e) => {
  e.preventDefault()
  const id = e.dataTransfer.getData('text/plain'),
    parent = e.target.closest('[data-node]')?.dataset.node || null
  try {
    apply([{ op: 'reparent', id, parent }], 'Reparent ' + id)
    select(id, true)
  } catch (e) {
    warn(e)
  }
}
$('#tree').ondblclick = (e) => {
  let r = e.target.closest('[data-node]')
  if (r) view.fit(r.dataset.node)
}
$('#viewport').ondragover = (e) => e.preventDefault()
$('#viewport').ondrop = (e) => {
  e.preventDefault()
  const f = e.dataTransfer.files[0]
  if (f?.type.startsWith('image/')) {
    const a = view.canvas.getBoundingClientRect(),
      r = new T.Raycaster(),
      meshes = []
    r.setFromCamera(
      new T.Vector2(((e.clientX - a.left) / a.width) * 2 - 1, 1 - (2 * (e.clientY - a.top)) / a.height),
      view.camera,
    )
    view.model.root.traverseVisible((o) => {
      if (o.isMesh) meshes.push(o)
    })
    let id = r.intersectObjects(meshes, false)[0]?.object.name
    if (!id) return toast('Drop the image directly on a surface')
    select(id, true)
    setMap('map', f).catch(warn)
    return
  }
  if (f) loadAsset(f).catch(warn)
}
$('#file').onchange = (e) => {
  let f = e.target.files[0]
  if (f) loadAsset(f).catch(warn)
  e.target.value = ''
}
document.addEventListener('input', (e) => {
  const i = e.target,
    k = i.dataset.slide
  if (i.id === 'search') {
    filter = i.value.toLowerCase()
    tree()
  }
  if (i.id === 'batch') agentBuffer = i.value
  if (k) {
    i.style.setProperty('--fill', (100 * (+i.value - i.min)) / (i.max - i.min) + '%')
    i.nextElementSibling.textContent = (+i.value).toFixed(2)
    if (k.startsWith('link_')) {
      stop()
      for (const [id, j] of bindings.get(k.slice(5))) liveWeight(id, j, +i.value)
    } else if (k.startsWith('shape')) liveWeight(selected, +k.slice(5), +i.value)
    else if (k === 'power') view.model.objects[selected].intensity = +i.value
    else view.model.mats[matID][k] = +i.value
    view.dirty = true
  }
  if (i.id === 'color') {
    view.model.mats[matID].color.set(i.value)
    $('#hex').value = i.value
    view.dirty = true
  }
})
document.addEventListener('change', (e) => {
  const i = e.target,
    k = i.dataset.axis
  try {
    if (i.id === 'channels') {
      group = i.value
      inspect()
    } else if (i.dataset.slide?.startsWith('link_')) {
      stop()
      const f = Math.round(frame)
      frame = f
      apply(
        [{ op: 'channels', clip: c().name, f, values: { [i.dataset.slide.slice(5)]: +i.value } }],
        'Performance',
      )
    } else if (i.dataset.texField) textureChange(i)
    else if (k && sel()) {
      const t = E.clone(E.sample(sel(), mode === 'Rig' ? null : c(), frame))
      t[k][i.dataset.j] = +i.value
      editTransform(t)
    } else if (i.dataset.geo)
      apply([{ op: 'geo', id: selected, props: { [i.dataset.geo]: +i.value } }], 'Edit geometry')
    else if (i.dataset.slide) {
      if (i.dataset.slide.startsWith('shape')) {
        const w = view.model.objects[selected].morphTargetInfluences.slice()
        if (mode === 'Animate' || auto)
          apply([{ op: 'key', id: selected, key: { f: Math.round(frame), w }, clip: c().name }], 'Key morph')
        else nodeEdit({ w })
      } else if (i.dataset.slide === 'power') nodeEdit({ power: +i.value })
      else matEdit({ [i.dataset.slide]: +i.value })
    } else if (i.id === 'color' || i.id === 'hex') matEdit({ color: i.value })
    else if (i.id === 'material') material(i.value)
    else if (i.id === 'parent')
      apply([{ op: 'reparent', id: selected, parent: i.value || null }], 'Parent ' + selected)
    else if (i.id === 'lightcolor') nodeEdit({ color: i.value })
    else if (i.id === 'frame') {
      stop()
      seek(+i.value)
    } else if (i.id === 'fps')
      apply([{ op: 'clip', name: c().name, props: { fps: parseInt(i.value) } }], 'Set FPS')
  } catch (err) {
    warn(err)
    inspect()
  }
})
document.addEventListener('keydown', (e) => {
  if (dialog.open) {
    if (e.key === 'Enter' && e.target.id === 'answer') $('[data-do="confirm"]').click()
    return
  }
  if (e.key === 'Escape') {
    pop.hidden = true
    document.body.classList.remove('focus')
    $('#left').classList.remove('mobile')
    $('#right').classList.remove('mobile')
    e.target.blur()
    return
  }
  if (e.target.matches('input,select,textarea')) return
  let k = e.key.toLowerCase(),
    action =
      e.metaKey || e.ctrlKey
        ? { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', s: 'out:json', k: 'agent', d: 'duplicate' }[k]
        : {
            '/': 'commands',
            v: 'tool:select',
            g: 'tool:translate',
            s: 'tool:scale',
            r: 'tool:rotate',
            f: 'fit',
            b: 'bones',
            ' ': 'play',
            tab: 'focus',
            delete: 'delete',
            backspace: 'delete',
            k: 'key',
            a: e.shiftKey ? 'add' : null,
            home: 'axis:free',
          }[k]
  if (action) {
    e.preventDefault()
    act(action, $('#viewlabel')).catch(warn)
  }
  if (k === 'arrowleft' || k === 'arrowright') {
    e.preventDefault()
    stop()
    seek(Math.round(frame) + (k === 'arrowleft' ? -1 : 1))
  }
})
let stamp = 0,
  version = 0
function tick(t) {
  requestAnimationFrame(tick)
  if (!state) return
  if (playing && t - stamp < 1000 / Math.min(30, c().fps) - 1) return
  if (playing) {
    let f = frame + Math.min(0.15, (t - stamp) / 1000) * c().fps
    if (f >= c().end) {
      if (!loop) {
        stop()
        f = c().end
      } else f = f % c().end
    }
    seek(f)
  }
  stamp = t
  if (view.dirty) {
    view.draw()
    overlay()
  }
}
function status(msg) {
  $('#status').textContent = msg
}
const localKey = 'openweld-v1'
let conflict = false,
  pairedOnce = false
function save() {
  version++
  changed = true
  clearTimeout(lastSave)
  if (!connected) {
    if ($('#bundledScene') || pairedOnce || view.measure.vertices > 260000) {
      status('Unsaved · use ⌘ S')
      return
    }
    try {
      localStorage.setItem(localKey, JSON.stringify(state))
      status('Saved locally')
      changed = false
    } catch {
      status('Unsaved · use ⌘ S')
    }
  } else {
    status('Saving…')
    lastSave = setTimeout(flush, 230)
  }
}
async function flush() {
  if (!connected || writing || !changed || conflict) return
  writing = true
  let v = version
  try {
    let res = await link.sceneFetch({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': revision },
      body: JSON.stringify(state),
    })
    if (res.status === 409) {
      conflict = true
      status('Conflict · click to resolve')
      toast('File changed externally. Click Conflict below to review.')
      return
    }
    if (!res.ok) throw Error(await res.text())
    revision = res.headers.get('etag')
    changed = version !== v
    if (!changed)
      status(
        link.remote() ? 'Connected to local app' : link.sharing() ? 'Sharing with Pages' : 'Synced to disk',
      )
  } catch (e) {
    status('Unsaved · reconnecting')
  } finally {
    writing = false
    if (changed && !conflict) setTimeout(flush, 900)
  }
}
$('#status').onclick = () => {
  if (conflict)
    modal(
      'Scene changed externally',
      '<p>Download a copy of your unsynced edits and load the new file from disk. Your agent’s version will stay intact.</p>',
      async () => {
        await exportFile('json')
        conflict = false
        changed = false
        await poll()
      },
      'Save copy & reload',
    )
}
async function poll() {
  if (!connected) return
  if (
    changed ||
    writing ||
    dialog.open ||
    view.gizmo.dragging ||
    dragKey ||
    document.activeElement?.matches('input,textarea,select')
  )
    return
  let v = version
  try {
    const r = await link.sceneFetch({ headers: { 'If-None-Match': revision }, cache: 'no-store' })
    if (r.status === 304) {
      status(
        link.remote() ? 'Connected to local app' : link.sharing() ? 'Sharing with Pages' : 'Synced to disk',
      )
      return
    }
    if (!r.ok) throw Error('Cannot read scene')
    let d = await r.json()
    if (version !== v || changed) return
    stop()
    if (state) remember(state)
    install(d, !state || d.name !== state.name)
    revision = r.headers.get('etag')
    status(
      link.remote() ? 'Connected to local app' : link.sharing() ? 'Sharing with Pages' : 'Synced to disk',
    )
    note('Loaded from disk')
  } catch (e) {
    status('Sync unavailable')
    if (!state) throw e
  }
}
async function init() {
  connected =
    (location.protocol === 'http:' && location.pathname === '/studio') ||
    (await link.receive(() => {
      connected = false
      clearTimeout(lastSave)
      status('Disconnected · save a copy')
      toast('The local editor stopped sharing. Save a copy to keep any changes.')
    }))
  if (connected) {
    pairedOnce = link.remote()
    await poll()
    setInterval(poll, 1150)
  } else {
    const pack = $('#bundledScene')
    if (pack) {
      const bytes = Uint8Array.from(atob(pack.textContent.trim()), (c) => c.charCodeAt(0))
      install(JSON.parse(strFromU8(gunzipSync(bytes))), true)
      if (c().assembly) {
        setMode('Animate')
        setClip(clip)
      }
      status('Embedded project · ⌘ S to save')
      if (pack.dataset.sound) await act('production')
      else if (pack.dataset.portrait && state.reconstruction) await act('reconstruct')
    } else
      try {
        const last =
          localStorage.getItem(localKey) ??
          localStorage.getItem('voidweld-v1') ??
          localStorage.getItem('astra-studio-v1')
        if (last) install(JSON.parse(last), true)
      } catch {}
    if (!state) install(examples.orbit(), true)
  }
  requestAnimationFrame(tick)
}
window.addEventListener('beforeunload', (e) => {
  if (changed) {
    e.preventDefault()
    e.returnValue = true
  }
})
init().catch(warn)

panels()
