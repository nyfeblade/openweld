import { measureAtlas } from './realism/atlas.js'
import { auditSurfaces } from './realism/audit.js'
import { Box3, Vector3, AnimationMixer, LoadingManager } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { zipSync, strToU8 } from 'fflate'
import { gameBinary } from './gameMesh.js'
import { dispose } from './engine.js'
import { spriteSheet, spriteBytes } from './sprites.js'
import { mix, wav } from './studio/audio.js'
import { compile } from './studio/plan.js'
import { assembleCaptions, captionFile } from './finish/captions.js'
import { dialogueCues } from './finish/timeline.js'
const json = (x) => strToU8(JSON.stringify(x, null, 2))

// Three encodes PNGs concurrently. Their completion order determines which
// image buffer lands first. Canonicalize the dedicated image suffix only.
// Leave other GLBs (shared, interleaved or externally encoded views) alone.
function imageSuffix(model) {
  const { images, bufferViews, buffers } = model
  if (!bufferViews || !images || images.length < 2 || buffers?.length !== 1) return
  const first = bufferViews.length - images.length
  if (first < 0 || images.every((im, i) => im.bufferView === first + i)) return
  const indices = new Set(images.map((im) => im.bufferView))
  if (
    indices.size !== images.length ||
    model.accessors?.some((a) =>
      [a.bufferView, a.sparse?.indices?.bufferView, a.sparse?.values?.bufferView].some((v) => v >= first),
    )
  )
    return
  const begin = bufferViews[first].byteOffset ?? 0
  let offset = begin
  for (let i = first; i < bufferViews.length; i++) {
    const view = bufferViews[i]
    if (
      !indices.has(i) ||
      view.buffer !== 0 ||
      view.extensions ||
      view.target ||
      view.byteStride ||
      (view.byteOffset ?? 0) !== offset ||
      !Number.isInteger(view.byteLength) ||
      view.byteLength <= 0
    )
      return
    offset += Math.ceil(view.byteLength / 4) * 4
  }
  if (offset !== Math.ceil(buffers[0].byteLength / 4) * 4) return
  const chunks = images.map((im) => bufferViews[im.bufferView])
  offset = begin
  for (const [i, view] of chunks.entries()) {
    bufferViews[first + i] = { ...view, byteOffset: offset }
    images[i].bufferView = first + i
    offset += Math.ceil(view.byteLength / 4) * 4
  }
  return (from, to) => {
    let dest = begin
    for (const view of chunks) {
      const start = view.byteOffset ?? 0,
        n = Math.ceil(view.byteLength / 4) * 4
      to.set(from.subarray(start, start + n), dest)
      dest += n
    }
  }
}

// Keep the reusable model independent of the original lighting rig. Keep
// node indices (and any joint/animation references to those nodes) stable.
export function gameModel(raw) {
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  if (
    v.getUint32(0, true) !== 0x46546c67 ||
    v.getUint32(4, true) !== 2 ||
    v.getUint32(8, true) !== raw.length
  )
    throw Error('Incomplete GLB')
  const end = 20 + v.getUint32(12, true)
  const model = JSON.parse(new TextDecoder().decode(raw.subarray(20, end)))
  const remove = (item, name) => {
    if (!item.extensions) return
    delete item.extensions[name]
    if (!Object.keys(item.extensions).length) delete item.extensions
  }
  for (const n of model.nodes ?? []) {
    remove(n, 'KHR_lights_punctual')
    delete n.camera
  }
  delete model.cameras
  remove(model, 'KHR_lights_punctual')
  // Some exporters request a bump extension even for a scale with no map.
  let bump = false
  for (const m of model.materials ?? []) {
    const film = m.extensions?.KHR_materials_iridescence
    if (film && !film.iridescenceThicknessTexture) delete film.iridescenceThicknessMinimum
    if (m.extensions?.EXT_materials_bump?.bumpTexture) bump = true
    else remove(m, 'EXT_materials_bump')
  }
  for (const name of ['extensionsUsed', 'extensionsRequired']) {
    if (!model[name]) continue
    model[name] = model[name].filter(
      (k) => k !== 'KHR_lights_punctual' && (bump || k !== 'EXT_materials_bump'),
    )
    if (!model[name].length) delete model[name]
  }
  if (model.buffers?.some((b) => b.uri) || model.images?.some((im) => im.bufferView === undefined))
    throw Error('Embed textures and buffers before packaging')
  const reorder = imageSuffix(model)
  const head = strToU8(JSON.stringify(model))
  const padded = Math.ceil(head.length / 4) * 4
  const file = new Uint8Array(20 + padded + raw.length - end)
  file.set(raw.subarray(0, 20))
  file.fill(32, 20, 20 + padded)
  file.set(head, 20)
  file.set(raw.subarray(end), 20 + padded)
  if (reorder) reorder(raw.subarray(end + 8), file.subarray(28 + padded))
  const out = new DataView(file.buffer)
  out.setUint32(8, file.length, true)
  out.setUint32(12, padded, true)
  return { model, file }
}

// Test a clean reader on the actual binary rather than inspecting only
// the editor scene. No requests for external textures or other resources.
export async function inspectGameModel({ model, file }, doc, budget = 100000) {
  if (!Number.isInteger(budget) || budget < 1) throw Error('Set a positive integer triangle budget')
  const manager = new LoadingManager()
  let lostTexture = false
  manager.onError = () => {
    lostTexture = true
  }
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:')) throw Error('Expected embedded textures')
    return url
  })
  const gltf = await new GLTFLoader(manager).parseAsync(file.buffer, '')
  const root = gltf.scene
  let meshes = 0,
    triangles = 0,
    vertices = 0,
    skinned = 0,
    morphs = 0,
    maxInfluences = 0
  const materials = new Set(),
    joints = new Set(),
    warnings = []
  const packed = new Set(doc.nodes.filter((n) => n.geo?.atlas).map((n) => n.id))
  const atlases = []
  const mixer = new AnimationMixer(root)
  try {
    if (lostTexture) throw Error('One or more embedded images failed to decode')
    root.updateMatrixWorld(true)
    root.traverse((o) => {
      if (!o.isMesh) return
      meshes++
      const g = o.geometry,
        p = g.attributes.position
      vertices += p.count
      triangles += (g.index ?? p).count / 3
      morphs += o.morphTargetInfluences?.length ?? 0
      for (const a of [
        p,
        g.attributes.normal,
        g.attributes.uv,
        g.attributes.tangent,
        ...(g.morphAttributes.position ?? []),
      ])
        if (a && !a.array.every(Number.isFinite)) throw Error('Invalid vertex data on ' + o.name)
      if (g.index && g.index.array.some((i) => i >= p.count)) throw Error('Invalid triangle on ' + o.name)
      if (packed.has(o.name)) {
        const check = measureAtlas(g.attributes.uv, g.index?.array)
        if (check.folds) throw Error('Atlas folded on ' + o.name + '. Increase the triangle budget.')
        atlases.push({ id: o.name, ...check })
        packed.delete(o.name)
      }
      for (const m of [o.material].flat()) {
        materials.add(m)
        if (m.normalMap && !g.attributes.tangent)
          warnings.push(o.name + ' needs an exported tangent basis for its normal map.')
        if ((m.map || m.normalMap || m.roughnessMap || m.emissiveMap) && !g.attributes.uv)
          warnings.push(o.name + ' needs UVs for its textures.')
      }
      if (!o.isSkinnedMesh) return
      skinned++
      const { skinIndex: ids, skinWeight: weights } = g.attributes
      if (!ids || !weights || weights.count !== p.count || ids.count !== p.count)
        throw Error('Incomplete skin on ' + o.name)
      for (const b of o.skeleton.bones) joints.add(b)
      for (let i = 0; i < p.count; i++) {
        let sum = 0,
          n = 0
        for (let j = 0; j < 4; j++) {
          const w = weights.getComponent(i, j)
          if (!Number.isFinite(w) || w < 0 || !o.skeleton.bones[ids.getComponent(i, j)])
            throw Error('Invalid skin influence on ' + o.name)
          sum += w
          if (w > 0) n++
        }
        if (Math.abs(sum - 1) > 0.001) throw Error('Skin weights must sum to one on ' + o.name)
        maxInfluences = Math.max(n, maxInfluences)
      }
    })
    if (packed.size) throw Error('Missing packed surface ' + [...packed].join(', '))
    if (!meshes || !Number.isInteger(triangles) || triangles <= 0)
      throw Error('The game model needs triangles')
    if (skinned !== doc.nodes.filter((n) => n.skin).length)
      throw Error('Missing skinned surfaces after GLB import')
    const bounds = new Box3().setFromObject(root)
    const clips = []
    for (const clip of gltf.animations) {
      if (!(clip.duration > 0) || clip.tracks.some((t) => !t.values.every(Number.isFinite)))
        throw Error('Invalid animation ' + clip.name)
      const action = mixer.clipAction(clip).play()
      for (const t of [0, 0.33, 0.73]) {
        mixer.setTime(clip.duration * t)
        root.updateMatrixWorld(true)
        root.traverse((o) => {
          if (!o.matrixWorld.elements.every(Number.isFinite)) throw Error('Non-finite pose in ' + clip.name)
        })
      }
      action.stop()
      clips.push({ name: clip.name, seconds: clip.duration, tracks: clip.tracks.length })
    }
    for (const clip of doc.clips)
      if (Object.values(clip.keys).some((keys) => keys.length) && !clips.some((c) => c.name === clip.name))
        throw Error('Missing clip ' + clip.name)
    if (triangles > budget)
      warnings.push(
        triangles +
          ' triangles exceed the selected budget of ' +
          budget +
          '. Profile this model on the target device.',
      )
    if (doc.nodes.some((n) => n.visible === false))
      warnings.push('Hidden source nodes are included in GLB. Remove unused geometry before shipping.')
    if (doc.production?.actors?.length)
      warnings.push('Director gestures are film-only. Key the underlying clip for in-game performances.')
    if (doc.production)
      warnings.push('Director grading, camera edits, titles and particles stay in the film renderer.')
    if (Object.values(doc.materials).some((m) => m.water || m.additive || m.bumpMap))
      warnings.push('Rebuild water, additive blending and height-map effects in the target shader as needed.')
    const size = bounds.getSize(new Vector3()).toArray()
    if (!size.every(Number.isFinite) || Math.max(...size) === 0) throw Error('Empty model bounds')
    return {
      file: 'model.glb',
      axis: 'Y up',
      units: 'meters',
      size,
      meshes,
      triangles,
      triangleBudget: budget,
      ...(atlases.length ? { atlases } : {}),
      vertices,
      skinned,
      joints: joints.size,
      maxInfluences,
      morphs,
      materials: materials.size,
      ...auditSurfaces(materials, doc, warnings),
      embeddedImages: model.images?.length ?? 0,
      extensions: model.extensionsUsed ?? [],
      clips,
      warnings: [...new Set(warnings)],
    }
  } finally {
    mixer.stopAllAction()
    mixer.uncacheRoot(root)
    const maps = new Set()
    for (const m of materials) for (const t of Object.values(m)) if (t?.isTexture) maps.add(t)
    for (const t of maps) t.image?.close?.()
    dispose({ root, mats: Object.fromEntries([...materials].map((m, i) => [i, m])), geos: new Map() })
  }
}

export async function gamePack(view, options = {}, progress = () => {}) {
  await Promise.all(view.pending)
  const doc = view.model.doc
  progress('Checking the exported GLB…')
  const { raw, total, skip } = await gameBinary(
    view.model,
    options.triangleBudget ?? 100000,
    options.optimize === true,
  )
  const asset = gameModel(raw)
  const manifest = await inspectGameModel(asset, doc, options.triangleBudget)
  manifest.sourceTriangles = total
  manifest.reduced = manifest.triangles < total
  if (skip) manifest.warnings.push(skip)
  const files = { 'model.glb': asset.file }
  if (options.sprites) {
    progress('Rendering sprite atlas…')
    const sheet = await spriteSheet(view, options)
    const m = sheet.meta
    files['sprites.png'] = await spriteBytes(sheet, false)
    files['sprites.json'] = json({
      ...m,
      origin: 'top-left',
      pivot: [0.5, 0.5],
      playbackFps: m.columns / m.loopSeconds,
    })
    manifest.sprites = {
      image: 'sprites.png',
      data: 'sprites.json',
      directions: m.rows,
      frames: m.columns,
      seconds: m.loopSeconds,
    }
  }
  if (doc.production && options.audio !== false) {
    const plan = compile(doc)
    if (plan.tracks.length) {
      progress('Bouncing stereo audio…')
      const printed = mix(plan)
      files['mix.wav'] = wav(printed.audio, { pcm16: true })
      manifest.audio = {
        file: 'mix.wav',
        rate: 48000,
        channels: 2,
        pcmBits: 16,
        seconds: plan.seconds,
        peakDb: printed.report.peakDB,
        loop: !!plan.loop,
      }
      if (printed.report.peakDB <= -90)
        manifest.warnings.push('Audio is silent. Check mute and solo settings.')
    }
    const cues = assembleCaptions(doc.production.captions ?? dialogueCues(plan), [], plan.seconds)
    if (cues.length) {
      files['captions.vtt'] = strToU8(captionFile(cues, 'vtt'))
      manifest.captions = 'captions.vtt'
    }
  }
  files['manifest.json'] = json(manifest)
  files['Readme.txt'] = strToU8(
    'Import model.glb as a glTF 2.0 asset. Allow embedded textures, skins and animation clips. Lighting, cameras and collision are separate. See manifest.json for animation names, scale, budgets and warnings.\n' +
      (manifest.sprites
        ? 'Split sprites.png using the top-left pixel rectangles in sprites.json. Play left to right. Rows select view angle.\n'
        : '') +
      (manifest.audio ? 'Import mix.wav as 48 kHz stereo PCM. Audition loop seams in your engine.\n' : ''),
  )
  return { manifest, bytes: zipSync(files, { level: 0 }) }
}
