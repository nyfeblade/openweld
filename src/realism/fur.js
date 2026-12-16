import * as T from 'three'

// A coat is authored on the base surface. The optional local comb field stores
// growth direction and relative length. A zero vector masks an area (e.g. lids).
export const furDefaults = {
  count: 30000,
  length: 0.01,
  radius: 0.00016,
  lift: 0.43,
  scatter: 0.22,
  direction: [0, -1, 0],
  seed: 717,
}

export function checkFur(settings) {
  const { count, length, radius, lift, scatter, direction, seed } = { ...furDefaults, ...settings }
  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    !Number.isSafeInteger(seed) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 600000 ||
    ![length, radius, lift, scatter].every(Number.isFinite) ||
    length <= 0 ||
    radius <= 0 ||
    lift < 0 ||
    lift > 1 ||
    scatter < 0 ||
    scatter > 1 ||
    !Array.isArray(direction) ||
    direction.length !== 3 ||
    !direction.every(Number.isFinite) ||
    Math.hypot(...direction) < 1e-8
  )
    throw Error('Check fur count (1–600000), dimensions, lift, scatter and direction')
  if (
    settings.fibre &&
    !['undercoat', 'clump', 'scattering'].every(
      (k) => Number.isFinite(settings.fibre[k]) && settings.fibre[k] >= 0 && settings.fibre[k] <= 1,
    )
  )
    throw Error('Undercoat, clumping and scattering must be between 0 and 1')
  if (settings.gravity != null && (!Number.isFinite(settings.gravity) || settings.gravity < 0 || settings.gravity > 1))
    throw Error('Coat gravity must be between zero and one')
  return count
}

const v = () => new T.Vector3()

export function furGeometry(geometry, settings, fraction = 1) {
  const count = Math.ceil(checkFur(settings) * fraction)
  if (!(fraction > 0 && fraction <= 1)) throw Error('Invalid fur resolution')
  const { length, radius, lift, scatter, direction, seed } = { ...furDefaults, ...settings }
  const { position, normal, color, uv, uv1, owcomb } = geometry.attributes
  const index = geometry.index
  const vertex = (i) => (index ? index.getX(i) : i)
  const triangles = (index ?? position).count / 3
  const area = new Float64Array(triangles)
  const a = v(),
    b = v(),
    c = v()
  let sum = 0
  for (let i = 0; i < triangles; i++) {
    a.fromBufferAttribute(position, vertex(3 * i))
    b.fromBufferAttribute(position, vertex(3 * i + 1))
    c.fromBufferAttribute(position, vertex(3 * i + 2))
    area[i] = sum += b.sub(a).cross(c.sub(a)).length()
  }
  if (!Number.isFinite(sum) || sum <= 0) throw Error('Surface fur needs nonzero mesh area')
  const out = new T.BufferGeometry()
  const make = (key, size) => {
    const buf = new T.BufferAttribute(new Float32Array(count * 5 * size), size)
    out.setAttribute(key, buf)
    return buf
  }
  const P = make('position', 3),
    N = make('normal', 3),
    C = make('color', 3)
  const fibre = settings.fibre
  const tangent = fibre && make('tangent', 4)
  const morphs = geometry.morphAttributes.position ?? []
  if (morphs.length) {
    out.morphTargetsRelative = true
    out.morphAttributes.position = morphs.map((source) => {
      const target = new T.BufferAttribute(new Float32Array(count * 15), 3)
      target.name = source.name
      return target
    })
  }
  const maps = [uv, uv1].map((m, j) => m && [m, make(j ? 'uv1' : 'uv', 2)]).filter(Boolean)
  const faces = new Uint32Array(count * 9)
  const root = v(),
    n = v(),
    dir = v(),
    side = v(),
    col = v(),
    point = v(),
    normalTilt = v()
  const fallback = v().fromArray(direction).normalize()
  let state = seed >>> 0
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  let i, j, k, u, w, t
  const mix = (m, d) => m.getComponent(i, d) * u + m.getComponent(j, d) * w + m.getComponent(k, d) * t
  const interpolate = (dest, m) => dest.set(mix(m, 0), mix(m, 1), mix(m, 2))
  let num = 0
  for (let h = 0; h < count; h++) {
    const q = random() * sum
    let l = 0,
      r = triangles - 1
    while (l < r) {
      const mid = (l + r) >>> 1
      if (area[mid] <= q) l = mid + 1
      else r = mid
    }
    i = vertex(l * 3)
    j = vertex(l * 3 + 1)
    k = vertex(l * 3 + 2)
    const s = Math.sqrt(random())
    u = 1 - s
    w = s * random()
    t = s - w
    interpolate(root, position)
    interpolate(n, normal).normalize()
    if (owcomb) interpolate(dir, owcomb)
    else dir.copy(fallback)
    // Interleave the two populations in the same deterministic root stream.
    const wool = fibre && random() < fibre.undercoat
    const len = (fibre ? (wool ? 0.58 : 1.28) : 1) * length * dir.length() * (0.64 + 0.68 * random())
    if (len < radius * 0.27 || n.lengthSq() < 0.5) continue
    dir.addScaledVector(n, -dir.dot(n))
    if (dir.lengthSq() < 1e-10) {
      if (Math.abs(n.x) < 0.8) dir.set(1, 0, 0)
      else dir.set(0, 1, 0)
      dir.cross(n)
    }
    dir.normalize()
    side.crossVectors(n, dir)
    const variation = Math.sin(((root.x + root.z * 0.72 - root.y * 1.33) / length) * 2.4)
    dir.addScaledVector(side, scatter * (variation * 0.54 + (random() - 0.5) * 2.6)).normalize()
    side.crossVectors(n, dir)
    if (fibre) {
      // Neighbouring guard hairs converge on the same comb line. Underfur
      // has shorter, more upright, less correlated fibres.
      const ripple = Math.sin(((root.x * 0.86 + root.y * 0.72 + root.z * 0.55) * 15) / length)
      dir.addScaledVector(side, fibre.clump * (wool ? 0.27 * ripple : 0.52 * ripple)).normalize()
      side.crossVectors(n, dir).normalize()
    }
    const rise = (wool ? 1.34 : 1) * lift * (0.74 + 0.52 * random()),
      bend = scatter * (random() - 0.5)
    // Static bend under weight, scaled by the squared free length. Keep
    // the displacement tangent so down-facing roots cannot enter the skin.
    const gravity = (settings.gravity || 0) * Math.min(2, len * len / (length * length))
    const width = Math.min(
      len * 0.14,
      (radius * (wool ? 0.71 : 1) * (0.69 + 0.62 * random())) / Math.sqrt(fraction),
    )
    if (color) interpolate(col, color)
    else col.setScalar(1)
    col.multiplyScalar(0.69 + random() * 0.54)
    const first = num * 5
    // Barycentric anchoring keeps every strand attached while linked shape
    // sliders are moving. Final stills grow directly from the posed surface.
    for (let j = 0; j < morphs.length; j++) {
      const delta = interpolate(a, morphs[j])
      if (!geometry.morphTargetsRelative) delta.sub(root)
      const target = out.morphAttributes.position[j]
      for (let m = 0; m < 5; m++) target.setXYZ(first + m, delta.x, delta.y, delta.z)
    }
    for (const [source, map] of maps) {
      const x = mix(source, 0),
        y = mix(source, 1)
      for (let m = 0; m < 5; m++) map.setXY(first + m, x, y)
    }
    for (let m = 0; m < 5; m++) {
      const f = m < 2 ? 0 : m < 4 ? 0.54 : 1
      const across = (m % 2 ? 1 : -1) * (1 - f * f)
      point
        .copy(root)
        .addScaledVector(n, len * (rise * f * (1.56 - 0.64 * f) - 0.032))
        .addScaledVector(dir, f * len * (1 - 0.27 * rise))
        .addScaledVector(side, across * width + bend * f * (1 - f) * len)
      if (gravity) {
        const sag = gravity * len * f * f
        point.y -= sag
        point.addScaledVector(n, n.y * sag)
      }
      normalTilt
        .copy(n)
        .addScaledVector(side, across * 0.32)
        .addScaledVector(dir, -0.38 * rise)
        .normalize()
      if (tangent) {
        const slope = rise * (1.56 - 1.28 * f)
        const axis = a
          .copy(dir)
          .multiplyScalar(1 - 0.27 * rise)
          .addScaledVector(n, slope)
        axis.addScaledVector(side, bend * (1 - 2 * f)).normalize()
        if (gravity) {
          axis.y -= 2 * gravity * f
          axis.addScaledVector(n, 2 * gravity * f * n.y).normalize()
        }
        tangent.setXYZW(first + m, axis.x, axis.y, axis.z, 1)
      }
      const shade = fibre ? (wool ? 0.58 : 0.69) + f * (wool ? 0.46 : 0.53) : 0.51 + f * 0.68
      P.setXYZ(first + m, point.x, point.y, point.z)
      N.setXYZ(first + m, normalTilt.x, normalTilt.y, normalTilt.z)
      C.setXYZ(first + m, col.x * shade, col.y * shade, col.z * shade)
    }
    const p = first
    faces.set([p, p + 2, p + 1, p + 2, p + 3, p + 1, p + 2, p + 4, p + 3], num * 9)
    num++
  }
  out.setIndex(new T.BufferAttribute(faces.subarray(0, num * 9), 1))
  for (const attr of [...Object.values(out.attributes), ...(out.morphAttributes.position ?? [])]) {
    attr.array = attr.array.subarray(0, num * 5 * attr.itemSize)
    attr.count = num * 5
  }
  return out
}

// Keep render-only fibres out of history, picking, export topology and rigging.
// The same seeded roots are used in the viewport and high density stills.
export function coatLayer(group, nodes, preview = false) {
  const specs = new Map(nodes.filter((n) => n.fur).map((n) => [n.id, n.fur]))
  const sources = []
  group.traverse((o) => {
    if (o.isMesh && specs.has(o.name)) sources.push(o)
  })
  const total = sources.reduce((sum, o) => sum + checkFur(specs.get(o.name)), 0)
  const morphCount = sources.reduce(
    (sum, o) =>
      sum + (o.geometry.morphAttributes.position?.length || 0) * (specs.get(o.name).count ?? furDefaults.count),
    0,
  )
  const scale = Math.min(
    preview ? 0.5 : 1,
    (preview ? 150000 : 950000) / Math.max(1, total),
    1800000 / Math.max(1, morphCount),
  )
  const layer = new T.Group()
  const pairs = []
  for (const o of sources) {
    const geometry = furGeometry(o.geometry, specs.get(o.name), scale)
    if (!geometry.index.count) {
      geometry.dispose()
      continue
    }
    const mat = new T.MeshPhysicalMaterial({
      map: o.material.map,
      color: o.material.color,
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.82,
      metalness: 0,
      specularIntensity: 0.28,
      sheen: 0.13,
      sheenColor: 0x9a8977,
      sheenRoughness: 0.52,
    })
    const fibre = specs.get(o.name).fibre
    if (fibre) {
      mat.roughness = 0.69
      mat.anisotropy = 0.74
      mat.anisotropyRotation = Math.PI / 2
      mat.sheen = 0.26
      mat.specularIntensity = 0.33
      mat.customProgramCacheKey = () => 'fibre-v1-' + fibre.scattering
      mat.onBeforeCompile = (shader) => {
        // Approximate single forward scattering through the fine hair tips.
        // Keep the studio's direct shadows and energy from the incident lights.
        shader.uniforms.owScatter = { value: fibre.scattering }
        shader.fragmentShader =
          'uniform float owScatter;\n' +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          #if NUM_DIR_LIGHTS > 0
          vec3 incident=vec3(0.);
          for(int j=0;j<NUM_DIR_LIGHTS;j++){
            vec3 l=directionalLights[j].direction;
            float forward=pow(max(0.,dot(-l,normalize(vViewPosition))),4.);
            incident+=directionalLights[j].color*forward*max(0.,dot(-l,normal));
          }
          outgoingLight+=owScatter*incident*diffuseColor.rgb*.24;
          #endif
          #include <opaque_fragment>
        `,
          )
      }
    }
    const hair = new T.Mesh(geometry, mat)
    hair.matrixAutoUpdate = false
    hair.castShadow = hair.receiveShadow = true
    layer.add(hair)
    pairs.push([hair, o])
  }
  return {
    layer,
    sync() {
      for (const [hair, source] of pairs) {
        hair.matrix.copy(source.matrixWorld)
        hair.matrixWorldNeedsUpdate = true
        if (hair.morphTargetInfluences) hair.morphTargetInfluences = source.morphTargetInfluences
        hair.visible = true
        for (let o = source; o; o = o.parent) if (!o.visible) hair.visible = false
      }
    },
    dispose() {
      layer.removeFromParent()
      for (const [hair] of pairs) {
        hair.geometry.dispose()
        hair.material.dispose()
      }
    },
  }
}
