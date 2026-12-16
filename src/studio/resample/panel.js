import { names, models, rootFor } from './catalog.js'

export function samplerPanel(p, button, options, kind = 'vox', source = '') {
  const number = (field, label, value, min, max, step = 'any') =>
    `<label>${label}<input data-print="${field}" type="number" value="${value}" min="${min}" max="${max}" step="${step}"></label>`
  const src = ['vox', 'scratch', 'break'].includes(kind)
  const fields = [
    `<label>Instrument<select data-print="kind">${options(Object.entries(names), kind)}</select></label>`,
    src &&
      `<label>Source<select data-print="source">${options([['', kind === 'vox' ? 'English text' : 'Studio drummer'], ...p.tracks.filter((t) => t.cues.length).map((t) => [t.id, t.name])], source)}</select></label>`,
    src && source && number('offset', 'Source offset · s', 0, 0, 180),
    kind === 'vox' &&
      !source &&
      '<label class="psWide">Phrase · up to 8 seconds<input data-print="text" maxlength="160" value="Cut the power"></label>',
    kind === 'vox' && number('wet', 'Vocoder mix', 0.54, 0, 1, 0.01),
    kind === 'vox' && !source && number('speed', 'Speed', 1, 0.5, 2, 0.05),
    kind === 'break' && number('sourceBpm', 'Source · BPM', source ? p.bpm : 112, 30, 240),
    kind === 'break' &&
      '<label class="psWide">Slice order · −1 reverses slice 0<input data-print="order" value="0 1 2 3 4 5 6 7 8 9 10 11 12 -5 14 -1"></label>',
    ['mid', 'sub', 'signal', 'stab', 'cloud', 'vox'].includes(kind) &&
      number('root', 'Root · MIDI', rootFor(kind), 12, 108, 1),
    models[kind] > 1 && number('variation', 'Variation · 0–' + (models[kind] - 1), 0, 0, models[kind] - 1, 1),
    ['mid', 'sub', 'signal', 'stab', 'cloud', 'break'].includes(kind) &&
      number('drive', 'Drive', kind === 'break' ? 0.75 : 1, 0, 4, 0.05),
    ['mid', 'sub'].includes(kind) && number('motion', 'Motion', 1, 0, 4, 0.05),
  ]
  return `<div class="psHead"><b>Sampler</b><span class="grow"></span>${button('resample:power', 'AudioLines', 'Build Cut the Power', 'border')}${button('resample:add', 'Plus', 'Add at playhead', 'primary')}</div>
 <div class="psForm" style="margin-bottom:24px">${fields.filter(Boolean).join('')}</div>`
}
export function printSettings(root, start) {
  const recipe = { start }
  for (const el of root.querySelectorAll('[data-print]')) {
    const key = el.dataset.print
    if (key === 'source' && !el.value) continue
    if (key === 'order' && !el.value.trim()) throw Error('Enter the slice order')
    recipe[key] =
      el.type === 'number'
        ? el.valueAsNumber
        : key === 'order'
          ? el.value
              .trim()
              .split(/[,\s]+/)
              .map(Number)
          : el.value
  }
  return recipe
}
