import { performanceLayer } from './acting.js'
import { reflection } from './water.js'
import { shutterTimes } from './cinema.js'
import { cameraAt, defaultShot, defaultGrade, focusDistance } from './director.js'
import { direction, compile } from './studio/plan.js'
import { emitters } from './studio/particles.js'
import { drawGraphics } from './studio/design.js'
import * as T from 'three'
import { build, pose, sample, transform, dispose } from './engine.js'
import { smooth, makeAssembly, visibleBox } from './assembly.js'
import { lens, stageLight } from './filmLight.js'
import { titles, titleFonts } from './titles.js'

const vec = (...a) => new T.Vector3(...a),
  mix = (a, b, t) => a + (b - a) * t
const ramp = (a, b, t) => smooth((t - a) / (b - a))
export const formats = ['product', 'explainer', 'assembly', 'orbit', 'director']
export function filmOptions(o = {}) {
  const mode = o.mode ?? 'explainer',
    seconds = o.seconds ?? (mode === 'explainer' ? 34 : 16),
    fps = o.fps ?? 30,
    width = o.width ?? 1920,
    height = o.height ?? 1080
  if (o.sound != null && !['off', 'score', 'effects', 'studio'].includes(o.sound))
    throw Error('Choose off, score, effects or studio for sound')
  if (!formats.includes(mode)) throw Error('Unknown product film style')
  if (
    ![width, height].every((n) => Number.isInteger(n) && n >= 240 && n <= 3840 && n % 2 === 0) ||
    width * 9 !== height * 16
  )
    throw Error('Use even 16:9 dimensions up to 3840 × 2160')
  if (
    !Number.isFinite(seconds) ||
    seconds < 2 ||
    seconds > 180 ||
    !Number.isInteger(fps) ||
    fps < 12 ||
    fps > 60
  )
    throw Error('Choose 2–180 seconds and 12–60 fps')
  return { ...o, mode, seconds, fps, width, height, frames: Math.round(seconds * fps) }
}
const bounds = (o) => {
  const box = visibleBox(o)
  if (box.isEmpty()) throw Error('Choose parts containing geometry')
  const center = box.getCenter(vec()),
    span = box.getSize(vec()),
    size = Math.max(...span.toArray(), 0.00001)
  return { box, center, span, size }
}

export async function openFilm(doc, opts = {}) {
  const preset = doc.production
  if (preset)
    opts = {
      mode: preset.mode,
      seconds: preset.seconds,
      fps: preset.mode === 'director' && preset.grade?.cinema ? 24 : 30,
      ...(opts.mode && opts.mode !== preset.mode ? {} : { clip: preset.clip }),
      ...opts,
    }
  const options = filmOptions(opts),
    { width: w, height: h, mode } = options
  const s = { ...doc, clips: doc.clips.slice() }
  const loader = new T.TextureLoader(),
    pending = []
  const model = build(s, (url) => {
    let tex
    pending.push(
      new Promise((ok, no) => {
        tex = loader.load(url, ok, undefined, () => no(Error('Image failed to load')))
      }),
    )
    return tex
  })
  let r, fx, lights, particles, water
  function close() {
    water?.dispose()
    particles?.dispose()
    fx?.dispose()
    lights?.dispose()
    dispose(model)
    r?.dispose()
    r?.forceContextLoss()
  }
  try {
    await Promise.all([...pending, titleFonts()])
    const saved = options.clip
      ? s.clips.find((c) => c.name === options.clip)
      : s.clips.find((c) => c.assembly)
    if (options.clip && !saved) throw Error('Unknown film clip')
    let clip = saved
    const directed = mode === 'director'
    const grade = directed && preset?.grade ? { ...defaultGrade, ...preset.grade } : null
    if (directed) clip = options.clip ? saved : s.clips[0]
    else if (mode === 'orbit') {
      if (options.clip && saved?.assembly) throw Error('Use a regular animation clip for a turntable')
      clip = options.clip ? saved : (s.clips.find((c) => !c.assembly) ?? { end: 1, keys: {} })
    } else if (!clip?.assembly) {
      if (options.clip) throw Error('Select an exploded-view clip or leave the clip unset')
      try {
        clip = makeAssembly(model, { name: 'Film preview ' + s.clips.length, ...options.explode })
      } catch (e) {
        if (mode !== 'product' || e.code !== 'NEED_PARTS') throw e
        clip = s.clips[0]
      }
    }
    const parts = clip.assembly?.parts ?? []
    options.partCount = parts.length
    const anchors = parts.map((p) => {
      const o = model.objects[p.id]
      if (!o?.isObject3D) throw Error('Rebuild the exploded view after removing ' + p.id)
      return p.anchor ? vec(...p.anchor) : o.worldToLocal(bounds(o).center)
    })
    const watch =
      ['Seconds', 'Minute', 'Hour'].every((id) => model.objects[id]) &&
      doc.product?.profile === 'meridian' &&
      parts.map((x) => x.id).join(',') === 'Case,Calibre,Display,Handset,Bezel_unit'
    const natural =
      watch &&
      clip.assembly.distance === 1 &&
      parts.every((p, i) => p.offset.every((v, j) => v === doc.product.parts?.[i]?.offset?.[j]))
    const title = options.title ?? doc.product?.title ?? doc.name
    const byId = new Map(s.nodes.map((n) => [n.id, n]))
    const isAssembly = new Set(parts.map((p) => p.id))
    const empty = !s.nodes.some((n) => n.kind === 'mesh')
    const start = empty ? { center: vec(), span: vec(3, 3, 3), size: 3 } : bounds(model.root)
    pose(model, clip, clip.end * 0.5)
    const open = empty ? start : bounds(model.root)
    const spread = open.span
    const aspect = w / h
    const camera = new T.PerspectiveCamera(25, aspect, 0.02, 100)
    const scene = new T.Scene()
    scene.add(model.root)
    r = new T.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    })
    r.setSize(w, h, false)
    r.setClearColor(0x000000, 0)
    r.toneMapping = T.ACESFilmicToneMapping
    r.toneMappingExposure = 0.89
    lights = stageLight(r, scene, model, grade)
    if (grade?.density) scene.fog = new T.FogExp2(grade.mist, grade.density)
    if (directed) water = reflection(model, w, h, grade)
    fx = lens(r, w, h, grade)
    if (preset || options.sound === 'studio') {
      options.plan = compile(s, { mode, clip: clip.name, seconds: options.frames / options.fps })
      particles = emitters(scene, model, options.plan)
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { alpha: false })
    ctx.scale(w / 1920, h / 1080)
    const axis = spread.x > spread.z ? 0 : 1
    const slots = new Map()
    if (!natural && parts.length <= 8) {
      // Assign tracks once at the hold pose to avoid label swapping as the lens moves.
      const center = anchors.map((a, i) => {
        const pt = model.objects[parts[i].id].localToWorld(a.clone())
        return { i, x: pt.x * (axis ? 0.41 : 0.92) + pt.z * (axis ? 0.91 : 0.38), y: pt.y }
      })
      const across = spread.y < Math.max(spread.x, spread.z) * 0.5
      const rows = [[], []]
      if (across) center.sort((a, b) => a.x - b.x).forEach((p, i) => rows[i % 2].push(p))
      else
        center
          .sort((a, b) => a.y - b.y)
          .forEach((p, i) => rows[i < Math.ceil(center.length / 2) ? 0 : 1].push(p))
      rows.forEach((row, j) =>
        row
          .sort((a, b) => a.x - b.x)
          .forEach((p, i) => {
            slots.set(p.i, { x: row.length === 1 ? 960 : 300 + (1320 * i) / (row.length - 1), top: j === 1 })
          }),
      )
    }
    const voices = new Map()
    let performance = performanceLayer(options.plan, model, voices)
    let cameraKeys = preset?.shots
    let current
    function draw(t, live, pass) {
      t = T.MathUtils.clamp(t, 0, 1)

      let { shot, index, u, p } = direction(mode, t, parts.length)
      let alpha = 1
      let target = start.center.clone(),
        field = start.size * 1.38,
        yaw = 0,
        tilt = 0.22,
        roll = 0,
        x = 0.5,
        y = 0.5,
        blur = 0.018,
        exposure = 1
      if (current !== index) {
        for (const n of s.nodes) model.objects[n.id].visible = n.visible !== false
        if (index >= 0) {
          const o = model.objects[parts[index].id]
          const keep = new Set()
          o.traverse((child) => keep.add(child))
          model.root.traverse((child) => {
            if (child.isMesh && !keep.has(child)) child.visible = false
          })
        }
        current = index
      }
      pose(model, clip, p * clip.end)
      if (clip.assembly) {
        for (const id of Object.keys(clip.keys)) {
          if (!isAssembly.has(id)) transform(model.objects[id], sample(byId.get(id), clip, t * clip.end))
        }
        if (watch) {
          const degrees = Math.PI / 180
          model.objects.Seconds.rotation.z = degrees * (165 - 6 * options.seconds * t)
          model.objects.Minute.rotation.z = degrees * (-59 - 0.1 * options.seconds * t)
          model.objects.Hour.rotation.z = degrees * (55 - (options.seconds * t) / 120)
        }
        model.root.updateMatrixWorld(true)
      }
      performance?.(t * options.seconds)
      live?.pose?.(model)
      let focus = 1,
        lensKey
      if (directed) {
        const k =
          live?.camera ??
          cameraAt(cameraKeys, t * options.seconds, defaultShot(field, target.toArray()), (id) =>
            model.objects[id]?.getWorldPosition?.(vec()).toArray(),
          )
        lensKey = k
        target.fromArray(k.aim)
        field = k.field
        yaw = (k.yaw * Math.PI) / 180
        tilt = (k.tilt * Math.PI) / 180
        roll = (k.roll * Math.PI) / 180
        if (grade?.drift) {
          const a = t * options.seconds,
            strength = grade.drift
          yaw += strength * 0.02 * Math.sin(a * 1.52)
          tilt += strength * 0.016 * Math.sin(a * 1.79)
          roll += strength * 0.028 * Math.sin(a * 0.63)
        }
        camera.fov = k.fov
        focus = k.focus
        blur = k.blur
        exposure = k.exposure
      } else if (shot === 'part') {
        const part = bounds(model.objects[parts[index].id])
        target = part.center
        field = part.size * 1.39
        yaw = mix(-0.62, 0.18, u)
        tilt = 0.24 - u * 0.22
        x = 0.276
        y = 0.5
        roll = mix(-0.18, 0.025, u)
        blur = 0.024
        if (watch) {
          field = [5.08, 2.39, 2.41, 1.96, 2.72][index] * (1 - 0.057 * u)
          yaw = mix([0.78, -0.48, -0.41, -0.22, 0.86][index], [0.34, 0.05, 0.07, 0.15, 0.31][index], u)
          tilt = [0.28, 0.25, 0.07, 0.12, 0.22][index] - 0.16 * u
          if (index === 3) target.set(0, 0, model.objects.Handset.position.z + 0.26)
        }
      } else if (shot === 'assembly') {
        const amount = ramp(0.064, 0.33, p) * ramp(0.95, 0.693, p)
        const span = Math.max(spread.y, Math.hypot(spread.z, spread.x) / aspect)
        target.lerp(open.center, amount)
        field = mix(start.size * 1.35, span * (options.labels === false ? 1.34 : 1.62), amount)
        const side = axis === 1 ? -1.14 : -0.39
        yaw = mix(-0.31, side, amount) + 0.23 * (u - 0.5)
        tilt = 0.24
        roll = mix(-0.12, 0, amount)
        if (natural) {
          target.set(0, 0, mix(-0.03, 2.54, amount))
          field = mix(mode === 'product' ? 3.39 : 4.91, mode === 'product' ? 5.75 : 6.04, amount)
          yaw =
            mix(mode === 'product' ? -0.54 : -0.29, -1.064, amount) +
            (u - 0.5) * (mode === 'product' ? 0.43 : 0.21)
          tilt = mix(0.11, 0.294, amount) - u * 0.11
          roll = mix(-0.21, 0.035, amount)
          if (mode === 'explainer' && t > 0.82) {
            yaw += 0.18
            tilt -= 0.22
          }
        }
        blur = 0.009
      } else if (shot === 'dial') {
        yaw = mix(-0.58, -0.11, u)
        tilt = mix(0.56, 0.18, u)
        roll = -0.23 + 0.21 * u
        field = start.size * 0.59
        blur = 0.074
        if (watch) {
          target.set(-0.2 + 0.27 * u, 0.37 - 0.17 * u, 0.21)
          field = mix(1.16, 1.53, u)
        }
      } else if (shot === 'crown') {
        yaw = mix(1.36, 0.84, u)
        tilt = mix(-0.21, 0.29, u)
        roll = 0.38 - 0.19 * u
        blur = 0.072
        field = start.size * 0.82
        if (watch) {
          target.set(1.19 - 0.35 * u, 0.02, 0.062)
          field = mix(1.18, 1.92, u)
          blur = 0.044
        }
      } else if (shot === 'orbit') {
        yaw = u * Math.PI * 2 - 0.35
        tilt = 0.18
        field = start.size * 1.47
      } else {
        const intro = shot === 'intro'
        x = 0.703
        y = 0.51
        yaw = intro ? mix(0.67, 0.22, u) : mix(-0.38, -0.18, smooth(u))
        tilt = intro ? 0.2 - 0.14 * u : 0.12 - 0.063 * u
        roll = -0.18 - 0.07 * u
        field = start.size * (intro ? 1.36 - 0.085 * u : 1.23 + 0.057 * u)
        if (watch) {
          target.set(0, 0, -0.041)
          field = intro ? 5.47 - 0.33 * u : 5.18 + 0.13 * u
        }
      }
      if (options.labels === false && ['intro', 'outro', 'part'].includes(shot)) x = 0.5
      if (!directed) alpha = ramp(0, 0.031, t) * ramp(1, 0.978, t)
      const distance = field / (2 * Math.tan((camera.fov * Math.PI) / 360))
      camera.near = Math.max(0.000001, distance * 0.03)
      camera.far = distance + open.size * 3.2
      camera.position
        .set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt))
        .multiplyScalar(distance)
        .add(target)
      camera.lookAt(target)
      camera.rotateZ(roll)
      camera.setViewOffset(w, h, (0.5 - x) * w, (0.5 - y) * h, w, h)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld(true)
      lights.update(
        t,
        target,
        grade?.cinema ? Math.max(field * 2.4, distance * 1.6) : Math.max(field * 1.32, start.size * 0.85),
      )
      particles?.draw(t * options.seconds, camera)
      water?.update(t * options.seconds)
      const focal = lensKey
        ? focusDistance(lensKey, distance, (id) => {
            const o = model.objects[id]
            return o?.isObject3D ? -o.getWorldPosition(vec()).applyMatrix4(camera.matrixWorldInverse).z : null
          })
        : distance * focus
      fx.render(scene, camera, focal, blur, t, exposure)
      ctx.save()
      if (pass) ctx.globalAlpha = 1 / (pass.index + 1)
      ctx.drawImage(r.domElement, 0, 0, 1920, 1080)
      ctx.globalAlpha = 1
      if (pass && !pass.last) {
        ctx.restore()
        return canvas
      }
      const points = anchors.map((a, i) => {
        const p = model.objects[parts[i].id].localToWorld(a.clone()).project(camera)
        return { x: (p.x + 1) * 960, y: (1 - p.y) * 540 }
      })
      if (!directed && options.labels !== false)
        titles(ctx, { title, parts, points, slots, shot, index, u, p, t, mode, watch })
      if (options.plan && !live) drawGraphics(ctx, options.plan, pass?.time ?? t * options.seconds)
      ctx.fillStyle = 'rgba(1,5,7,' + (1 - alpha) + ')'
      ctx.fillRect(0, 0, 1920, 1080)
      ctx.restore()
      return canvas
    }
    return {
      draw,
      frame(t) {
        if (!directed || !grade?.shutter || grade.samples === 1) return draw(t)
        const seconds = options.seconds,
          time = t * seconds
        const sample = shutterTimes(cameraKeys, time, seconds, options.fps, grade.shutter, grade.samples ?? 3)
        sample.forEach((v, index) =>
          draw(v / seconds, null, { index, last: index === sample.length - 1, time }),
        )
        return canvas
      },
      close,
      canvas,
      options,
      scene,
      camera,
      model,
      setPerformance(plan, audioChanged = true) {
        if (audioChanged) voices.clear()
        performance = performanceLayer(plan, model, voices)
      },
      setShots(keys) {
        cameraKeys = keys
      },
    }
  } catch (e) {
    close()
    throw e
  }
}
