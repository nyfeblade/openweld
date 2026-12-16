import test from 'node:test'
import { readFileSync } from 'node:fs'
import { Vector3, Quaternion, AnimationMixer, Euler } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { applyOps, blank, build, exportAsset, dispose } from '../src/engine.js'
import { advance, airframe, newBody, atmosphere } from '../src/lab/airframe.js'
import assert from 'node:assert/strict'
import { examples } from '../src/node.js'
import { flightReport } from '../src/lab/flight.js'
test('lift, roll, wind drift and power change the flight path', () => {
  const level = flightReport({ seconds: 4 }),
    bank = flightReport({ seconds: 4, controls: [{ bank: 60, load: 2 }] }),
    wind = flightReport({ seconds: 4, wind: [5, 0, 0] })
  assert.ok(Math.abs(level.heightChange) < 4 && bank.trace.at(-1)[1] > 55)
  assert.ok(Math.abs(wind.trace.at(-1)[1] - 20) < 0.01)
  assert.ok(flightReport({ controls: [{ load: 5, power: 0.2 }] }).minSpeed < level.minSpeed)
  assert.throws(() => flightReport({ profile: { mass: 0 } }))
  assert.throws(() => flightReport({ controls: [{ at: 1 }] }))
})
test('baking preserves scale keys, and requires explicit replacement of existing motion', () => {
  const d = examples.orbit(),
    id = d.nodes.find((n) => !n.parent).id
  d.clips = [{ name: 'Fly', fps: 30, end: 90, keys: { [id]: [{ f: 12, s: [1, 1, 1] }] } }]
  const op = { op: 'flight', id, unitsPerMeter: 0.01 }
  const out = applyOps(d, [op]),
    keys = out.clips[0].keys[id]
  assert.equal(keys.length, 91)
  assert.deepEqual(keys[12].s, [1, 1, 1])
  assert.ok(keys.every((k) => k.p.every(Number.isFinite) && k.r.every(Number.isFinite)))
  assert.throws(() => applyOps(out, [op]))
  assert.doesNotThrow(() => applyOps(out, [{ ...op, overwrite: true }]))
})

test('lift split, gust direction and asymmetric stall are visible in telemetry', () => {
  const run = (tipGust) =>
    flightReport({ seconds: 0.8, speed: 40, controls: [{ load: 6, power: 0.1, tipGust }] })
  const a = run(4),
    b = run(-4)
  assert.ok(a.trace.every((row) => row.length === a.columns.length && row.every(Number.isFinite)))
  const field = (r, i, k) => r.trace.at(i)[r.columns.indexOf(k)]
  assert.ok(field(a, 1, 'rightLiftN') > field(a, 1, 'leftLiftN') + 3000)
  assert.equal(field(a, 1, 'rightLiftN'), field(b, 1, 'leftLiftN'))
  assert.ok(field(a, 1, 'rollDegreesPerSecond') < 0)
  assert.equal(field(a, 1, 'rollDegreesPerSecond'), -field(b, 1, 'rollDegreesPerSecond'))
  assert.ok(field(a, -1, 'rightSeparation') > field(a, -1, 'leftSeparation') + 0.3)
  assert.ok(a.peakRollDegreesPerSecond > 10 && a.peakLiftSplitN > 5000)
  assert.throws(() => flightReport({ controls: [{ roll: 1, bank: 5 }] }), /bank or roll/)
  for (const profile of [{ span: 0 }, { washout: 12 }, { inertiaScale: -1 }])
    assert.throws(() => flightReport({ profile }))
  for (const c of [{ tipGust: 120 }, { roll: 3 }, { rudder: NaN }])
    assert.throws(() => flightReport({ controls: [c] }))
})

test('rate control has actuator lag, finite authority and inertia dependence', () => {
  const run = (inertiaScale, speed) =>
    flightReport({ seconds: 0.1, speed, profile: { inertiaScale }, controls: [{ roll: 1, rudder: -0.2 }] })
  const light = run(0.7, 80),
    heavy = run(2.4, 80),
    slow = run(0.7, 30)
  assert.ok(light.peakRollDegreesPerSecond > 2 * heavy.peakRollDegreesPerSecond)
  assert.ok(slow.peakRollDegreesPerSecond < light.peakRollDegreesPerSecond * 0.3)
  const first = light.trace[1]
  assert.ok(
    first[light.columns.indexOf('aileronDegrees')] > 0 && first[light.columns.indexOf('aileronDegrees')] < 12,
  )
  assert.ok(first[light.columns.indexOf('rudderDegrees')] < 0)
})

test('unpowered normal forces cannot inject energy and substeps agree', () => {
  const cfg = airframe(),
    wind = new Vector3()
  const start = () => newBody(cfg, new Vector3(0, 1200, 0), new Quaternion(), 120)
  const a = start(),
    b = start()
  a.motor = b.motor = 0
  const energy = (b) => 0.5 * b.velocity.lengthSq() + 9.80665 * b.pos.y
  for (let i = 0; i < 120; i++) {
    const cmd = { load: i < 90 ? 6 : -2, power: 0, bank: 0.6, brake: i > 90 }
    const before = energy(a)
    advance(cfg, a, cmd, wind, 1 / 30)
    for (let j = 0; j < 4; j++) advance(cfg, b, cmd, wind, 1 / 120)
    assert.ok(energy(a) < before)
    assert.ok(a.pos.distanceTo(b.pos) < 1e-9)
  }
  assert.ok(Math.abs(a.q.length() - 1) < 1e-9)
})

test('separation persists through unloading and independent bodies do not share history', () => {
  const cfg = airframe(),
    wind = new Vector3()
  const b = newBody(cfg, new Vector3(0, 100, 0), new Quaternion(), 40)
  const clean = newBody(cfg, b.pos, b.q, 40)
  for (let i = 0; i < 25; i++) {
    b.q.identity()
    b.velocity.set(0, -21, -37)
    advance(cfg, b, {}, wind, 1 / 120)
  }
  const peak = b.stall
  assert.ok(peak > 0.85)
  b.q.identity()
  b.velocity.set(0, 0, -40)
  advance(cfg, b, {}, wind, 1 / 120)
  advance(cfg, clean, {}, wind, 1 / 120)
  assert.ok(b.stall < peak && b.stall > 0.8 && clean.stall === 0)
  for (let i = 0; i < 240; i++) advance(cfg, b, { load: 0, power: 1 }, wind, 1 / 120)
  assert.ok(b.stall < 0.01)
})

test('a baked surface mixer preserves other channels and survives GLB playback', async () => {
  const source = blank()
  source.nodes = [
    { id: 'Jet', kind: 'group' },
    { id: 'Port', parent: 'Jet', kind: 'group', r: [0.5, 0, 0] },
    { id: 'Starboard', parent: 'Jet', kind: 'group' },
    { id: 'Fin', parent: 'Starboard', kind: 'mesh', mat: 'Porcelain', geo: { type: 'box' } },
    { id: 'Outside', kind: 'group' },
  ]
  source.clips = [
    { name: 'Roll', fps: 30, end: 60, keys: { Port: [{ f: 6, s: [1, 1.4, 1], p: [1, 2, 3] }] } },
  ]
  const op = {
    op: 'flight',
    id: 'Jet',
    controls: [
      { roll: 1, load: 1.3, rudder: 0.8 },
      { at: 1, bank: 0, gear: true },
    ],
    links: [
      { id: 'Port', elevator: -1, aileron: -1, limit: 12 },
      { id: 'Starboard', aileron: 1, elevator: -1 },
      { id: 'Fin', axis: 'y', rudder: 0.65, gear: 7 },
    ],
  }
  const edited = applyOps(source, [op])
  const { keys } = edited.clips[0]
  assert.deepEqual(keys.Port[6].s, [1, 1.4, 1])
  assert.deepEqual(keys.Port[6].p, [1, 2, 3])
  assert.ok(keys.Port[6].r[0] < -8 && keys.Starboard[6].r[0] > 8)
  assert.ok(keys.Port.every((k) => Math.abs(k.r[0] - 0.5) <= 12))
  assert.ok(keys.Fin.at(-1).r[1] > 3)
  assert.throws(() => applyOps(edited, [op]), /overlaps/)
  for (const link of [
    { id: 'Outside', flaps: 1 },
    { id: 'Port', axis: 'u', gear: 1 },
    { id: 'Fin', rudder: 12 },
    { id: 'Fin' },
  ])
    assert.throws(() => applyOps(source, [{ ...op, links: [link] }]))
  const model = build(edited)
  try {
    const glb = await exportAsset(model, 'glb')
    const { scene, animations } = await new GLTFLoader().parseAsync(glb.buffer, '')
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).play()
    mixer.setTime(6 / 30)
    for (const id of ['Jet', 'Port', 'Starboard', 'Fin']) {
      const node = scene.getObjectByName(id)
      const expected = new Quaternion().setFromEuler(
        new Euler(...keys[id][6].r.map((x) => (x * Math.PI) / 180)),
      )
      assert.ok(node.quaternion.clone().normalize().angleTo(expected) < 1e-5, id)
    }
    assert.ok(scene.getObjectByName('Jet').position.z < -10)
  } finally {
    dispose(model)
  }
})

test('the flight guide adds a linked clip to the Vesper example without replacing its clips', () => {
  const doc = JSON.parse(readFileSync('examples/vesper.json', 'utf8'))
  const code = readFileSync('Guide.md', 'utf8')
    .split('### Wings and moving surfaces')[1]
    .split('\x60\x60\x60json')[1]
    .split('\x60\x60\x60')[0]
  const out = applyOps(doc, JSON.parse(code))
  assert.deepEqual(out.clips.slice(0, -1), doc.clips)
  const clip = out.clips.at(-1)
  assert.equal(clip.name, 'CoastalTurn')
  for (const name of ['Vesper', 'ElevonL', 'ElevonR']) assert.equal(clip.keys[name].length, 121)
  const panels = out.nodes.filter((n) => n.flex && n.parent === 'Vesper')
  assert.ok(panels.length > 0)
  for (const { id } of panels) {
    assert.equal(clip.keys[id].length, 121)
    assert.ok(clip.keys[id].every((key) => key.w.length === 8 && key.w.every(Number.isFinite)))
  }
  assert.ok(clip.keys.Vesper.at(-1).p[0] > 20)
  assert.ok(clip.keys.ElevonL[5].r[0] * clip.keys.ElevonR[5].r[0] < 0)
})

test('a loaded wing bends asymmetrically, feeds local forces and settles after roll release', () => {
  const run = (wingCompliance) =>
    flightReport({
      profile: { wingCompliance },
      seconds: 1,
      speed: 95,
      controls: [
        { load: 5, power: 1, roll: 0.6 },
        { at: 0.3, load: 5, power: 1, roll: 0 },
      ],
    })
  const rigid = run(0),
    flex = run(0.062)
  assert.equal(rigid.peakFlexM, 0)
  assert.ok(flex.peakFlexM > 0.3 && flex.peakFlexM < 0.6)
  const [left, right] = flex.trace[3].slice(16, 18)
  assert.ok(left > 0.15 && right < 0)
  assert.ok(Math.abs(flex.trace.at(-1)[17] - flex.trace.at(-1)[16]) < 0.04)
  assert.notEqual(flex.peakLiftSplitN, rigid.peakLiftSplitN)
  assert.throws(() => flightReport({ profile: { bendHz: 0 } }))
})

test('flight bakes flex into direct children in parent units alongside hinge tracks', () => {
  const doc = blank()
  const panel = {
    kind: 'mesh',
    mat: 'Porcelain',
    geo: { type: 'box' },
    flex: { axis: 'x', bend: 'y', root: 0.1, tip: 0.5 },
  }
  doc.nodes = [
    { kind: 'group', id: 'Jet' },
    { ...panel, id: 'Wing', parent: 'Jet' },
    { ...panel, id: 'Nested', parent: 'Wing' },
  ]
  doc.clips = [{ name: 'Turn', fps: 30, end: 30, keys: { Wing: [{ f: 2, p: [0, 1, 0] }] } }]
  const op = {
    op: 'flight',
    id: 'Jet',
    unitsPerMeter: 0.1,
    controls: [{ roll: 0.6, load: 5 }],
    links: [{ id: 'Wing', axis: 'z', flexLeft: -10 }],
  }
  const out = applyOps(doc, [op])
  const { Wing, Nested } = out.clips[0].keys
  assert.equal(Nested, undefined)
  assert.deepEqual(Wing[2].p, [0, 1, 0])
  assert.ok(Wing[3].w[0] > 0.01 && Wing[3].w[1] < 0)
  assert.ok(Math.abs(Wing[3].r[2] + 100 * Wing[3].w[0]) < 0.0001)
  doc.clips[0].keys.Wing[0].w = [0.1, 0]
  assert.throws(() => applyOps(doc, [op]), /overlaps existing flex/)
  assert.deepEqual(applyOps(doc, [{ ...op, flex: false }]).clips[0].keys.Wing[2].w, [0.1, 0])
  assert.deepEqual(applyOps(doc, [{ ...op, overwrite: true }]).clips[0].keys.Wing, Wing)
})

test('modal telemetry, scaled baking, optional torsion and a mixed-format assembly agree', () => {
  const d = blank()
  const panel = { kind: 'mesh', mat: 'Porcelain', geo: { type: 'box' }, parent: 'Jet' }
  const flex = { axis: 'x', bend: 'y', root: 0, tip: 1 }
  d.nodes = [
    { kind: 'group', id: 'Jet' },
    { ...panel, id: 'Base', flex },
    {
      ...panel,
      id: 'Plate',
      flex: {
        ...flex,
        elastic: [
          [0, 0],
          [0, 0.4],
        ],
      },
    },
  ]
  d.clips = [{ name: 'Pitch', fps: 20, end: 20, keys: {} }]
  const op = {
    op: 'flight',
    id: 'Jet',
    unitsPerMeter: 0.1,
    speed: 95,
    seconds: 1,
    controls: [
      { roll: 0.6, load: 5, power: 1 },
      { at: 0.3, roll: 0, load: 5, power: 1 },
    ],
    links: [{ id: 'Plate', axis: 'z', twistLeft: 1, bowLeft: 10 }],
  }
  const r = flightReport(op)
  const { Plate, Base } = applyOps(d, [op]).clips[0].keys
  assert.equal(Plate[3].w.length, 6)
  assert.deepEqual(Plate[3].w.slice(0, 2), Base[3].w)
  const field = (name) => r.trace[3][r.columns.indexOf(name)]
  assert.ok(Math.abs(Plate[3].w[2] - field('leftBowM') * 0.1) < 0.00001)
  assert.ok(Math.abs((Plate[3].w[5] * 180) / Math.PI - field('rightTwistDegrees')) < 0.0001)
  assert.ok(Math.abs(Plate[3].r[2] - field('leftTwistDegrees') - 10 * field('leftBowM')) < 0.001)
  assert.ok(r.peakTwistDegrees > 1.5 && r.peakBowM > 0.03)
  const locked = flightReport({ ...op, profile: { bowRatio: 0, twistDegrees: 0 } })
  assert.equal(locked.peakTwistDegrees, 0)
  assert.equal(locked.peakBowM, 0)
  assert.notEqual(locked.peakLiftSplitN, r.peakLiftSplitN)
})

test('air data follows pressure altitude, temperature, dynamic pressure and Mach', () => {
  const sea = atmosphere(0),
    upper = atmosphere(8000),
    hot = atmosphere(8000, 20)
  assert.equal(sea.pressure, 101325)
  assert.ok(Math.abs(sea.rho - 1.225) < 0.0001 && Math.abs(sea.soundSpeed - 340.3) < 0.1)
  assert.ok(Math.abs(upper.pressure - 35600) < 40 && Math.abs(upper.rho - 0.525) < 0.002)
  assert.equal(hot.pressure, upper.pressure)
  assert.ok(hot.rho < upper.rho && hot.soundSpeed > upper.soundSpeed)
  assert.ok(Math.abs(atmosphere(10999.9).rho - atmosphere(11000.1).rho) < 0.00002)
  const run = (criticalMach) =>
    flightReport({
      altitude: 8000,
      speed: 180,
      seconds: 1,
      controls: [{ manual: true }],
      profile: { criticalMach },
    })
  const fast = run(0.9),
    limited = run(0.45)
  assert.ok(fast.minSpeed > limited.minSpeed + 1)
  assert.ok(Math.abs(fast.peakMach - 180 / upper.soundSpeed) < 0.001)
  const head = fast.trace[0],
    pressure = head[fast.columns.indexOf('dynamicPressurePa')]
  assert.ok(Math.abs(pressure - 0.5 * upper.rho * 180 ** 2) < 0.001)
  assert.ok(
    Math.abs(head[fast.columns.indexOf('indicatedSpeed')] - Math.sqrt((2 * pressure) / 1.225)) < 0.001,
  )
})

test('manual trim, signed sideslip, stall break and reattachment are physical responses', () => {
  const run = (seconds, controls) => flightReport({ speed: 83, seconds, controls })
  const neutral = run(12, [{ manual: true }])
  assert.ok(Math.abs(neutral.heightChange) < 1 && Math.abs(neutral.peakG - 1) < 0.05)
  const right = run(1.2, [{ manual: true, rudder: 0.6 }]),
    left = run(1.2, [{ manual: true, rudder: -0.6 }])
  const field = (r, key) => r.trace.at(-1)[r.columns.indexOf(key)]
  assert.ok(field(right, 'sideslipDegrees') < -4)
  assert.equal(field(right, 'sideslipDegrees'), -field(left, 'sideslipDegrees'))
  const roll = run(0.25, [{ manual: true, roll: 0.6 }])
  assert.ok(field(roll, 'sideslipDegrees') > 0.05)
  const stall = run(4, [
    { manual: true, pitch: 1 },
    { at: 1.5, manual: true },
  ])
  assert.ok(stall.stallSeconds > 0.6 && stall.minSpeed < 65 && field(stall, 'leftSeparation') < 0.03)
  assert.throws(() => run(1, [{ manual: true, load: 3 }]), /Manual/)
  assert.throws(() => run(1, [{ pitch: 0.5 }]), /manual/)
  assert.throws(() => run(1, [{ manual: true, trim: 2 }]))
})

test('eight signed bake channels preserve residual panel set independently of elastic motion', () => {
  const doc = blank()
  const flex = {
    axis: 'x',
    bend: 'y',
    root: 0,
    tip: 1,
    elastic: [
      [0, 0],
      [0, 0.25],
    ],
    yield: { station: 0.5, radius: 0.1 },
  }
  doc.nodes = [
    { kind: 'group', id: 'Jet' },
    { kind: 'mesh', geo: { type: 'box' }, mat: 'Porcelain', parent: 'Jet', id: 'Wing', flex },
  ]
  doc.clips = [{ name: 'Manual', end: 60, fps: 20, keys: {} }]
  const op = {
    op: 'flight',
    id: 'Jet',
    unitsPerMeter: 0.1,
    seconds: 3,
    speed: 90,
    controls: [{ manual: true, roll: 0.2, pitch: 0.9, power: 1 }],
  }
  const r = flightReport(op),
    keys = applyOps(doc, [op]).clips[0].keys.Wing
  const [l, rgt] = keys.at(-1).w.slice(6)
  assert.ok(l > 0 && rgt > 0 && l !== rgt)
  assert.ok(Math.abs(l - 0.1 * r.trace.at(-1)[r.columns.indexOf('leftSetM')]) < 0.00001)
  assert.ok(keys.every((k, i) => k.w.length === 8 && (!i || k.w[6] >= keys[i - 1].w[6])))
  assert.ok(r.damage[0] > 0)
})
