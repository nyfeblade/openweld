// Extended position-based dynamics. State uses metres, kilograms and seconds.
// The target array can change every step. An inverse mass of zero marks a pin.
// Lambda accumulates within one substep, never across a change in dt.
export class Fabric {
  constructor(rest, { mass = 0.000075, gravity = [0, -9.81, 0], drag = 2.4, air = 3.2, skin = 0.003 } = {}) {
    if (!rest.length || rest.length % 3 || !rest.every(Number.isFinite) || !(mass > 0))
      throw Error('Invalid particle data')
    const n = (this.count = rest.length / 3)
    this.x = new Float64Array(rest)
    this.rest = this.x.slice()
    this.prev = this.x.slice()
    this.v = new Float64Array(rest.length)
    this.w = new Float64Array(n).fill(1 / mass)
    this.gravity = gravity
    this.drag = drag
    this.air = air
    this.skin = skin
    this.edges = []
    this.tris = []
    this.contactCount = 0
    this.tethers = new Float32Array(n).fill(Infinity)
  }
  link(i, j, compliance = 0, type = 'stretch', scale = 1) {
    if (
      i === j ||
      i < 0 ||
      j < 0 ||
      i >= this.count ||
      j >= this.count ||
      !Number.isInteger(i) ||
      !Number.isInteger(j) ||
      !(compliance >= 0)
    )
      throw Error('Invalid link')
    const x = this.rest,
      a = i * 3,
      b = j * 3
    const l = Math.sqrt((x[a] - x[b]) ** 2 + (x[a + 1] - x[b + 1]) ** 2 + (x[a + 2] - x[b + 2]) ** 2) * scale
    if (l < 1e-9) throw Error('Degenerate link')
    this.edges.push({ a, b, i, j, l, compliance, type, lambda: 0 })
  }
  grid(cols, rows, { stretch = 0.000019, shear = 0.00021, bend = 0.012, wrap = false } = {}) {
    if (
      cols * rows !== this.count ||
      cols < 2 ||
      rows < 2 ||
      !Number.isInteger(cols) ||
      !Number.isInteger(rows)
    )
      throw Error('Grid dimensions do not match')
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i,
          h = j * cols + ((i + 1) % cols)
        if (i + 1 < cols || wrap) {
          this.link(k, h, stretch)
          if (j + 1 < rows) {
            this.link(k, h + cols, shear, 'shear')
            this.link(h, k + cols, shear, 'shear')
            this.tris.push([3 * k, 3 * h, 3 * (k + cols)], [3 * h, 3 * (h + cols), 3 * (k + cols)])
          }
        }
        if (i + 2 < cols || (wrap && cols > 4)) this.link(k, j * cols + ((i + 2) % cols), bend, 'bend')
        if (j + 1 < rows) this.link(k, k + cols, stretch)
        if (j + 2 < rows) this.link(k, k + 2 * cols, bend, 'bend')
      }
    return this
  }
  pin(i) {
    if (!(i >= 0 && i < this.count && Number.isInteger(i))) throw Error('Invalid pin')
    this.w[i] = 0
  }
  strain() {
    let max = 0,
      sum = 0,
      n = 0
    for (let e of this.edges)
      if (e.type === 'stretch') {
        let { a, b, l } = e,
          x = this.x,
          d = Math.abs(Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]) / l - 1)
        max = Math.max(max, d)
        sum += d
        n++
      }
    return { max, mean: sum / Math.max(n, 1) }
  }
  // Particle contacts exclude nearby neighbours by rest distance.
  separate() {
    const x = this.x,
      r = this.skin * 2,
      u = this.rest,
      w = this.w,
      cells = new Map()
    for (let i = 0; i < this.count; i++) {
      const a = i * 3,
        X = Math.floor(x[a] / r),
        Y = Math.floor(x[a + 1] / r),
        Z = Math.floor(x[a + 2] / r),
        k = X * 16777216 + Y * 4096 + Z
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const candidates = cells.get(k + dx * 16777216 + dy * 4096 + dz)
            if (!candidates) continue
            for (const j of candidates) {
              const b = j * 3,
                rx = x[b] - x[a],
                ry = x[b + 1] - x[a + 1],
                rz = x[b + 2] - x[a + 2],
                dd = rx * rx + ry * ry + rz * rz
              if (
                dd >= r * r ||
                dd < 1e-18 ||
                (!w[i] && !w[j]) ||
                (u[b] - u[a]) ** 2 + (u[b + 1] - u[a + 1]) ** 2 + (u[b + 2] - u[a + 2]) ** 2 < r * r * 1.21
              )
                continue
              const f = (r / Math.sqrt(dd) - 1) / (w[i] + w[j])
              x[a] -= rx * f * w[i]
              x[a + 1] -= ry * f * w[i]
              x[a + 2] -= rz * f * w[i]
              x[b] += rx * f * w[j]
              x[b + 1] += ry * f * w[j]
              x[b + 2] += rz * f * w[j]
            }
          }
      let cell = cells.get(k)
      if (!cell) cells.set(k, (cell = []))
      cell.push(i)
    }
  }
  collide(capsules) {
    const { x, w } = this
    for (let [a, b, r] of capsules) {
      const u = b[0] - a[0],
        v = b[1] - a[1],
        z = b[2] - a[2],
        inv = 1 / Math.max(1e-14, u * u + v * v + z * z)
      const R = r + this.skin
      for (let i = 0; i < w.length; i++) {
        if (!w[i]) continue
        const k = i * 3,
          px = x[k] - a[0],
          py = x[k + 1] - a[1],
          pz = x[k + 2] - a[2]
        const t = Math.min(1, Math.max(0, (px * u + py * v + pz * z) * inv))
        const dx = px - u * t,
          dy = py - v * t,
          dz = pz - z * t,
          d = dx * dx + dy * dy + dz * dz
        if (d >= R * R) continue
        if (d < 1e-16) {
          const norm = Math.hypot(u, v)
          if (norm > 1e-12) {
            x[k] -= (R * v) / norm
            x[k + 1] += (R * u) / norm
          } else x[k] += R
        } else {
          const s = R / Math.sqrt(d) - 1
          x[k] += s * dx
          x[k + 1] += s * dy
          x[k + 2] += s * dz
        }
        this.contactCount++
      }
    }
  }
  step(
    dt,
    {
      targets = this.rest,
      wind = [0, 0, 0],
      capsules = [],
      iterations = 6,
      self = false,
      noise = 0,
      time = 0,
    } = {},
  ) {
    if (
      !(dt > 0 && dt <= 0.1) ||
      !Number.isInteger(iterations) ||
      iterations < 1 ||
      targets.length !== this.x.length
    )
      throw Error('Invalid step')
    const { x, w, prev, v, edges, gravity, tethers } = this
    prev.set(x)
    // Normal drag depends on relative airflow and the deformed surface orientation.
    if (this.air)
      for (const tri of this.tris) {
        let a = tri[0],
          b = tri[1],
          c = tri[2],
          u = x[b] - x[a],
          l = x[b + 1] - x[a + 1],
          o = x[b + 2] - x[a + 2],
          d = x[c] - x[a],
          e = x[c + 1] - x[a + 1],
          f = x[c + 2] - x[a + 2]
        let nx = l * f - o * e,
          ny = o * d - u * f,
          nz = u * e - l * d,
          iv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-21)
        nx *= iv
        ny *= iv
        nz *= iv
        const q = noise ? noise * Math.sin(15 * x[a] - 10 * time + 7 * x[a + 1]) : 0
        const vn =
          nx * (wind[0] - (v[a] + v[b] + v[c]) / 3) +
          ny * (wind[1] + q - (v[a + 1] + v[b + 1] + v[c + 1]) / 3) +
          nz * (wind[2] + q * 0.8 - (v[a + 2] + v[b + 2] + v[c + 2]) / 3)
        const h = Math.abs(vn) * dt * this.air,
          s = (vn * h) / (1 + h) / 6
        for (let j = 0; j < 3; j++) {
          let k = tri[j]
          v[k] += nx * s
          v[k + 1] += ny * s
          v[k + 2] += nz * s
        }
      }
    const damp = Math.exp(-dt * this.drag)
    for (let i = 0; i < w.length; i++)
      for (let j = 0; j < 3; j++) {
        const a = i * 3 + j
        if (!w[i]) {
          x[a] = targets[a]
          continue
        }
        v[a] = (v[a] + dt * gravity[j]) * damp + wind[j] * (1 - damp)
        x[a] += dt * v[a]
      }
    for (const con of edges) con.lambda = 0
    const inv2 = 1 / (dt * dt)
    for (let iter = 0; iter < iterations; iter++) {
      for (let l = 0; l < edges.length; l++) {
        const con = edges[iter % 2 ? edges.length - 1 - l : l],
          a = con.a,
          b = con.b,
          wa = w[con.i],
          wb = w[con.j]
        if (wa + wb === 0) continue
        const dx = x[a] - x[b],
          dy = x[a + 1] - x[b + 1],
          dz = x[a + 2] - x[b + 2]
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-22),
          alpha = con.compliance * inv2
        const dl = (con.l - len - alpha * con.lambda) / (wa + wb + alpha)
        con.lambda += dl
        const m = (dl * wa) / len,
          n = (dl * wb) / len
        x[a] += m * dx
        x[a + 1] += m * dy
        x[a + 2] += m * dz
        x[b] -= n * dx
        x[b + 1] -= n * dy
        x[b + 2] -= n * dz
      }
      for (let i = 0; i < w.length; i++) {
        if (tethers[i] === Infinity || w[i] === 0) continue
        let k = i * 3,
          u = x[k] - targets[k],
          v = x[k + 1] - targets[k + 1],
          h = x[k + 2] - targets[k + 2],
          d = u * u + v * v + h * h
        if (d > tethers[i] ** 2) {
          const f = tethers[i] / Math.sqrt(d) - 1
          x[k] += u * f
          x[k + 1] += v * f
          x[k + 2] += h * f
        }
      }
      if (self && iter === iterations - 2) this.separate()
      if (capsules.length && (iter % 2 === 1 || iter === iterations - 1)) this.collide(capsules)
    }
    for (let i = 0; i < v.length; i++) v[i] = (x[i] - prev[i]) / dt
  }
}
