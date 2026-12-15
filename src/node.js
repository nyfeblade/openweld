export const VERSION = '2.4.0'
import { isEntry } from './entry.js'
import { guide, compactScene, compactTools } from './guide.js'
import { reviewCamera } from './lab/review.js'
import { listen as listenMix, motion } from './lab/checks.js'
import { gameFile } from './lab/game.js'
import { plan, runQuality, assess } from './realism/quality.js'
export { plan, runQuality, assess }
import { midi } from './studio/midi.js'
import { compile, production, voices, surfaces, triggers, fxTypes, shapes } from './studio/plan.js'
import { arrange, soundCatalog } from './studio/craft.js'
import { mix, audioFile, audioReport, wav, rate } from './studio/audio.js'
import { vectorFrame } from './studio/design.js'
import { libraryJSON, inspection } from './studio/library.js'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { randomBytes, createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import * as E from './engine.js'
import { examples } from './examples.js'
export * from './engine.js'
export { examples, compile, production, mix, audioFile, vectorFrame, inspection }
const here = path.dirname(fileURLToPath(import.meta.url)),
  asset = (f) => path.join(here, f)
const read = (p) => fs.readFileSync(p, 'utf8'),
  json = (o) => JSON.stringify(o),
  out = (o) => console.log(JSON.stringify(o, null, 2)),
  hash = (txt) => '"' + createHash('sha256').update(txt).digest('hex').slice(0, 20) + '"',
  assert = (v, msg) => {
    if (!v) throw Error(msg)
  }
const token = () => randomBytes(12).toString('hex')
if (!globalThis.FileReader)
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((data) => {
        this.result = data
        this.onloadend?.({ target: this })
      })
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((data) => {
        this.result = 'data:' + blob.type + ';base64,' + Buffer.from(data).toString('base64')
        this.onloadend?.({ target: this })
      })
    }
  }
// Preallocate a known-length result once. Keep scene edits on their
// original budget while allowing the tessellated binary to be larger.
export async function bytes(body, limitMB = 400) {
  const size = Number(body.headers?.['content-length']),
    limit = limitMB * 1024 * 1024
  const oversize = () => Error('Input exceeds ' + limitMB + ' MB')
  if (size > limit) throw oversize()
  const result = Number.isSafeInteger(size) && size >= 0 ? Buffer.allocUnsafe(size) : null
  const chunks = []
  let count = 0
  for await (const chunk of body) {
    if (count + chunk.length > limit) throw oversize()
    if (result) {
      if (count + chunk.length > size) throw Error('Excess bytes in transfer')
      result.set(chunk, count)
    } else chunks.push(chunk)
    count += chunk.length
  }
  if (result && count !== size) throw Error('Incomplete transfer')
  return result || Buffer.concat(chunks, count)
}
function atomic(file, txt) {
  const tmp = file + '.' + token() + '.tmp'
  try {
    fs.writeFileSync(tmp, txt, { flag: 'wx' })
    fs.renameSync(tmp, file)
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}
function load(file) {
  let str = read(file)
  return { doc: JSON.parse(str), revision: hash(str) }
}
function writeScene(file, doc, expected) {
  const txt = json(doc),
    lock = file + '.lock'
  let fd
  try {
    fd = fs.openSync(lock, 'wx')
    if (fs.existsSync(file)) {
      const old = read(file)
      assert(
        expected && expected === hash(old),
        'Revision conflict. Re-read the scene before applying changes.',
      )
      atomic(file + '.previous', old)
    } else assert(!expected, 'File no longer exists')
    atomic(file, txt)
    return hash(txt)
  } finally {
    if (fd !== undefined) {
      fs.closeSync(fd)
      fs.rmSync(lock, { force: true })
    }
  }
}
export function report(doc, { clip, frame = 0, detail = false, frames, ids } = {}) {
  let model = E.build(doc),
    c = clip ? doc.clips.find((c) => c.name === clip) : doc.clips[0]
  assert(c, 'Unknown clip')
  const issues = [],
    samples = []
  let set = frames || [frame]
  assert(set.length > 0 && set.length <= 1000, 'Select 1–1000 frames')
  for (let f of set) {
    assert(Number.isFinite(f) && f >= 0 && f <= c.end, 'Frame outside the clip')
    E.pose(model, c, f)
    const metrics = E.stats(model, true)
    if (metrics.bounds && !metrics.bounds.flat().every(Number.isFinite)) throw Error('Nonfinite pose at ' + f)
    samples.push({ frame: f, bounds: metrics.bounds })
  }
  const a = E.stats(model, true)
  if (!a.meshes) issues.push('No meshes')
  for (let n of doc.nodes) {
    let o = model.objects[n.id]
    if (!o.isMesh) continue
    let g = o.geometry
    if (n.skin && doc.clips.some((c) => c.keys[n.id]?.some((k) => k.p || k.s || k.r)))
      issues.push(n.id + ' · drive a skinned surface through the bones, not surface keys')
    if (!g.attributes.uv && Object.keys(doc.materials[n.mat]).some((k) => /map$/i.test(k)))
      issues.push(n.id + ' · textures need UVs')
    if (g.attributes.normal.array.some((x) => !Number.isFinite(x)))
      throw Error('Non-finite normals on ' + n.id)
    if (!detail) continue
    const p = g.attributes.position,
      ind = g.index
    let bad = 0,
      edges = new Map(),
      vertex = []
    for (let i = 0; i < p.count; i++)
      vertex.push([p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 1e6)).join(','))
    for (let i = 0; i < (ind || p).count; i += 3) {
      let [a, b, c] = [0, 1, 2].map((j) => (ind ? ind.getX(i + j) : i + j))
      if (vertex[a] === vertex[b] || vertex[b] === vertex[c] || vertex[a] === vertex[c]) bad++
      for (let [x, y] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        let k = [vertex[x], vertex[y]].sort().join('|')
        edges.set(k, (edges.get(k) || 0) + 1)
      }
    }
    let non = [...edges.values()].filter((n) => n !== 2).length
    if (bad || non)
      issues.push(
        n.id + ' · ' + bad + ' collapsed faces, ' + non + ' edges without exactly two adjacent faces',
      )
  }
  const result = { name: doc.name, ...a, clip: c.name, samples, issues }
  if (ids)
    result.transforms = Object.fromEntries(
      ids.map((id) => {
        const o = model.objects[id]
        assert(o, 'Missing node ' + id)
        return [id, { ...E.readTransform(o), world: o.matrixWorld.elements.slice(12, 15) }]
      }),
    )
  E.dispose(model)
  return result
}
function browserPath() {
  const dirs = [
    process.env.OPENWELD_BROWSER || process.env.VOIDWELD_BROWSER || process.env.ASTRA_BROWSER,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ]
  for (let folder of [
    path.join(os.homedir(), 'Library/Caches/ms-playwright'),
    path.join(os.homedir(), '.cache/ms-playwright'),
  ])
    if (fs.existsSync(folder))
      for (let c of fs.readdirSync(folder).sort().reverse())
        if (c.startsWith('chromium-'))
          for (let b of [
            'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
            'chrome-linux64/chrome',
          ])
            dirs.push(path.join(folder, c, b))
  const p = dirs.find((f) => f && fs.existsSync(f))
  assert(p, 'Set OPENWELD_BROWSER to the Chrome, Edge or Chromium executable')
  return p
}
const listen = (server, port = 0) =>
  new Promise((ok, no) => {
    server.once('error', no)
    server.listen(port, '127.0.0.1', () => ok('http://127.0.0.1:' + server.address().port))
  })
export async function render(doc, opts = {}, assetPath) {
  const browser = browserPath(),
    nonce = '?id=' + token(),
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openweld-'))
  let child,
    timer,
    ok,
    no,
    job = new Promise((yes, fail) => {
      ok = yes
      no = fail
    })
  for (let k of ['width', 'height'])
    if (opts[k] != null)
      assert(Number.isInteger(opts[k]) && opts[k] > 0 && opts[k] <= 8192, 'Invalid image dimensions')
  if (opts.samples > 0)
    assert(
      Math.max(opts.width || 0, opts.height || 0) <= 4096,
      'Use raster mode for images over 4096 pixels per side',
    )
  if (opts.samples != null)
    assert(Number.isInteger(opts.samples) && opts.samples >= 0 && opts.samples <= 4096, 'Invalid samples')
  const cancel = () => no(Error('Render cancelled'))
  const server = createServer(async (req, res) => {
    try {
      if (!req.url.endsWith(nonce)) {
        res.writeHead(404).end()
        return
      }
      const route = req.url.split('?')[0]
      if (route === '/render') {
        res.setHeader('Content-Type', 'text/html')
        res.end(fs.readFileSync(asset('renderer.html')))
      } else if (route === '/job') res.end(json({ doc, opts }))
      else if (route === '/asset' && assetPath) res.end(fs.readFileSync(assetPath))
      else if (route === '/result' && req.method === 'POST') {
        const buf = await bytes(req, opts.export ? 1024 : 400)
        res.end('ok')
        if (req.headers['content-type'].startsWith('text/plain')) no(Error(buf.toString()))
        else ok(buf)
      } else res.writeHead(404).end()
    } catch (e) {
      no(e)
      res.end()
    }
  })
  try {
    const url = await listen(server)
    child = spawn(
      browser,
      [
        '--headless=new',
        '--disable-background-networking',
        '--no-first-run',
        '--no-default-browser-check',
        '--enable-unsafe-swiftshader',
        '--user-data-dir=' + tmp,
        ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
        url + '/render' + nonce,
      ],
      { stdio: 'ignore' },
    )
    process.once('SIGINT', cancel)
    process.once('SIGTERM', cancel)
    child.on('error', no)
    child.on('exit', (code) => no(Error('Renderer exited with code ' + code)))
    timer = setTimeout(
      () => no(Error('Render timed out')),
      opts.sprites ? 300000 : opts.movie ? 3600000 : opts.samples ? 2400000 : opts.export ? 300000 : 100000,
    )
    return await job
  } finally {
    process.off('SIGINT', cancel)
    process.off('SIGTERM', cancel)
    clearTimeout(timer)
    server.close()
    server.closeAllConnections()
    if (child && child.exitCode === null) {
      child.kill()
      await new Promise((resolve) => {
        child.once('exit', resolve)
        setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
          resolve()
        }, 1600).unref()
      })
    }
    try {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4 })
    } catch {}
  }
}
export async function writeAsset(doc, fmt, opts = {}) {
  if (opts.sprites) {
    assert(fmt === 'png' || fmt === 'zip', 'Choose PNG or ZIP for sprites')
    return render(doc, { ...opts, pack: fmt === 'zip', import: null, export: null, movie: null })
  }
  if (fmt === 'html') return Buffer.from(gameFile(doc))
  if (fmt === 'mp4') return render(doc, { movie: { sound: doc.production ? 'studio' : 'off', ...opts } })
  if (fmt === 'mid') return Buffer.from(midi(compile(doc, opts)))
  if (fmt === 'wav' || fmt === 'zip')
    return Buffer.from(
      audioFile(compile(doc, opts), fmt, {
        stem: opts.stem,
        cue: opts.cue,
        variants: opts.variants,
        variant: opts.variant,
      }),
    )
  if (fmt === 'svg') return Buffer.from(vectorFrame(compile(doc, opts), opts.time))
  if (fmt === 'library') return Buffer.from(libraryJSON(doc.production ?? production(doc)))
  if (fmt === 'json') {
    const plan = compile(doc, opts)
    return Buffer.from(
      JSON.stringify(
        inspection(doc, plan, audioReport(plan, mix(plan)), report(doc, { clip: plan.clip })),
        null,
        2,
      ),
    )
  }
  if (fmt === 'png') return render(doc, opts)
  if (
    fmt === 'glb' &&
    Object.values(doc.materials).some((m) => m.finish || Object.keys(m).some((k) => /map$/i.test(k) && m[k]))
  )
    return render(doc, { export: true })
  let m = E.build(doc)
  try {
    if (fmt !== 'glb') {
      const c = opts.clip ? doc.clips.find((x) => x.name === opts.clip) : doc.clips[0]
      assert(c, 'Unknown clip')
      E.pose(m, c, opts.frame || 0)
    }
    return await E.exportAsset(m, fmt)
  } finally {
    E.dispose(m)
  }
}
async function ensureFile(file, template) {
  if (fs.existsSync(file)) return
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  try {
    writeScene(file, template())
  } catch (err) {
    if (err.code !== 'EEXIST' && !fs.existsSync(file)) throw err
    for (let i = 0; i < 40 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 25))
    if (!fs.existsSync(file)) throw err
  }
}
async function serve(file, port, open, updates) {
  await ensureFile(file, examples.orbit)
  let url
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    try {
      if ('http://' + req.headers.host !== url || (req.headers.origin && req.headers.origin !== url))
        return res.writeHead(403).end()
      if (req.url === '/' || req.url === '/studio') {
        if (req.url === '/') return res.writeHead(302, { Location: '/studio' }).end()
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        return res.end(
          fs.readFileSync(asset(fs.existsSync(asset('OpenWeld.html')) ? 'OpenWeld.html' : 'Voidweld.html')),
        )
      }
      if (req.url === '/updates' && updates) {
        res.setHeader('Content-Type', 'application/json')
        if (req.method === 'GET') return res.end(json(await updates('status')))
        if (
          req.method !== 'POST' ||
          req.headers['content-type'] !== 'application/json' ||
          req.headers.origin !== url
        )
          return res.writeHead(403).end()
        const { action } = JSON.parse((await bytes(req, 0.002)).toString())
        assert(['on', 'off', 'check', 'rollback'].includes(action), 'Unknown update command')
        return res.end(json(await updates(action)))
      }
      if (req.url !== '/scene') return res.writeHead(404).end()
      if (req.method === 'GET') {
        let d = read(file),
          rev = hash(d)
        res.setHeader('ETag', rev)
        if (req.headers['if-none-match'] === rev) return res.writeHead(304).end()
        res.setHeader('Content-Type', 'application/json')
        res.end(d)
      } else if (req.method === 'PUT' && req.headers['content-type'] === 'application/json') {
        const doc = JSON.parse((await bytes(req)).toString())
        E.dispose(E.build(doc))
        res.setHeader('ETag', writeScene(file, doc, req.headers['if-match']))
        res.end('ok')
      } else res.writeHead(405).end()
    } catch (e) {
      res.writeHead(/Revision conflict/.test(e.message) ? 409 : 400).end(e.message)
    }
  })
  url = await listen(server, port || 0)
  console.log(
    'OpenWeld   ' +
      url +
      '/studio\n' +
      path.resolve(file) +
      '\nKeep this window open. Press Control C to stop.',
  )
  if (open)
    spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url + '/studio'], { stdio: 'ignore' }).on(
      'error',
      () => {},
    )
  return server
}
// Compute the candidate and render its proof before committing the same revision.
export function sound(file, a, requireRevision = false) {
  const { doc, revision } = load(file)
  const { action = 'inspect', start = 0, seconds = 3, stem } = a
  if (action === 'catalog') return { revision, ...soundCatalog() }
  const edit = ['compose', 'design'].includes(action)
  assert(
    edit || ['inspect', 'preview'].includes(action),
    'Choose catalog, compose, design, inspect or preview',
  )
  if (edit) {
    if (requireRevision || a.revision !== undefined)
      assert(a.revision === revision, 'Revision conflict. Read the session before editing.')
    doc.production = arrange(doc, a)
    E.validate(doc)
  }
  const plan = compile(doc)
  const result = mix(plan, { stem: edit ? undefined : stem })
  const info = {
    revision,
    bpm: plan.bpm,
    ...audioReport(plan, result),
    cues: plan.tracks.reduce((n, t) => n + t.cues.length, 0),
  }
  if (action === 'preview') {
    assert(
      Number.isFinite(start) &&
        start >= 0 &&
        start < plan.seconds &&
        Number.isFinite(seconds) &&
        seconds >= 0.01 &&
        seconds <= 8,
      'Preview up to 8 seconds inside the session',
    )
    const i = Math.floor(start * rate) * 2
    const take = result.audio.slice(i, i + Math.round(seconds * rate) * 2)
    // The excerpt plays in isolation. Short edge ramps prevent boundary clicks.
    const ramp = Math.min(144, take.length >> 2)
    for (let j = 0; j < ramp; j++)
      for (let c = 0; c < 2; c++) {
        take[j * 2 + c] *= j / ramp
        take[take.length - 1 - j * 2 - c] *= j / ramp
      }
    return { proofResult: info, preview: Buffer.from(wav(take)) }
  }
  if (edit) info.revision = writeScene(file, doc, revision)
  return info
}

export async function realism(file, a = {}) {
  if (a.action === 'plan') return { result: plan(a) }
  const mode = a.action || 'review',
    exists = fs.existsSync(file)
  if (!exists && mode !== 'build') throw Error('Scene not found')
  const { doc, revision } = exists ? load(file) : { doc: E.blank(), revision: undefined }
  if (mode !== 'review' && exists) assert(revision === a.revision, 'Revision conflict. Read the scene again.')
  const candidate = runQuality(doc, a),
    result = candidate.result
  let png
  if (a.proof !== false && result.metrics.meshes) {
    try {
      const sheet = JSON.parse(
        (await render(candidate.doc, { proof: { ...result.brief, clip: result.clip } })).toString(),
      )
      result.views = sheet.metrics
      png = Buffer.from(sheet.png.split(',')[1], 'base64')
      for (const v of result.views)
        for (const action of v.warnings)
          result.issues.push({ code: 'view', id: v.name, action, level: 'inspect' })
    } catch (error) {
      result.proofError = error.message
      result.next = 'Proof unavailable. Resolve the renderer error and run review before judging the visuals.'
    }
  }
  if (!png) result.status = result.status === 'revise' ? 'revise' : 'unverified'
  if (mode !== 'review') {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
    result.revision = writeScene(file, candidate.doc, revision)
  } else result.revision = revision
  return { result, png }
}
function summary(doc) {
  return {
    name: doc.name,
    ...(doc.realism ? { realism: doc.realism } : {}),
    ...(doc.production
      ? {
          production: {
            mode: doc.production.mode,
            cameraKeys: doc.production.shots?.length ?? 0,
            seconds: doc.production.seconds,
            tracks: doc.production.tracks.map((t) => [t.id, t.cues.length]),
            assets: doc.production.library.map((a) => a.id),
          },
        }
      : {}),
    simulations: doc.nodes
      .filter((n) => n.simulation)
      .map(({ id, simulation: s }) => ({
        id,
        clip: s.clip,
        frames: s.frames,
        particles: s.length / 3,
        type: s.roots ? 'guides' : 'cloth',
      })),
    channels: [...E.channelBindings(doc).keys()],
    materials: Object.keys(doc.materials),
    nodes: doc.nodes.map((n) => [n.id, n.kind, n.parent || null, n.geo?.type, n.mat]),
    clips: doc.clips.map(({ name, end, fps, keys, assembly }) => ({
      name,
      end,
      fps,
      tracks: Object.keys(keys),
      ...(assembly ? { parts: assembly.parts.map((p) => p.id) } : {}),
    })),
  }
}
function patch(file, ops, revision, dryRun = false) {
  const src = load(file)
  if (revision) assert(src.revision === revision, 'Revision conflict. Read the scene again.')
  const doc = E.applyOps(src.doc, ops),
    check = report(doc)
  if (doc.realism) {
    const { status, issues } = assess(doc)
    check.realism = { status, issues, next: 'Use openweld_realism review before delivering.' }
  }
  if (dryRun)
    return {
      ...check,
      revision: src.revision,
      saved: false,
      next: 'Repeat with dryRun false to save this batch.',
    }
  return { ...check, revision: writeScene(file, doc, src.revision) }
}

export function attachTexture(file, id, channel, source, rev) {
  const { doc, revision } = load(file)
  assert(!rev || rev === revision, 'Revision conflict. Read the scene again.')
  assert(Object.hasOwn(doc.materials, id), 'Unknown material ' + id)
  assert(
    ['map', 'roughnessMap', 'normalMap', 'metalnessMap', 'aoMap', 'bumpMap', 'emissiveMap'].includes(channel),
    'Unknown texture channel',
  )
  const b = fs.readFileSync(source)
  const mime = b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    ? 'png'
    : b[0] === 255 && b[1] === 216 && b[2] === 255
      ? 'jpeg'
      : b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
        ? 'webp'
        : null
  assert(mime, 'Choose a PNG, JPEG or WebP file')
  const props = { [channel]: 'data:image/' + mime + ';base64,' + b.toString('base64') }
  if (channel === 'map') props.color = '#ffffff'
  if (channel === 'emissiveMap') props.emissive = '#ffffff'
  if (channel === 'metalnessMap') props.metalness = 1
  if (channel === 'roughnessMap') props.roughness = 1
  return patch(file, [{ op: 'material', id, props }], revision)
}
function undoFile(file, rev) {
  const { doc, revision } = load(file + '.previous')
  return { revision: writeScene(file, doc, rev), name: doc.name }
}
const str = { type: 'string' },
  integer = { type: 'integer' },
  arr = (items) => ({ type: 'array', items }),
  obj = { type: 'object' }
const param = { clip: str, frame: { type: 'number' }, frames: arr(integer) }
const vis = {
  ...param,
  filmTime: { type: 'number' },
  stage: { type: 'string', enum: ['abyss', 'portrait'] },
  yaw: { type: 'number' },
  pitch: { type: 'number' },
  tileSize: integer,
  view: str,
  views: arr(str),
  labels: { type: 'boolean' },
  sprites: { type: 'boolean' },
  directions: integer,
  count: integer,
  projection: { type: 'string', enum: ['perspective', 'orthographic'] },
  shading: { type: 'string', enum: ['studio', 'flat', 'banded'] },
  bands: integer,
  elevation: { type: 'number' },
  startAngle: { type: 'number' },
  step: { type: 'number' },
  padding: { type: 'number' },
  pixel: { type: 'boolean' },
  outline: { type: 'boolean' },
  palette: arr(str),
  width: integer,
  height: integer,
  samples: integer,
  balanced: { type: 'boolean' },
  camera: str,
  transparent: { type: 'boolean' },
  position: arr({ type: 'number' }),
  lookAt: arr({ type: 'number' }),
  zoom: { type: 'number' },
}
const number = { type: 'number' }
async function review(file, doc, revision, a) {
  let result
  if (a.action === 'camera') result = reviewCamera(doc, { ...a, repair: true })
  else if (a.action === 'motion') result = motion(doc, a)
  else if (a.action === 'mix') result = listenMix(doc)
  else if (a.action === 'match')
    result = JSON.parse(
      await render(doc, { study: { time: a.time, reference: a.reference, rounds: a.rounds } }),
    )
  else throw Error('Choose camera, motion, mix or match')
  if (a.apply === true && result.ops?.length) {
    assert(a.revision === revision, 'Revision conflict. Read before applying suggestions.')
    const saved = patch(file, result.ops, revision)
    return { ...result, revision: saved.revision, saved: true }
  }
  return { ...result, revision, saved: false }
}
const tools = [
  [
    'openweld_review',
    'Check camera occlusion over time, motion of foot or other node origins, mix spectrum and pitch use, or match a Director key to a reference data URL. Returns proposed edits. To commit the best candidate, use apply true with the current revision.',
    {
      action: { type: 'string', enum: ['camera', 'motion', 'mix', 'match'] },
      reference: str,
      time: { type: 'number' },
      rounds: integer,
      ids: arr(str),
      subject: str,
      samples: integer,
      ground: { type: 'number' },
      tolerance: { type: 'number' },
      apply: { type: 'boolean' },
      revision: str,
    },
    ['action'],
  ],
  [
    'openweld_sound',
    'Compose a score, design effects, inspect a mix or preview up to 8 seconds of stereo WAV. Start with catalog for all recipes and parameter conventions. Edits require revision. compose accepts a style and optional chords, form, motif, or custom parts alone. design adds effects with preset or layers. Times in seconds, musical positions in beats. Preserve existing audio unless replace:true. Returns meters and warnings.',
    {
      action: { type: 'string', enum: ['catalog', 'compose', 'design', 'inspect', 'preview'] },
      revision: str,
      style: { type: 'string', enum: ['tides', 'lantern', 'vector'] },
      form: arr(str),
      chords: arr(str),
      motif: arr(arr(number)),
      parts: arr(obj),
      effects: arr(obj),
      start: number,
      seconds: number,
      stem: str,
      seed: integer,
      bpm: number,
      swing: number,
      energy: number,
      humanize: number,
      transpose: integer,
      master: number,
      room: number,
      ceiling: number,
      loop: { type: 'boolean' },
      replace: { type: 'boolean' },
    },
    ['action'],
  ],
  [
    'openweld_realism',
    'For realistic assets, start here. plan turns a subject into a modeling brief. build takes scene operations or generates an anglerfish in a blank scene. refine applies corrections and safe repairs. review is read-only. Both edit modes need revision. Inspect the returned PNG and address issues until the brief is met. Geometry tests cannot certify photorealism.',
    {
      action: { type: 'string', enum: ['plan', 'build', 'refine', 'review'] },
      subject: str,
      profile: { type: 'string', enum: ['animal', 'human', 'product', 'plant', 'general'] },
      revision: str,
      operations: arr(obj),
      landmarks: arr(str),
      focus: str,
      clip: str,
      motion: { type: 'boolean' },
      proportions: arr(obj),
      contacts: arr(obj),
      pixels: integer,
      passes: integer,
      seed: integer,
      gape: { type: 'number' },
      lure: { type: 'number' },
      proof: { type: 'boolean' },
      detail: { type: 'boolean' },
    },
    ['action'],
  ],

  [
    'openweld_guide',
    'Get short examples by default. Choose a topic such as geometry, sprites, scene, rig, sound or full.',
    { topic: str },
  ],
  [
    'openweld_read',
    'Read scene summary and revision, or request specific node IDs, a material, one clip, or the full document.',
    {
      ids: arr(str),
      material: str,
      clip: str,
      full: { type: 'boolean' },
      compact: { type: 'boolean' },
      offset: integer,
    },
  ],
  [
    'openweld_create',
    'Start a new document from blank, session, echoes, vanta, aurelia, stillwater, prism, anglerfish, dandelion, orbit, kelp, vessel or meridian. Replaces the current document after checking revision.',
    { template: str, revision: str },
    ['template', 'revision'],
  ],
  [
    'openweld_apply',
    'Apply an atomic operation array. Read openweld_guide for schemas. Use the latest exact revision from openweld_read.',
    { operations: arr(obj), revision: str, dryRun: { type: 'boolean' } },
    ['operations', 'revision'],
  ],
  [
    'openweld_texture',
    'Embed a PNG, JPEG or WebP from the project textures folder in a material. Use the latest revision. Supply a filename only.',
    { material: str, channel: str, filename: str, revision: str },
    ['material', 'channel', 'filename', 'revision'],
  ],
  [
    'openweld_check',
    'Evaluate bounds and transforms at sampled frames. detail checks welded edge counts and collapsed faces.',
    { ...param, detail: { type: 'boolean' }, ids: arr(str) },
  ],
  [
    'openweld_preview',
    'Return PNG. Set filmTime in seconds for the director camera at 16:9. Set sprites:true for a transparent sheet, defaults 8 directions × 8 frames, orthographic camera and banded shading. For a regular contact sheet set labels:false to hide captions. Example views ["front","side","iso"]. Use samples 0 for raster or 8–128 for path tracing.',
    vis,
  ],
  [
    'openweld_export',
    'Write an export to the scene exports folder. Set sprites:true for a transparent PNG sheet or ZIP with sheet.json frame data. GLB includes clips, OBJ/STL freeze pose. PNG supports preview settings. For a 16:9 MP4 set mode (director uses production.shots and grade), seconds, fps, width, height, labels and sound (off, score, effects or studio). WAV exports a mix or stem and optional cue, MID a note sequence, HTML a playable standalone game, ZIP a stem pack or variants, SVG a graphic frame at time, JSON inspection and .library reusable assets. Use an exploded clip for part explanations.',
    {
      name: str,
      ...vis,
      mode: { type: 'string', enum: ['product', 'explainer', 'assembly', 'orbit', 'director'] },
      sound: { type: 'string', enum: ['off', 'score', 'effects', 'studio'] },
      seconds: { type: 'number' },
      fps: integer,
      stem: str,
      cue: str,
      variants: integer,
      variant: integer,
      time: { type: 'number' },
      labels: { type: 'boolean' },
      title: str,
    },
    ['name'],
  ],
  [
    'openweld_studio',
    'Read the production timeline, sound and visual presets, resolved event times or asset checks. Use view director for just the camera and lighting. Edit with openweld_apply using production, shot, track, phrase, cue, graphic, effect, capture or instantiate.',
    {
      view: { type: 'string', enum: ['project', 'events', 'inspect', 'catalog', 'director'] },
      mode: str,
      clip: str,
      seconds: { type: 'number' },
    },
  ],
  ['openweld_undo', 'Swap the last on-disk revision with this one.', { revision: str }, ['revision']],
].map(([name, description, properties, required]) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required: required || [] },
}))
async function mcp(file, compact = false) {
  await ensureFile(file, examples.blank)
  async function call(name, a) {
    const { doc, revision } = load(file)
    // Only advertise the new names. Accept calls from existing agent scripts.
    switch (name?.replace(/^(?:voidweld|astra)_/, 'openweld_')) {
      case 'openweld_review':
        return review(file, doc, revision, a)
      case 'openweld_realism': {
        const { result, png } = await realism(file, a)
        return { proofResult: result, png }
      }
      case 'openweld_guide':
        return guide(a.topic, () => read(asset('Guide.md')))
      case 'openweld_read':
        return {
          revision,
          scene: a.full
            ? doc
            : a.ids
              ? doc.nodes.filter((n) => a.ids.includes(n.id))
              : a.material
                ? doc.materials[a.material]
                : a.clip
                  ? doc.clips.find((c) => c.name === a.clip)
                  : (a.compact ?? compact)
                    ? compactScene(doc, a.offset)
                    : summary(doc),
        }
      case 'openweld_apply':
        assert(a.revision, 'Revision required')
        return patch(file, a.operations, a.revision, a.dryRun === true)
      case 'openweld_create':
        assert(Object.hasOwn(examples, a.template), 'Unknown template')
        return { revision: writeScene(file, examples[a.template](), a.revision) }
      case 'openweld_undo':
        return undoFile(file, a.revision)
      case 'openweld_texture': {
        assert(
          a.revision && /^[a-zA-Z0-9 _-]+\.(png|jpe?g|webp)$/i.test(a.filename),
          'Use a revision and simple filename',
        )
        const dir = path.join(path.dirname(fs.realpathSync(file)), 'textures')
        const tex = fs.realpathSync(path.join(dir, a.filename))
        assert(path.dirname(tex) === dir, 'Choose a file inside textures')
        return attachTexture(file, a.material, a.channel, tex, a.revision)
      }
      case 'openweld_sound':
        return sound(file, a, true)
      case 'openweld_studio': {
        if (a.view === 'catalog')
          return { revision, voices, surfaces, triggers, fxTypes, shapes, inserts: soundCatalog().inserts }
        const productionData = doc.production ?? production(doc)
        if (a.view === 'director') {
          const { mode, seconds, bpm, clip, shots = [], grade } = productionData
          return { revision, mode, seconds, bpm, clip, shots, grade }
        }
        if (!a.view || a.view === 'project') return { revision, production: productionData }
        const plan = compile(doc, a)
        if (a.view === 'events')
          return {
            revision,
            plan: JSON.parse(
              JSON.stringify(plan, (k, v) => (k === 'pcm' || k === 'pcmRight' ? undefined : v)),
            ),
          }
        const stats = report(doc, { clip: plan.clip })
        return { revision, inspection: inspection(doc, plan, audioReport(plan, mix(plan)), stats) }
      }
      case 'openweld_check':
        return { ...report(doc, a), ...(doc.realism ? { realism: assess(doc) } : {}) }
      case 'openweld_preview':
        return {
          type: 'image',
          mimeType: 'image/png',
          data: (
            await render(doc, {
              ...(a.sprites || a.filmTime != null ? {} : { width: 640, height: 560 }),
              ...a,
              import: null,
              export: null,
              pack: false,
              movie: null,
            })
          ).toString('base64'),
        }
      case 'openweld_export': {
        assert(
          /^[a-z0-9_-]+\.(png|glb|obj|stl|mp4|wav|zip|svg|library|mid|json|html)$/i.test(a.name),
          'Choose a simple filename including extension',
        )
        const dir = path.join(path.dirname(path.resolve(file)), 'exports')
        fs.mkdirSync(dir, { recursive: true })
        const p = path.join(dir, a.name),
          data = await writeAsset(doc, path.extname(p).slice(1).toLowerCase(), {
            ...a,
            import: null,
            export: null,
          })
        atomic(p, data)
        return { path: p, bytes: data.length, ...(doc.realism ? { review: assess(doc).issues } : {}) }
      }
      default:
        throw Error('Unknown tool')
    }
  }
  const send = (o) => process.stdout.write(json(o) + '\n')
  const log = console.log
  console.log = console.error
  const lines = createInterface({ input: process.stdin })
  for await (let line of lines) {
    let id = null
    try {
      const msg = JSON.parse(line)
      id = msg.id
      if (id == null) continue
      let result
      if (msg.method === 'initialize')
        result = {
          protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'].includes(
            msg.params.protocolVersion,
          )
            ? msg.params.protocolVersion
            : '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'openweld', version: VERSION },
          instructions:
            'Read openweld_read and openweld_guide. For realistic modeling use openweld_realism plan, then build or refine. Inspect the proof images, correct anatomy, surfaces and movement, and review again before final export. For Director shots run openweld_review camera, correct blocked subjects and verify with filmTime. Check motion probes and mix suggestions before final delivery. Continue without requiring repeated detail prompts. Preserve intentional stylization. For audio use openweld_sound catalog. Design distinct attacks, body, motion and tails, or compose an original motif with phrasing, section contrasts and a deliberate ending. Adapt to the brief, preserve existing audio, inspect the mix, audition with preview where supported, correct issues and export the editable project plus audio.',
        }
      else if (msg.method === 'tools/list') result = { tools: compact ? compactTools(tools) : tools }
      else if (msg.method === 'ping') result = {}
      else if (msg.method === 'tools/call') {
        try {
          let data = await call(msg.params.name, msg.params.arguments || {})
          result = data?.proofResult
            ? {
                content: [
                  { type: 'text', text: json(data.proofResult) },
                  ...(data.preview
                    ? [{ type: 'audio', mimeType: 'audio/wav', data: data.preview.toString('base64') }]
                    : []),
                  ...(data.png
                    ? [{ type: 'image', mimeType: 'image/png', data: data.png.toString('base64') }]
                    : []),
                ],
              }
            : {
                content: [
                  data?.type === 'image'
                    ? data
                    : { type: 'text', text: typeof data === 'string' ? data : json(data) },
                ],
              }
        } catch (e) {
          result = { isError: true, content: [{ type: 'text', text: e.message }] }
        }
      } else {
        send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } })
        continue
      }
      send({ jsonrpc: '2.0', id, result })
    } catch (e) {
      send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } })
    }
  }
  console.log = log
}
export async function main(updates) {
  const [cmd, file, arg, raw] = process.argv.slice(2)
  if (!cmd || !file) {
    console.log(
      'node agent.mjs update status|on|off|check|rollback\nnode agent.mjs init|serve|mcp|realism|review|sound|read|check|apply|texture|undo|render|export|import scene.json [args]\nSee Guide.md for authoring and render options.',
    )
    return
  }
  if (cmd === 'serve') return serve(file, parseInt(arg) || 0, process.argv.includes('--open'), updates)
  if (cmd === 'mcp') return mcp(file, process.argv.includes('--compact'))
  if (cmd === 'sound') {
    const opts = arg
      ? arg === '-'
        ? JSON.parse((await bytes(process.stdin)).toString())
        : arg.trim().startsWith('{')
          ? JSON.parse(arg)
          : ['catalog', 'inspect', 'preview'].includes(arg)
            ? { action: arg }
            : JSON.parse(read(arg))
      : {}
    const result = sound(file, opts)
    if (result.preview) {
      assert(raw && path.resolve(raw) !== path.resolve(file), 'Choose a separate WAV output for preview')
      atomic(raw, result.preview)
      return out(result.proofResult)
    }
    return out(result)
  }
  if (cmd === 'realism') {
    const opts = arg?.trim().startsWith('{')
      ? JSON.parse(arg)
      : arg
        ? { action: 'build', subject: arg }
        : { action: 'review' }
    if (raw && path.resolve(raw) === path.resolve(file)) throw Error('Choose a separate file for the proof')
    const { result, png } = await realism(file, opts)
    if (png) {
      result.proof = raw || file + '.proof.png'
      atomic(result.proof, png)
    }
    return out(result)
  }
  if (cmd === 'init') {
    let e = arg || 'blank'
    assert(
      Object.hasOwn(examples, e),
      'Use blank, session, echoes, vanta, aurelia, stillwater, prism, anglerfish, dandelion, orbit, kelp, vessel or meridian',
    )
    let doc = examples[e]()
    return out({ revision: writeScene(file, doc), ...report(doc) })
  }
  if (cmd === 'import') {
    let doc = JSON.parse((await render(null, { import: path.basename(arg) }, arg)).toString())
    let metrics = report(doc)
    return out({ ...metrics, revision: writeScene(file, doc) })
  }
  if (cmd === 'texture') return out(attachTexture(file, arg, raw, process.argv[6]))
  if (cmd === 'apply') {
    const data = JSON.parse(arg === '-' ? (await bytes(process.stdin)).toString() : read(arg))
    return out(patch(file, data.operations || data, data.revision, data.dryRun === true))
  }
  const { doc, revision } = load(file)
  if (cmd === 'read')
    return out({
      revision,
      scene:
        arg === 'full' ? doc : arg ? doc.nodes.filter((n) => arg.split(',').includes(n.id)) : summary(doc),
    })
  if (cmd === 'review')
    return out(await review(file, doc, revision, raw ? { ...JSON.parse(raw), action: arg } : { action: arg }))
  if (cmd === 'check') return out({ revision, ...report(doc, arg ? JSON.parse(arg) : {}) })
  if (cmd === 'undo') return out(undoFile(file, revision))
  if (cmd === 'export' || cmd === 'render') {
    const fmt = path.extname(arg).slice(1).toLowerCase()
    assert(
      ['png', 'glb', 'obj', 'stl', 'mp4', 'wav', 'zip', 'svg', 'library', 'mid', 'json', 'html'].includes(
        fmt,
      ),
      'Use .png, .glb, .obj, .stl, .mp4, .wav, .zip, .svg, .html, .library or .json',
    )
    assert(path.resolve(file) !== path.resolve(arg), 'Choose a separate output file')
    const data = await writeAsset(doc, fmt, raw ? JSON.parse(raw) : {})
    atomic(arg, data)
    return out({ output: path.resolve(arg), bytes: data.length })
  }
  throw Error('Unknown command ' + cmd)
}
if (isEntry(import.meta.url))
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
