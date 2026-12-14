import { mix, audioFile } from './audio.js'
const cache = new Map()
self.onmessage = ({ data: { id, plan, fmt, opts } }) => {
  try {
    const ids = new Set(plan.tracks.map((t) => t.id))
    for (const key of cache.keys())
      if (!ids.has(key) || plan.tracks.length * plan.seconds > 280) cache.delete(key)
    if (fmt) {
      const bytes = audioFile(plan, fmt, opts)
      self.postMessage({ id, bytes }, [bytes.buffer])
    } else {
      const result = mix(plan, { cache })
      self.postMessage({ id, ...result }, [result.audio.buffer])
    }
  } catch (e) {
    self.postMessage({ id, error: e.message })
  }
}
