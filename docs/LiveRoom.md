# Recording a stereo ensemble

Put the musicians in one room by setting `production.liveRoom` once and adding a `mic` object to each participating track. Give each musician a different position and distance. Use the track pan to place the direct sound. The room positions affect only the reflections. A track with a missing or zero `mic.send` stays out of the live room.

## An intimate trio

Try these settings at 88 BPM. Set the older track `send` to zero while auditioning so you hear just one room. Start with some headroom, then adjust the piano and bass in context with the drums.

```json
{
  "size": 1,
  "decay": 0.96,
  "damping": 0.48,
  "width": 1,
  "predelay": 5,
  "lowCut": 125,
  "balance": 0.58
}
```

Use the object above as `production.liveRoom`. The last three columns below belong in each track's `mic` object.

| Instrument | Suggested pan | send | position | depth |
| --- | ---: | ---: | ---: | ---: |
| Grand piano | −0.12 | 0.19 | −0.26 | 0.36 |
| Double bass | 0.02 | 0.105 | 0.06 | 0.47 |
| Light drums | 0.13 | 0.21 | 0.33 | 0.71 |

If the piano attack loses definition, raise predelay to 10–14 ms or lower its send. If kick and bass linger together, lift lowCut toward 165 Hz. If cymbals sound splashy, try damping near 0.65. Check the result in mono before widening the returns.

## Controls

| Property | Range | Default | Effect |
| --- | --- | ---: | --- |
| `mic.send` | 0–1 | Off in the project | Linear gain of the complete return. Dry audio stays at unity. |
| `mic.position` | −1 to 1 | 0 | Left to right on the stage. |
| `mic.depth` | 0–1 | 0.45 | Near to far from the stereo pair. Changes arrival times and relative wall levels. |
| `size` | 0.6–1.8 | 1 | Scale of an 8.6 × 10.6 × 3.72 m room. |
| `decay` | 0.25–3.5 s | 0.96 | Approximate time for midrange energy to fall by 60 dB. |
| `damping` | 0–1 | 0.48 | Higher settings soften reflections and shorten high-frequency decay. |
| `width` | 0–1.5 | 1 | Side gain for the return. Zero makes only the room mono. |
| `predelay` | 0–60 ms | 5 | Extra time before the first reflection and the diffuse field. |
| `lowCut` | 35–450 Hz | 125 | Second-order high-pass on the signal entering the room. |
| `balance` | 0–1 | 0.58 | Equal-power blend from early reflections to the diffuse tail. |

## Offline JavaScript

```js
import { liveRoom } from './src/studio/liveRoom.js'

const room = { size: 1, decay: 0.96, damping: 0.48, predelay: 5 }
const piano = { send: 0.19, position: -0.26, depth: 0.36 }
const bass = { send: 0.105, position: 0.06, depth: 0.47 }
const drums = { send: 0.21, position: 0.33, depth: 0.71 }

function print(stem, mic, rate = 48000) {
  const padding = Math.ceil(rate * (room.decay + 0.4))
  const result = new Float32Array(stem.length + 2 * padding)
  result.set(stem)
  return liveRoom(result, rate, { ...room, ...mic })
}

// Each input is interleaved stereo PCM at the same rate and length.
export function trio(grandPiano, doubleBass, drumKit) {
  return [print(grandPiano, piano), print(doubleBass, bass), print(drumKit, drums)]
}
```

`liveRoom(audio, rate, options)` adds directly into the supplied interleaved stereo `Float32Array` and returns that array. The standalone function defaults to send 0.18. Sample rates from 16,000 to 192,000 Hz are accepted. `liveRoomControls` exports each property's minimum, maximum, default and suggested UI step.

Pass a complete track in one call. The engine processes 2,048-frame blocks internally and resets all delay state on each call. Leave time at the end of the project for the instruments and room to ring out. Each return ends at the supplied buffer boundary. A seamless loop needs a separate wrap or crossfade.

## How the print works

Each stereo source excites 14 image paths per input channel, including floor, ceiling, opposing walls and selected double reflections. A 22 cm microphone pair receives each path with its own gain and fractional delay. Timing is relative to the direct sound, so the original onset stays in place. The wet signal passes through four all-pass diffusion stages per channel with a stereo rotation. Eight feedback delays exchange energy through an orthogonal Walsh transform. Each line has separate bass and treble losses. This is a synthetic room with fixed surfaces and stationary musicians.

The room uses deterministic linear processing. For fixed room controls, scaled reflections from multiple players can be added before or after diffusion, up to floating-point rounding. Each stem carries its own dry sound and its share of the room. Sum aligned stems once and leave headroom for downstream processing. Compression, saturation and limiting can change the relationship between an unmastered stem sum and the final master.

Run `node --test test/liveRoom.test.mjs` from the OpenWeld root to check stereo placement, onset timing, stem addition, level scaling, diffusion, octave-band decay and bass control.
