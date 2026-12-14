import * as T from 'three'
// Adjacent guides form a strip of follicles. Density is the number of
// generated fibres per strip. Store only the guides in the native project.
const defaults = {
  density: 12,
  radius: 0.000045,
  frizz: 0.00068,
  clump: 0.43,
  seed: 19,
  sections: 16,
  spread: 0.0012,
}
export function checkGroom(g) {
  const { density, radius, seed, sections, frizz, clump, spread, guides } = { ...defaults, ...g }
  if (
    ![density, seed, sections].every(Number.isSafeInteger) ||
    !Array.isArray(guides) ||
    guides.length < 2 ||
    density < 1 ||
    sections < 3 ||
    sections > 128 ||
    density * (guides.length - 1) * (sections + 1) > 1000000
  )
    throw Error('Invalid groom density or section count')
  if (
    ![spread, frizz, radius, clump].every(Number.isFinite) ||
    radius <= 0 ||
    frizz < 0 ||
    spread < 0 ||
    clump < 0 ||
    clump > 1
  )
    throw Error('Invalid groom width, spread, frizz or clump')
  if (
    guides[0]?.length < 3 ||
    !guides.every(
      (a) =>
        Array.isArray(a) &&
        a.length === guides[0].length &&
        a.every((p) => p?.length === 3 && Array.isArray(p) && p.every(Number.isFinite)),
    )
  )
    throw Error('Give each guide the same number of XYZ points')
  return density * (guides.length - 1)
}
const v = () => new T.Vector3()
const smooth = (t) => Math.min(1, Math.max(0, t)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, t)))
export function groomGeometry(g) {
  const count = checkGroom(g)
  const { density, radius, sections, seed, spread, frizz, clump, guides } = { ...defaults, ...g }
  const pts = Array.from({ length: sections + 1 }, v),
    N = count * 3 * (sections + 1)
  const vertices = new Float32Array(N * 3),
    normals = new Float32Array(N * 3),
    uv = new Float32Array(N * 2)
  const indices = new Uint32Array(18 * count * sections)
  let vertex = 0,
    index = 0
  // Smooth in the direction of growth before interpolating between guides.
  const paths = guides.map((line) =>
    new T.CatmullRomCurve3(
      line.map((p) => v().fromArray(p)),
      false,
      'catmullrom',
      0.5,
    ).getPoints(sections),
  )
  const up = new T.Vector3(0, 1, 0),
    forward = new T.Vector3(0, 0, 1)
  const dir = v(),
    a = v(),
    b = v(),
    radial = v()
  const tau = 2 * Math.PI,
    co = [1, -0.5, -0.5],
    si = [0, 0.8660254037844, -0.8660254037844]
  for (let row = 0; row < paths.length - 1; row++)
    for (let j = 0; j < density; j++) {
      // Separate streams keep existing children stable as density changes.
      let rng = (seed ^ Math.imul(row + 1, 0x6c8e9cf5) ^ Math.imul(j + 1, 0x9e3779b1)) >>> 0
      const rand = () => {
        rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0
        return rng / 4294967296
      }
      rand()
      rand()
      rand()
      const t = rand(),
        shade = rand(),
        phase = tau * rand(),
        turn = 5 + rand() * 12
      const wave = frizz * (0.25 + 0.75 * rand()) * (rand() < 0.017 ? 3.5 : 1),
        r = radius * (0.58 + 0.72 * rand())
      const off = spread * Math.sqrt(rand()),
        az = rand() * tau,
        root = (rand() - 0.5) * spread * 1.4
      for (let k = 0; k <= sections; k++) {
        let u = k / sections,
          lean = Math.sin(u * Math.PI),
          blend = clump * smooth(4 * u)
        const center = pts[k].lerpVectors(paths[row][k], paths[row + 1][k], t + (0.5 - t) * blend)
        const q = phase + turn * u
        const drift = off * (1 - 0.72 * blend)
        center.x += drift * Math.cos(az) + wave * Math.sin(q) * lean
        center.y += drift * Math.sin(az) + wave * Math.cos(q * 0.83) * lean + root * (1 - u) ** 3
        center.z += wave * lean * Math.sin(0.73 * q + az) + root * 0.43
      }
      // Parallel transport prevents twists. Analytic radial normals preserve
      // the cylindrical highlights with just three sides per cross section.
      for (let k = 0; k <= sections; k++) {
        const u = k / sections
        dir.subVectors(pts[Math.min(k + 1, sections)], pts[Math.max(0, k - 1)])
        if (dir.lengthSq() < 1e-18) dir.copy(up)
        dir.normalize()
        if (!k || Math.abs(a.dot(dir)) > 0.996) a.copy(Math.abs(dir.y) < 0.9 ? up : forward)
        a.addScaledVector(dir, -dir.dot(a)).normalize()
        b.crossVectors(dir, a)
        const width = r * (0.092 + 0.908 * smooth(u * 6.2)) * (1 - 0.974 * u ** 4)
        const base = vertex
        for (let l = 0; l < 3; l++) {
          radial.copy(a).multiplyScalar(co[l]).addScaledVector(b, si[l])
          radial.toArray(normals, vertex * 3)
          radial
            .multiplyScalar(width)
            .add(pts[k])
            .toArray(vertices, vertex * 3)
          uv[2 * vertex] = u
          uv[2 * vertex + 1] = shade
          if (k) {
            let near = base + ((l + 1) % 3)
            indices[index++] = vertex - 3
            indices[index++] = near - 3
            indices[index++] = vertex
            indices[index++] = near - 3
            indices[index++] = near
            indices[index++] = vertex
          }
          vertex++
        }
      }
    }
  const result = new T.BufferGeometry()
  result.setIndex(new T.BufferAttribute(indices, 1))
  result.setAttribute('position', new T.BufferAttribute(vertices, 3))
  result.setAttribute('normal', new T.BufferAttribute(normals, 3))
  result.setAttribute('uv', new T.BufferAttribute(uv, 2))
  return result
}
