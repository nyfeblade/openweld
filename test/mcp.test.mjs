import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'

const fromRoot = (name) => fileURLToPath(new URL('../' + name, import.meta.url))
const fileJSON = (path) => JSON.parse(readFileSync(path, 'utf8'))

test(
  'a client can inspect, animate, preview, export, texture and undo a scene over stdio',
  { timeout: 120000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'OpenWeld project '))
    const config = fileJSON(fromRoot('mcp.example.json')).mcpServers.openweld
    const [entry, mode, relative] = config.args
    const scene = join(dir, relative)
    const proc = spawn(process.execPath, [fromRoot(entry), mode, scene], {
      cwd: dir,
      env: { ...process.env, OPENWELD_AUTO_UPDATE: '0' },
      stdio: ['pipe', 'pipe', 'inherit'],
    })
    const done = once(proc, 'exit')
    const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]()
    t.after(async () => {
      proc.stdin.end()
      if (t.signal.aborted) proc.kill()
      const [code] = await done
      rmSync(dir, { recursive: true, force: true })
      assert.equal(code, 0)
    })
    let seq = 0
    function send(packet) {
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...packet }) + '\n')
    }
    async function request(method, params = {}) {
      const id = ++seq
      send({ id, method, params })
      const line = await lines.next()
      assert.equal(line.done, false, 'unexpected EOF')
      const msg = JSON.parse(line.value)
      assert.equal(msg.jsonrpc, '2.0')
      assert.equal(msg.id, id)
      assert.equal(msg.error, undefined)
      return msg.result
    }
    async function call(name, args = {}, error = false) {
      const r = await request('tools/call', { name: 'openweld_' + name, arguments: args })
      const item = r.content[0]
      assert.equal(!!r.isError, error, item.text?.slice(0, 160))
      if (error || name === 'guide') return item.text
      if (name === 'preview') return item
      return JSON.parse(item.text)
    }

    const init = await request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'openweld-test', version: '1' },
    })
    assert.equal(init.serverInfo.name, 'openweld')
    send({ method: 'notifications/initialized' })
    assert.deepEqual(await request('ping'), {})
    const report=await call('flight',{seconds:3,controls:[{at:0,load:2,bank:60}]})
    assert.ok(report.peakG>1.5&&report.trace.length>2)
    const list = (await request('tools/list')).tools.map((x) => x.name).sort()
    assert.deepEqual(
      list,
      [
        'apply',
        'cad',
        'check',
        'create',
        'export',
        'flight',
        'guide',
        'preview',
        'read',
        'realism',
        'review',
        'sound',
        'studio',
        'texture',
        'undo',
      ].map((x) => 'openweld_' + x),
    )
    assert.match(await call('guide'), /openweld_apply/)
    const start = await call('read')
    assert.equal(start.scene.nodes.length, 0)
    assert.match(await call('guide', { topic: 'cad' }), /STEP/)
    const plate = await call('cad', {
      action: 'part', revision: start.revision, name: 'Disk',
      profile: { shape: 'circle', diameter: 24, depth: 4, holes: [[0,0,8]] }
    })
    assert.equal(plate.units, 'mm')
    assert.ok(plate.parts[0].volume > 1500)
    const drawing = await call('export', { name: 'Disk.dxf', part: 'Disk' })
    assert.match(readFileSync(drawing.path, 'utf8'), /DIMENSION/)
    assert.match(await call('cad', {action:'part', revision:start.revision}, true), /Revision conflict/)
    await call('undo', { revision: plate.revision })
    const legacy = await request('tools/call', { name: 'astra_read', arguments: {} })
    assert.deepEqual(JSON.parse(legacy.content[0].text), start)
    const oldServer = await request('tools/call', { name: 'voidweld_read', arguments: {} })
    assert.deepEqual(JSON.parse(oldServer.content[0].text), start)
    const quick = await call('guide')
    assert.ok(quick.length < 1800)
    assert.match(await call('guide', { topic: 'game' }), /gamePack/)
    assert.match(await call('guide', { topic: 'finishing' }), /captionMode/)
    assert.match(await call('guide', { topic: 'sprites' }), /orthographic/i)
    assert.match(await call('guide', { topic: 'full' }), /Scene contract/)
    const fabrication=await call('guide',{topic:'fabrication'})
    const layers=await call('apply',{dryRun:true,revision:start.revision,operations:JSON.parse(fabrication.split('\x60\x60\x60json')[1].split('\x60\x60\x60')[0])})
    assert.equal(layers.saved,false)
    const draft = await call('apply', {
      dryRun: true,
      revision: start.revision,
      operations: [{ op: 'scene', name: 'Draft' }],
    })
    assert.equal(draft.saved, false)
    assert.equal((await call('read')).revision, start.revision)
    const brief = await call('realism', { action: 'plan', subject: 'Make an anglerfish' })
    assert.equal(brief.generator, 'anglerfish')
    const live = process.env.OPENWELD_TEST_RENDER === '1'
    const fish = await request('tools/call', {
      name: 'openweld_realism',
      arguments: { action: 'build', subject: 'Make an anglerfish', revision: start.revision, proof: live },
    })
    const result = JSON.parse(fish.content[0].text)
    assert.equal(result.metrics.bones, 14)
    assert.ok(result.history.length > 1)
    if (live) {
      assert.equal(fish.content[1].mimeType, 'image/png')
      assert.equal(result.views.length, 4)
      assert.ok(result.views.every((x) => x.pixels > 1000))
    }
    assert.match(
      await call('realism', { action: 'refine', revision: start.revision, proof: false }, true),
      /conflict/,
    )
    const review = await call('realism', { action: 'review', proof: false })
    assert.equal(review.revision, result.revision)
    assert.deepEqual(review.issues, [])
    const restoredBlank = await call('undo', { revision: result.revision })
    assert.equal(restoredBlank.revision, start.revision)
    const orbit = await call('create', { template: 'orbit', revision: start.revision })
    const operations = fileJSON(fromRoot('Orbit-patch.json'))
    const edited = await call('apply', { operations, revision: orbit.revision })
    assert.notEqual(edited.revision, orbit.revision)
    assert.match(await call('apply', { operations, revision: orbit.revision }, true), /Revision conflict/)
    assert.equal((await call('read', { material: 'Tangerine' })).scene.color, '#2187cc')
    const check = await call('check', { clip: 'Lookout', frames: [0, 24, 48], ids: ['Head'] })
    assert.equal(check.samples.length, 3)
    assert.equal(check.transforms.Head.world.length, 3)
    const model = await call('export', { name: 'orbit.glb' })
    const data = readFileSync(model.path)
    assert.equal(data.toString('ascii', 0, 4), 'glTF')
    assert.equal(data.readUInt32LE(8), data.length)
    const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
    assert(gltf.animations.some((x) => x.name === 'Lookout'))
    const textures = join(dir, 'Workspace', 'textures')
    mkdirSync(textures)
    const white =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC'
    writeFileSync(join(textures, 'test.png'), Buffer.from(white, 'base64'))
    const painted = await call('texture', {
      material: 'Tangerine',
      channel: 'map',
      filename: 'test.png',
      revision: edited.revision,
    })
    assert.equal((await call('read', { material: 'Tangerine' })).scene.map, 'data:image/png;base64,' + white)
    const back = await call('undo', { revision: painted.revision })
    assert.equal(back.revision, edited.revision)
    const catalog = await call('studio', { view: 'catalog' })
    assert.ok(catalog.voices.includes('keys'))
    assert.ok(catalog.inserts.chorus)
    const directed = await call('apply', {
      revision: back.revision,
      operations: [{ op: 'shot', time: 0, props: { aim: [0, 1, 0], field: 4 } }],
    })
    const camera = await call('studio', { view: 'director' })
    assert.equal(camera.shots[0].field, 4)
    const film = await call('review', { action: 'film', look: 'dusk' })
    assert.equal(film.saved, false)
    assert.equal(film.ops[0].props.grade.cinema, true)
    assert.equal(film.shots.length, 1)
    assert.match(await call('guide', { topic: 'cinema' }), /coverage/)
    const evaluation = await call('review', { action: 'camera' })
    assert.equal(evaluation.revision, directed.revision)
    assert.equal(evaluation.saved, false)
    assert.equal((await call('review', { action: 'motion', samples: 5 })).samples, 5)
    if (process.env.OPENWELD_TEST_RENDER === '1') {
      const preview = await call('preview', { filmTime: 0.3 })
      const bytes = Buffer.from(preview.data, 'base64')
      assert.equal(bytes.readUInt32BE(16), 1280)
      assert.equal(bytes.readUInt32BE(20), 720)
      const search = await call('review', {
        action: 'match',
        reference: 'data:image/png;base64,' + preview.data,
        rounds: 1,
      })
      assert(search.loss <= search.original)
      assert.equal(search.attempts, 9)
    }
    assert.equal((await call('undo', { revision: directed.revision })).revision, back.revision)
    const music = await call('apply', {
      revision: back.revision,
      operations: [
        { op: 'production', props: { seconds: 2, tracks: [] } },
        ...fileJSON(fromRoot('Sound-patch.json')).slice(1),
      ],
    })
    const mixReview = await call('review', { action: 'mix' })
    assert.equal(mixReview.bandsDB.length, 3)
    assert.equal(mixReview.saved, false)
    const heard=await call('sound',{action:'listen'})
    assert.equal(heard.revision,music.revision)
    assert.ok(heard.windows[0].onsets>0)
    const aB=await request('tools/call',{name:'openweld_sound',
      arguments:{action:'produce',producer:{rounds:1,controls:{bass:-.7}},includeAudio:true,seconds:.3}})
    assert.equal(aB.content[1].type,'audio')
    const comparison=JSON.parse(aB.content[0].text)
    assert.equal(comparison.committed,false)
    assert.equal(comparison.revision,music.revision)
    assert.equal(comparison.preview.secondsPerSide,.3)
    assert.ok(comparison.takeId)
    const shot = await call('studio', { view: 'inspect' })
    assert.equal(shot.inspection.tracks, 2)
    assert.equal(shot.inspection.clipped, 0)
    const wave = await call('export', { name: 'music.wav' })
    assert.equal(readFileSync(wave.path).toString('ascii', 0, 4), 'RIFF')
    const edit = {
      reels: [{ out: 1 }, { in: 1, dissolve: 0.25 }],
      width: 640,
      height: 360,
      captions: [{ start: 0.25, end: 1.5, text: 'OpenWeld' }],
    }
    const subs = await call('export', { name: 'mix.srt', finish: edit })
    assert.equal(subs.frames, 42)
    assert.match(readFileSync(subs.path, 'utf8'), /00:00:00,250 --> 00:00:01,500/)
    assert.match(
      await call('export', { name: 'x.srt', finish: { reels: [{ scene: '../wrong.json' }] } }, true),
      /relative/,
    )
    if (live) {
      const pack = await call('export', {
        name: 'model.zip',
        gamePack: true,
        optimize: true,
        triangleBudget: 12000,
        sprites: true,
        width: 32,
        height: 32,
        directions: 2,
        count: 3,
      })
      assert.ok(pack.game.clips.some((c) => c.name === 'Lookout'))
      assert.equal(pack.game.sprites.frames, 3)
      assert.equal(pack.game.audio.pcmBits, 16)
      const master = await call('export', { name: 'film.mp4', finish: edit, sidecars: true })
      assert.equal(master.sidecars.length, 4)
      const movie = readFileSync(master.path)
      for (const tag of ['tx3g', 'chpl', 'mp4a', 'avc1']) assert.ok(movie.includes(tag))
    }
    const restored = await call('undo', { revision: music.revision })
    assert.equal(restored.revision, back.revision)
    const effect = await call('sound', {
      action: 'design',
      effects: [{ preset: 'beacon' }],
      revision: back.revision,
      seconds: 3,
    })
    assert.equal(effect.clipped, 0)
    const audition = await request('tools/call', {
      name: 'openweld_sound',
      arguments: { action: 'preview', seconds: 0.15 },
    })
    assert.equal(audition.content[1].type, 'audio')
    assert.equal(Buffer.from(audition.content[1].data, 'base64').subarray(0, 4).toString(), 'RIFF')
    assert.match(await call('sound', { action: 'compose', revision: back.revision }, true), /conflict/)
    assert.equal((await call('undo', { revision: effect.revision })).revision, back.revision)
    if (process.env.OPENWELD_TEST_RENDER === '1') {
      const sheet = await call('preview', { sprites: true, width: 64, height: 56, directions: 8, count: 3 })
      const data = Buffer.from(sheet.data, 'base64')
      assert.equal(data.readUInt32BE(16), 192)
      assert.equal(data.readUInt32BE(20), 448)
      const png = await call('preview', { width: 420, height: 360, clip: 'Lookout', frame: 24, view: 'iso' })
      assert.equal(png.mimeType, 'image/png')
      const bytes = Buffer.from(png.data, 'base64')
      assert.equal(bytes.readUInt32BE(16), 420)
      assert.equal(bytes.readUInt32BE(20), 360)
      assert(bytes.length > 3000)
      const take = await call('apply', {
        revision: back.revision,
        operations: [{ op: 'explode', name: 'Unpack', seconds: 2 }],
      })
      assert.notEqual(take.revision, back.revision)
      const movie = await call('export', {
        name: 'parts.mp4',
        mode: 'explainer',
        clip: 'Unpack',
        seconds: 2,
        width: 640,
        height: 360,
        fps: 12,
      })
      const film = readFileSync(movie.path)
      assert.equal(film.toString('ascii', 4, 8), 'ftyp')
      for (const box of ['avcC', 'moov', 'mdat']) assert(film.includes(Buffer.from(box)))
      assert.equal(film.length, movie.bytes)
      t.diagnostic('Verified an exploded view and MP4 export through the local server')
      t.diagnostic('Verified a rendered PNG through openweld_preview')
    } else t.diagnostic('Set OPENWELD_TEST_RENDER=1 to test preview with a local browser')
  },
)
test('launching through a previous folder name still reaches the CLI', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'OpenWeld aliases '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const link = join(dir, 'voidweld')
  symlinkSync(fromRoot('dist'), link, process.platform === 'win32' ? 'junction' : 'dir')
  const info = JSON.parse(
    execFileSync(process.execPath, [join(link, 'agent.mjs'), 'update', 'status'], { encoding: 'utf8' }),
  )
  assert.equal(info.bundled, fileJSON(fromRoot('package.json')).version)
})
