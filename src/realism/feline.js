import * as T from 'three'

const S = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const bell = (x) => Math.exp(-x * x)
const point = (p) => new T.Vector3().fromArray(p)

// Head coordinates in units of 1/10 of the cheek span. +X across,
// +Y up, +Z towards the nose. Every field is evaluated on the rest mesh.
// Explicit role masks keep the globes rigid and the nose out of pad/jaw edits.
export const zones = {
  Skull: ['Wider_skull', 'Narrower_skull'],
  Cheek: ['Fuller_cheeks', 'Slimmer_cheeks'],
  Jaw: ['Deeper_jaw', 'Shallower_jaw'],
  Bridge: ['Longer_bridge', 'Shorter_bridge'],
  Nose: ['Wider_nose', 'Narrower_nose'],
  Ala: ['Lift_nostrils', 'Lower_nostrils'],
  UpperLip: ['Project_lip', 'Retract_lip'],
  Muzzle: ['Rounder_muzzle', 'Finer_muzzle'],
  Pad: ['Fuller_pads', 'Flatter_pads'],
  Chin: ['Chin_depth', 'Lift_chin'],
  Ear: ['Spread_ears', 'Draw_in_ears'],
  EarTilt: ['Fold_ears', 'Prick_ears'],
  Corners: ['Tilt_eyes', 'Level_eyes'],
  Canthus: ['Lower_inner_corners', 'Lift_inner_corners'],
  Lid: ['Raise_lids', 'Lower_lids'],
}
const permitted = {
  skin: Object.keys(zones).filter((k) => !k.startsWith('Ear')),
  nose: ['Bridge', 'Nose', 'Ala'],
  whiskers: ['UpperLip', 'Bridge', 'Pad', 'Muzzle', 'Cheek'],
  lip: ['UpperLip', 'Bridge', 'Jaw', 'Muzzle', 'Pad', 'Chin'],
  brow: ['Skull', 'Lid'],
  ear: ['Ear', 'EarTilt', 'Skull'],
  globe: [],
}
export function facialShapes(role, frame) {
  if (!Object.hasOwn(permitted, role)) throw Error('Unknown facial region')
  return permitted[role].flatMap((zone) =>
    zones[zone].map((name, i) => ({
      name,
      region: { role, zone, frame, direction: i ? -1 : 1 },
    })),
  )
}
export function regionField({ role, zone, frame, direction }) {
  if (
    !permitted[role]?.includes(zone) ||
    ![1, -1].includes(direction) ||
    !Number.isFinite(frame?.unit) ||
    frame.unit <= 0
  )
    throw Error('Invalid anatomical field')
  const q = new T.Quaternion(...frame.rotation).normalize(),
    inv = q.clone().invert()
  const center = point(frame.center)
  const p = new T.Vector3(),
    d = new T.Vector3()
  return (vertex, i) => {
    p.fromBufferAttribute(vertex, i).sub(center).applyQuaternion(inv).divideScalar(frame.unit)
    const { x, y, z } = p,
      a = Math.abs(x),
      s = Math.sign(x)
    const eye = bell((a - 2.19) / 1.21) * bell((y - 0.06) / 0.97) * S(2.4, 3.8, z)
    const anchor = S(2.65, 5.7, z)
    const nose = role === 'nose' ? 1 : S(5.48, 6.58, z) * S(1.48, 0.58, a) * bell((y + 2.66) / 1.06)
    const lower = S(-1.15, -3.4, y),
      front = S(0.35, 3.95, z)
    const pad = bell((a - 1.38) / 1.02) * bell((y + 3.08) / 0.78) * S(3.82, 5.96, z) * (1 - nose)
    d.setScalar(0)
    switch (zone) {
      case 'Skull':
        d.x = 0.62 * s * S(2.61, 4.68, a) * (1 - 0.7 * lower) * (1 - eye)
        break
      case 'Cheek': {
        const m = S(2.15, 4.18, a) * bell((y + 1.55) / 1.69) * S(-1.92, 0.94, z) * (1 - eye)
        d.set(0.71 * s * m, -0.14 * m, 0.31 * m)
        break
      }
      case 'Jaw': {
        const m = S(-2, -4.25, y) * S(1.2, 3.3, z) * (1 - nose)
        d.set(0.26 * s * m * S(0.25, 2, a), -0.56 * m, 0.07 * m)
        break
      }
      case 'Bridge': {
        const m = role === 'nose' ? 1 : Math.max(nose, S(0.55, -2.32, y) * S(3.28, 6.31, z) * (1 - eye))
        d.set(0, -0.37 * m, 0.65 * m)
        break
      }
      case 'Nose':
        d.x = 0.235 * x * nose
        break
      case 'Ala': {
        // Lift the nasal wings, holding the central tip in place.
        const t = nose * S(0.08, 0.57, a) * bell((y + 2.45) / 0.69)
        d.set(0, 0.19 * t, -0.05 * t)
        break
      }
      case 'UpperLip': {
        // Project the central upper lip and taper into the whisker pads.
        const t = bell((y + 3.67) / 0.59) * bell(a / 1.17) * S(4.3, 5.91, z) * S(-2.97, -3.49, y)
        d.set(0, -0.086 * t, 0.415 * t)
        break
      }
      case 'Muzzle': {
        const t = bell((y + 2.95) / 1.15) * S(4, 5.95, z) * S(0.52, 1.77, a) * (1 - nose)
        d.set(0.52 * s * t, -0.07 * t, 0.22 * t)
        break
      }
      case 'Pad':
        d.set(0.08 * x * pad, -0.135 * pad, 0.41 * pad)
        break
      case 'Chin': {
        const m = S(-3.45, -4.53, y) * S(2.76, 1.08, a) * anchor
        d.set(0.09 * x * m, -0.26 * m, 0.39 * m)
        break
      }
      case 'Ear': {
        const t = S(1.36, 6.19, y)
        d.set(s * 1.36 * t, -0.57 * t, -0.45 * t)
        break
      }
      case 'EarTilt': {
        const t = S(1.63, 6.17, y)
        d.set(s * 0.51 * t, -1.61 * t, 1.47 * t)
        break
      }
      case 'Corners': {
        const t = 0.104 * (a - 2.19) * eye * front
        d.set(0, t, -0.9 * (y - 0.065) * t)
        break
      }
      case 'Canthus': {
        const t = 0.188 * bell((a - 1.31) / 0.49) * bell((y + 0.11) / 0.73) * front
        d.set(-s * 0.15 * t, -t, (y - 0.18) * t)
        break
      }
      case 'Lid': {
        const t = 0.157 * front * eye * S(-0.08, 0.36, y)
        d.set(0, t, -0.85 * (y - 0.048) * t)
        break
      }
    }
    return d.multiplyScalar(direction * frame.unit).applyQuaternion(q)
  }
}

// Keep the transparent optical surface stationary. Recess the iris and
// aperture beneath it, carrying the gaze target onto the inset surface.
export function opticalEye(node, frame) {
  const q = new T.Quaternion(...frame.rotation),
    inv = q.clone().invert(),
    center = point(frame.center)
  const local = (p) => point(p).sub(center).applyQuaternion(inv).divideScalar(frame.unit)
  const world = (v) => v.multiplyScalar(frame.unit).applyQuaternion(q).add(center).toArray()
  const src = node.geo
  const mask = (p) => S(3.55, 4.31, p.z) * S(1.25, 0.69, Math.hypot(Math.abs(p.x) - 2.18, p.y - 0.08))
  const inset = (v) => {
    const p = local(v),
      r = Math.hypot(Math.abs(p.x) - 2.18, p.y - 0.08)
    p.z -= mask(p) * (0.042 + 0.138 * bell(r / 0.71))
    return world(p)
  }
  const vertices = src.vertices.map(inset)
  const shapes = src.shapes
    .filter((sh) => sh.name === 'Look_up')
    .map((sh) => ({
      name: sh.name,
      delta: sh.delta.map((d, i) => {
        const a = inset(src.vertices[i].map((v, k) => v + d[k]))
        return a.map((v, k) => v - vertices[i][k])
      }),
    }))
  const iris = { ...node, geo: { ...src, vertices, shapes }, w: shapes.map(() => 0) }
  delete iris.geo.normals
  const cornea = {
    ...node,
    id: 'Cornea' + node.id.slice(3),
    mat: 'Clear_cornea',
    label: 'Cornea',
    geo: {
      type: 'mesh',
      vertices: src.vertices.map((v) => {
        const p = local(v)
        p.z += 0.011 + 0.035 * mask(p)
        return world(p)
      }),
      indices: src.indices,
      uv: src.uv,
    },
  }
  delete cornea.w
  return {
    iris,
    cornea,
    glass: {
      color: '#ffffff',
      metalness: 0,
      roughness: 0.077,
      ior: 1.376,
      transmission: 1,
      thickness: frame.unit * 0.068,
      specularIntensity: 0.45,
      double: false,
    },
  }
}
