import { pack, render, session } from './engine.js'
import { measureModes } from '../modal.js'
import { wav } from '../audio.js'
const cache = new Map()
onmessage = ({ data: { seq, s, task, recording } }) => {
  try {
    if (task === 'modes') return postMessage({ seq, task, modes: measureModes(recording) })
    if (task === 'session') return postMessage({ seq, task, file: JSON.stringify(session(s)) })
    if (task === 'pack' || task === 'bank') {
      const file = pack(s, task === 'bank' ? 4 : 0)
      return postMessage({ seq, task, file }, [file.buffer])
    }
    if (task === 'wav') {
      const file = wav(render(s, cache).audio)
      return postMessage({ seq, task, file }, [file.buffer])
    }
    const keep = new Set(s.layers.map((l) => l.id))
    for (const k of cache.keys()) if (!keep.has(k)) cache.delete(k)
    const { audio, tracks, report, issues } = render(s, cache)
    postMessage({ seq, task, audio, tracks, report, issues }, [audio.buffer])
  } catch (e) {
    postMessage({ seq, task, error: e.message })
  }
}
