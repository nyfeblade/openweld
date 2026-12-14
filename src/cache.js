// A local-space simulation cache is decoupled from the render topology.
// Atlas coordinates transfer coarse motion to all vertices at each UV seam.
function pack(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
export function bakeMotion(node, clip, frames, binding) {
  const length = frames[0]?.length
  if (!length || length % 3 || frames.length !== clip.end + 1) throw Error('Missing simulation frames')
  let peak = 1e-5
  for (const row of frames) {
    if (row.length !== length) throw Error('Simulation topology changed')
    for (let v of row) peak = Math.max(peak, Math.abs(v))
  }
  if (!Number.isFinite(peak)) throw Error('Simulation diverged')
  // Store the quantization unit in nanometres so a scene saved to six decimal
  // places still round-trips its full precision.
  const nm = Math.ceil((peak * 1e9) / 32760),
    q = new Int16Array(length * frames.length)
  let i = 0
  for (let row of frames) for (let v of row) q[i++] = Math.round((v * 1e9) / nm)
  node.simulation = {
    binding,
    clip: clip.name,
    nm,
    length,
    frames: frames.length,
    data: pack(new Uint8Array(q.buffer)),
  }
}
function cubic(t) {
  return [
    -0.5 * t * (1 - t) ** 2,
    1 - 2.5 * t * t + 1.5 * t ** 3,
    0.5 * t + 2 * t * t - 1.5 * t ** 3,
    -0.5 * t * t * (1 - t),
  ]
}
function sampler(binding, g, length) {
  const n = g.attributes.position.count
  const { cols, rows, wrap, guide } = binding
  if (guide) {
    if (guide.length !== n || !guide.every((k) => Number.isInteger(k) && k >= 0 && 3 * k < length))
      throw Error('Guide topology mismatch')
    return (src, out) => {
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) out[3 * i + j] = src[3 * guide[i] + j]
    }
  }
  if (
    !g.attributes.uv ||
    !Number.isInteger(cols) ||
    !Number.isInteger(rows) ||
    cols * rows * 3 !== length ||
    rows < 2 ||
    cols < 2
  )
    throw Error('Missing UV binding')
  let weights = new Float32Array(n * 16),
    indices = new Uint32Array(n * 16)
  for (let i = 0; i < n; i++) {
    const u = Math.min(1, Math.max(0, g.attributes.uv.getX(i))) * (wrap ? cols : cols - 1),
      v = Math.min(1, Math.max(0, 1 - g.attributes.uv.getY(i))) * (rows - 1)
    const p = Math.floor(u),
      q = Math.floor(v),
      U = cubic(u - p),
      V = cubic(v - q)
    let k = 16 * i
    for (let b = 0; b < 4; b++)
      for (let a = 0; a < 4; a++) {
        let x = wrap ? (cols + p + a - 1) % cols : Math.min(cols - 1, Math.max(0, p + a - 1))
        let y = Math.min(rows - 1, Math.max(0, q + b - 1))
        indices[k] = 3 * (y * cols + x)
        weights[k++] = U[a] * V[b]
      }
  }
  return (src, out) => {
    for (let i = 0, k = 0; i < n; i++) {
      let a = 0,
        b = 0,
        c = 0
      for (let j = 0; j < 16; j++, k++) {
        const p = indices[k],
          w = weights[k]
        a += src[p] * w
        b += src[p + 1] * w
        c += src[p + 2] * w
      }
      out[3 * i] = a
      out[3 * i + 1] = b
      out[3 * i + 2] = c
    }
  }
}
export function motionPlayer(node, g) {
  const sim = node.simulation
  if (!sim) return null
  const { length, frames, nm, binding } = sim
  if (
    ![length, frames, nm].every((k) => Number.isSafeInteger(k) && k > 0) ||
    length % 3 ||
    !binding ||
    sim.data?.length !== 4 * Math.ceil((length * frames * 2) / 3)
  )
    throw Error('Invalid simulation header')
  const bytes = Uint8Array.from(atob(sim.data), (c) => c.charCodeAt(0))
  if (bytes.length !== length * frames * 2) throw Error('Truncated simulation')
  const raw = new Int16Array(bytes.buffer)
  const map = sampler(binding, g, length),
    position = g.attributes.position,
    base = position.array.slice(),
    temp = new Float32Array(length),
    delta = new Float32Array(base.length)
  const normals = g.attributes.normal.array.slice()
  let last = -1
  function apply(clip, f) {
    const t = clip?.name === sim.clip ? Math.max(0, Math.min(frames - 1, f)) : -1
    if (t === last) return
    last = t
    if (t < 0) {
      position.array.set(base)
      g.attributes.normal.array.set(normals)
      g.attributes.normal.needsUpdate = true
    } else {
      const a = Math.floor(t) * length,
        b = Math.min(a + length, raw.length - length),
        u = t % 1
      for (let j = 0; j < length; j++) temp[j] = ((1 - u) * raw[a + j] + u * raw[b + j]) * nm * 1e-9
      map(temp, delta)
      for (let j = 0; j < base.length; j++) position.array[j] = base[j] + delta[j]
      g.computeVertexNormals()
    }
    position.needsUpdate = true
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
  return { apply, map, raw, base, sim }
}
// Greedy column-pivoted QR. The native player always uses the complete cache.
// Reduce only for clients that support morph animation but lack vertex caches.
export function motionBasis(player, budget = 28, tolerance = 0.00035) {
  const {
    sim: { frames, length, nm },
    raw,
    map,
    base,
  } = player
  const data = Float32Array.from(raw, (x) => x * nm * 1e-9),
    w = Array.from({ length: frames }, () => []),
    shapes = []
  let error = 0,
    average = 0
  for (let n = 0; n <= budget; n++) {
    let peak = 0,
      start = 0,
      total = 0
    for (let t = 0; t < frames; t++) {
      let s = 0
      for (let j = t * length; j < (t + 1) * length; j++) s += data[j] * data[j]
      total += s
      if (s > peak) {
        peak = s
        start = t * length
      }
    }
    error = Math.sqrt((peak * 3) / length)
    average = Math.sqrt((total * 3) / (length * frames))
    if (error < tolerance || n === budget || peak < 1e-18) break
    const col = data.slice(start, start + length),
      buf = new Float32Array(base.length)
    map(col, buf)
    shapes.push(buf)
    for (let t = 0; t < frames; t++) {
      let dot = 0
      const offset = t * length
      for (let j = 0; j < length; j++) dot += data[offset + j] * col[j]
      const k = dot / peak
      w[t].push(k)
      for (let j = 0; j < length; j++) data[offset + j] -= k * col[j]
    }
  }
  return { w, shapes, error, average }
}

// A temporal covariance matrix lets us keep more motion per exported shape.
// Bound the matrix size. Long clips use the streaming pivoted basis instead.
export function principalMotion(player, budget = 32, tolerance = 0.00042) {
  const {
    sim: { frames: F, length: L, nm },
    raw,
    map,
    base,
  } = player
  if (F > 600 || F * F * L > 650e6) return motionBasis(player, budget, tolerance)
  const X = Float64Array.from(raw, (x) => x * nm * 1e-9),
    A = new Float64Array(F * F)
  for (let i = 0; i < F; i++)
    for (let j = 0; j <= i; j++) {
      let v = 0
      for (let p = i * L, q = j * L, k = 0; k < L; k++) v += X[p + k] * X[q + k]
      A[i * F + j] = A[j * F + i] = v
    }
  const w = Array.from({ length: F }, () => []),
    shapes = []
  const v = new Float64Array(F),
    tmp = new Float64Array(F),
    col = new Float64Array(L)
  let error, average
  for (let c = 0; c <= budget; c++) {
    let peak = 0,
      trace = 0,
      pivot = 0
    for (let i = 0; i < F; i++) {
      let d = Math.max(0, A[i * F + i])
      trace += d
      if (d > peak) {
        peak = d
        pivot = i
      }
    }
    average = Math.sqrt((3 * trace) / (L * F))
    error = Math.sqrt((3 * peak) / L)
    if (peak < 1e-17 || error < tolerance || c === budget) break
    v.fill(0)
    v[pivot] = 1
    // Deflated power iteration starts at the frame with the most residual energy.
    for (let iter = 0; iter < 13; iter++) {
      let norm = 0
      for (let i = 0; i < F; i++) {
        let dot = 0
        for (let j = 0, k = i * F; j < F; j++) dot += A[k + j] * v[j]
        tmp[i] = dot
        norm += dot * dot
      }
      norm = 1 / Math.sqrt(norm)
      for (let i = 0; i < F; i++) v[i] = tmp[i] * norm
    }
    col.fill(0)
    for (let i = 0; i < F; i++) for (let k = 0, q = i * L; k < L; k++) col[k] += X[q + k] * v[i]
    let norm = 0
    for (let i = 0; i < L; i++) norm += col[i] * col[i]
    if (norm < 1e-20) break
    let max = 1e-15
    for (let i = 0; i < F; i++) {
      let dot = 0
      for (let j = 0, q = i * L; j < L; j++) dot += X[q + j] * col[j]
      tmp[i] = dot / norm
      max = Math.max(max, Math.abs(tmp[i]))
    }
    for (let i = 0; i < F; i++) {
      w[i].push(tmp[i] / max)
      for (let j = 0; j < F; j++) A[i * F + j] -= norm * tmp[i] * tmp[j]
      for (let j = 0, q = i * L; j < L; j++) X[q + j] -= tmp[i] * col[j]
    }
    for (let i = 0; i < L; i++) col[i] *= max
    const buf = new Float32Array(base.length)
    map(col, buf)
    shapes.push(buf)
  }
  return { w, shapes, error, average }
}
