// The local editor opens exactly one hosted editor. No listening relay, CORS or remote file paths.
const host = 'https://nyfeblade.github.io'
let relay, paired
const pending = new Map()
let serial = 0
export function disconnect() {
  if (relay) {
    relay.port.postMessage({ type: 'stop' })
    relay.port.close()
    removeEventListener('message', relay.hello)
    clearInterval(relay.timer)
    relay = null
  }
  if (paired) {
    paired.postMessage({ type: 'stop' })
    paired.close()
    paired = null
  }
  for (const fail of pending.values()) fail(null)
  pending.clear()
}
export const sharing = () => !!relay
export const remote = () => !!paired
export function share(onEnd) {
  if (location.hostname !== '127.0.0.1' || location.pathname !== '/studio')
    throw Error('Start OpenWeld locally to pair.')
  const child = window.open(host + '/openweld/studio/#connect', '_blank')
  if (!child) throw Error('Allow this editor to open the paired tab.')
  disconnect()
  let waiting = true
  const finish = () => {
    removeEventListener('message', hello)
    disconnect()
    onEnd()
  }
  const channel = new MessageChannel()
  const port = channel.port1
  const hello = (e) => {
    if (!waiting || e.origin !== host || e.source !== child || e.data !== 'openweld:ready') return
    waiting = false
    removeEventListener('message', hello)
    child.postMessage('openweld:scene', host, [channel.port2])
  }
  addEventListener('message', hello)
  const since = Date.now()
  const timer = setInterval(() => {
    if (relay?.port !== port) {
      removeEventListener('message', hello)
      clearInterval(timer)
      return
    }
    if (child.closed || (waiting && Date.now() - since > 30000)) finish()
  }, 1000)
  relay = { port, timer, hello }
  port.onmessage = async ({ data: q }) => {
    if (relay?.port !== port) return
    if (q?.type === 'stop') return finish()
    if (!Number.isSafeInteger(q?.id) || !['read', 'save'].includes(q.type)) return
    try {
      const write = q.type === 'save'
      if (write && (!q.revision || typeof q.body !== 'string')) throw Error('Revision required')
      const response = await fetch('/scene', {
        method: write ? 'PUT' : 'GET',
        cache: 'no-store',
        headers: write
          ? { 'If-Match': q.revision, 'Content-Type': 'application/json' }
          : { 'If-None-Match': q.revision || '' },
        body: write ? q.body : undefined,
      })
      port.postMessage({
        id: q.id,
        status: response.status,
        etag: response.headers.get('etag'),
        body: await response.text(),
      })
    } catch {
      port.postMessage({ id: q.id, status: 503, body: 'Local app unavailable' })
    }
  }
}
export async function receive(onEnd) {
  if (
    location.origin !== host ||
    location.pathname !== '/openweld/studio/' ||
    location.hash !== '#connect' ||
    !opener
  )
    return false
  const parent = window.opener
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      removeEventListener('message', hello)
      resolve(false)
    }, 10000)
    function hello(e) {
      if (
        e.source !== parent ||
        !/^http:\/\/127\.0\.0\.1:\d+$/.test(e.origin) ||
        e.data !== 'openweld:scene' ||
        !e.ports[0]
      )
        return
      clearTimeout(timer)
      removeEventListener('message', hello)
      history.replaceState(null, '', location.pathname)
      paired = e.ports[0]
      paired.onmessage = ({ data }) => {
        if (data?.type === 'stop') {
          disconnect()
          onEnd()
          return
        }
        pending.get(data?.id)?.(data)
      }
      window.opener = null
      resolve(true)
    }
    addEventListener('message', hello)
    parent.postMessage('openweld:ready', '*')
  })
}
export function sceneFetch(options) {
  if (!paired) return fetch('/scene', options)
  const id = ++serial
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => pending.get(id)?.(null), 10000)
    pending.set(id, (result) => {
      clearTimeout(timer)
      pending.delete(id)
      if (!result) {
        reject(Error('Connection interrupted'))
        return
      }
      resolve(
        new Response(result.status === 304 ? null : result.body, {
          status: result.status,
          headers: { etag: result.etag || '' },
        }),
      )
    })
    paired.postMessage({
      type: options.body ? 'save' : 'read',
      id,
      revision: options.headers['If-Match'] || options.headers['If-None-Match'],
      body: options.body,
    })
  })
}
addEventListener('pagehide', disconnect)
