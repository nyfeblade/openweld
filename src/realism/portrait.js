// Register a common deformable surface to manually identified features.
// Cameras are in a subject-centred frame. Pixels have their origin at top left.
// A parameter step is scaled by its uncertainty before damping.
import * as T from 'three'

const deg = Math.PI / 180
const clamp = (x, a, b) => Math.max(a, Math.min(x, b))
const V = (p) => new T.Vector3().fromArray(p)
const valid = (p, n) => Array.isArray(p) && p.length === n && p.every(Number.isFinite)
function solve(A, b) {
  const a = A.map((r, i) => [...r, b[i]])
  for (let i = 0; i < a.length; i++) {
    let best = i
    for (let j = i + 1; j < a.length; j++) if (Math.abs(a[j][i]) > Math.abs(a[best][i])) best = j
    ;[a[i], a[best]] = [a[best], a[i]]
    const d = a[i][i]
    if (Math.abs(d) < 1e-10) return null
    for (let k = i; k <= a.length; k++) a[i][k] /= d
    for (let j = 0; j < a.length; j++)
      if (j !== i) {
        const t = a[j][i]
        for (let k = i; k <= a.length; k++) a[j][k] -= t * a[i][k]
      }
  }
  return a.map((row) => row.at(-1))
}

export function optimize(start, ranges, fn, steps) {
  let x = start.slice(),
    damping = 0.003
  const norm = (v) => v.reduce((s, a) => s + a * a, 0)
  for (let iteration = 0; iteration < steps; iteration++) {
    const base = fn(x),
      cost = norm(base)
    const jac = x.map((v, i) => {
      const p = x.slice(),
        h = 0.00015
      p[i] += h * ranges[i][0]
      return fn(p).map((a, k) => (a - base[k]) / h)
    })
    const dot = (r, s) => {
      let a = 0
      for (let k = 0; k < r.length; k++) a += r[k] * s[k]
      return a
    }
    const normal = jac.map((row) => jac.map((col) => dot(row, col)))
    const rhs = jac.map((row) => -dot(row, base))
    let accepted = false
    for (let trial = 0; trial < 7; trial++) {
      const delta = solve(
        normal.map((r, i) => r.map((v, j) => (i === j ? v + damping * (1 + v) : v))),
        rhs,
      )
      if (!delta) throw Error('Degenerate fit. Spread the pins across the subject.')
      const y = x.map((v, i) => clamp(v + delta[i] * ranges[i][0], ranges[i][1], ranges[i][2]))
      const next = norm(fn(y))
      if (next < cost) {
        x = y
        damping = Math.max(0.00001, damping * 0.35)
        accepted = true
        if (cost - next < 1e-7 * (1 + cost)) return x
        break
      }
      damping *= 6
    }
    if (!accepted) break
  }
  return x
}

// [yaw, elevation, roll, horizontal shift, vertical shift, width at origin, distance]
export function cameraFrame(v, c) {
  const [yaw, pitch, roll, x, y, width, d] = c
  const q = new T.Quaternion().setFromEuler(new T.Euler(-pitch * deg, yaw * deg, roll * deg, 'YXZ'))
  const right = V([1, 0, 0]).applyQuaternion(q),
    up = V([0, 1, 0]).applyQuaternion(q)
  const back = V([0, 0, 1]).applyQuaternion(q)
  const origin = back.clone().multiplyScalar(d).addScaledVector(right, x).addScaledVector(up, y)
  const f = (d * v.width) / width
  function pixel(p) {
    const k = f / Math.max(d * 0.02, d - back.dot(p))
    return [v.width / 2 + (right.dot(p) - x) * k, v.height / 2 - (up.dot(p) - y) * k]
  }
  function ray([a, b]) {
    return back
      .clone()
      .negate()
      .addScaledVector(right, (a - v.width / 2) / f)
      .addScaledVector(up, (v.height / 2 - b) / f)
      .normalize()
  }
  return { origin, q, pixel, ray, f }
}
function basis(spec) {
  if (!valid(spec.center, 3) || !valid(spec.rotation, 4) || !(spec.unit > 0 && Number.isFinite(spec.unit)))
    throw Error('Invalid object frame')
  return new T.Quaternion(...spec.rotation).normalize()
}
export function matchedCamera(spec, v, c) {
  const { origin, q, f } = cameraFrame(v, c),
    frame = basis(spec)
  const cam = new T.PerspectiveCamera(
    (2 * Math.atan(v.height / (2 * f))) / deg,
    v.width / v.height,
    c[6] * spec.unit * 0.005,
    c[6] * spec.unit * 100,
  )
  cam.position.copy(origin.applyQuaternion(frame).multiplyScalar(spec.unit).add(V(spec.center)))
  cam.quaternion.multiplyQuaternions(frame, q)
  cam.updateMatrixWorld()
  return cam
}

// Intersection in least squares of the viewing rays. Ignore near-parallel
// baselines. Per-view expression offsets bring points back to the rest shape.
export function intersectRays(rays) {
  if (rays.length < 2) return null
  const A = Array.from({ length: 3 }, () => [0, 0, 0]),
    b = [0, 0, 0]
  let angle = 0
  for (const { origin, dir, weight = 1 } of rays) {
    for (const other of rays)
      angle = Math.max(angle, Math.acos(Math.min(1, Math.abs(dir.dot(other.dir)))) / deg)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const v = weight * (Number(i === j) - dir.getComponent(i) * dir.getComponent(j))
        A[i][j] += v
        b[i] += v * origin.getComponent(j)
      }
  }
  if (angle < 5) return null
  const point = solve(A, b)
  if (!point || rays.some((r) => V(point).sub(r.origin).dot(r.dir) <= 0)) return null
  return { point, angle }
}

function samples(model, spec) {
  const inverse = basis(spec).invert()
  const center = V(spec.center)
  const channels = new Set([
    ...spec.controls.flat(),
    ...spec.views.flatMap((v) => [...Object.keys(v.pose || {}), ...(v.articulation || []).flat()]),
  ])
  model.root.updateMatrixWorld(true)
  const objects = new Map()
  function vertex(id, i) {
    const o = model.objects[id]
    if (
      !o?.isMesh ||
      o.isSkinnedMesh ||
      !Number.isInteger(i) ||
      i < 0 ||
      i >= o.geometry.attributes.position.count
    )
      throw Error('Missing static mesh vertex for ' + id)
    if (!objects.has(id)) {
      const m = new T.Matrix4()
        .makeRotationFromQuaternion(inverse)
        .multiply(new T.Matrix4().makeTranslation(-center.x, -center.y, -center.z))
        .multiply(o.matrixWorld)
      const a = new T.Matrix3().setFromMatrix4(m)
      const fields = []
      for (const [name, j] of Object.entries(o.morphTargetDictionary || {})) {
        const weight = o.morphTargetInfluences[j]
        if (weight || channels.has(name))
          fields.push({ name, weight, attr: o.geometry.morphAttributes.position[j] })
      }
      objects.set(id, { m, a, fields })
    }
    const { m, a, fields } = objects.get(id)
    const p = new T.Vector3().fromBufferAttribute(o.geometry.attributes.position, i)
    const base = p.clone().applyMatrix4(m).divideScalar(spec.unit),
      delta = []
    for (const { attr, name, weight } of fields) {
      const d = new T.Vector3().fromBufferAttribute(attr, i)
      if (!o.geometry.morphTargetsRelative) d.sub(p)
      d.applyMatrix3(a).divideScalar(spec.unit)
      if (channels.has(name)) {
        if (d.lengthSq() > 1e-14) delta.push([name, d])
      } else base.addScaledVector(d, weight)
    }
    return (w) => {
      const pt = base.clone()
      for (const [name, d] of delta) if (w[name]) pt.addScaledVector(d, w[name])
      return pt
    }
  }
  const anchors = new Map(Object.entries(spec.points).map(([name, [id, i]]) => [name, vertex(id, i)]))
  const surface = []
  for (const id of spec.outline || []) {
    const n = model.objects[id]?.geometry?.attributes.position.count
    if (!n) throw Error('Missing contour mesh ' + id)
    const step = Math.max(1, Math.ceil(n / 6000))
    for (let j = 0; j < n; j += step) surface.push(vertex(id, j))
  }
  return { anchors, surface }
}
export function channelWeights(controls, x) {
  const w = {}
  controls.forEach(([pos, neg], i) => {
    w[pos] = Math.max(0, x[i])
    if (neg) w[neg] = Math.max(0, -x[i])
  })
  return w
}
function rowsFor(v, anchors) {
  return Object.entries(v.pixels).map(([name, p]) => {
    if (
      !anchors.has(name) ||
      !Array.isArray(p) ||
      p.length < 2 ||
      p.length > 3 ||
      !p.every(Number.isFinite) ||
      p[2] <= 0
    )
      throw Error('Invalid observation for ' + name)
    return { name, sample: anchors.get(name), target: p.slice(0, 2), weight: p[2] ?? 1 }
  })
}
// A contour is a tangent line observed in a photo, not a particular
// vertex. Recompute its supporting vertex after each outer iteration.
function borders(v, c, w, surface) {
  if (!v.edges?.length) return []
  if (!surface.length) throw Error('Select a contour mesh')
  const frame = cameraFrame(v, c)
  const projected = surface.map((fn) => frame.pixel(fn(w)))
  return v.edges.map(([x, y, a, b, weight = 0.5], i) => {
    const len = Math.hypot(a, b)
    if (![x, y, len, weight].every(Number.isFinite) || !len || weight <= 0) throw Error('Invalid contour')
    const normal = [a / len, b / len]
    let best = -Infinity,
      chosen
    for (let j = 0; j < projected.length; j++) {
      const [u, t] = projected[j],
        d = u * normal[0] + t * normal[1]
      if (d > best) {
        best = d
        chosen = j
      }
    }
    return { name: 'Contour ' + (i + 1), target: [x, y], normal, weight, sample: surface[chosen] }
  })
}
function measure(rows, v, c, w) {
  const frame = cameraFrame(v, c)
  return rows.map(({ name, target, sample, weight, normal }) => {
    const pixel = frame.pixel(sample(w))
    let dx = pixel[0] - target[0],
      dy = pixel[1] - target[1]
    if (normal) {
      const e = normal[0] * dx + normal[1] * dy
      dx = e * normal[0]
      dy = e * normal[1]
    }
    return {
      name,
      mobile: !!v.mobile?.includes(name),
      target,
      pixel: normal ? [target[0] + dx, target[1] + dy] : pixel,
      dx,
      dy,
      weight,
      edge: !!normal,
      error: Math.hypot(dx, dy),
    }
  })
}
function residual(rows, v, c, w) {
  const result = []
  for (const { dx, dy, weight, error } of measure(rows, v, c, w)) {
    const k = 500 / Math.max(v.width, v.height)
    const gain = k * Math.sqrt(weight / Math.sqrt(1 + ((k * error) / 12) ** 2))
    result.push(gain * dx, gain * dy)
  }
  return result
}
export function cameraRanges(v) {
  const [a, b, r, x, y, s, d] = v.seed
  if (
    !valid(v.seed, 7) ||
    s <= 0 ||
    d <= 0 ||
    !Number.isFinite(v.width + v.height) ||
    v.width < 1 ||
    v.height < 1
  )
    throw Error('Invalid starting camera')
  return [
    [10, a - 55, a + 55],
    [10, b - 50, b + 50],
    [12, r - 55, r + 55],
    [s * 0.1, x - s, x + s],
    [s * 0.1, y - s, y + s],
    [s * 0.15, s * 0.42, s * 2.1],
    [d * 0.2, d * 0.48, d * 2.3],
  ]
}
export function prior(v, c) {
  const s = v.seed
  return [
    (c[0] - s[0]) / 8,
    (c[1] - s[1]) / 8,
    (c[2] - s[2]) / 10,
    Math.log(c[5] / s[5]) * 5,
    Math.log(c[6] / s[6]) * 9,
  ]
}
export function calibrate(v, rows, w) {
  if (rows.length < 6) throw Error(v.name + ' needs at least six visible pins')
  const a = rows[0].target
  if (
    !rows.some(({ target: b }) =>
      rows.some(
        ({ target: d }) =>
          Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])) > 0.001 * v.width * v.height,
      ),
    )
  )
    throw Error('Spread pins over a larger area')
  return optimize(v.seed, cameraRanges(v), (c) => [...residual(rows, v, c, w), ...prior(v, c)], 24)
}

function summary(rows, focus) {
  const rms = (r) => (r.length ? Math.sqrt(r.reduce((s, x) => s + x.error ** 2, 0) / r.length) : null)
  return {
    focus: rms(rows.filter((r) => !r.edge && focus?.points?.includes(r.name))),
    pins: rms(rows.filter((r) => !r.edge && !r.mobile)),
    mobile: rms(rows.filter((r) => r.mobile)),
    contour: rms(rows.filter((r) => r.edge)),
    rows,
  }
}
export function fitPortrait(model, spec) {
  if (
    !spec.views.length ||
    spec.views.length > 12 ||
    Object.keys(spec.points).length > 160 ||
    spec.controls.length > 24
  )
    throw Error('Use 1–12 photos, up to 160 pins and 24 controls')
  const training = spec.views.filter((v) => !v.check)
  if (!training.length) throw Error('Choose at least one fit view')
  // One reference can register a camera but cannot establish depth.
  // Leave the authored weights in the base mesh, including opposing pairs.
  if (training.length === 1) spec = { ...spec, controls: [] }
  const { anchors, surface } = samples(model, spec)
  const rows = spec.views.map((v) => rowsFor(v, anchors))
  const rigid = (v, i) => rows[i].filter((r) => !r.normal && !v.mobile?.includes(r.name))
  const fixed = (v, i) => rowsFor(v, anchors).filter((r) => !v.mobile?.includes(r.name))
  const poseFor = (v, i, c, w) => {
    const free = v.articulation || []
    if (!free.length) return v.pose || {}
    const pins = rowsFor(v, anchors).filter((r) => v.mobile?.includes(r.name))
    const values = (x) => ({ ...v.pose, ...channelWeights(free, x) })
    const fitted = optimize(
      free.map(() => 0),
      free.map((pair) => [0.5, pair[1] ? -1 : 0, 1]),
      (x) => [...residual(pins, v, c, { ...w, ...values(x) }), ...x.map((a) => a * 2)],
      12,
    )
    return values(fitted)
  }
  const neutral = spec.controls.map(() => 0)
  const weights = (x) => channelWeights(spec.controls, x)
  const before = spec.views.map((v, i) => calibrate(v, rigid(v, i), v.pose || {}))
  const n = spec.controls.length
  let x = neutral,
    cams = before.slice()
  if (training.length > 1 && n) {
    const combined = spec.views.map((v, i) => ({ i, v })).filter((t) => !t.v.check)
    const bounds = [...spec.controls.map((c) => [0.35, c[1] ? -1 : 0, 1]), ...training.flatMap(cameraRanges)]
    for (let pass = 0; pass < 4; pass++) {
      for (const { v, i } of combined) {
        const w = { ...weights(x), ...v.pose }
        rows[i] = [...fixed(v, i), ...borders(v, cams[i], w, surface)]
      }
      const result = optimize(
        [...x, ...combined.flatMap((t) => cams[t.i])],
        bounds,
        (params) => {
          const w = weights(params),
            a = params.slice(0, n).map((t) => t * (spec.penalty ?? 5))
          combined.forEach(({ v, i }, j) => {
            const c = params.slice(n + j * 7, n + (j + 1) * 7)
            a.push(...residual(rows[i], v, c, { ...w, ...v.pose }), ...prior(v, c))
          })
          return a
        },
        10,
      )
      x = result.slice(0, n)
      combined.forEach(({ i }, j) => {
        cams[i] = result.slice(n + 7 * j, n + 7 * (j + 1))
      })
    }
  }
  const values = weights(x)
  const views = spec.views.map((v, i) => {
    const obs = rowsFor(v, anchors)
    if (v.check) cams[i] = calibrate(v, fixed(v, i), { ...values, ...v.pose })
    const pose = poseFor(v, i, cams[i], values)
    const w = { ...values, ...pose }
    const inspect = (camera, pose) =>
      summary(measure([...obs, ...borders(v, camera, pose, surface)], v, camera, pose), spec.focus)
    return {
      name: v.name,
      pose,
      check: !!v.check,
      camera: cams[i],
      baseline: before[i],
      before: inspect(before[i], v.pose || {}),
      after: inspect(cams[i], w),
    }
  })
  const cloud = []
  for (const [name, sample] of anchors) {
    const rays = []
    const base = sample(values)
    spec.views.forEach((v, i) => {
      const p = v.pixels[name]
      if (v.check || v.mobile?.includes(name) || !Array.isArray(p)) return
      const f = cameraFrame(v, cams[i])
      rays.push({
        origin: f.origin.sub(sample({ ...values, ...v.pose })).add(base),
        dir: f.ray(p),
        weight: p[2] ?? 1,
      })
    })
    const hit = intersectRays(rays)
    if (hit)
      cloud.push({
        name,
        views: rays.length,
        angle: hit.angle,
        position: V(hit.point)
          .applyQuaternion(basis(spec))
          .multiplyScalar(spec.unit)
          .add(V(spec.center))
          .toArray(),
        gap: V(hit.point).distanceTo(base) * spec.unit,
      })
  }
  if (training.length >= 2 && cloud.length < 4)
    throw Error('Insufficient parallax. Use different angles with at least four shared pins.')
  return { values, views, cloud }
}

// Return a new document. Source vertices and previous undo entries stay intact.
export function applyPortrait(doc, spec, result) {
  const nodes = doc.nodes.map((n) => {
    if (n.kind === 'camera') {
      const i = spec.views.findIndex((v) => v.cameraId === n.id)
      if (i < 0 || n.parent) return n
      const params = result.views[i].camera,
        cam = matchedCamera(spec, spec.views[i], params)
      return {
        ...n,
        p: cam.position.toArray(),
        r: cam.rotation
          .toArray()
          .slice(0, 3)
          .map((a) => a / deg),
        fov: cam.fov,
        aim: cam
          .getWorldDirection(new T.Vector3())
          .multiplyScalar(params[6] * spec.unit)
          .add(cam.position)
          .toArray(),
      }
    }
    if (!n.geo?.shapes?.some(({ name }) => Object.hasOwn(result.values, name))) return n
    const w = n.geo.shapes.map(({ name }, i) =>
      Object.hasOwn(result.values, name) ? result.values[name] : (n.w?.[i] ?? 0),
    )
    return { ...n, w }
  })
  return { ...doc, nodes, portrait: { ...spec, result } }
}

// Rendering and picking must use the same pose, without altering the timeline.
export function withPortraitPose(root, weights, fn) {
  if (!weights) return fn()
  const saved = []
  try {
    root.traverse((o) => {
      if (!o.morphTargetInfluences) return
      const a = o.morphTargetInfluences
      saved.push([a, a.slice()])
      for (const [k, i] of Object.entries(o.morphTargetDictionary))
        if (Object.hasOwn(weights, k)) a[i] = weights[k]
    })
    return fn()
  } finally {
    for (const [a, v] of saved) a.splice(0, a.length, ...v)
  }
}
