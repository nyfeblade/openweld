import * as T from 'three'
import { random } from './synth.js'
// Stateless ballistic trajectories make reverse playback and arbitrary frame seeks repeatable.
export function emitters(scene, model, plan) {
  const items = plan.effects
    .filter((e) => !e.mute)
    .map((e, m) => {
      const type = e.kind,
        hot = type === 'flame' || type === 'sparks',
        cloud = type === 'smoke' || type === 'flame'
      const n = Math.round(e.count ?? 110),
        rand = random((plan.seed || 1) + m * 4731),
        data = []
      const geo = cloud
        ? new T.PlaneGeometry()
        : type === 'shards'
          ? new T.IcosahedronGeometry(1, 0)
          : new T.SphereGeometry(1, 6, 4)
      let map
      if (cloud) {
        const a = new Uint8Array(64 * 64 * 4)
        for (let i = 0; i < 4096; i++) {
          const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32
          a.set([255, 255, 255, 255 * Math.max(0, 1 - r * r) ** 3], 4 * i)
        }
        map = new T.DataTexture(a, 64, 64)
        map.needsUpdate = true
      }
      const color =
        e.color ??
        {
          sparks: '#ffb650',
          flame: '#fe7314',
          smoke: '#adb7c4',
          splash: '#75dbff',
          shards: '#dbc5a0',
          dust: '#f7d49a',
        }[type]
      const mat =
        cloud || hot || type === 'dust'
          ? new T.MeshBasicMaterial({
              color,
              transparent: true,
              depthWrite: false,
              opacity: (e.opacity ?? 1) * (cloud ? 0.105 : 0.88),
              blending: hot ? T.AdditiveBlending : T.NormalBlending,
              map: map ?? null,
            })
          : new T.MeshStandardMaterial({
              color,
              roughness: 0.19,
              metalness: type === 'shards' ? 0.79 : 0.26,
              transparent: true,
              opacity: e.opacity ?? 0.9,
            })
      const particles = new T.InstancedMesh(geo, mat, n)
      particles.frustumCulled = false
      particles.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(particles)
      for (let i = 0; i < n; i++) {
        const angle = (rand() + 0.5) * Math.PI * 2,
          f = rand() + 0.72
        data.push({
          a: angle,
          x: Math.cos(angle) * f,
          z: Math.sin(angle) * f,
          y: rand() + 0.76,
          v: 0.88 + 0.71 * rand(),
          d: rand() + 0.5,
        })
      }
      const obj = new T.Object3D(),
        root = new T.Vector3(),
        pt = new T.Vector3(...(e.position ?? [0, 0, 0]))
      const axis = new T.Vector3(0, 1, 0),
        dir = new T.Vector3()
      function draw(sec, camera) {
        const t = sec - e.time
        particles.visible = t >= 0 && t < e.duration
        if (!particles.visible) return
        root.copy(pt)
        if (e.node) model.objects[e.node].localToWorld(root)
        const vel = e.speed ?? 1.9,
          g = e.gravity ?? (cloud ? -0.27 : 4.2),
          spread = e.spread ?? 1
        const size = e.size ?? (cloud ? 0.56 : type === 'shards' ? 0.061 : type === 'splash' ? 0.032 : 0.009)
        let j = 0
        for (const k of data) {
          const f = t / e.duration
          let age = t - 0.087 * k.d
          if (cloud) age = (t + k.d * 1.32) % 1.32
          if (type === 'dust') age = t
          if (age < 0) continue
          const u = cloud ? age / 1.32 : f
          let x = vel * k.x * spread,
            z = vel * k.z * spread,
            y = vel * k.y
          if (cloud) {
            x *= 0.26
            z *= 0.26
            y *= 0.84
          }
          if (type === 'dust') {
            obj.position.set(
              2.64 * spread * k.x + 0.11 * Math.sin(t + k.a),
              spread * (k.y - 1) * 3 + 0.14 * t * vel,
              spread * k.z * 2,
            )
          } else obj.position.set(x * age, y * age - 0.5 * g * age * age, z * age)
          obj.position.add(root)
          const scale = size * k.v * Math.min(1, (1 - f) * 6, f * 18)
          if (cloud) {
            obj.quaternion.copy(camera.quaternion)
            obj.scale.setScalar(scale * Math.sin(u * Math.PI) * (type === 'smoke' ? 1.7 : 0.89))
          } else if (type === 'shards') {
            obj.rotation.set(k.a * age, k.v * age * 7, k.a)
            obj.scale.set(scale * 0.42, scale * 1.7, scale)
          } else {
            obj.quaternion.setFromUnitVectors(axis, dir.set(x, y - g * age, z).normalize())
            obj.scale.set(scale, scale * (type === 'sparks' ? 5.9 : type === 'splash' ? 1.62 : 1), scale)
          }
          obj.updateMatrix()
          particles.setMatrixAt(j++, obj.matrix)
        }
        particles.count = j
        particles.instanceMatrix.needsUpdate = true
      }
      return {
        draw,
        dispose() {
          particles.removeFromParent()
          particles.dispose()
          geo.dispose()
          mat.dispose()
          map?.dispose()
        },
      }
    })
  return {
    draw(t, camera) {
      for (const item of items) item.draw(t, camera)
    },
    dispose() {
      items.forEach((item) => item.dispose())
    },
  }
}
