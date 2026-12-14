import { fileURLToPath, pathToFileURL } from 'node:url'
import * as local from './runtime.mjs'
import { updater } from './updates.js'
export * from './runtime.mjs'
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const updates = updater({
    folder: fileURLToPath(new URL('.', import.meta.url)),
    key: __PUBLISHER__,
    bundled: local.VERSION,
    disabled: (process.env.OPENWELD_AUTO_UPDATE ?? process.env.VOIDWELD_AUTO_UPDATE) === '0',
  })
  const mode = process.argv[2]
  try {
    const api = await updates.select(local)
    if (mode === 'update')
      console.log(JSON.stringify(await updates.command(process.argv[3] || 'status'), null, 2))
    else {
      // Keep editor startup and the MCP handshake independent of the network.
      if (mode === 'serve' || mode === 'mcp') updates.command('auto').catch(() => {})
      await api.main(updates.command)
    }
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
