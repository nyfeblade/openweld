import { assert } from '../plan.js'
import { zone } from './dsp.js'
import { lead, chord, bass, effect, drums, harmony } from './instruments.js'
import { speak, vocode } from './voice.js'
import { scratch } from './breaks.js'
import { models } from './catalog.js'
export function printModel(
  kind,
  root,
  beat,
  {
    variation = 0,
    drive = 1,
    motion = 1,
    seed = 751,
    wet = 0.54,
    speed = 1,
    text = 'Cut the power',
    source,
  } = {},
) {
  assert(
    Object.hasOwn(models, kind) && Number.isInteger(variation) && variation >= 0 && variation < models[kind],
    'Select an instrument and an available variation',
  )
  const v = variation
  if (kind === 'vox') {
    const modulator = source ?? speak(text, { pitch: root, speed, seed })
    return zone(root, vocode(modulator, { pitch: root, wet, seed }))
  }
  if (kind === 'scratch') return zone(root, scratch(source, v, beat))
  if (kind === 'mid' || kind === 'sub')
    return zone(root, bass(beat, kind === 'mid' ? v : -1, root, motion, drive))
  if (kind === 'signal') return zone(root, lead(v, root, drive, seed))
  if (kind === 'stab' || kind === 'cloud')
    return zone(root, chord([root, ...harmony[v].slice(1)], beat, kind === 'cloud', seed, drive))
  if (['kick', 'snare', 'hat'].includes(kind)) return zone(root, drums(kind, v, seed))
  return zone(root, effect(kind, beat, seed))
}
