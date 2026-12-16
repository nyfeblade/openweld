import { raster, compareRender } from './landmarks.js'
import { renderPortrait } from './portraitRender.js'
import { adjustPigment } from './coatCapture.js'

// Shared colour solve. No check image is read, even to choose convergence.
export function refinePortrait(doc, photos, passes = 2) {
  const face = doc.nodes.find((n) => n.id === 'Head')
  const evaluate = () => {
    let score = 0,
      count = 0
    const renders = doc.portrait.views.map((v, i) => {
      if (v.check) return null
      const frame = raster(renderPortrait(doc, i, { scale: 1.4 }))
      const { luma, gradient } = compareRender(photos[i], frame)
      score += 0.52 * luma + 0.48 * gradient
      count++
      return frame
    })
    return { score: score / count, renders }
  }
  let current = evaluate()
  const scores = [current.score]
  for (let i = 0; i < passes; i++) {
    const prior = face.geo.colors
    face.geo.colors = adjustPigment(doc, photos, current.renders)
    let next
    try {
      next = evaluate()
    } catch (e) {
      face.geo.colors = prior
      throw e
    }
    if (next.score <= current.score + 0.0001) {
      face.geo.colors = prior
      break
    }
    scores.push(next.score)
    current = next
  }
  doc.reconstruction.colourScores = scores
  return doc
}
