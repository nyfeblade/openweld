import { fitCranium, neutral, marks, sculpt, vec, clamp, sideName } from './cranium.js'
import { skull, eye, pinna, nose, whiskers } from './faceParts.js'
import { coatCapture } from './coatCapture.js'
import { matchedCamera } from './portrait.js'

const frame = { unit: 0.01, center: [0, 0, 0], rotation: [0, 0, 0, 1] }
const q = (v) => v.map((x) => Math.round(x * 1e7) / 1e7)
const transform = { p: [0, 0, 0], s: [1, 1, 1], r: [0, 0, 0] }
const shapeName = (i) => 'Expression_' + (i + 1)
const mesh = (id, geo, mat, fur) => ({ id, kind: 'mesh', ...transform, mat, geo, fur })
function convert(variants, pigment = false) {
  const b = variants[0],
    shapes = []
  variants.slice(1).forEach((g, i) => {
    const delta = g.vertices.map((p, j) => q(p.map((a, k) => (a - b.vertices[j][k]) * 0.01)))
    const s = { name: shapeName(i + 1), delta }
    if (pigment) s.colorDelta = g.colors.map((p, j) => q(p.map((a, k) => a - b.colors[j][k])))
    shapes.push(s)
  })
  return {
    type: 'mesh',
    vertices: b.vertices.map((p) => q(p.map((x) => x * 0.01))),
    indices: b.indices,
    colors: b.colors?.map(q),
    comb: b.comb?.map(q),
    ...(shapes.length ? { shapes } : {}),
  }
}
function closest(p, points) {
  let best = Infinity,
    j
  points.forEach(([x, y, z], i) => {
    const d = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2
    if (d < best) {
      best = d
      j = i
    }
  })
  return j
}
export function reconstruct(views, rasters, settings = {}) {
  const {
    offset = neutral(),
    pupil = 0.55,
    growth = 1,
    density = 1,
    gravity = 0.14,
    resolution = 210,
  } = settings
  if (
    ![pupil, growth, density, gravity, resolution, ...offset].every(Number.isFinite) ||
    pupil < 0.15 ||
    pupil > 0.86 ||
    growth < 0 ||
    growth > 2 ||
    density < 0 ||
    density > 2 ||
    gravity < 0 ||
    gravity > 1 ||
    !Number.isInteger(resolution) ||
    resolution < 32 ||
    resolution > 340 ||
    offset.length !== neutral().length
  )
    throw Error('Invalid head controls')
  for (const v of views) {
    if (!Number.isInteger(v.width) || !Number.isInteger(v.height) || v.width * v.height > 12e6)
      throw Error('Invalid source dimensions')
    for (const value of Object.values(v.pixels))
      if (!Array.isArray(value) || value.length < 2 || !value.every(Number.isFinite))
        throw Error('Invalid landmark')
  }
  const fit = fitCranium(views, { offset }),
    w = fit.w
  const face = skull(w, resolution)
  const coverage = coatCapture(face, views, fit, rasters)
  const train = views.flatMap((v, i) => (v.check ? [] : [{ v, c: fit.views[i].camera, i }]))
  const fur = (ear = false) =>
    growth * density
      ? {
          count: Math.round((ear ? 42000 : 222000) * density),
          length: (ear ? 0.0042 : 0.00336) * growth,
          radius: ear ? 0.000082 : 0.000053,
          lift: 0.32,
          scatter: 0.246,
          gravity,
          seed: ear ? 280 : 211,
          fibre: { undercoat: 0.46, clump: 0.43, scattering: 0.38 },
        }
      : undefined
  const nodes = [
    mesh('Head', convert([face]), 'Coat', fur()),
    mesh('Muzzle', convert([nose(w)]), 'Leather'),
    mesh('Whiskers', convert([whiskers(w)]), 'Keratin'),
  ]
  for (const s of [-1, 1]) {
    const id = s < 0 ? '_L' : '_R'
    const ears = train.map(({ v, c, i }) =>
      pinna(s, v, c, w, rasters[i], coverage.levels[train.findIndex((t) => t.i === i)]),
    )
    const eyes = train.map(({ v, c }) => {
      const mirror = s * c[0] < -10 ? eye(-s, v, c, w, { pupil }).surface : null
      return eye(s, v, c, w, { pupil, mirror })
    })
    nodes.push(
      mesh('Pinna' + id, convert(ears, true), 'Coat', fur(true)),
      mesh(
        'Iris' + id,
        convert(
          eyes.map((o) => o.iris),
          true,
        ),
        'Iris',
      ),
      mesh('Lid' + id, convert(eyes.map((o) => o.edge)), 'Lid'),
      mesh('Cornea' + id, convert(eyes.map((o) => o.cornea)), 'Cornea'),
    )
  }
  const cameras = views.map((v, i) => {
    const params = fit.views[i].camera,
      cam = matchedCamera(frame, v, params)
    const id = 'Reference_' + (i + 1)
    nodes.push({
      kind: 'camera',
      id,
      p: cam.position.toArray(),
      s: [1, 1, 1],
      fov: cam.fov,
      r: cam.rotation
        .toArray()
        .slice(0, 3)
        .map((x) => (x * 180) / Math.PI),
      aim: cam
        .getWorldDirection(vec([0, 0, 1]))
        .multiplyScalar(params[6] * 0.01)
        .add(cam.position)
        .toArray(),
    })
    // Check frames never drive a new shape or a new pigment.
    const j = v.check ? clamp(v.expression || 0, 0, train.length - 1) : train.findIndex((t) => t.i === i)
    const pose = Object.fromEntries(train.slice(1).map((_, k) => [shapeName(k + 1), Number(j === k + 1)]))
    return { id, pose }
  })
  const points = Object.fromEntries(
    Object.entries(marks).map(([name, p]) => [name, ['Head', closest(sculpt(p, w), face.vertices)]]),
  )
  const portrait = {
    ...frame,
    points,
    controls: [],
    outline: ['Head'],
    focus: { name: 'Muzzle', points: ['Nose tip', 'Left nostril', 'Right nostril', 'Mouth', 'Chin'] },
    views: views.map((v, i) => ({
      ...v,
      pixels: Object.fromEntries(Object.entries(v.pixels).filter(([k]) => Object.hasOwn(points, k))),
      cameraId: cameras[i].id,
      pose: cameras[i].pose,
      seed: fit.views[i].camera,
    })),
  }
  const mat = (roughness, specularIntensity, other = {}) => ({
    color: '#ffffff',
    roughness,
    specularIntensity,
    metalness: 0,
    double: true,
    ...other,
  })
  return {
    version: 1,
    name: 'Feline portrait',
    nodes,
    portrait,
    reconstruction: { fit, settings, coverage, annotations: views.map(({ image, ...v }) => v) },
    materials: {
      Coat: mat(0.88, 0.13),
      Leather: mat(0.63, 0.21),
      Keratin: mat(0.49, 0.34),
      Lid: mat(0.43, 0.25),
      Iris: mat(0.44, 0.08),
      Cornea: mat(0.095, 0.51, { ior: 1.376, thickness: 0.0006, transmission: 1, double: false }),
    },
    studio: {
      theme: 'Daylight',
      camera: cameras[0].id,
      portraitCamera: cameras[0].id,
      exposure: 1.04,
      grid: false,
    },
    performance: {
      anchor: 'Pinna_L',
      groups: { Expression: train.slice(1).map((_, k) => shapeName(k + 1)) },
    },
    clips: [{ name: 'Study', fps: 24, end: 96, keys: {} }],
  }
}
