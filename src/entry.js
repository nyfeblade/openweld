import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Node normally resolves links in import.meta.url while argv retains the
// spelling used by the caller. An agent may still use a previous folder name.
export function isEntry(url, filename = process.argv[1]) {
  if (!filename) return false
  if (pathToFileURL(filename).href === url) return true
  try {
    return pathToFileURL(realpathSync(filename)).href === url
  } catch {
    // Importers such as node - can supply a non-file entry point.
    return false
  }
}
