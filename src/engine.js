import { validateFlex, bindFlex, flexChannels } from './lab/flex.js'
import { unwrap, checkAtlas, atlasSource } from './realism/atlas.js'
import { bakeWeather } from './realism/weather.js'
import { bakeDetail } from './realism/transfer.js'
import { panel, boxUV, shell } from './realism/panel.js'
import { checkSurface, applySurface } from './realism/surface.js'
import { bakeFlight } from './lab/flight.js'
import { anatomy, sweep, rigChain, cleanFaces } from './realism/forms.js'
import { dandelionGeometry } from './dandelion.js'
import { phrase } from './studio/phrase.js'
import { editProduction, validateProduction } from './studio/plan.js'
import { capture, instantiate } from './studio/library.js'
import { makeAssembly } from './assembly.js'
import { bakeDermis } from './dermis.js'
import { smile } from './smile.js'
import { monotone } from './kinetics.js'
import { bakeMuscles } from './fascia.js'
import { recruit } from './tissue.js'
import { checkFur } from './realism/fur.js'
import { groomGeometry, checkGroom } from './fibers.js'
import { aim, followLids } from './attention.js'
import { compileDrivers, resolvePose, gesture } from './performance.js'
import { portableScene } from './portable.js'
import { drape, fabricPanel } from './drape.js'
import { motionPlayer } from './cache.js'
import { editChannels, channelBindings } from './channels.js'
import { navigate } from './lab/navigation.js'
import { simulate } from './lab/physics.js'
import { validateGame } from './lab/game.js'
import { terrain, arbor, scatter } from './lab/biome.js'
export { channelBindings }
import { refine } from './refine.js'
import { refit, proportions, measures } from './fit.js'
export { measures }
import * as T from 'three'
import { FontLoader } from 'three/addons/loaders/FontLoader.js'
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js'
import typeface from 'three/examples/fonts/helvetiker_bold.typeface.json' with { type: 'json' }
const font = new FontLoader().parse(typeface)
import { bake } from './finish.js'
import { volume, addShapes } from './sculpt.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { Brush, Evaluator, SUBTRACTION, ADDITION, INTERSECTION } from 'three-bvh-csg'
import { LoopSubdivision } from 'three-subdivide'
export const D = Math.PI / 180,
  rad = (v) => v.map((x) => x * D),
  deg = (v) =>
    v
      .toArray()
      .slice(0, 3)
      .map((x) => x / D),
  V = (a) => new T.Vector3(...a),
  vec = (v, n = 3) => Array.isArray(v) && v.length === n && v.every(Number.isFinite)
export const blank = () => ({
  version: 1,
  name: 'Untitled',
  nodes: [],
  materials: { Porcelain: { color: '#e3e6ee', roughness: 0.32 } },
  clips: [{ name: 'Take 01', fps: 24, end: 96, keys: {} }],
})
export const clone = structuredClone
const requireOk = (cond, msg) => {
  if (!cond) throw Error(msg)
}
const ID = /^[A-Za-z0-9_-]{1,120}$/
const valid = (id) => typeof id === 'string' && ID.test(id) && !(id in Object.prototype)
const flat = (a) => (Array.isArray(a[0]) ? a.flat() : a)
const count = (n, min = 1, max = 1024) => {
  requireOk(Number.isInteger(n) && n >= min && n <= max, 'Invalid segment count ' + n)
  return n
}
function loft(rings, seg, power = 2, caps = true) {
  const a = [],
    uv = [],
    idx = [],
    powerFn = (x) => Math.sign(x) * Math.abs(x) ** (2 / power)
  requireOk(rings.length > 1 && rings.length * seg < 2000000, 'Invalid loft')
  for (let j = 0; j < rings.length; j++) {
    const [y, xr, zr = xr, x = 0, z = 0] = rings[j]
    for (let i = 0; i <= seg; i++) {
      const t = (i * Math.PI * 2) / seg
      a.push(x + xr * powerFn(Math.sin(t)), y, z + zr * powerFn(Math.cos(t)))
      uv.push(i / seg, j / (rings.length - 1))
      if (i && j) {
        let h = j * (seg + 1) + i,
          k = h - seg - 1
        idx.push(k - 1, k, h, h, h - 1, k - 1)
      }
    }
  }
  if (caps)
    for (let i = 1; i < seg - 1; i++) {
      let k = (rings.length - 1) * (seg + 1)
      idx.push(0, i + 1, i, k, k + i, k + i + 1)
    }
  let g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(a, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const n = g.attributes.normal
  for (let j = 0; j < rings.length; j++) {
    let i = j * (seg + 1),
      v = new T.Vector3()
        .fromBufferAttribute(n, i)
        .add(new T.Vector3().fromBufferAttribute(n, i + seg))
        .normalize()
    n.setXYZ(i, ...v)
    n.setXYZ(i + seg, ...v)
  }
  return g
}
export function geometry(d, depth = 0) {
  requireOk(depth < 12, 'Geometry nested too deeply')
  let {
    type,
    size = [1, 1, 1],
    radius = 0.5,
    height = 1,
    segments = 40,
    points,
    vertices,
    faces,
    uv,
    indices,
    normals,
    detail = 2,
  } = d
  count(segments, 3)
  count(detail, 0, 32)
  let g
  switch (type) {
    case 'terrain':
      g = terrain(d)
      break
    case 'arbor':
      g = arbor(d)
      break
    case 'scatter':
      return geometry({ ...d, type: 'array', source: d.source, copies: scatter(d) }, depth)
    case 'anatomy':
    case 'sweep': {
      const data =
        type === 'anatomy'
          ? anatomy(d)
          : sweep(d.points, d.radii, d.rows, segments, { cap: d.caps !== false })
      g = geometry(data, depth + 1)
      const n = g.attributes.normal
      for (let i = 0; i < (d.rows ?? (type === 'anatomy' ? 84 : 36)) + 1; i++) {
        const a = i * ((d.segments ?? (type === 'anatomy' ? 64 : 40)) + 1),
          b = a + (d.segments ?? (type === 'anatomy' ? 64 : 40))
        const normal = new T.Vector3()
          .fromBufferAttribute(n, a)
          .add(new T.Vector3().fromBufferAttribute(n, b))
          .normalize()
        n.setXYZ(a, ...normal)
        n.setXYZ(b, ...normal)
      }
      break
    }
    case 'dandelion':
      g = dandelionGeometry(d)
      break
    case 'groom':
      g = groomGeometry(d)
      break
    case 'sculpt':
      g = volume(d)
      break
    case 'text':
      requireOk(typeof d.text === 'string' && d.text.length < 2048, 'Text is missing or too long')
      g = new TextGeometry(d.text, {
        font,
        size: d.fontSize ?? 0.25,
        depth: d.depth ?? 0.025,
        curveSegments: d.curves ?? 5,
        bevelEnabled: !!d.bevel,
        bevelThickness: d.bevel,
        bevelSize: d.bevel,
        bevelSegments: detail,
      })
      g.center()
      break
    case 'box':
      g = new T.BoxGeometry(...size)
      break
    case 'round':
      g = new RoundedBoxGeometry(...size, Math.min(detail, 12), d.radius ?? 0.1)
      break
    case 'sphere':
      g = new T.SphereGeometry(radius, segments, Math.ceil(segments * 0.66))
      break
    case 'ico':
      g = new T.IcosahedronGeometry(radius, detail)
      break
    case 'plane':
      g = new T.PlaneGeometry(size[0], size[1], segments, segments)
      break
    case 'capsule':
      g = new T.CapsuleGeometry(radius, height, Math.ceil(segments / 4), segments)
      break
    case 'cone':
    case 'cylinder':
      g = new T.CylinderGeometry(
        d.top ?? (type === 'cone' ? 0 : radius),
        d.bottom ?? radius,
        height,
        segments,
        d.rows ? count(d.rows) : 1,
        d.open,
      )
      break
    case 'torus':
      g = new T.TorusGeometry(
        radius,
        d.tube ?? 0.12,
        d.sides ? count(d.sides, 3) : 16,
        segments,
        (d.arc ?? 360) * D,
      )
      break
    case 'tube':
      g = new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map(V), !!d.closed),
        segments,
        radius,
        d.sides ? count(d.sides, 3) : 12,
        !!d.closed,
      )
      break
    case 'loft':
      g = loft(d.rings, segments, d.power, d.caps)
      break
    case 'lathe':
      g = new T.LatheGeometry(
        points.map((p) => new T.Vector2(...p)),
        segments,
      )
      break
    case 'shell':
      g = shell(d)
      break
    case 'panel':
      g = panel(d)
      break
    case 'extrude': {
      let shape = new T.Shape(points.map((p) => new T.Vector2(...p)))
      for (let h of d.holes || []) shape.holes.push(new T.Path(h.map((p) => new T.Vector2(...p))))
      g = new T.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: !!d.bevel,
        bevelThickness: d.bevel,
        bevelSize: d.bevel,
        bevelSegments: detail,
      })
      g.translate(0, 0, -height / 2)
      break
    }
    case 'mesh': {
      g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(flat(vertices), 3))
      if (faces) {
        indices = []
        for (let f of faces) for (let i = 2; i < f.length; i++) indices.push(f[0], f[i - 1], f[i])
      }
      if (indices) {
        indices = flat(indices)
        requireOk(
          indices.every((i) => Number.isInteger(i) && i >= 0 && i < g.attributes.position.count),
          'Vertex index out of range',
        )
        g.setIndex(indices)
      }
      if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(flat(uv), 2))
      for (const [field, attr, size] of [
        ['colors', 'color', d.colors?.[0]?.length === 4 ? 4 : 3],
        ['uv1', 'uv1', 2],
        ['tangents', 'tangent', 4],
        ['comb', 'owcomb', 3],
      ]) {
        if (d[field] == null) continue
        const values = d[field]
        requireOk(Array.isArray(values) && values.length === g.attributes.position.count &&
          values.every(row => vec(row, size)), 'Invalid vertex data for ' + field)
        const channel = new T.Float32BufferAttribute(flat(values), size)
        requireOk(channel.array.every(Number.isFinite), 'Invalid ' + field)
        g.setAttribute(attr, channel)
      }
      if (normals) g.setAttribute('normal', new T.Float32BufferAttribute(flat(normals), 3))
      else g.computeVertexNormals()
      break
    }
    case 'boolean': {
      let ev = new Evaluator()
      ev.useGroups = false
      ev.attributes = ['position', 'normal']
      const brush = (part) => {
        let b = new Brush(geometry(part, depth + 1))
        b.updateMatrixWorld()
        return b
      }
      const op = { union: ADDITION, subtract: SUBTRACTION, intersect: INTERSECTION }[d.mode]
      requireOk(op !== undefined, 'Use union, subtract or intersect')
      g = ev.evaluate(brush(d.a), brush(d.b), op).geometry
      break
    }
    case 'array': {
      // Bake repeated details to one indexed draw while keeping transforms editable in JSON.
      const { copies } = d
      requireOk(Array.isArray(copies) && copies.length && copies.length <= 20000, 'Use 1–20000 copies')
      const source = geometry(d.source, depth + 1),
        a = source.attributes,
        n = a.position.count
      requireOk(
        n * copies.length <= 2000000 &&
          (source.index?.count ?? n) * copies.length <= 12000000 &&
          !source.morphAttributes.position,
        'Use a smaller static array source',
      )
      const verts = new Float32Array(n * copies.length * 3),
        norms = new Float32Array(verts.length)
      const tex = a.uv && new Float32Array(n * copies.length * 2)
      const indices = source.index && new Uint32Array(source.index.count * copies.length)
      const v = new T.Vector3(),
        m = new T.Matrix4(),
        normal = new T.Matrix3()
      for (const [i, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] }] of copies.entries()) {
        requireOk(vec(p) && vec(r) && vec(s) && s.every((x) => x > 0), 'Invalid array transform')
        m.makeRotationFromEuler(new T.Euler(...rad(r)))
          .scale(V(s))
          .setPosition(...p)
        normal.getNormalMatrix(m)
        for (let j = 0; j < n; j++) {
          v.fromBufferAttribute(a.position, j)
            .applyMatrix4(m)
            .toArray(verts, (n * i + j) * 3)
          v.fromBufferAttribute(a.normal, j)
            .applyNormalMatrix(normal)
            .toArray(norms, (n * i + j) * 3)
        }
        if (tex) tex.set(a.uv.array, i * n * 2)
        if (indices)
          for (let k = 0; k < source.index.count; k++)
            indices[i * source.index.count + k] = source.index.getX(k) + n * i
      }
      g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(verts, 3))
      g.setAttribute('normal', new T.BufferAttribute(norms, 3))
      if (tex) g.setAttribute('uv', new T.BufferAttribute(tex, 2))
      if (indices) g.setIndex(new T.BufferAttribute(indices, 1))
      source.dispose()
      break
    }
    case 'merge': {
      const parts = d.parts.map((part) => {
        let p = geometry(part, depth + 1)
        if (p.index) p = p.toNonIndexed()
        p.deleteAttribute('uv')
        return p
      })
      g = mergeGeometries(parts)
      break
    }
    default:
      throw Error('Unknown shape ' + type)
  }
  if (d.smooth) {
    g.deleteAttribute('normal')
    g = mergeVertices(g)
    g.computeVertexNormals()
  }
  if (d.subdivide) {
    count(d.subdivide, 1, 5)
    requireOk((g.index || g.attributes.position).count * 4 ** d.subdivide < 6000000, 'Subdivision too large')
    g = LoopSubdivision.modify(g, d.subdivide, { split: false, uvSmooth: true })
  }
  if (d.twist || d.taper || d.noise || (d.bend && d.type!=='panel')) {
    g.computeBoundingBox()
    let p = g.attributes.position,
      bb = g.boundingBox,
      n = g.attributes.normal
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(p, i),
        t = (v.y - bb.min.y) / Math.max(1e-8, bb.max.y - bb.min.y) - 0.5,
        k = 1 + (d.taper || 0) * t
      v.x *= k
      v.z *= k
      v.applyAxisAngle(new T.Vector3(0, 1, 0), t * D * (d.twist || 0))
      if (d.bend && d.type!=='panel') {
        let r = (bb.max.y - bb.min.y) / (d.bend * D)
        let a = d.bend * t * D
        v.set((r + v.x) * Math.cos(a) - r, (r + v.x) * Math.sin(a) + (bb.min.y + bb.max.y) / 2, v.z)
      }
      if (d.noise) {
        let f = d.frequency || 9
        v.addScaledVector(
          new T.Vector3().fromBufferAttribute(n, i),
          d.noise * Math.sin(v.x * f + 3) * Math.sin(v.y * f + 7) * Math.cos(v.z * f),
        )
      }
      p.setXYZ(i, ...v)
    }
    g.computeVertexNormals()
  }
  if (d.scale) g.scale(...d.scale)
  if (d.rotate) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rad(d.rotate))))
  if (d.offset) g.translate(...d.offset)
  if (d.flat) {
    if (g.index) g = g.toNonIndexed()
    g.computeVertexNormals()
  }
  const p = g.attributes.position
  requireOk(p.count < 5000001, 'Exceeded the 5M vertex limit for a single mesh')
  requireOk(
    p.count > 0 &&
      !(p.count % 1) &&
      !((g.index || p).count % 3) &&
      p.array.every(Number.isFinite) &&
      (!g.attributes.uv || g.attributes.uv.count === p.count) &&
      g.attributes.normal.count === p.count,
    'Invalid or empty geometry',
  )
  if(d.boxUV!=null)g=boxUV(g,d.boxUV)
  if (d.project) {
    g.computeBoundingBox()
    const axes = { xy: [0, 1], xz: [0, 2], yz: [1, 2] }[d.project],
      uv = [],
      v = new T.Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      if (axes) {
        g.boundingBox.getParameter(v, v)
        uv.push(v.getComponent(axes[0]) || 0, v.getComponent(axes[1]) || 0)
      } else if (d.project === 'cylindrical')
        uv.push(
          0.5 + Math.atan2(v.z, v.x) / (2 * Math.PI),
          (v.y - g.boundingBox.min.y) / Math.max(1e-7, g.boundingBox.max.y - g.boundingBox.min.y),
        )
      else {
        v.normalize()
        uv.push(0.5 + Math.atan2(v.z, v.x) / (Math.PI * 2), 0.5 + Math.asin(v.y) / Math.PI)
      }
    }
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  }
  if (d.type === 'mesh') {
    const norm = g.attributes.normal
    for (let i = 0; i < norm.count; i++)
      if (norm.getX(i) ** 2 + norm.getY(i) ** 2 + norm.getZ(i) ** 2 < 1e-10) norm.setXYZ(i, 0, 1, 0)
    norm.applyNormalMatrix(new T.Matrix3())
  }
  if (d.atlas != null) {
    requireOk(!depth && !d.shapes?.length, 'Apply an atlas to the final rigid geometry')
    g = unwrap(g, d.atlas)
  }
  if (d.shapes?.length) addShapes(g, d.shapes)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}
export function validate(s) {
  if (s.production) validateProduction(s.production)
  validateGame(s)
  requireOk(
    s.version === 1 && typeof s.name === 'string' && s.nodes.length < 20000 && s.clips.length,
    'Expected a OpenWeld v1 scene with at least one clip',
  )
  for (let [id, m] of Object.entries(s.materials)) {
    requireOk(valid(id) && /^#[\da-f]{6}$/i.test(m.color), 'Invalid material ' + id)
    if (m.surface) checkSurface(m.surface)
    if (m.ripple != null)
      requireOk(
        Number.isFinite(m.ripple) && m.ripple >= 0 && m.ripple <= 8,
        'Water ripple must be between 0 and 8',
      )
    for (const color of [m.sheenColor, m.specularColor])
      if (color != null) requireOk(/^#[a-f0-9]{6}$/i.test(color), 'Invalid material tint')
    if (m.channels) for (const channel of Object.values(m.channels))
      requireOk(Number.isInteger(channel) && channel >= 0 && channel <= 1, 'Use UV channel 0 or 1')
    for (const k of ['aoIntensity', 'normalGainY', 'thickness'])
      if (m[k] != null) requireOk(Number.isFinite(m[k]), 'Invalid ' + k)
    if (m.offset) requireOk(vec(m.offset, 2), 'Invalid texture offset')
    for (let k of ['rotation', 'normalGain'])
      if (m[k] != null) requireOk(Number.isFinite(m[k]), 'Invalid ' + k)
    if (m.repeat) requireOk(vec(m.repeat, 2), 'Invalid texture repeat')
    for (let k of [
      'roughness',
      'metalness',
      'clearcoat',
      'transmission',
      'opacity',
      'sheen',
      'iridescence',
      'clearcoatRoughness',
      'sheenRoughness',
      'alphaTest',
      'specularIntensity',
    ])
      if (m[k] != null)
        requireOk(m[k] >= 0 && m[k] <= 1 && Number.isFinite(m[k]), id + ' ' + k + ' must be in 0–1')
    for (let k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap'])
      if (m[k])
        requireOk(
          /^data:image\/(png|jpeg|webp);base64,/.test(m[k]),
          'Embed PNG, JPEG or WebP maps as data URIs',
        )
  }
  const map = new Map()
  for (let n of s.nodes) {
    requireOk(valid(n.id) && !map.has(n.id), 'Invalid or duplicate node id ' + n.id)
    requireOk(['mesh', 'group', 'bone', 'light', 'camera'].includes(n.kind), 'Unknown node type ' + n.kind)
    map.set(n.id, n)
    for (let k of ['p', 'r', 's'])
      if (n[k] != null) requireOk(vec(n[k]) && (k !== 's' || !n[k].includes(0)), n.id + ' invalid ' + k)
    if (n.geo?.boxUV != null)
      requireOk(!n.skin && !n.geo.shapes?.length, 'Unwrap before adding skin or shapes')
    if (n.kind === 'camera' && n.aim != null) requireOk(vec(n.aim), 'Invalid camera orbit target')
    if (n.kind === 'camera')
      requireOk((n.fov ?? 40) > 0 && (n.fov ?? 40) < 180, 'FOV must be between 0 and 180')
    if (n.limits)
      requireOk(
        n.limits.length === 2 && n.limits.every((v) => vec(v)),
        'Limits require min and max rotations',
      )
    if (n.motionBudget != null)
      requireOk(
        Number.isInteger(n.motionBudget) && n.motionBudget > 0 && n.motionBudget <= 240,
        'Use 1 to 240 motion targets',
      )
    if (n.motionTolerance != null)
      requireOk(
        Number.isFinite(n.motionTolerance) && n.motionTolerance >= 0,
        'Use a non-negative motion tolerance in metres',
      )
    if (n.fur != null) {
      requireOk(n.kind === 'mesh' && !n.skin && !n.flex && !n.simulation,
        'Surface fur supports static meshes and shape keys')
      checkFur(n.fur)
    }
    if (n.geo?.type === 'groom') checkGroom(n.geo)
    if (n.correctives) compileDrivers(n)
    if (n.flex != null) validateFlex(n)
    if (n.w) requireOk(vec(n.w, shapeCount(n)), 'Invalid shape weights on ' + n.id)
    if (n.kind === 'mesh')
      requireOk(n.geo && Object.hasOwn(s.materials, n.mat), 'Check geometry and material on ' + n.id)
  }
  const materialUsers = new Map()
  for (const n of s.nodes) if (n.kind === 'mesh') materialUsers.set(n.mat, 1 + (materialUsers.get(n.mat) || 0))
  let weatherPixels = 0
  for (let n of s.nodes) {
    if (n.geo?.atlas != null) {
      const a = n.geo.atlas
      checkAtlas(a)
      requireOk(
        n.kind === 'mesh' && !n.simulation && !n.geo.shapes?.length,
        'Use an atlas on meshes without motion caches or morph targets',
      )
      if (a.weather) {
        const m = s.materials[n.mat]
        requireOk(materialUsers.get(n.mat) === 1 && m.surface, 'Weathering needs a unique layered surface')
        requireOk(
          !m.rotation && !m.offset?.some(Boolean) && !m.repeat?.some((k) => k !== 1) && m.flipY !== false,
          'Use the default texture transform on a weather atlas',
        )
        const { samples = 4, stride = 1, occluders = [] } = a.weather
        const size = m.surface.size ?? 512
        requireOk(Math.ceil(size / stride) ** 2 * samples <= 4194304, 'Atlas exceeds the AO ray budget')
        weatherPixels += size ** 2
        requireOk(weatherPixels <= 8388608, 'Use at most eight megapixels of weather maps per scene')
        requireOk(occluders.every((id) => {
          const h = map.get(id)
          return h && h !== n && h.kind === 'mesh' && !h.skin && !h.simulation && !h.geo.shapes?.length
        }), 'Choose other rigid mesh IDs as occluders')
      }
    }
    let a = n,
      h = 0
    while (a.parent) {
      a = map.get(a.parent)
      requireOk(a && h++ < 256 && a !== n, 'Missing or cyclic parent of ' + n.id)
    }
    if (n.simulation)
      requireOk(
        n.kind === 'mesh' &&
          n.geo.type === 'mesh' &&
          s.clips.some((c) => c.name === n.simulation.clip && c.end + 1 === n.simulation.frames),
        'Invalid simulation clip on ' + n.id,
      )
    if (n.skin)
      requireOk(
        n.kind === 'mesh' && n.skin.bones.length && n.skin.bones.every((b) => map.get(b)?.kind === 'bone'),
        'Invalid skin on ' + n.id,
      )
  }
  const water = s.nodes.filter((n) => n.kind === 'mesh' && s.materials[n.mat].water)
  requireOk(water.length <= 1 && water.every((n) => n.geo.type === 'plane'), 'Use a single plane for water')
  let names = new Set()
  for (let c of s.clips) {
    requireOk(
      typeof c.name === 'string' &&
        c.name.length &&
        !names.has(c.name) &&
        Number.isInteger(c.end) &&
        c.end > 0 &&
        c.end <= 36000 &&
        Number.isFinite(c.fps) &&
        c.fps >= 1 &&
        c.fps <= 240,
      'Invalid or duplicate clip ' + c.name,
    )
    requireOk(
      c.interpolation == null || ['linear', 'monotone'].includes(c.interpolation),
      'Unknown clip interpolation',
    )
    names.add(c.name)
    for (let [id, keys] of Object.entries(c.keys)) {
      requireOk(map.has(id), 'Unknown animation target ' + id)
      keys.sort((a, b) => a.f - b.f)
      keys.forEach((k, i) => {
        requireOk(
          Number.isFinite(k.f) && k.f >= 0 && k.f <= c.end && keys[i - 1]?.f !== k.f,
          'Invalid or duplicate frame on ' + id,
        )
        if (k.w) requireOk(vec(k.w, shapeCount(map.get(id))), 'Invalid shape key on ' + id)
        for (let a of ['p', 'r', 's'])
          if (k[a] != null)
            requireOk(vec(k[a]) && (a !== 's' || !k[a].includes(0)), 'Invalid keyframe on ' + id)
      })
    }
  }
  return s
}
const shapeCount = (n) => n.flex ? flexChannels(n.flex) : n.geo?.shapes?.length || 0
export const base = (n) => ({
  p: n.p || [0, 0, 0],
  r: n.r || [0, 0, 0],
  s: n.s || [1, 1, 1],
  ...(shapeCount(n) ? { w: n.w || Array(shapeCount(n)).fill(0) } : {}),
})
export function sample(n, c, f) {
  let out = base(n),
    keys = c?.keys[n.id]
  if (!keys?.length) return resolvePose(n, out)
  for (let k of ['p', 'r', 's', 'w']) {
    const list = keys.filter((a) => a[k])
    if (!list.length) continue
    let i = list.findIndex((a) => a.f >= f)
    if (i <= 0) {
      out[k] = list[i < 0 ? list.length - 1 : 0][k]
      continue
    }
    const a = list[i - 1],
      b = list[i]
    let t = (f - a.f) / (b.f - a.f),
      ease = a.ease || c.ease
    if (ease === 'smooth') t = t * t * (3 - 2 * t)
    if (ease === 'step' && t < 1) t = 0
    const cubic = c.interpolation === 'monotone' && (!ease || ease === 'linear') && t > 0 && t < 1
    out[k] = a[k].map((x, j) => (cubic ? monotone(list, i, k, j, t) : x * (1 - t) + b[k][j] * t))
  }
  return resolvePose(n, out)
}
export function transform(obj, t) {
  if (t.w && obj.morphTargetInfluences) obj.morphTargetInfluences.splice(0, t.w.length, ...t.w)
  obj.position.fromArray(t.p)
  obj.rotation.set(...rad(t.r))
  obj.scale.fromArray(t.s)
}
export function readTransform(obj) {
  return {
    p: obj.position.toArray(),
    r: deg(obj.rotation),
    s: obj.scale.toArray(),
    ...(obj.morphTargetInfluences ? { w: obj.morphTargetInfluences.slice() } : {}),
  }
}
export function pose(model, c, f) {
  for (let n of model.doc.nodes) transform(model.objects[n.id], sample(n, c, f))
  for (let player of model.players || []) player.apply(c, f)
  model.root.updateMatrixWorld(true)
}
export function physical(m, load, deferSurface = false) {
  if (m.finish && !m.surface && load) {
    let pattern = bake(m.finish, m.amount)
    m = {
      ...m,
      map: m.map || pattern.map,
      normalMap: m.normalMap || pattern.normalMap,
      roughnessMap: m.roughnessMap || pattern.roughnessMap,
    }
  }
  const mat = new T.MeshPhysicalMaterial({
    color: m.color,
    metalness: m.metalness ?? 0.06,
    roughness: m.roughness ?? 0.42,
    clearcoat: m.clearcoat ?? 0,
    clearcoatRoughness: m.clearcoatRoughness ?? 0.15,
    opacity: m.opacity ?? 1,
    transparent: m.transparent === true || (m.opacity ?? 1) < 1,
    alphaTest: m.alphaTest ?? 0,
    aoMapIntensity: m.aoIntensity ?? 1,
    specularIntensity: m.specularIntensity ?? 1,
    specularColor: m.specularColor ?? '#ffffff',
    side: m.double ? T.DoubleSide : T.FrontSide,
    emissive: typeof m.emissive==='string'&&/^[a-f0-9]{6}$/i.test(m.emissive)?'#'+m.emissive:m.emissive || 0,
    emissiveIntensity: m.glow ?? 1,
    transmission: m.transmission || 0,
    iridescence: m.iridescence ?? 0,
    thickness: m.thickness ?? 0.2,
    ior: m.ior ?? 1.5,
    sheen: m.sheen || 0,
    sheenColor: m.sheenColor || m.color,
    sheenRoughness: m.sheenRoughness ?? 0.65,
    bumpScale: m.bumpScale ?? 0.05,
  })
  if (!deferSurface) applySurface(mat, m)
  if (m.additive) {
    mat.transparent = true
    mat.depthWrite = false
    mat.blending = T.AdditiveBlending
  }
  for (let k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap'])
    if (m[k] && load) {
      let t = load(m[k])
      if (k === 'map' || k === 'emissiveMap') t.colorSpace = T.SRGBColorSpace
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.repeat.fromArray(m.repeat || [1, 1])
      t.flipY = m.flipY ?? true
      t.offset.fromArray(m.offset || [0, 0])
      t.rotation = (m.rotation || 0) * D
      t.channel = m.channels?.[k] ?? 0
      t.anisotropy = 8
      mat[k] = t
    }
  mat.normalScale.set(m.normalGain ?? 1, m.normalGainY ?? m.normalGain ?? 1)
  return mat
}
function bind(o, skin, objects) {
  const bones = skin.bones.map((i) => objects[i]),
    points = bones.map((b) => b.getWorldPosition(new T.Vector3()))
  const p = o.geometry.attributes.position,
    ids = [],
    weights = [],
    v = new T.Vector3()
  const lines = bones.map((b, i) => {
    let end = b.children.find((c) => c.isBone)
    return new T.Line3(
      points[i],
      end ? end.getWorldPosition(new T.Vector3()) : points[i].clone().add(new T.Vector3(0, 1e-6, 0)),
    )
  })
  const tmp = new T.Vector3()
  // Topology changes at UV seams only. Keep one authoring row per source
  // vertex and duplicate its influences for every packed island that uses it.
  const atlas = atlasSource(o.geometry)
  if (skin.weights) requireOk(
    skin.weights.length === (atlas?.sourcePosition.count ?? p.count),
    'One skin row per vertex required',
  )
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
    let row =
      skin.weights?.[atlas?.sourceIndices[i] ?? i] ||
      lines
        .map((l, j) => [
          j,
          1 / Math.pow(0.001 + v.distanceToSquared(l.closestPointToPoint(v, true, tmp)), skin.falloff || 2),
        ])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
    requireOk(
      row.length > 0 &&
        row.length <= 4 &&
        row.every(([j, w]) => Number.isInteger(j) && bones[j] && Number.isFinite(w) && w >= 0),
      'Invalid bone index or influence',
    )
    const total = row.reduce((s, a) => s + a[1], 0)
    requireOk(total > 0, 'Zero skin weights')
    for (let k = 0; k < 4; k++) {
      ids.push(row[k]?.[1] ? row[k][0] : 0)
      weights.push((row[k]?.[1] || 0) / total)
    }
  }
  o.geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(ids, 4))
  o.geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  const inverses = skin.inverses?.map((x) => new T.Matrix4().fromArray(x))
  if (inverses)
    requireOk(
      inverses.length === bones.length && skin.inverses.every((a) => vec(a, 16)),
      'Invalid inverse bind matrices',
    )
  o.bind(new T.Skeleton(bones, inverses), inverses ? new T.Matrix4() : undefined)
  o.frustumCulled = false
}
export function build(s, load, shallow = false) {
  validate(s)
  const root = new T.Group(),
    objects = {},
    mats = {},
    geos = new Map()
  const deferred = new Set(s.nodes.filter((n) => n.geo?.atlas?.weather).map((n) => n.mat))
  for (let [id, m] of Object.entries(s.materials)) {
    let a = physical(m, load, deferred.has(id))
    a.name = id
    mats[id] = a
  }
  for (let n of s.nodes) {
    let o
    if (n.kind === 'mesh' && !shallow) {
      const key = n.flex || n.simulation || n.skin || n.geo.vertices || n.geo.atlas?.weather ? null : JSON.stringify(n.geo)
      let g = key && geos.get(key)
      if (!g) {
        try {
          g = geometry(n.geo)
        } catch (e) {
          throw Error(n.id + ' · ' + e.message)
        }
        if (key) geos.set(key, g)
      }
      if ((mats[n.mat].normalMap || deferred.has(n.mat)) && g.attributes.uv && !g.attributes.tangent) {
        if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
        g.computeTangents()
        const ta = g.attributes.tangent,
          norm = g.attributes.normal,
          v = new T.Vector3(),
          axis = new T.Vector3()
        for (let i = 0; i < ta.count; i++) {
          if (ta.getX(i) ** 2 + ta.getY(i) ** 2 + ta.getZ(i) ** 2 > 0.0001) continue
          v.fromBufferAttribute(norm, i)
          axis.set(1, 0, 0)
          if (Math.abs(v.x) > 0.9) axis.set(0, 1, 0)
          v.cross(axis).normalize()
          if (v.lengthSq() < 0.01) v.set(0, 0, 1)
          ta.setXYZW(i, v.x, v.y, v.z, 1)
        }
      }
      o = n.skin ? new T.SkinnedMesh(g, mats[n.mat]) : new T.Mesh(g, mats[n.mat])
      if (g.attributes.color && !o.material.vertexColors) {
        // Isolate the vertex-color shader from unbaked meshes sharing this finish.
        if (!deferred.has(n.mat)) o.material = o.material.clone()
        o.material.vertexColors = true
      }
      o.castShadow = o.receiveShadow = true
    } else if (n.kind === 'light') {
      o =
        n.light === 'sun'
          ? new T.DirectionalLight(n.color || '#ffffff', n.power ?? 2)
          : new T.PointLight(n.color || '#ffffff', n.power ?? 10)
    } else if (n.kind === 'camera') o = new T.PerspectiveCamera(n.fov || 40, 1, 0.01, 10000)
    else o = n.kind === 'bone' ? new T.Bone() : new T.Group()
    o.name = n.id
    if (n.fur) o.userData.openweldFur = n.fur
    if (o.isBone) o.userData.openweldBone = true
    o.visible = n.visible !== false
    objects[n.id] = o
    transform(o, base(n))
  }
  for (let n of s.nodes) (objects[n.parent] || root).add(objects[n.id])
  root.updateMatrixWorld(true)
  if (!shallow && deferred.size) bakeWeather(s, objects, mats, applySurface)
  if (!shallow) for (const n of s.nodes) if (n.flex) {
    bindFlex(objects[n.id], n.flex)
    transform(objects[n.id], base(n))
  }
  if (!shallow) for (let n of s.nodes) if (n.skin) bind(objects[n.id], n.skin, objects)
  const players = []
  if (!shallow)
    for (const n of s.nodes)
      if (n.simulation) {
        const o = objects[n.id]
        const player = motionPlayer(n, o.geometry)
        o.frustumCulled = false
        players.push(player)
      }
  const colored = new Map()
  if (!shallow) for (const n of s.nodes) {
    const mat = objects[n.id].material
    if (mat?.vertexColors && mat !== mats[n.mat]) colored.set(n.id, mat)
  }
  return { doc: s, root, objects, mats, players, colored }
}
export function dispose(model) {
  if (!model) return
  model.root.traverse((o) => {
    o.geometry?.dispose()
    o.skeleton?.dispose()
  })
  for (const mat of model.colored?.values() ?? []) mat.dispose()
  for (let m of Object.values(model.mats)) {
    for (let k in m) if (m[k]?.isTexture) m[k].dispose()
    m.dispose()
  }
}
export function stats(m, precise = false) {
  let triangles = 0,
    vertices = 0,
    bones = 0,
    meshes = 0,
    skinned = 0
  m.root.traverse((o) => {
    if (o.isMesh) {
      meshes++
      if (o.isSkinnedMesh) {
        o.computeBoundingBox()
        skinned++
      }
      let g = o.geometry
      vertices += g.attributes.position.count
      triangles += (g.index || g.attributes.position).count / 3
    }
    if (o.isBone) bones++
  })
  const bb = new T.Box3().setFromObject(m.root, precise)
  const atlases = m.doc.nodes.filter((n) => n.geo?.atlas).map((n) => ({
    id: n.id,
    ...(m.mats[n.mat]?.userData.atlas ?? m.objects[n.id]?.geometry?.userData.atlas),
  }))
  return {
    ...(atlases.length ? { atlases } : {}),
    meshes,
    vertices,
    triangles,
    bones,
    skinned,
    bounds: bb.isEmpty() ? null : [bb.min.toArray(), bb.max.toArray()],
    size: bb.getSize(new T.Vector3()).toArray(),
    clips: m.doc.clips.map((c) => ({
      name: c.name,
      end: c.end,
      fps: c.fps,
      tracks: Object.keys(c.keys).length,
    })),
  }
}
export function key(c, id, k) {
  const list = (c.keys[id] ??= [])
  let old = list.find((a) => a.f === k.f)
  if (old) Object.assign(old, k)
  else list.push(k)
  list.sort((a, b) => a.f - b.f)
}
export function solveIK(s, a) {
  const m = build(s, null, true),
    end = m.objects[a.id],
    target = V(a.target),
    c = a.clip ? s.clips.find((c) => c.name === a.clip) : null
  if (a.clip && !c) throw Error('Unknown clip')
  pose(m, c, a.f || 0)
  const changed = new Set(),
    point = (o) => o.getWorldPosition(new T.Vector3()),
    tip = () => end.localToWorld(V(a.tip || [0, 0, 0]))
  for (let it = 0; it < Math.min(a.iterations || 24, 100); it++) {
    if (tip().distanceTo(target) < 0.00001) break
    let b = a.tip ? end : end.parent
    for (let j = 0; j < (a.chain || 2) && b && b !== m.root; j++, b = b.parent) {
      let origin = point(b),
        u = tip().sub(origin),
        v = target.clone().sub(origin)
      if (u.lengthSq() < 1e-10 || v.lengthSq() < 1e-10) continue
      let q = new T.Quaternion().setFromUnitVectors(u.normalize(), v.normalize()),
        pq = b.parent.getWorldQuaternion(new T.Quaternion())
      b.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq))
      let n = s.nodes.find((n) => n.id === b.name)
      if (n.limits)
        for (let i = 0; i < 3; i++) {
          let k = 'xyz'[i]
          b.rotation[k] = T.MathUtils.clamp(b.rotation[k], n.limits[0][i] * D, n.limits[1][i] * D)
        }
      changed.add(n)
      b.updateMatrixWorld(true)
    }
  }
  for (let n of changed) {
    let r = deg(m.objects[n.id].rotation)
    if (c) key(c, n.id, { f: a.f || 0, r })
    else n.r = r
  }
  dispose(m)
  return tip().distanceTo(target)
}
export function descendants(s, id) {
  const all = new Set([id])
  for (let i = 0; i < all.size; i++) {
    let size = all.size
    for (let n of s.nodes) if (all.has(n.parent)) all.add(n.id)
    if (size === all.size) break
  }
  return all
}
function isolateMaterial(doc, n, to) {
  const stem = n.id.slice(0, 100) + '_Atlas'
  let name = to ?? stem
  if (to == null) for (let i = 2; name in doc.materials; i++) name = stem + i
  requireOk(valid(name) && !(name in doc.materials), 'Choose an unused atlas material name')
  doc.materials[name] = clone(doc.materials[n.mat])
  n.mat = name
}
// When requested by the viewport, known animation-only operations can
// share read-only geometry across history entries. The public default
// remains a fully independent copy for scripts that mutate their result.
export function applyOps(src, ops, { reuseGeometry = false } = {}) {
  requireOk(Array.isArray(ops) && ops.length, 'Expected a non-empty operation array')
  const timeline =
    reuseGeometry &&
    ops.every((a) =>
      [
        'explode',
        'key',
        'unkey',
        'channels',
        'focus',
        'gesture',
        'smile',
        'dermis',
        'recruit',
        'lidFollow',
      ].includes(a.op),
    )
  const s = timeline ? { ...src, clips: clone(src.clips) } : clone(src)
  for (let a of clone(ops)) {
    let n = s.nodes.find((x) => x.id === a.id),
      c = a.clip ? s.clips.find((x) => x.name === a.clip) : s.clips[0]
    if (a.clip && !c) throw Error('Unknown clip ' + a.clip)
    if (['set', 'remove', 'copy', 'bind', 'ik', 'key', 'unkey', 'geo', 'reparent'].includes(a.op) && !n)
      throw Error('Unknown node ' + a.id)
    switch (a.op) {
      case 'navigate': {
        const scene = build(s)
        try {
          navigate(s, c, a, scene)
        } finally {
          dispose(scene)
        }
        break
      }
      case 'atlas': {
        requireOk(n?.kind === 'mesh', 'Select a mesh to unwrap')
        if (a.remove) {
          delete n.geo.atlas
          break
        }
        const m = s.materials[n.mat]
        const imported = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap']
        requireOk(!imported.some((k) => m[k]), 'Remove imported or baked maps before changing UVs')
        n.geo.atlas = { angle: a.angle ?? 52, gutter: a.gutter ?? 4 }
        if (a.weather !== undefined) {
          n.geo.atlas.weather = a.weather
          if (a.to || s.nodes.some((h) => h !== n && h.mat === n.mat)) isolateMaterial(s, n, a.to)
          const target = s.materials[n.mat]
          if (!target.surface) {
            target.surface = { style: 'Enamel', size: 512 }
            target.roughness = target.metalness = 1
          }
        }
        break
      }
      case 'bakeDetail': {
        const scene = build(s)
        try {
          bakeDetail(s, scene, a)
        } finally {
          dispose(scene)
        }
        break
      }
      case 'flight':
        bakeFlight(s, c, a)
        break
      case 'simulate':
        simulate(s, c, a)
        break
      case 'game':
        if (a.remove) delete s.game
        else s.game = a.props
        break
      case 'phrase':
        phrase(s.production, a)
        break
      case 'sampler':
      case 'shot':
      case 'production':
      case 'track':
      case 'cue':
      case 'effect':
      case 'graphic':
      case 'asset':
        editProduction(s, a)
        break
      case 'capture':
        capture(s, a)
        break
      case 'instantiate':
        instantiate(s, a)
        break
      case 'explode': {
        const m = build(s)
        try {
          makeAssembly(m, a)
        } finally {
          dispose(m)
        }
        break
      }
      case 'smile':
        smile(s, c, a, { sample, key, bindings: channelBindings(s) })
        break
      case 'focus': {
        const m = build(s, null, true)
        try {
          aim(m, c, a, { pose, key })
        } finally {
          dispose(m)
        }
        break
      }
      case 'groom': {
        if (n?.geo?.type !== 'groom') throw Error('Select a groom node')
        for (let [k, v] of Object.entries(a.props || {})) {
          if (!['density', 'radius', 'frizz', 'clump', 'seed', 'sections', 'spread'].includes(k))
            throw Error('Unknown groom setting ' + k)
          n.geo[k] = v
        }
        checkGroom(n.geo)
        break
      }
      case 'dermis':
        bakeDermis(s, c, a.settings, { sample })
        break
      case 'muscles':
        bakeMuscles(s, c, a, { sample, key })
        if (s.performance?.skin?.clip === c.name) bakeDermis(s, c, {}, { sample })
        break
      case 'lidFollow':
        followLids(s, c, a, { bindings: channelBindings(s), sample, key })
        break
      case 'recruit':
        recruit(s, c, a, { bindings: channelBindings(s), sample, key })
        break
      case 'gesture':
        gesture(s, c, a, { bindings: channelBindings(s), key, sample })
        break
      case 'channels':
        editChannels(s, c, a, { key, sample })
        break
      case 'unsimulate': {
        requireOk(n?.simulation, 'No simulation to remove')
        delete n.simulation
        break
      }
      case 'fabric':
        s.nodes.push(fabricPanel(a))
        break
      case 'drape': {
        requireOk(n?.kind === 'mesh' && c, 'Choose a fabric and a clip')
        requireOk(!n.geo.atlas, 'Remove the UV atlas before cloth simulation')
        const stored = n.simulation?.recipe,
          recipe = { ...stored, ...a.recipe, id: n.id }
        if (a.windScale != null) {
          requireOk(
            Number.isFinite(a.windScale) && a.windScale >= 0 && a.windScale <= 10 && recipe.wind,
            'Invalid wind multiplier',
          )
          recipe.wind = recipe.wind.map(([f, ...v]) => [f, ...v.map((x) => x * a.windScale)])
        }
        if (stored && a.recipe?.material) recipe.material = { ...stored.material, ...a.recipe.material }
        // Only the driven surface needs geometry. Evaluate other objects as
        // transform tracks, including their bones and animated collider positions.
        const source = {
          ...s,
          nodes: s.nodes.map((x) =>
            x === n
              ? { ...x, simulation: undefined }
              : x.kind === 'mesh'
                ? {
                    ...x,
                    kind: 'group',
                    geo: x.geo?.atlas ? { ...x.geo, atlas: undefined } : x.geo,
                    skin: undefined,
                    simulation: undefined,
                  }
                : x,
          ),
        }
        let m
        try {
          m = build(source)
          const metrics = drape(m, c, recipe, (f) => pose(m, c, f))
          n.simulation = m.doc.nodes.find((x) => x.id === n.id).simulation
          n.simulation.stats = metrics
        } finally {
          dispose(m)
        }
        break
      }
      case 'cleanFaces': {
        requireOk(n?.kind === 'mesh' && !n.geo.atlas, 'Remove the UV atlas before cleaning faces')
        const g = geometry(n.geo)
        try {
          cleanFaces(n, g)
        } finally {
          g.dispose()
        }
        break
      }
      case 'rigChain': {
        const model = build(s)
        try {
          rigChain(s, model, c, a)
        } finally {
          dispose(model)
        }
        break
      }
      case 'refine': {
        requireOk(n?.kind === 'mesh', 'Select a mesh to refine')
        requireOk(!n.geo.atlas, 'Remove the UV atlas before refining topology')
        const g = geometry(n.geo)
        try {
          refine(n, s.materials[n.mat], g, a)
        } finally {
          g.dispose()
        }
        break
      }
      case 'proportions':
        validate(s)
        proportions(s, a.values)
        break
      case 'refit':
        validate(s)
        refit(s, a.zones)
        break
      case 'add':
        s.nodes.push(a.node)
        break
      case 'set':
        requireOk(!('id' in a.props), 'IDs are stable')
        Object.assign(n, a.props)
        break
      case 'geo':
        Object.assign(n.geo, a.props)
        break
      case 'scene':
        if (a.name) s.name = a.name
        if (a.studio) s.studio = { ...s.studio, ...a.studio }
        break
      case 'reparent': {
        const m = build(s, null, true),
          p = a.parent ? m.objects[a.parent] : m.root
        requireOk(p && !descendants(s, n.id).has(a.parent), 'Invalid parent')
        p.attach(m.objects[n.id])
        n.parent = a.parent
        Object.assign(n, readTransform(m.objects[n.id]))
        dispose(m)
        break
      }
      case 'material':
        requireOk(valid(a.id), 'Invalid material id')
        s.materials[a.id] = { ...s.materials[a.id], ...a.props }
        break
      case 'remove': {
        const sub = descendants(s, a.id)
        s.nodes = s.nodes.filter((x) => !sub.has(x.id))
        for (const x of s.nodes) {
          const weather = x.geo?.atlas?.weather
          if (weather?.occluders) weather.occluders = weather.occluders.filter((id) => !sub.has(id))
        }
        for (let c of s.clips) for (let id of sub) delete c.keys[id]
        break
      }
      case 'copy': {
        const sub = descendants(s, a.id),
          ids = Object.fromEntries([...sub].map((i) => [i, i === a.id ? a.to : a.to + '_' + i]))
        for (let x of s.nodes.slice())
          if (sub.has(x.id)) {
            let y = clone(x)
            y.id = ids[x.id]
            y.parent = ids[x.parent] || x.parent
            if (x === n) {
              Object.assign(y, a.props || {})
              if (a.mirror) {
                let j = 'xyz'.indexOf(a.mirror)
                requireOk(j >= 0, 'Use x, y or z')
                let t = base(y)
                t.s[j] *= -1
                t.p[j] *= -1
                Object.assign(y, t)
              }
            }
            const weather = y.geo?.atlas?.weather
            if (weather) {
              isolateMaterial(s, y)
              if (weather.occluders) weather.occluders = weather.occluders.map((id) => ids[id] || id)
            }
            if (y.skin) y.skin.bones = y.skin.bones.map((b) => ids[b] || b)
            s.nodes.push(y)
            for (let c of s.clips) if (c.keys[x.id]) c.keys[y.id] = clone(c.keys[x.id])
          }
        break
      }
      case 'bind':
        n.skin = a.skin
        break
      case 'clip': {
        let old = s.clips.find((x) => x.name === a.name)
        if (old) Object.assign(old, a.props)
        else s.clips.push({ name: a.name, end: 96, fps: 24, keys: {}, ...a.props })
        break
      }
      case 'key':
        for (let k of a.keys || [a.key]) key(c, a.id, k)
        break
      case 'unkey':
        if (a.f == null) delete c.keys[a.id]
        else c.keys[a.id] = (c.keys[a.id] || []).filter((x) => x.f !== a.f)
        break
      case 'ik':
        solveIK(s, a)
        break
      default:
        throw Error('Unknown operation ' + a.op)
    }
  }
  return validate(s)
}
export function animations(s) {
  return s.clips
    .map((c) => {
      const tracks = []
      for (let n of s.nodes) {
        const list = c.keys[n.id]
        if (!list?.length) continue
        let times = new Set([0, c.end, ...list.map((a) => a.f)])
        if (n.correctives?.length || c.ease === 'smooth' || list.some((k) => k.ease) || list.some((k) => k.r))
          for (let j = Math.ceil(list[0].f); j < list.at(-1).f; j++) times.add(j)
        if (c.interpolation === 'monotone' && c.ease !== 'step')
          for (let j = 0.5; j < c.end; j += 1) times.add(j)
        let frames = [...times].sort((a, b) => a - b),
          poses = frames.map((f) => sample(n, c, f))
        for (let [k, name] of Object.entries({
          p: 'position',
          r: 'quaternion',
          s: 'scale',
          w: 'morphTargetInfluences',
        }))
          if (list.some((a) => a[k])) {
            let C =
              k === 'r'
                ? T.QuaternionKeyframeTrack
                : k === 'w'
                  ? T.NumberKeyframeTrack
                  : T.VectorKeyframeTrack
            tracks.push(
              new C(
                n.id + '.' + name,
                frames.map((f) => f / c.fps),
                poses.flatMap((t) =>
                  k === 'r' ? new T.Quaternion().setFromEuler(new T.Euler(...rad(t.r))).toArray() : t[k],
                ),
                c.ease === 'step' ? T.InterpolateDiscrete : T.InterpolateLinear,
              ),
            )
          }
      }
      return new T.AnimationClip(c.name, c.end / c.fps, tracks)
    })
    .filter((a) => a.tracks.length)
}
export function staticMeshes(root) {
  let group = new T.Group()
  root.updateMatrixWorld(true)
  root.traverseVisible((o) => {
    if (!o.isMesh) return
    let g = o.geometry.clone()
    if (o.isSkinnedMesh || o.morphTargetInfluences) {
      const pigments = o.geometry.morphAttributes.color
      if (pigments && o.geometry.morphTargetsRelative) {
        const color = g.attributes.color.array
        pigments.forEach(({ array }, i) => {
          const amount = o.morphTargetInfluences[i]
          if (amount) for (let j=0; j<color.length; j++) color[j] += amount * array[j]
        })
      }
      g.morphAttributes = {}
      let p = g.attributes.position,
        v = new T.Vector3()
      for (let i = 0; i < p.count; i++) p.setXYZ(i, ...o.getVertexPosition(i, v))
      if (o.isSkinnedMesh || o.morphTargetInfluences?.some(Boolean)) g.computeVertexNormals()
      g.deleteAttribute('skinIndex')
      g.deleteAttribute('skinWeight')
      // Rebuild bounds from the posed coordinates before off-axis tile culling.
      g.computeBoundingBox()
      g.computeBoundingSphere()
      if (g.attributes.tangent) {
        g.deleteAttribute('tangent')
        if (g.index && g.attributes.uv) g.computeTangents()
      }
    }
    let x = new T.Mesh(g, o.material)
    x.name = o.name
    x.matrixAutoUpdate = false
    x.matrix.copy(o.matrixWorld)
    group.add(x)
  })
  group.updateMatrixWorld(true)
  return group
}
export async function exportAsset(m, fmt) {
  if (fmt === 'glb' && m.players?.length) {
    const { doc, report } = portableScene(m, sample)
    const portable = build(doc)
    doc.simulationReport = report
    try {
      for (const n of doc.nodes)
        if (n.kind === 'mesh') {
          const object = portable.objects[n.id],
            source = m.objects[n.id]
          object.material = source.material
          const t = source.geometry.attributes.tangent
          if (t) object.geometry.setAttribute('tangent', t.clone())
        }
      return await exportAsset(portable, fmt)
    } finally {
      dispose(portable)
    }
  }
  if (fmt === 'glb') {
    const prev = m.doc.nodes.map((n) => readTransform(m.objects[n.id]))
    pose(m, null, 0)
    // glTF skins carry their bind transform in the inverse bind matrices.
    // Keep the original hierarchy as an anchor and export each skinned surface at scene root.
    const scene = new T.Scene(),
      swaps = []
    scene.children = m.root.children.slice()
    // glTF stores time in seconds. Retain source frame rates to avoid resampling
    // sub-frame peaks on reimport. Other viewers can ignore these extras.
    if (m.doc.simulationReport) scene.userData.openweldMotion = m.doc.simulationReport
    if (m.doc.performance?.groups) scene.userData.openweldGroups = m.doc.performance.groups
    if (m.doc.performance?.anchor) scene.userData.openweldAnchor = m.doc.performance.anchor
    if (m.doc.follow) scene.userData.openweldFollow = m.doc.follow
    scene.userData.openweldTiming = m.doc.clips.map(({ name, fps, end }) => ({ name, fps, end }))
    for (let n of m.doc.nodes)
      if (n.skin) {
        const o = m.objects[n.id],
          proxy = new T.Group(),
          par = o.parent === m.root ? scene : o.parent
        const idx = par.children.indexOf(o)
        proxy.name = n.geo.shapes?.length ? n.id + '_Anchor' : o.name
        proxy.children = o.children.slice()
        proxy.position.copy(o.position)
        proxy.quaternion.copy(o.quaternion)
        proxy.scale.copy(o.scale)
        par.children[idx] = proxy
        const surface = new T.SkinnedMesh(o.geometry, o.material)
        surface.name = n.geo.shapes?.length ? n.id : n.id + '_Skin'
        if (o.morphTargetInfluences) surface.morphTargetInfluences = o.morphTargetInfluences.slice()
        surface.bind(o.skeleton, o.bindMatrix)
        scene.children.push(surface)
        swaps.push({ par, idx, o })
      }
    try {
      return new Uint8Array(
        await new GLTFExporter().parseAsync(scene, {
          binary: true,
          trs: true,
          animations: animations(m.doc),
          onlyVisible: false,
        }),
      )
    } finally {
      for (let { par, idx, o } of swaps) par.children[idx] = o
      m.doc.nodes.forEach((n, i) => transform(m.objects[n.id], prev[i]))
      m.root.updateMatrixWorld(true)
    }
  }
  let root = staticMeshes(m.root),
    result
  if (fmt === 'obj') result = new TextEncoder().encode(new OBJExporter().parse(root))
  else if (fmt === 'stl') result = new Uint8Array(new STLExporter().parse(root, { binary: true }).buffer)
  else throw Error('Expected glb, stl or obj')
  root.traverse((o) => o.geometry?.dispose())
  return result
}
