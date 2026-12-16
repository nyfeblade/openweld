// The portable build replaces this module with the compressed kernel bytes.
import { readFileSync } from 'node:fs'
export function binary(reader) {
  return readFileSync(
    new URL(
      reader
        ? import.meta.resolve('occt-import-js/dist/occt-import-js.wasm')
        : import.meta.resolve('replicad-opencascadejs/wasm'),
    ),
  )
}
