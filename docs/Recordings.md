# Music and recording credits

OpenWeld Sound was used to write and render the [seven tracks in the listening room](https://nyfeblade.github.io/openweld/#music) and the following film scores. The music combines synthesized instruments and edited recordings. Keep the piano credit with redistributed recordings that use it.

| Film | Score |
| --- | --- |
| [Vanta 35](https://nyfeblade.github.io/openweld/media/vanta.mp4) | Silver Halide |
| [Stillwater](https://nyfeblade.github.io/openweld/media/stillwater.mp4) | A Light on the Far Bank |
| [Aurelia](https://nyfeblade.github.io/openweld/media/aurelia.mp4) | Lucent |
| [Meridian 36](https://nyfeblade.github.io/openweld/media/meridian.mp4) | Escapement |
| [Pelagic](https://nyfeblade.github.io/openweld/media/pelagic.mp4) | Blind Sound |
| [OpenWeld showreel](https://nyfeblade.github.io/openweld/media/reel.mp4) | Match Cut |

Pelagic uses an adapted great white shark rig by the Voidweld contributors. See the [MIT license](../site/films/Pelagic-LICENSE).

## Recorded instruments

The six film arrangements use individual notes and percussion hits from two CC0 collections by Versilian Studios. The strings, harp, flute and French horn come from [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e). The vibraphone, claps, shakers, tambourine, suspended cymbal and bass drum come from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e). The recordings were trimmed and tuned before arranging and rendering in OpenWeld Sound.

- **Grand** uses [Salamander Grand Piano v3](https://github.com/sfzinstruments/SalamanderGrandPiano/tree/3382bf9496bba2486f5ab0de55a264d1dfc38404) by Alexander Holm, used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Kinwie's SFZ mapping provides tuning corrections. OpenWeld selects individual stereo strikes, key releases and pedal noises, trims, filters, gain matches, resamples and encodes them as IMA ADPCM. Playback transposes them, adjusts the release envelope and mixes them with other instruments.
- **Upright** uses [Sneakybass](https://github.com/sfzinstruments/karoryfer.sneakybass) by Drogomir Smolken for Karoryfer, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). OpenWeld trims, tunes, levels, resamples and encodes individual articulations.
- **Studio kit** uses [Virtuosity Drums](https://versilian-studios.com/virtuosity-drums/) by Versilian Studios, played by Austin McMahon, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). OpenWeld selects hits, balances microphones, trims and encodes the takes.
- **Tenor** uses the [tenor saxophone recordings](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Aerophones/Reed%20Aerophones/Tenor%20Saxophone) in the [Versilian Community Sample Library](https://versilian-studios.com/vcsl/) by Versilian Studios LLC, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). OpenWeld aligns the microphone pair, converts it to mono, adjusts levels and prepares loops and releases for 105 takes.

## Render Night Ferry

From a source checkout run `node scripts/night-ferry.mjs Sound Ferry-Stems Ferry-dry.wav`. The Sound directory receives the editable project, MIDI, mix report and stereo WAV. The seven 32-bit float stems include each source’s spill and share master dynamics. Sum them at unity from the same starting sample. The script checks that they reconstruct the mix before 24-bit conversion.

The optional dry WAV uses the same score and turns off added performance texture, channel tape, room sends, piano string resonance and mic spill. Preserve the project to reproduce these controls. MIDI captures the timing and pitches but omits the studio effects.

## Regenerate the comparison player

Run the following from the source directory with Node and FFmpeg available. The first command renders the full master, stems and a second take with the same performance and the shared room, channel tape and texture turned down to zero. The second command compares integrated loudness with the EBU R128 meter, lowers the louder take to the quieter level and embeds synchronized 320 kbps listening copies into a local HTML file.

```sh
node scripts/last-booth.mjs Sound Stems dry.wav
node scripts/listening-room.mjs dry.wav Sound/Last-Booth.wav Sound/Last-Booth-Compare.html "The Last Booth"
```

Use the A and B keys during playback. Both sources start together and switching changes their gains. For other projects supply two aligned WAV files of the same duration. Update the instrument credits and descriptions in the HTML template for the new sources.
