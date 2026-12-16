import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { blank, readTransform, deg, key } from './engine.js'
const asArrays = (attr) =>
  Array.from({ length: attr.count }, (_, i) =>
    Array.from({ length: attr.itemSize }, (_, j) => attr.getComponent(i, j)),
  )
const clean = (str) =>
  String(str || '')
    .replace(/[^a-z0-9_-]/gi, '_')
    .slice(0, 90)
function imageData(t) {
  const cv = document.createElement('canvas'),
    im = t.image
  cv.width = im.width
  cv.height = im.height
  cv.getContext('2d').drawImage(im, 0, 0)
  return cv.toDataURL('image/png')
}
// Keep original image bytes where available. Drawing through a canvas can turn
// a compressed scan into many megabytes of PNG and lose color precision.
async function embeddedMaps(gltf) {
  const { parser } = gltf
  const result = new Map()
  const entries = new Map()
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return
    for (const mat of [o.material].flat()) for (const tex of Object.values(mat)) {
      if (!tex?.isTexture) continue
      const i = parser.associations.get(tex)?.textures
      const image = parser.json.images?.[parser.json.textures?.[i]?.source]
      if (image?.bufferView == null || !/^image\/(png|jpeg|webp)$/.test(image.mimeType)) continue
      entries.set(tex.source, image)
    }
  })
  await Promise.all([...entries].map(async ([source, image]) => {
    const buf = await parser.getDependency('bufferView', image.bufferView)
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(new Blob([buf], { type: image.mimeType }))
    })
    result.set(source, data)
  }))
  return result
}
export async function readAsset(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  let images = new Map()
  let root,
    clips = []
  if (['json', 'openweld', 'voidweld', 'astra'].includes(ext)) return JSON.parse(await file.text())
  if (ext === 'obj') root = new OBJLoader().parse(await file.text())
  else if (ext === 'stl')
    root = new T.Mesh(new STLLoader().parse(await file.arrayBuffer()), new T.MeshStandardMaterial())
  else if (ext === 'glb') {
    let manager = new T.LoadingManager()
    manager.setURLModifier((url) => {
      if (!/^(blob:|data:)/.test(url)) throw Error('Use self-contained GLB assets')
      return url
    })
    let gltf = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '')
    images = await embeddedMaps(gltf)
    root = gltf.scene
    clips = gltf.animations
  } else throw Error('Choose a GLB, OBJ, STL or OpenWeld scene')
  const doc = blank()
  doc.name = file.name.replace(/\.[^.]+$/, '')
  let ids = new Map(),
    mats = new Map(),
    seen = new Set()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    let id = clean(o.name) || 'Node_' + ids.size
    if (id in Object.prototype || seen.has(id)) id = 'Node_' + ids.size + '_' + id
    while (seen.has(id)) id += '_'
    ids.set(o, id)
    seen.add(id)
  })
  function material(m) {
    if (mats.has(m)) return mats.get(m)
    let id = clean(m?.name) || 'Surface'
    while (id in doc.materials) id += '_'
    let entry = {
      color: '#' + (m?.color?.getHexString() || 'dddddd'),
      roughness: m?.roughness ?? 0.5,
      metalness: m?.metalness ?? 0,
      opacity: m?.opacity ?? 1,
      double: m?.side === T.DoubleSide,
      clearcoat: m?.clearcoat,
      clearcoatRoughness: m?.clearcoatRoughness,
      sheen: m?.sheen,
      sheenColor: m?.sheenColor && '#' + m.sheenColor.getHexString(),
      sheenRoughness: m?.sheenRoughness,
      specularIntensity: m?.specularIntensity,
      specularColor: m?.specularColor && '#' + m.specularColor.getHexString(),
      thickness: m?.thickness,
      alphaTest: m?.alphaTest,
      transparent: m?.transparent,
      aoIntensity: m?.aoMapIntensity,
      normalGainY: m?.normalScale?.y,
      transmission: m?.transmission,
      ior: m?.ior,
      emissive: '#' + (m?.emissive?.getHexString() || '000000'),
      glow: m?.emissiveIntensity,
      flipY: m?.map?.flipY ?? false,
    }
    for (let k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap'])
      if (m?.[k]) {
        const t = m[k]
        entry[k] = images.get(t.source) ?? imageData(t)
        if (t.channel) (entry.channels ??= {})[k] = t.channel
      }
    const tex = m?.map || m?.normalMap || m?.roughnessMap || m?.metalnessMap || m?.aoMap
    if (tex)
      Object.assign(entry, {
        repeat: tex.repeat.toArray(),
        offset: tex.offset.toArray(),
        rotation: (tex.rotation * 180) / Math.PI,
        normalGain: m.normalScale?.x ?? 1,
      })
    doc.materials[id] = entry
    mats.set(m, id)
    return id
  }
  root.traverse((o) => {
    const id = ids.get(o),
      n = {
        id,
        kind: o.isMesh
          ? 'mesh'
          : o.isBone || o.userData.openweldBone || o.userData.voidweldBone || o.userData.astraBone
            ? 'bone'
            : o.isCamera
              ? 'camera'
              : o.isLight
                ? 'light'
                : 'group',
        parent: ids.get(o.parent),
        ...readTransform(o),
      }
    if (o.isMesh) {
      if (o.isInstancedMesh) throw Error('Bake instances before importing')
      const g = o.geometry,
        a = g.attributes
      n.geo = {
        type: 'mesh',
        vertices: asArrays(a.position),
        indices: g.index ? Array.from(g.index.array) : undefined,
        uv: a.uv ? asArrays(a.uv) : undefined,
        normals: a.normal ? asArrays(a.normal) : undefined,
        colors: a.color ? asArrays(a.color) : undefined,
        tangents: a.tangent ? asArrays(a.tangent) : undefined,
        uv1: a.uv1 ? asArrays(a.uv1) : undefined,
        comb: a._owcomb ? asArrays(a._owcomb) : undefined,
      }
      if (o.userData.openweldFur) n.fur = o.userData.openweldFur
      if (o.morphTargetInfluences?.length) {
        n.w = o.morphTargetInfluences.slice()
        const targets = Object.entries(o.morphTargetDictionary || {}).reduce((out, [name, i]) => {
          out[i] = name
          return out
        }, [])
        n.geo.shapes = g.morphAttributes.position.map((a, i) => ({
          name: targets[i] || a.name || id + '_Shape' + i,
          delta: asArrays(a).map((row, j) =>
            g.morphTargetsRelative ? row : row.map((v, k) => v - n.geo.vertices[j][k]),
          ),
        }))
      }
      if (Array.isArray(o.material)) {
        n.kind = 'group'
        for (let [j, grp] of g.groups.entries()) {
          let geo = {
            ...n.geo,
            indices: (n.geo.indices || n.geo.vertices.map((_, i) => i)).slice(grp.start, grp.start + grp.count),
          }
          doc.nodes.push({
            id: id + '_part' + j,
            parent: id,
            kind: 'mesh',
            geo,
            mat: material(o.material[grp.materialIndex]),
          })
        }
        delete n.geo
      } else n.mat = material(o.material)
      if (o.isSkinnedMesh) {
        const index = asArrays(a.skinIndex),
          weight = asArrays(a.skinWeight)
        n.skin = {
          bones: o.skeleton.bones.map((b) => ids.get(b)),
          inverses: o.skeleton.boneInverses.map((x) => x.toArray()),
          weights: index.map((row, i) => row.map((j, k) => [j, weight[i][k]]).filter((p) => p[1] > 0)),
        }
      }
    }
    if (o.isCamera) n.fov = o.fov
    if (o.isLight)
      Object.assign(n, {
        light: o.isDirectionalLight ? 'sun' : 'point',
        color: '#' + o.color.getHexString(),
        power: o.intensity,
      })
    doc.nodes.push(n)
  })
  // Prefer current metadata when importing exports from either generation.
  const meta = root.userData || {}
  const openweldGroups = meta.openweldGroups ?? meta.voidweldGroups ?? meta.astraGroups
  const openweldFollow = meta.openweldFollow ?? meta.voidweldFollow ?? meta.astraFollow
  const openweldAnchor = meta.openweldAnchor ?? meta.voidweldAnchor ?? meta.astraAnchor
  if (typeof openweldFollow === 'string' && seen.has(openweldFollow)) doc.follow = openweldFollow
  if (openweldGroups && typeof openweldGroups === 'object') {
    const names = new Set(doc.nodes.flatMap((n) => n.geo?.shapes?.map((s) => s.name) || []))
    const groups = Object.fromEntries(
      Object.entries(openweldGroups)
        .filter(([, list]) => Array.isArray(list))
        .map(([group, list]) => [group, list.filter((name) => names.has(name))])
        .filter(([, list]) => list.length),
    )
    if (Object.keys(groups).length)
      doc.performance = {
        groups,
        ...(typeof openweldAnchor === 'string' && seen.has(openweldAnchor) ? { anchor: openweldAnchor } : {}),
      }
  }
  if (clips.length) doc.clips = []
  for (let [j, a] of clips.entries()) {
    let name = a.name || 'Clip ' + j
    while (doc.clips.some((c) => c.name === name)) name += '_'
    const timing = meta.openweldTiming ?? meta.voidweldTiming ?? meta.astraTiming
    const hint = Array.isArray(timing) && timing.find((t) => t?.name === a.name)
    const exact =
      hint &&
      Number.isFinite(hint.fps) &&
      hint.fps >= 1 &&
      hint.fps <= 240 &&
      Number.isInteger(hint.end) &&
      hint.end > 0 &&
      hint.end <= 36000 &&
      Math.abs(hint.end / hint.fps - a.duration) < 0.0001
    const fps = exact ? hint.fps : 30,
      c = { name, fps, end: exact ? hint.end : Math.max(1, Math.round(a.duration * fps)), keys: {} }
    for (let track of a.tracks) {
      const p = T.PropertyBinding.parseTrackName(track.name),
        obj = T.PropertyBinding.findNode(root, p.nodeName),
        id = ids.get(obj),
        ch = { quaternion: 'r', position: 'p', scale: 's', morphTargetInfluences: 'w' }[p.propertyName]
      if (!id || !ch) continue
      let interpolator = track.createInterpolant(),
        prev
      for (let f = 0; f <= c.end; f++) {
        let vals = Array.from(interpolator.evaluate(f / fps))
        if (ch === 'r') {
          vals = deg(new T.Euler().setFromQuaternion(new T.Quaternion(...vals)))
          if (prev) vals = vals.map((v, k) => v + 360 * Math.round((prev[k] - v) / 360))
          prev = vals
        }
        key(c, id, { f, [ch]: vals })
      }
    }
    doc.clips.push(c)
  }
  return doc
}
