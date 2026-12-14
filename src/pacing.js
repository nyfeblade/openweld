// Wait for this submission to finish before scheduling more work. A fence avoids
// queuing a full sequence on the GPU before the user can press Cancel.
export async function pace(
  gl,
  start,
  balanced,
  stop,
  now = () => performance.now(),
  sleep = (n) => new Promise((r) => setTimeout(r, n)),
) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!fence) throw Error('Could not schedule GPU work')
  gl.flush()
  try {
    for (;;) {
      if (stop?.()) throw Error('Render cancelled')
      const status = gl.clientWaitSync(fence, 0, 0)
      if (status === gl.WAIT_FAILED || gl.isContextLost()) throw Error('Graphics context unavailable')
      if (status !== gl.TIMEOUT_EXPIRED) break
      if (now() - start > 60000) throw Error('GPU sample timed out. Try a smaller image.')
      await sleep(8)
    }
  } finally {
    gl.deleteSync(fence)
  }
  if (balanced) {
    // Shader compilation can dominate the first tile. Do not duplicate that
    // one-time latency in the idle period.
    const until = now() + Math.min(1200, Math.max(12, now() - start))
    while (now() < until) {
      if (stop?.()) throw Error('Render cancelled')
      await sleep(Math.max(1, Math.min(70, until - now())))
    }
  }
}
