# OpenWeld tenor saxophone

The `solo` instrument plays a single concert-pitch tenor line. Open **Examples/Night-Ferry.html** and select the tenor ribbon channel to hear it with the quartet.

## Write a phrase

Use the Sound tool on a new project. The six values of a note are start beat, concert MIDI key, duration in beats, velocity, pan and optional expression. Centre pan is zero. At 94 BPM, a quarter note lasts about 638 ms.

```json
{
  "action": "compose",
  "bpm": 94,
  "parts": [{
    "id": "tenor",
    "name": "Tenor ribbon",
    "instrument": "solo",
    "mic": { "send": 0.23, "depth": 0.31, "position": 0.21 },
    "texture": 1.2,
    "notes": [
      [0.75, 57, 0.49, 0.54, 0],
      [1.25, 60, 0.48, 0.62, 0, { "art": "slur" }],
      [1.75, 62, 1.35, 0.71, 0, { "bend": -27, "glide": 0.09 }],
      [3.50, 65, 0.17, 0.60, 0, { "art": "tongue" }],
      [4.00, 64, 0.49, 0.77, 0, { "art": "accent" }],
      [4.50, 60, 1.55, 0.65, 0, { "art": "fall" }]
    ]
  }]
}
```

To write the next phrase, leave space to inhale. Aim for keys 46–74 for the register used in Night Ferry. Higher pitches can sound piercing. Each track represents one reed and one airflow, so a new note can interrupt a sustained one. Give each player in a horn section their own track.

| Expression | Effect |
| --- | --- |
| No art value | Join different pitches when the gap is under 35 ms. Play a recorded detached stroke for isolated notes under 145 ms. A moderate held note of 580 ms or more can use the player's original vibrato. |
| `tongue` | Force a fresh attack. With a short gap, separately articulate the following note too if the first stroke should stay detached. |
| `slur` | Connect the incoming note across a gap under 85 ms. Blend directly into the sounding reed, with a small pitch approach based on the previous note. |
| `accent` | Brighter, stronger onset that relaxes as the note settles. |
| `ghost` | Reduce brightness and breath pressure for a quieter passing note. |
| `fall` | Let the note drop by almost three semitones at its end. Allow about a third of a second or longer. |

Use `cents` to shift the pitch of a complete note and `bend` to specify its initial offset in cents. `glide` gives the approach time in seconds. Channel texture controls synthetic inhalation, damped key sounds and small changes in tuning and pressure. Setting texture to zero leaves the original recorded variations intact. The project preserves expression details that a MIDI export cannot reproduce.

## What was recorded

The 105 [tenor saxophone recordings](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Aerophones/Reed%20Aerophones/Tenor%20Saxophone) come from the [Versilian Community Sample Library](https://versilian-studios.com/vcsl/) by Versilian Studios LLC. The [library license](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/LICENSE) is [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- 46 sustained takes cover two dynamics at whole-tone intervals.
- 40 staccato takes capture tonguing and natural release.
- 19 sustained vibrato takes preserve variations in breath and pitch.

The source microphones are time-aligned and combined into one direct channel. OpenWeld applies a high-pass filter, trims silence, partially corrects for perceived loudness across keys and encodes the result as 48 kHz mono IMA ADPCM. The player looks for a matching phase in the original release. Long tones crossfade through an internal loop. Breath sounds in rests, transitions between notes and lip bends are modeled. Each key has a finite number of recorded colors and the bank contains no recorded interval transitions. Use the shared room for stereo placement.

## Rebuild from source

The prepared bank ships with OpenWeld. Playback works offline. To recreate the bank, install NumPy and SciPy for Python 3, make curl and FFmpeg available on the command line and run the following from the repository root.

```sh
python3 scripts/prepare-solo.py /tmp/openweld-tenor
node --test test/soloist.test.mjs
```

The first command downloads about 154 MB into the cache, checks each recording against the pinned Git tree and rebuilds `src/studio/band/solo/index.js`. A second run reuses those files. The packaged bank uses 8.78 MB of source, including base64 encoding.
