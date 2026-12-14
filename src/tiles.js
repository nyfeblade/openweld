// Assemble off-axis frusta without allocating a full-size multisampled GPU
// target. Overlap hides filtering at tile edges. The camera stays unmodified.
export async function rasterTiles(
  r,
  scene,
  camera,
  { width, height, tileSize = 1536, balanced = true, progress, stop },
) {
  if (!Number.isInteger(tileSize) || tileSize < 64 || tileSize > 4096)
    throw Error('Choose tiles between 64 and 4096 pixels')
  const output = document.createElement('canvas')
  output.width = width
  output.height = height
  const ctx = output.getContext('2d', { alpha: true })
  if (!ctx) throw Error('Could not allocate the final image')
  const sub = camera.clone(),
    pad = 3,
    nx = Math.ceil(width / tileSize),
    ny = Math.ceil(height / tileSize)
  let done = 0
  for (let y = 0; y < height; y += tileSize)
    for (let x = 0; x < width; x += tileSize) {
      if (stop?.()) throw Error('Render cancelled')
      const w = Math.min(width - x, tileSize),
        h = Math.min(height - y, tileSize)
      r.setSize(w + 2 * pad, h + 2 * pad, false)
      sub.setViewOffset(width, height, x - pad, y - pad, w + 2 * pad, h + 2 * pad)
      r.render(scene, sub)
      ctx.drawImage(r.domElement, pad, pad, w, h, x, y, w, h)
      progress?.(output, ++done, nx * ny)
      await new Promise((next) => setTimeout(next, balanced ? 34 : 0))
    }
  const result = output.toDataURL('image/png')
  if (!result.startsWith('data:image/png;'))
    throw Error('Canvas allocation failed. Reduce the output dimensions.')
  return result
}
