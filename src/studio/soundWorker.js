import { resample } from './resample/index.js'
import { produce } from './producer/coach.js'
import { lanes } from './groove.js'
import { track, cue } from './plan.js'
import { bands, mixNotes } from '../lab/checks.js'
import { mix, audioFile, audioReport } from './audio.js'
import { mixTimeline } from '../finish/timeline.js'
const cache = new Map()
self.onmessage = ({ data: { id, plan, fmt, opts, review, finish } }) => {
  try {
    if (fmt === 'resample') {
      self.postMessage({ id, next: resample(opts.doc, opts.recipe, opts.replace) })
      return
    }
    if(fmt==='producer'){
      const pair=produce(opts.doc,opts.recipe,progress=>self.postMessage({id,progress}))
      self.postMessage({id,pair},pair.a===pair.b?[pair.a.buffer]:[pair.a.buffer,pair.b.buffer])
      return
    }
    if (finish) {
      const result = mixTimeline(finish.cut, finish.docs, (i, n) =>
        self.postMessage({ progress: i, total: n }),
      )
      self.postMessage(result, [result.audio.buffer])
      return
    }
    const ids = new Set(plan.tracks.map((t) => t.id))
    for (const key of cache.keys())
      if (!ids.has(key) || plan.tracks.length * plan.seconds > 1080) cache.delete(key)
    if (fmt === 'live' || fmt === 'beat') {
      const dry =
        fmt === 'live'
          ? { ...plan, tracks: plan.tracks.map((t) => ({ ...t, ride: undefined })) }
          : {
              ...plan,
              seconds: 1.3,
              master: -4,
              glue: 0,
              loop: false,
              tracks: lanes.map(([name, n], i) =>
                track('kit' + i, name, [cue('hit', 'kit', 0, 1.3, { notes: [n], velocity: 1 })]),
              ),
            }
      const { layers } = mix(dry, { stems: true, cache: fmt === 'live' ? cache : undefined })
      self.postMessage(
        { id, layers },
        layers.map((t) => t.audio.buffer),
      )
    } else if (fmt) {
      const bytes = audioFile(plan, fmt, opts)
      self.postMessage({ id, bytes }, [bytes.buffer])
    } else {
      const result = mix(plan, { cache })
      if (review) return self.postMessage(mixNotes(plan, audioReport(plan, result), bands(result.audio)))
      self.postMessage({ id, ...result }, [result.audio.buffer])
    }
  } catch (e) {
    self.postMessage({ id, error: e.message })
  }
}
