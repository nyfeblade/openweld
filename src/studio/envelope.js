// SVG works in timeline coordinates. Each pointer gesture is one undo step.
function path(points, duration) {
  const value = (a) => 96 - 92 * a
  return [
    'M0',
    value(points[0][1]),
    ...points.map(([x, y]) => 'L' + (1000 * x) / duration + ' ' + value(y)),
    'L1000',
    value(points.at(-1)[1]),
  ].join(' ')
}
export function envelope(t, duration) {
  return `<svg class="owRide" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path(t.ride?.length ? t.ride : [[0, 1]], duration)}" fill="none" stroke="#ffde85" vector-effect="non-scaling-stroke" stroke-width="2"/></svg>`
}
export function drawRide(e, lane, tracks, duration, commit) {
  const track = tracks[Number(lane.dataset.row)]
  if (!track || e.button !== 0) return
  e.preventDefault()
  const existing = track.ride?.length
    ? track.ride
    : [
        [0, 1],
        [duration, 1],
      ]
  const box = lane.getBoundingClientRect(),
    line = lane.querySelector('.owRide path')
  const samples = new Map()
  let curve
  function add(ev) {
    if (e.pointerId !== ev.pointerId) return
    const x = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width))
    const value = Math.min(1, Math.max(0, (0.96 - (ev.clientY - box.top) / box.height) / 0.92))
    const stamp = Math.round(x * duration * 1000) / 1000
    samples.set(stamp, Math.round(value * 1000) / 1000)
    const brush = [...samples].sort((a, b) => a[0] - b[0])
    const lo = brush[0][0],
      hi = brush.at(-1)[0]
    curve = [...existing.filter(([s]) => s < lo), ...brush, ...existing.filter(([s]) => s > hi)]
    line.setAttribute('d', path(curve, duration))
  }
  function end(ev) {
    if (ev.pointerId !== e.pointerId) return
    lane.removeEventListener('pointermove', add)
    lane.removeEventListener('lostpointercapture', end)
    lane.removeEventListener('pointercancel', cancel)
    if (curve && lane.isConnected) commit(curve)
  }
  function cancel(ev) {
    curve = null
    line.setAttribute('d', path(existing, duration))
    end(ev)
  }
  if (e.shiftKey) return commit(null)
  lane.setPointerCapture(e.pointerId)
  lane.addEventListener('pointermove', add)
  lane.addEventListener('lostpointercapture', end)
  lane.addEventListener('pointercancel', cancel)
  add(e)
}
