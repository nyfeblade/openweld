// Keep synthesis off the UI thread. Audio is created on the first user gesture.
export function player() {
  let worker, ctx, source, buffer, tag, onReady
  function stop() {
    onReady = null
    source?.stop()
    source = null
  }
  function prepare(options) {
    const { mode, frames, fps, partCount, sound } = options
    const settings = {
      mode,
      frames,
      fps,
      partCount,
      sound,
      plan: sound === 'studio' ? options.plan : undefined,
    }
    const key = JSON.stringify(settings)
    if (key === tag) return
    tag = key
    worker?.terminate()
    buffer = null
    if (sound === 'off') return
    const url = URL.createObjectURL(new Blob([document.getElementById('openweld-recordings')?.textContent??'',__SCORE_SOURCE__], { type: 'text/javascript' }))
    try {
      worker = new Worker(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    worker.onmessage = ({ data: { rate, samples } }) => {
      if (key !== tag) return
      worker.terminate()
      buffer = new AudioBuffer({ length: samples.length / 2, numberOfChannels: 2, sampleRate: rate })
      const l = buffer.getChannelData(0),
        r = buffer.getChannelData(1)
      for (let j = 0; j < l.length; j++) {
        l[j] = samples[j * 2]
        r[j] = samples[j * 2 + 1]
      }
      onReady?.()
    }
    worker.onerror = () => {
      if (key === tag) {
        tag = null
        onReady?.()
      }
    }
    worker.postMessage(settings)
  }
  function start(fraction, ready) {
    stop()
    if (!tag || !globalThis.AudioContext) {
      ready()
      return
    }
    ctx ??= new AudioContext()
    ctx.resume()
    function run() {
      if (buffer) {
        source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(ctx.destination)
        source.start(0, buffer.duration * fraction)
      }
      ready()
    }
    if (buffer) run()
    else onReady = run
  }
  function close() {
    stop()
    tag = null
    worker?.terminate()
    ctx?.close()
    buffer = null
  }
  return { prepare, start, stop, close }
}
