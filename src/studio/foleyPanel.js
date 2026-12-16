import { takeTexture, controls } from './texture.js'
import { mountGraph } from './foleyGraph.js'
import { foleyModels, modalModels, diffuseModels } from './foley.js'
import { rooms } from './space.js'
import { captureModes } from './modal.js'

export function foleyPanel({ q, p, select, slide, toggle, field, edit }) {
  const models = Object.entries(foleyModels).map(([id, d]) => [id, d.name])
  const samples = () =>
    p().tracks.flatMap((t) =>
      t.cues.filter((c) => c.kind === 'sample').map((c) => [t.name + ' / ' + c.id, c]),
    )
  function panel() {
    const cue = q()
    const f = cue.kind === 'foley'
    const model = cue.foley ?? 'strike',
      d = foleyModels[model]
    const body = modalModels.includes(model),
      spread = diffuseModels.includes(model)
    const m = cue.follow ? 'follow' : cue.path ? 'path' : 'still'
    const spaces = Object.keys(rooms)
    if (!f) spaces.unshift(['', 'Original recording'])
    let out = '<div class="psForm psFoley">'
    if (f) out += select('ac.model', 'Foley source', models, model)
    out += select('ac.space', 'Listening space', spaces, cue.space ?? (f ? d.space : ''))
    if (!f && !cue.space && !cue.path && !cue.follow) return out + '</div>'
    out += slide('q.reflections', 'Reflections', cue.reflections ?? 0.76, 0, 1)
    out += select(
      'ac.motion',
      'Movement',
      [
        ['still', 'Stationary'],
        ['cross', 'Cross room'],
        ['pass', 'Fly past'],
        ['circle', 'Orbit listener'],
        ['path', 'Custom path'],
        ...(cue.node ? [['follow', 'Follow object']] : []),
      ],
      m,
    )
    if (m !== 'still' || cue.emissionAxis)
      out += slide('q.directivity', 'Rear ← radiation → front', cue.directivity ?? 0, -1, 1)
    if (cue.directivity || cue.emissionAxis)
      out += field(
        'ac.emissionAxis',
        'Fixed axis · [x, y, z] or blank to follow path',
        cue.emissionAxis ? JSON.stringify(cue.emissionAxis) : '',
        null,
        null,
        1,
        'psWide',
      )
    if (m === 'path')
      out += field('ac.path', 'Path · [x, y, z] metres', JSON.stringify(cue.path), null, null, 1, 'psWide')
    if (m === 'follow')
      out += field(
        'ac.listener',
        'Listener · [x, y, z] metres',
        JSON.stringify(cue.listener ?? [0, 0, 0]),
        null,
        null,
        1,
        'psWide',
      )
    if (f) {
      out += slide('q.sizeFactor', 'Object size ×', cue.sizeFactor ?? 1, 0.2, 5, 0.05)
      if (body)
        out +=
          slide('q.hardness', 'Hardness', cue.hardness ?? 0.7, 0, 1) +
          slide('q.loss', 'Damping', cue.loss ?? 0.5, 0, 1)
      if (
        [
          'rolling',
          'chatter',
          'impeller',
          'exhaust',
          'scrape',
          'rustle',
          'walk',
          'surf',
          'wind',
          'splash',
          'turbine',
        ].includes(model) ||
        (model === 'strike' && cue.material === 'stone')
      )
        out += slide('q.roughness', 'Roughness', cue.roughness ?? 0.65, 0, 1)
      if (
        [
          'rolling',
          'chatter',
          'impeller',
          'exhaust',
          'scrape',
          'rustle',
          'walk',
          'fire',
          'rain',
          'surf',
          'splash',
        ].includes(model)
      )
        out += slide('q.density', model === 'walk' ? 'Cadence' : 'Density', cue.density ?? 0.53, 0, 1)
      if (spread) out += slide('q.width', 'Stereo spread', cue.width ?? 0.75, 0, 1)
      if (!['strike', 'drop', 'touchdown', 'plasma'].includes(model))
        out += field(
          'ac.activity',
          'Activity · 0 to 1 over time',
          (cue.activity ?? d.activity ?? [1]).join(' '),
          null,
          null,
          1,
          'psWide',
        )
      out += toggle('q.gameLoop', 'Loop in game bank', cue.gameLoop)
      const takes = samples()
      if (takes.length || cue.texture)
        out += select(
          'ac.texture',
          'Layer a field recording',
          [
            ['', cue.texture ? 'Recorded texture attached' : 'Choose a take'],
            ...takes.map(([name], i) => [String(i), name]),
            ...(cue.texture ? [['reset', 'Remove texture']] : []),
          ],
          '',
          'psWide',
        )
      if (cue.texture)
        for (const [k, label, min, max, d] of controls)
          out += slide('ac.layer' + k, label, cue.texture[k] ?? d, min, max)
      if (cue.texture)
        out += field('ac.layersource', 'Recording credit', cue.texture.source ?? '', null, null, 1, 'psWide')
      else if (!takes.length)
        out +=
          '<div class="psFoleyNote psWide">Import or record a short take to blend it into the sound.</div>'
      if (body) {
        const sources = samples()
        const state = cue.modes ? cue.modes.length + ' captured modes' : 'Use material'
        if (sources.length || cue.modes)
          out += select(
            'ac.capture',
            'Learn from a recorded tap',
            [
              ['', state],
              ...sources.map(([name], i) => [String(i), name]),
              ...(cue.modes ? [['reset', 'Reset to material']] : []),
            ],
            '',
            'psWide',
          )
      }
    }
    const graph = (kind, caption) =>
      `<div class="psWide"><div class="psFoleyAxis">${caption}</div><canvas data-foley="${kind}" width="660" height="152" aria-label="${caption}"></canvas></div>`
    if (m === 'path') out += graph('path', 'Top view · drag a point around the listener')
    if (f && !['strike', 'drop', 'touchdown', 'plasma'].includes(model))
      out += graph('activity', 'Activity · drag to draw')
    return (
      out +
      '</div>' +
      (f && body && !samples().length && !cue.modes
        ? '<p class="psFoleyNote">Import or record an isolated tap to use its resonances on this sound.</p>'
        : !f
          ? '<p class="psFoleyNote">Spatial playback combines both channels into one moving sound source.</p>'
          : '')
    )
  }
  function change(key, value) {
    if (['capture', 'texture'].includes(key) && !value) return
    edit(() => {
      const a = q()
      if (key.startsWith('layer')) {
        a.texture[key.slice(5)] = value
        return
      }
      switch (key) {
        case 'emissionAxis':
          if (value.trim()) a.emissionAxis = JSON.parse(value)
          else delete a.emissionAxis
          break
        case 'texture':
          if (value === 'reset') delete a.texture
          else a.texture = takeTexture(samples()[+value]?.[1])
          break
        case 'model':
          a.foley = value
          delete a.activity
          if (!modalModels.includes(value)) delete a.modes
          break
        case 'motion': {
          const s = Math.min(1, a.duration)
          delete a.path
          a.follow = value === 'follow'
          if (value === 'pass')
            a.path = [
              [-73 * s, 3, 6],
              [73 * s, 3, 6],
            ]
          if (value === 'cross')
            a.path = [
              [-2 * s, 0, 1],
              [2 * s, 0, 1],
            ]
          if (value === 'circle')
            a.path = [
              [0, 0, 2 * s],
              [2 * s, 0, 0],
              [0, 0, -2 * s],
              [-2 * s, 0, 0],
              [0, 0, 2 * s],
            ]
          if (value === 'path') a.path = [[0, 0, 1]]
          break
        }
        case 'activity':
          if (value.trim()) a.activity = value.trim().split(/[ ,]+/).map(Number)
          else delete a.activity
          break
        case 'path':
        case 'listener':
          a[key] = JSON.parse(value)
          break
        case 'capture':
          if (value === 'reset') delete a.modes
          else a.modes = captureModes(samples()[+value]?.[1])
          break
        case 'space':
          if (value) a.space = value
          else {
            delete a.space
            delete a.path
            delete a.follow
          }
          break
      }
    })
  }
  function mount(root) {
    for (const canvas of root.querySelectorAll('[data-foley]')) {
      const key = canvas.dataset.foley
      const cue = q()
      const points = cue[key] ?? foleyModels[cue.foley ?? 'strike'].activity ?? [1]
      mountGraph(canvas, points, (data) => edit(() => (q()[key] = data)))
    }
  }
  return { panel, change, mount }
}
