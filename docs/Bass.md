# OpenWeld upright bass

The `upright` instrument plays recordings of a 1958 Otto Rubner double bass. Drogomir Smolken played the instrument quietly, plucking strings tuned in fifths. The [Sneakybass library from Karoryfer Samples](https://shop.karoryfer.com/pages/free-sneakybass) provides separate recordings of the stopped string, ghost notes and finger movements.

Karoryfer [identifies its free sample libraries as CC0](https://shop.karoryfer.com/pages/free-samples). The [readme](https://github.com/sfzinstruments/karoryfer.sneakybass/blob/cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d/readme.txt) and [CC0 1.0 Universal dedication](https://github.com/sfzinstruments/karoryfer.sneakybass/blob/cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d/LICENSE) at the revision used here agree. The prepared recordings also use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). OpenWeld provides its own note mapping, performance and playback code.

## Playing the instrument

Each row lists sounding MIDI pitches, with middle C at 60. The [sample bank](../src/studio/band/bass/index.js) contains 177 distinct recordings. The player selects the closest recorded pitch for each articulation and cycles the takes. All recordings come from the same quiet playing dynamic. Velocity changes gain. For more contrast between a held note and a dead stroke, change the articulation too.

| `art` | Recorded pitches | Takes per pitch | Sound |
| --- | --- | ---: | --- |
| `pluck` | 24–44, every semitone | 3 | Lower register with up to 2.74 seconds of natural decay |
| `pluck` | 45–60, every semitone | 2 | Upper register with up to 1.71 seconds of decay |
| `mute` | 24–60 in steps of 3 | 2 | Hand damping the string |
| `ghost` | 25–57 in steps of 4 | 2 | Short, percussive ghost note |
| `noise` | 24–60 in steps of 4 | 2 | Finger contact during a position shift |
| `release` | 25–57 in steps of 4 | 2 | Sound of lifting the finger |

The player lets contact and release samples finish independently of the held notes. The track texture control scales these sounds. Holding a pluck longer than the recording lets the note die away naturally. The bank uses mono recordings to keep the bass centered. The track pan and room microphones set its position in the mix.

## Writing a line

The [bassist](../src/studio/bassist.js) accepts consecutive 4/4 bars. Each chord has an integer MIDI root and semitone intervals. The player chooses the octave by considering the complete sequence of roots. This helps keep a rising sequence of changes within reach. Sevenths, altered fifths and suspensions can enter the line directly from the supplied chord. Pickups approach the next root by semitone.

```js
import { bassist } from './src/studio/bassist.js'

const harmony = [
  [41, [0, 3, 7, 10, 14]],  // Fm9
  [34, [0, 3, 7, 10, 14]],  // Bbm9
  [39, [0, 4, 7, 10, 14]],  // Eb9
  [32, [0, 4, 7, 11, 14]],  // Abmaj9
]
const bars = harmony.map(([root, intervals], index) => ({
  section: 'verse', energy: 0.46, root, intervals, index, count: harmony.length,
}))
const events = bassist(bars, { seed: 42, swing: 0.23, humanize: 1 })
```

- Each event carries `at` and `duration` in quarter beats, a MIDI `key`, `velocity` between 0 and 1, and an `art`. The trio maps the beat positions onto its shared tempo curve. For a fixed tempo, multiply both time fields by `60 / bpm`.
- A slide starts `bend` cents away from the target pitch and settles over `glide` seconds. Event `cents` gives a small sustained pitch offset. Each sample also has an independent tuning correction in cents.
- `energy` runs from 0 to 1. Zero produces a rest. A sparse intro gives way to a two-beat verse. The lift and hook add pickups, octave changes and dead strokes. A break leaves space for the other players. The solo walks across chord tones, the outro thins, and consecutive end bars resolve with one ringing note.
- `index` is the zero-based position in a section, and `count` is its length in bars. The player looks ahead to the next phrase before filling a boundary. Changing the seed varies note choices, slide positions and timing. Swing delays alternate sixteenths by a fraction of a sixteenth. Set humanize and swing to zero for straight, grid-aligned plucks.

## Rebuilding the bank

Playback works offline with the included JavaScript module. Rebuilding requires Python, FFmpeg and the original source ZIP. Allow about 325 MB for the archive. Run these commands from the OpenWeld repository root.

```sh
work=$(mktemp -d)
rev=cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d
curl -fsSL --retry 3 "https://codeload.github.com/sfzinstruments/karoryfer.sneakybass/zip/$rev" -o "$work/sneakybass.zip"
python3 -m venv "$work/venv"
"$work/venv/bin/python" -m pip install numpy==2.5.5 scipy==1.18.1 soundfile==0.14.0
"$work/venv/bin/python" scripts/prepare-bass.py "$work/sneakybass.zip" --output "$work/index.js"
cmp "$work/index.js" src/studio/band/bass/index.js
node --test test/bassist.test.mjs
```

Omit `--output` to regenerate the tracked module. The [preparation script](../scripts/prepare-bass.py) checks the SHA-256 digest of the selected source WAVs in order. It folds the channels to mono, suppresses rumble, resamples to 32 kHz, preserves a few milliseconds of finger contact, fades tails and normalizes each peak to 0.90. The gain trim balances attack and sustain. For each pluck, fitting the first five harmonics estimates the tuning correction after the attack. This handles low strings whose strongest peak is the second harmonic. Each recording is encoded as an IMA ADPCM WAV with 512-byte blocks.

The reference build used Python 3.15.0, libsndfile 1.2.2 and FFmpeg 9.0.1 on Apple silicon. Two builds produced the same 5,738,153-byte module with SHA-256 `350d467a86ca49fc5d76e9c0687999010e4edb302cce8950e234f386ab4cacc3`. Different DSP or encoder versions may affect the bytes.
