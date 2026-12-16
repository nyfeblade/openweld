// Director fields are vertical world units at the plane of focus. Sampling on
// integer frames prevents the last frame of a take blending into the next one.
export function sequence(p, takes) {
  const fps = 24
  p.shots = []
  for (const [i, [time, a, b]] of takes.entries()) {
    const end = takes[i + 1]?.[0]
    for (const [
      start,
      [aim, field, yaw, tilt, roll = 0, blur = 0.012, focus = 1, fov = 32, exposure = 1],
    ] of [
      [true, a],
      [false, b],
    ]) {
      const frame = start ? Math.round(time * fps) : end ? Math.round(end * fps) - 1 : p.seconds * fps
      p.shots.push({
        time: frame / fps,
        aim,
        field,
        yaw,
        tilt,
        roll,
        blur,
        focus,
        fov,
        exposure,
        cut: start && i > 0,
        ease: 'linear',
      })
    }
  }
}

// Continuous noise for terrain, ice crystals and the rippled underside of the sea.
export function noise(x, y) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    u = x - ix,
    v = y - iy
  const hash = (i, j) => {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const mix = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t)
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), u), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v)
}
export function fabric(cols, rows, at) {
  const vertices = [],
    indices = [],
    colors = [],
    uv = []
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const k = j * (cols + 1) + i,
        x = i / cols,
        y = j / rows
      const [a, b, c, color] = at(x, y, i, j)
      vertices.push(...[a, b, c].map((v) => +v.toFixed(5)))
      if (color) colors.push(color.map((v) => +v.toFixed(5)))
      uv.push(+x.toFixed(5), +y.toFixed(5))
      if (i && j) indices.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1)
    }
  return { type: 'mesh', vertices, indices, uv, ...(colors.length ? { colors } : {}) }
}
