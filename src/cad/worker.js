import { dxf } from './dxf.js'
import { exportCAD, part, importCAD } from './kernel.js'
self.onmessage = async ({ data: { op, doc, options } }) => {
  try {
    const value =
      op === 'profile'
        ? dxf(options.profile, options.dimensions)
        : op === 'part'
          ? await part(doc, options)
          : op === 'import'
            ? await importCAD(doc, options.name, options.bytes)
            : await exportCAD(doc, op, options)
    self.postMessage({ value }, value instanceof Uint8Array ? [value.buffer] : [])
  } catch (e) {
    self.postMessage({
      error: e.message || 'CAD operation failed. Check the dimensions and source geometry.',
    })
  }
}
