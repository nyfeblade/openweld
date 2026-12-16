# OpenWeld acoustic kit

The `studioKit` instrument plays 112 individual stick and pedal performances. [Austin McMahon recorded the house kit at Virtuosity Musical Instruments in Boston](https://versilian-studios.com/virtuosity-drums/) for **Virtuosity Drums** by Versilian Studios and Karoryfer Samples. The [upstream recordings and license](https://github.com/sfzinstruments/virtuosity_drums/blob/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc/LICENSE) carry the [CC0 1.0 Universal dedication](https://creativecommons.org/publicdomain/zero/1.0/). The performance patterns, microphone mix and mapping are specific to OpenWeld.

## Playing the kit

Each row shows a note number, the number of velocity layers, and the number of distinct recorded takes at each layer. The map follows General MIDI where practical. In particular, 23 adds an intermediate hi-hat position and 39 selects an acoustic snare buzz. The player chooses the closest recorded velocity, varies touch through gain and cycles takes. A fresh note in the hat group (23, 42, 44, 46) damps the previous hat. Other cymbals ring independently.

| Note | Sound | Layers | Takes per layer |
| ---: | :--- | ---: | ---: |
| 23 | Half-open hi-hat | 3 | 2 |
| 36 | Kick with snares on | 4 | 3 |
| 37 | Snare cross-stick | 3 | 3 |
| 38 | Snare center | 5 | 3 |
| 39 | Snare buzz | 2 | 2 |
| 40 | Snare off-center | 3 | 3 |
| 42 | Closed hi-hat | 4 | 4 |
| 43 | Low tom | 2 | 2 |
| 44 | Hi-hat pedal | 3 | 3 |
| 46 | Open hi-hat | 2 | 2 |
| 48 | High tom | 2 | 2 |
| 49 | Crash | 2 | 2 |
| 51 | Ride bow | 3 | 4 |
| 53 | Ride bell | 2 | 2 |

`drummer(bars, options)` in [drummer.js](../src/studio/drummer.js) writes editable `{at, key, velocity}` events. Time is measured in quarter notes across consecutive 4/4 bars. Multiply by `60 / bpm` for seconds at a fixed tempo. A tempo map can instead position the entire trio together.

```js
import { drummer } from './src/studio/drummer.js'

const phrase = (section, count, energy) =>
  Array.from({ length: count }, (_, index) => ({ section, count, index, energy }))

const notes = drummer([
  ...phrase('intro', 2, 0.17),
  ...phrase('verse', 8, 0.45),
  ...phrase('lift', 4, 0.62),
  ...phrase('hook', 8, 0.78),
  ...phrase('end', 1, 0.52),
], { seed: 42, swing: 0.23, humanize: 1 })
```

- Energy is set per bar. Zero writes a rest. Quiet introductions use kick and pedal. The verse adds cross-stick and closed hats. The lift opens the hats and the hook moves to ride and snare. A break leaves space, a solo gets syncopated responses, the outro thins, and the end resolves on a single chord. Phrase boundaries govern pickups and tom fills.
- Swing delays alternate sixteenths by a fraction of one sixteenth. Humanize controls the shared pulse, beat drift, independent hand timing and touch variation. Set both to zero for grid timing. Changing energy or orchestration earlier in the chart leaves later bars' random streams intact.
- To replace a take, change the `zones` table in [prepare-kit.py](../scripts/prepare-kit.py). The table gives every source articulation, velocity center, file suffix, trim and maximum duration. The snares and toms group adjacent dynamic performances into alternate takes. The kick and cymbals use the source's numbered alternates.

## Rebuilding the bank

The shipped [kit module](../src/studio/band/kit/index.js) plays offline. Rebuilding only requires Git, Python and FFmpeg during preparation. Allow about 3 GB for the source checkout. From the repository root, use a clean directory outside the project for the original samples.

```sh
work=$(mktemp -d)
git init -q "$work/source"
git -C "$work/source" fetch --depth=1 https://github.com/sfzinstruments/virtuosity_drums.git 9f04cf9a734527edfbb0a4eee1f674e45bbf71bc
git -C "$work/source" checkout --detach FETCH_HEAD
python3.13 -m venv "$work/venv"
"$work/venv/bin/python" -m pip install numpy==2.5.5 scipy==1.18.1 soundfile==0.14.0
"$work/venv/bin/python" scripts/prepare-kit.py "$work/source"
node --test test/drummer.test.mjs
```

The preparation script checks the revision and source status. It mixes overheads, stereo ribbon and room microphones at their recorded time offsets. The kick and snare also use their own close microphones. Kick is centered in mono. The other instruments retain the stereo image. High-pass filtering reduces rumble, short pre-roll preserves the attack, and tapered tails bound the footprint. The mix is resampled from 48 to 44.1 kHz and the highest cymbal frequencies are rolled off before compression. Each take starts with a peak of 0.90. The encoder checks the decoded attack and allows a compensating gain trim for headroom. Output uses 512-byte IMA ADPCM WAV blocks.

The reference build used Python 3.13.15, libsndfile 1.2.2 and FFmpeg 9.0.1 on Apple silicon. The reference SHA-256 digest for the generated module is `5ab27ee9bb3e563f746573afe4e7fcd412ff5fbdef84475a2c8a99c1659dd86e`. The script prints its digest and accepts `--output` for comparison builds. Different DSP or encoder versions may change the bytes.
