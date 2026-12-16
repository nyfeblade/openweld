// Diffuse transfer over a regular height field. Coordinates are x, y up, z.
// The horizon in each azimuth partitions its cosine-weighted hemisphere into
// visible sky and a solid angle assigned to the strongest blocker. Solve the
// resulting sparse radiosity system with bounded Jacobi iterations.
const { max, min, hypot, round, sin, cos } = Math
export function irradiance({
  heights,
  width,
  depth,
  dx = 1,
  dz = 1,
  sun = [0.52, 0.8, -0.48],
  albedo,
  bounces = 2,
  directions = 12,
  reach = 56,
}) {
  const count = width * depth
  if (
    ![width, depth].every((v) => Number.isInteger(v) && v >= 2 && v <= 513) ||
    ![dx, dz].every((v) => Number.isFinite(v) && v > 0) ||
    ![directions, bounces, reach].every(Number.isInteger) ||
    bounces < 0 ||
    bounces > 4 ||
    directions < 4 ||
    directions > 24 ||
    reach < 1 ||
    reach > 180 ||
    !heights ||
    heights.length !== count ||
    !heights.every(Number.isFinite) ||
    !Array.isArray(sun) ||
    sun.length !== 3 ||
    !sun.every(Number.isFinite) ||
    sun[1] <= 0 ||
    (albedo && (albedo.length !== count * 3 || !albedo.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)))
  )
    throw Error('Check height field dimensions, light and transfer settings')
  const sky = new Float32Array(count),
    direct = new Float32Array(count)
  const links = new Uint32Array(directions * count),
    factors = new Float32Array(links.length)
  const beams = []
  const step = min(dx, dz)
  for (let j = 0; j <= directions; j++) {
    const a = (j * 2 * Math.PI) / directions
    const ux = j === directions ? sun[0] / (hypot(sun[0], sun[2]) || 1) : cos(a)
    const uz = j === directions ? sun[2] / (hypot(sun[0], sun[2]) || 1) : sin(a)
    const path = []
    for (let d = 1; d <= reach; d += max(1, Math.floor(d * 0.34))) {
      const x = round((ux * d * step) / dx),
        z = round((uz * d * step) / dz)
      if (!x && !z) continue
      path.push({ x, z, inv: 1 / hypot(x * dx, z * dz), offset: x + z * width })
    }
    beams.push(path)
  }
  const slope = sun[1] / max(1e-7, hypot(sun[0], sun[2]))
  const source = new Float32Array(count * 3)
  for (let k = 0; k < count; k++) {
    const x = k % width,
      z = (k / width) | 0
    let open = 1
    for (let j = 0; j < beams.length; j++) {
      const path = beams[j]
      let high = 0,
        block = k
      for (let n = 0; n < path.length; n++) {
        const { x: u, z: v, inv, offset } = path[n]
        if (x + u < 0 || x + u >= width || z + v < 0 || z + v >= depth) break
        const h = (heights[k + offset] - heights[k] - 0.07 * step) * inv
        if (h > high) {
          high = h
          block = k + offset
        }
      }
      if (j === directions) {
        direct[k] = max(0, min(1, (slope - high) * 12 + 0.5))
      } else {
        const weight = (high * high) / (1 + high * high) / directions
        links[k * directions + j] = block
        factors[k * directions + j] = weight
        open -= weight
      }
    }
    sky[k] = max(0, open)
    for (let c = 0; c < 3; c++) source[k * 3 + c] = sky[k] + direct[k] * [0.79, 0.66, 0.52][c]
  }
  let incoming = source
  const bounce = new Float32Array(count * 3)
  for (let iter = 0; iter < bounces; iter++) {
    const next = source.slice()
    for (let k = 0; k < count; k++) {
      for (let c = 0; c < 3; c++) {
        let reflected = 0
        for (let j = k * directions; j < (k + 1) * directions; j++) {
          const neighbor = links[j] * 3 + c
          reflected += factors[j] * incoming[neighbor] * (albedo?.[neighbor] ?? 0.32)
        }
        bounce[3 * k + c] = reflected
        next[3 * k + c] += reflected
      }
    }
    incoming = next
  }
  return { sky, direct, bounce }
}
