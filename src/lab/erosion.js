// Finite-volume weathering of a regular height field. Units for elevations,
// horizontal spacing, rainfall depth and sediment thickness must agree.
function check(ok, message) {
  if (!ok) throw Error(message)
}
function dimensions(w, h) {
  check(
    [w, h].every((n) => Number.isSafeInteger(n) && n >= 3 && n <= 4096) && w * h <= 4194304,
    'Supply a 3–4096 cell grid with up to 4194304 samples',
  )
}
// Terrarium RGB encodes unsigned metres with a 32768 m offset and an
// unsigned fractional low byte. Source rows run north to south.
export function decodeTerrain(pixels, width, depth) {
  dimensions(width, depth)
  check(
    pixels instanceof Uint8Array && [3, 4].includes(pixels.length / (width * depth)),
    'Expected RGB8 or RGBA8 terrain samples',
  )
  const n = width * depth,
    stride = pixels.length / n,
    out = new Float32Array(n)
  for (let i = 0, j = 0; i < n; i++, j += stride)
    out[i] = pixels[j] * 256 + pixels[j + 1] + pixels[j + 2] / 256 - 32768
  return out
}
export function erode(heights, width, depth, options = {}) {
  dimensions(width, depth)
  const {
    dx = 1,
    dz = dx,
    iterations = 12,
    rain = 0.02 * dx,
    capacity = 0.9,
    abrasion = 0.16,
    talus = 1.25,
    creep = 0.09,
  } = options
  const n = width * depth
  check(
    heights.length === n && heights.every(Number.isFinite),
    'Expected a finite height for each terrain cell',
  )
  check(
    Number.isInteger(iterations) && iterations >= 0 && iterations <= 128 && iterations * n <= 67108864,
    'Terrain iteration budget exceeded',
  )
  check(
    [dx, dz, rain, capacity, abrasion, talus, creep].every(Number.isFinite) &&
      dx > 0 &&
      dz > 0 &&
      rain >= 0 &&
      rain <= Math.max(dx, dz) &&
      capacity >= 0 &&
      capacity <= 4 &&
      abrasion >= 0 &&
      abrasion <= 1 &&
      talus >= 0 &&
      creep >= 0 &&
      creep <= 0.2,
    'Invalid erosion parameters',
  )
  const elevation = Float32Array.from(heights)
  const water = new Float32Array(n),
    sediment = new Float32Array(n),
    runoff = new Float32Array(n)
  let nextWater = new Float32Array(n),
    nextSediment = new Float32Array(n)
  const delta = new Float32Array(n)
  const offsets = [-width, -1, 1, width, -width - 1, -width + 1, width - 1, width + 1]
  const diag = Math.hypot(dx, dz)
  const spacing = [dz, dx, dx, dz, diag, diag, diag, diag]
  for (let step = 0; step < iterations; step++) {
    nextWater.fill(0)
    nextSediment.fill(0)
    delta.fill(0)
    for (let z = 1; z < depth - 1; z++)
      for (let x = 1, i = z * width + 1; x < width - 1; x++, i++) {
        const h = elevation[i],
          surface = h + water[i]
        let target = i,
          maxSlope = 0,
          drop = 0
        for (let k = 0; k < 8; k++) {
          const j = i + offsets[k]
          const slope = (surface - elevation[j] - water[j]) / spacing[k]
          if (slope > maxSlope) {
            target = j
            maxSlope = slope
            drop = h - elevation[j]
          }
        }
        const volume = water[i] + rain
        const carrying = capacity * volume * Math.min(maxSlope, 2)
        let load = sediment[i]
        // Limit incision by the local elevation drop to prevent inverted beds.
        const transfer =
          load > carrying
            ? (carrying - load) * 0.47
            : Math.min((carrying - load) * abrasion, Math.max(0, drop) * 0.18)
        load += transfer
        delta[i] -= transfer
        const move = target === i ? 0 : 0.77
        nextWater[target] += volume * move * 0.87
        nextWater[i] += volume * (1 - move) * 0.87
        nextSediment[target] += load * move
        nextSediment[i] += load * (1 - move)
        runoff[i] += volume * move
        // Symmetric transfers for slopes above the angle of repose. Each
        // undirected pair is processed once and boundary cells collect outwash.
        if (creep) {
          for (let k = 2; k <= 3; k++) {
            const j = i + offsets[k],
              difference = h - elevation[j]
            const excess = Math.abs(difference) - talus * spacing[k]
            if (excess <= 0) continue
            const drift = creep * Math.sign(difference) * excess
            delta[i] -= drift
            delta[j] += drift
          }
        }
      }
    for (let i = 0; i < n; i++) {
      // Border material falls out of suspension immediately.
      if (i < width || i >= n - width || i % width === 0 || i % width === width - 1) {
        delta[i] += nextSediment[i]
        nextSediment[i] = nextWater[i] = 0
      }
      elevation[i] += delta[i]
      water[i] = nextWater[i]
      sediment[i] = nextSediment[i]
    }
  }
  for (let i = 0; i < n; i++) elevation[i] += sediment[i]
  // Packed horizontal components of the normal, hydraulic flow, and a
  // multiscale convexity mask. All map channels use linear data.
  const rgba = new Uint8Array(4 * n)
  const byte = (v) => Math.min(255, Math.max(0, Math.round(v * 255)))
  const wet = Math.max(1e-12, rain * iterations)
  for (let z = 0; z < depth; z++)
    for (let x = 0, i = z * width; x < width; x++, i++) {
      const l = x ? i - 1 : i,
        r = x < width - 1 ? i + 1 : i,
        t = z ? i - width : i,
        b = z < depth - 1 ? i + width : i
      const nx = (elevation[l] - elevation[r]) / (2 * dx),
        nz = (elevation[t] - elevation[b]) / (2 * dz)
      const inv = 0.5 / Math.sqrt(nx * nx + nz * nz + 1)
      let cavity = 0
      for (let radius = 1; radius <= 32; radius *= 4) {
        const x1 = i - Math.min(x, radius),
          x2 = i + Math.min(width - 1 - x, radius)
        const z1 = i - width * Math.min(z, radius),
          z2 = i + width * Math.min(depth - 1 - z, radius)
        cavity +=
          ((2 * elevation[i] - elevation[x1] - elevation[x2]) / dx +
            (2 * elevation[i] - elevation[z1] - elevation[z2]) / dz) /
          radius
      }
      rgba[4 * i] = byte(0.5 + inv * nx)
      rgba[4 * i + 1] = byte(0.5 + inv * nz)
      rgba[4 * i + 2] = byte(Math.log1p(runoff[i] / wet) * 0.33)
      rgba[4 * i + 3] = byte(0.5 + 0.165 * cavity)
    }
  return { elevation, runoff, rgba }
}
