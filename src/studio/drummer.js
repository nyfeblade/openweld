// Quarter-note time. Musical decisions use sixteenth-note positions within
// each bar. The transport can still rubato, move or edit any individual hit.
const sparse = [[0], [0, 10], [0, 8], [0, 6]]
const pocket = [[0, 6, 10], [0, 8], [0, 7, 10], [0, 6, 8], [0, 10, 14], [0, 3, 8]]
const push = [[0, 6, 8, 14], [0, 3, 8, 10], [0, 6, 10], [0, 3, 7, 10], [0, 6, 8]]
const comp = [[0, 7], [0, 6, 11], [0, 10], [0, 3, 9]]
const { min, max } = Math
const clamp = (x, lo = 0, hi = 1) => min(hi, max(lo, x))
const round = (x) => Math.round(x * 100000) / 100000

// Keep timing stable for unchanged bars even when a previous section is edited.
function stream(seed, bar) {
  let state = (seed ^ Math.imul(bar + 1, 0x9e3779b9)) >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function drummer(bars, { seed = 42, swing = 0.23, humanize = 1 } = {}) {
  const events = []
  const touch = clamp(humanize, 0, 1.5)
  const late = clamp(swing, -0.4, 0.6) * 0.25
  for (let b = 0; b < bars.length; b++) {
    const { section, index = b, count = bars.length, energy = 0.5 } = bars[b]
    const e = clamp(energy)
    if (!e) continue
    const next = bars[b + 1]
    const first = index === 0
    const last = index === count - 1
    const swell = next?.section === 'hook' || next?.section === 'solo'
    const hook = section === 'hook'
    const solo = section === 'solo'
    const lift = section === 'lift'
    const hush = section === 'break' || section === 'intro' || section === 'outro'
    const ride = (hook || solo) && e > 0.3
    const restrained = hush || e < 0.27
    const choose = stream(seed, b)
    const variation = stream(seed ^ 0xb27a6831, b)
    const delta = () => variation() + variation() - 1
    const pulse = delta() * 0.008
    const breath = delta() * 0.055
    const downbeat = new Set([0, 4, 8, 12])
    const beatDrift = [0, delta() * 0.008, delta() * 0.008, delta() * 0.008]
    const level = Math.sqrt(e) * (0.78 + 0.22 * e)
    // A little forward on the bass drum and ride, behind on the backbeat.
    // Both hands follow the same pulse, with a smaller independent deviation.
    const hit = (tick, key, strength, feel = 0, scatter = 0.013) => {
      const grid = 4 * b + tick / 4 + (tick % 2 ? late : 0)
      const offset = pulse + beatDrift[tick >> 2] + feel + delta() * scatter
      const dynamic = strength * level * (1 + touch * (breath + 0.115 * delta()))
      events.push({
        at: round(max(0, grid + offset * touch)),
        key,
        velocity: round(clamp(dynamic, 0.025, 1)),
      })
    }
    if (section === 'end') {
      if (first) {
        hit(0, 36, 0.81)
        hit(0, e > 0.43 ? 49 : 51, 0.57, 0.013)
      }
      continue
    }
    // Only a handful of notes under the opening piano. A soft kick marks
    // the chord, then a foot chick on 2 and 4 invites the next player in.
    if (hush && e < 0.24) {
      if (index % 2 === 0) hit(0, 36, 0.65)
      if (!first) hit(4, 44, 0.59, 0.01)
      hit(12, 44, 0.56, 0.015)
      if (last && next && next.energy > 0.32) hit(14, 39, 0.66, 0.007)
      continue
    }

    const resolve = next?.section === 'end' || next?.section === 'break' || next?.section === 'outro'
    const turn = last && count >= 3 && e > 0.38 && next?.energy > 0 && !resolve
    const fill = turn && (swell || choose() < 0.28)
    const wide = fill && e > 0.56 && (lift || solo || choose() < 0.4)
    const accent = first && ride && e >= 0.53
    const foot = restrained ? sparse : solo ? comp : hook || lift ? push : pocket
    const line = foot[(index + Math.floor(choose() * foot.length)) % foot.length]
    for (const tick of line) {
      if ((fill || (last && resolve)) && tick >= 11) continue
      hit(tick, 36, tick === 0 ? 0.91 : tick === 8 ? 0.8 : tick % 2 ? 0.56 : 0.68, -0.006, 0.009)
    }

    // Left hand moves from wood to head. Ghost strokes avoid repeated kicks
    // and leave space for the answering tom figure at a phrase change.
    const cross = restrained || (section === 'verse' && e < 0.61) || (lift && index < count / 2)
    if (section === 'break') {
      hit(8, 37, 0.78, 0.034)
    } else if (solo) {
      const answer = [[4, 11], [3, 6, 12], [4, 10], [6, 9, 12]][index % 4]
      for (const tick of answer) {
        if (!fill || tick < 11) hit(tick, tick % 4 ? 40 : 38, tick % 4 ? 0.41 : 0.75, 0.015)
      }
    } else {
      hit(4, cross ? 37 : 38, 0.79, 0.027)
      if (!fill) hit(12, cross ? 37 : 38, 0.83, 0.03)
      if (!restrained && choose() < 0.78) {
        const ghosts = [3, 7, 9, 11, 15].filter((n) => !line.includes(n) && (n < 11 || !fill))
        hit(ghosts[Math.floor(choose() * ghosts.length)], 40, 0.21 + choose() * 0.1, 0.007)
      }
    }

    // The right hand changes surfaces across the form. The foot continues
    // the pulse underneath the ride, and closes the lifted hats in pickups.
    if (ride) {
      hit(4, 44, 0.52, 0.008)
      hit(12, 44, 0.58, 0.011)
    }
    const hand = restrained ? [0, 4, 8, 12] : solo ? [0, 4, 6, 8, 12, 14] : [0, 2, 4, 6, 8, 10, 12, 14]
    const liftHat = !ride && !restrained && (lift || index % 4 === 3)
    for (const tick of hand) {
      if ((fill && tick >= (wide ? 10 : 12)) || (last && resolve && tick > 12)) continue
      if (accent && tick === 0) {
        hit(0, 49, 0.56, 0.005)
        continue
      }
      if (!downbeat.has(tick) && choose() < (ride ? 0.21 : 0.12)) continue
      const weight = tick % 4 ? 0.37 : tick % 8 ? 0.56 : 0.66
      const bell = solo && index % 4 === 2 && tick === 6
      const raised = liftHat && tick === (fill ? 6 : 14)
      const key = ride ? (bell ? 53 : 51) : raised ? (e > 0.59 ? 46 : 23) : 42
      hit(tick, key, weight + (raised ? 0.08 : 0), ride ? -0.008 : 0)
      if (raised && tick === 14 && next?.section !== section) hit(15, 44, 0.44)
    }
    if (!ride && !restrained && index % 2 && choose() < 0.64) hit(5, 42, 0.27, 0.004)
    if (fill) {
      if (wide) {
        hit(10, 40, 0.36)
        hit(11, 38, 0.47)
        hit(12, 48, 0.72, 0.015)
        hit(14, 43, 0.8, 0.018)
      } else {
        hit(12, 38, 0.74, 0.025)
        hit(14, 39, 0.52, 0.006)
      }
    }
  }
  return events.sort((a, b) => a.at - b.at)
}
