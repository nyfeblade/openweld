// Keep the panel and catalog independent of the render-only DSP and dictionary.
export const models = {
  mid: 8,
  sub: 1,
  kick: 1,
  snare: 3,
  hat: 5,
  stab: 6,
  cloud: 6,
  signal: 4,
  up: 1,
  wash: 1,
  hit: 1,
  zap: 1,
  ghost: 1,
  scratch: 3,
  vox: 1,
}
export const names = {
  vox: 'Speech & vocoder',
  break: 'Break slicer',
  scratch: 'Turntable',
  mid: 'Reese bass',
  sub: 'Sub bass',
  signal: 'Lead',
  stab: 'Chord stab',
  cloud: 'Pad',
  kick: 'Kick',
  snare: 'Snare',
  hat: 'Hi-hat',
  up: 'Riser',
  wash: 'Wash',
  hit: 'Impact',
  zap: 'Zap',
  ghost: 'Ghost',
}
export const rootFor = (kind) =>
  ({ mid: 29, sub: 29, signal: 72, vox: 41, kick: 36, snare: 38, hat: 42, stab: 53, cloud: 53 })[kind] ?? 60
export const samplerCatalog = {
  kinds: names,
  variations: models,
  example: { action: 'resample', recipe: { kind: 'vox', text: 'Bring it back', wet: 0.6 } },
  input:
    'Add a playable sampler track. start and offset are seconds, variation starts at zero, root is a MIDI note. vox uses English text or a source track ID. break and scratch use the built-in drummer or a source track ID. For break, order is a list of up to 48 sixteenths, zero based. -1 plays slice 0 backwards. Set sourceBpm if the source uses another tempo.',
  song: 'Use recipe:{kind:"power"} for Cut the Power. Use replace:true to replace an existing arrangement.',
}
