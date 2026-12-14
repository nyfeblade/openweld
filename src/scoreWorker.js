import { mix } from './studio/audio.js'
import { renderScore, rate } from './score.js'
self.onmessage = ({ data }) => {
  const samples = data.sound === 'studio' ? mix(data.plan).audio : renderScore(data)
  self.postMessage({ rate, samples }, [samples.buffer])
}
