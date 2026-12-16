// Section titles are part of the help API. Keep the default small, including
// concrete JSON that can be copied without guessing an operation schema.
const topics = {
  cad: 'CAD parts and drawings',
  scene: 'Scene contract',
  geometry: 'Geometry',
  fabrication:'Surface modeling',
  flight:'Flight',
  realism: 'Realism review',
  rig: 'Rigging, lighting and output',
  textures: 'Texturing a mesh',
  sprites: 'Sprite sheets',
  game: 'Game assets',
  finishing: 'Final assembly and mastering',
  sound: 'Sound studio',
  director: 'Director',
  cinema: 'Cinema',
  lab: 'Production lab',
  film: 'Exploded views and product films',
  cloth: 'Cloth and motion caches in 1.2',
  cli: 'Command line and JavaScript',
  updates: 'Updates',
}
export const quickGuide = `Read openweld_read first. Copy the revision into edits. Use openweld_apply with dryRun:true to validate an operations array before saving. Re-read after a revision conflict.
World is Y up, camera faces toward −Z. Positions p and XYZ degree rotations r are local triples.
Example operations for a blank scene
[{"op":"add","node":{"id":"Ball","kind":"mesh","mat":"Porcelain","geo":{"type":"sphere","radius":0.6}}},{"op":"key","id":"Ball","keys":[{"f":0,"p":[0,0,0]},{"f":24,"p":[0,1,0]}]}]
Inspect with openweld_preview, fix issues, then openweld_export with {"name":"model.glb"}.
• Realistic models use openweld_realism plan → build or refine → review.
• Use {"name":"game.zip","gamePack":true} for checked assets. See game for budgets and finishing for cuts, captions and masters.
• Use openweld_cad for dimensioned parts. See cad for STEP, IGES and DXF.
• See fabrication for shell lofts, formed panels, surface maps and detail baking. See flight for trajectories.
• Sprites use openweld_export {"name":"swim.zip","sprites":true}. One clip, eight directions, transparent PNG and JSON.
• Direct shots with {"op":"shot","time":0,"props":{"aim":[0,0,0],"field":3}}. Preview with {"filmTime":0}. Edit notes with phrase. See director and sound.
• Use openweld_review film for beats, coverage and looks (see cinema), or camera, motion, mix and match. See lab for simulation, procedural worlds and games.
• openweld_sound {"action":"produce","producer":{"source":"new"}} previews A/B. See sound for feedback, compose, design and WAV export.
Use openweld_guide with one topic from ${Object.keys(topics).join(', ')}. Request full only for the full manual.`
export function guide(topic = 'quick', load) {
  if (topic === 'quick') return quickGuide
  if (topic === 'full') return load()
  if (!Object.hasOwn(topics, topic))
    throw Error('Choose quick, ' + Object.keys(topics).join(', ') + ' or full')
  const section = load()
    .split(/^## /m)
    .find((text) => text.split('\n')[0].trim() === topics[topic])
  if (!section) throw Error('Topic unavailable. Request full.')
  return '## ' + section.trim()
}
export function compactScene(doc, offset = 0) {
  if (!Number.isInteger(offset) || offset < 0) throw Error('Use a nonnegative node offset')
  return {
    name: doc.name,
    total: doc.nodes.length,
    nodes: doc.nodes.slice(offset, offset + 16).map((n) => [n.id, n.geo?.type ?? n.kind, n.parent ?? null]),
    nextOffset: offset + 16 < doc.nodes.length ? offset + 16 : null,
    materials: Object.keys(doc.materials).slice(0, 24),
    clips: doc.clips.slice(0, 8).map((c) => [c.name, c.end, c.fps]),
    tracks: doc.production?.tracks.map((t) => [t.id, t.cues.length]) ?? [],
    next: doc.nodes.length
      ? 'Preview, or edit a few IDs with openweld_apply.'
      : 'Build with openweld_apply or openweld_realism, or start audio with openweld_sound.',
  }
}
// Limit the advertised vocabulary for clients with small context windows.
// The full protocol stays available for clients requesting advanced tools.
const fields = {
  read: 'ids offset',
  guide: 'topic',
  cad: 'action revision id name profile position color',
  apply: 'operations revision dryRun',
  preview: 'view frame filmTime sprites shading projection width height',
  export:
    'name part dimensions bitrate gamePack triangleBudget optimize audio finish sidecars sprites directions count shading projection width height mode fps sound',
  sound: 'action revision recipe producer includeAudio start takeId choice replace style effects parts seconds bpm form chords motif saturation truePeak grit spill liveRoom humanize swing seed energy transpose',
  review: 'action revision ids apply actors beats coverage look fromDialogue',
  realism: 'action subject operations revision photoIndex commit proof detail',
  undo: 'revision',
}
export function compactTools(tools) {
  return tools.flatMap((t) => {
    const names = fields[t.name.slice('openweld_'.length)]
    if (!names) return []
    const properties = Object.fromEntries(names.split(' ').map((k) => [k, t.inputSchema.properties[k]]))
    return [
      { ...t, description: t.description.split('. ')[0], inputSchema: { ...t.inputSchema, properties } },
    ]
  })
}
