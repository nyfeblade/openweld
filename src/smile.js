// A coordinated expression in normalized time. Each side anticipates, holds,
// and releases independently. Lower eyelid compression overlaps the pull
// of the mouth corner and has its own longer release.
const clamp = (x) => Math.max(0, Math.min(1, x))
function gate(t, a, b) {
  const u = clamp((t - a) / (b - a))
  return u * u * u * (10 - 15 * u + 6 * u * u)
}
export function smilePose(t, { lead = 0.038, intensity = 1, laugh = 0.7 } = {}) {
  if (
    ![t, lead, intensity, laugh].every(Number.isFinite) ||
    Math.abs(lead) > 0.1 ||
    intensity < 0 ||
    intensity > 1 ||
    laugh < 0 ||
    laugh > 1
  )
    throw Error('Invalid smile parameters')
  const wave = (x, r) => Math.exp(-(((t - x) / r) ** 2))
  const out = {},
    attack = gate(t, 0, 0.12),
    release = 1 - gate(t, 0.84, 1)
  const exhale = laugh * (wave(0.45, 0.063) + 0.56 * wave(0.588, 0.048))
  const sustain = gate(t, 0.268, 0.427) * (1 - gate(t, 0.57, 0.76))
  for (const [s, k] of [
    ['L', 1],
    ['R', -1],
  ]) {
    const u = t - lead * k
    const first = gate(u, 0.037, 0.214) * (1 - gate(u, 0.222, 0.375))
    const full = gate(u, 0.176, 0.46) * (1 - gate(u, 0.535, 0.942))
    const echo = gate(u, 0.59, 0.773) * (1 - gate(u, 0.76, 0.982))
    const pull = (0.204 - k * 0.074) * first + (0.786 + k * 0.038) * full + 0.115 * echo + 0.174 * exhale
    const rise = gate(u, 0.118, 0.414) * (1 - gate(u, 0.623, 0.972))
    const orbit = gate(u, 0.104, 0.361) * (1 - gate(u, 0.574, 0.907))
    const dimple = gate(u, 0.277, 0.484) * (1 - gate(u, 0.461, 0.689))
    const values = {
      Smile: pull,
      Cheek: 0.097 * first + 0.481 * rise + 0.217 * pull + 0.126 * exhale,
      Orbital: 0.392 * orbit + 0.108 * rise + 0.121 * exhale,
      Stretch: 0.44 * first + 0.583 * full + 0.238 * exhale + 0.211 * echo,
      Roll: 0.157 * first + 0.526 * full + 0.182 * exhale,
      Dimple: (0.47 + 0.139 * k) * dimple + 0.18 * echo + 0.174 * first,
      Sneer: (0.118 - 0.035 * k) * rise + 0.106 * exhale,
      Flare: 0.135 * rise + 0.24 * exhale,
      Buccal: 0.13 * first + 0.132 * full,
      Pad: 0.69 * gate(u, 0.207, 0.462) * (1 - gate(u, 0.693, 0.95)),
      Brow: (0.25 - 0.06 * k) * first + 0.125 * echo,
    }
    for (const [name, v] of Object.entries(values)) out[name + '_' + s] = v
  }
  Object.assign(out, {
    Lip_lift: 0.431 * sustain + 0.28 * exhale,
    Lower_drop: 0.095 * sustain + 0.205 * exhale,
    Jaw: 0.17 * sustain + 0.561 * exhale,
    Mentalis: 0.084 * wave(0.24, 0.06) + 0.15 * wave(0.807, 0.096),
    Tighten: 0.084 * sustain + 0.103 * exhale,
    Compress: 0.22 * wave(0.163, 0.069) + 0.11 * wave(0.837, 0.039),
    Breath: 0.26 * exhale,
  })
  for (const k in out) out[k] = clamp(out[k] * intensity * attack * release)
  return out
}
// Agent operation. Overlay on existing keys, preserving both endpoints.
// Lid-follow and the secondary tissue solve can be run afterwards.
export function smile(doc, c, op, { sample, key, bindings }) {
  const { from, to } = op
  if (
    !c ||
    ![from, to].every(Number.isInteger) ||
    from < 0 ||
    to > c.end ||
    to - from < 8 ||
    !bindings.has('Smile_L') ||
    !bindings.has('Smile_R')
  )
    throw Error('Select a smile rig and a valid range of at least eight frames')
  const edits = new Map()
  for (let f = from; f <= to; f++) {
    const pose = smilePose((f - from) / (to - from), op)
    for (const [name, weight] of Object.entries(pose)) {
      for (const [id, i] of bindings.get(name) || []) {
        const node = doc.nodes.find((n) => n.id === id)
        if (!edits.has(id)) edits.set(id, new Map())
        const table = edits.get(id)
        const w = table.get(f) || sample(node, c, f).w.slice()
        w[i] += weight * (1 - w[i])
        table.set(f, w)
      }
    }
  }
  for (const [id, table] of edits) for (const [f, w] of table) key(c, id, { f, w })
}
