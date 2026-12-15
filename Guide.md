# OpenWeld

OpenWeld is a local 3D authoring studio with a versioned JSON scene format. An agent can read a scene, change it in one transaction, evaluate poses, inspect rendered images and export the result. The editor and the agent use the same geometry and motion code. No login, API key, cloud renderer or bundled language model is involved.

## Realism review

Try the examples **Midnight · Anglerfish** or **OpenWeld · Prism** from the project menu. Press `/` for command search. Drag a panel edge to resize it or double-click to reset. Choose **Realism review** for the selected project. **Plan** suggests modeling steps, **Review views** inspects the current scene, and **Run repairs** stores the brief and applies compatible changes in one undo step. A selected mesh supplies a default close-up when the saved brief has no focus.

### For agents

Use this workflow for a realistic brief. Respect stylized requests. Read the scene and preserve existing work first. Run `openweld_realism` even when the user gives only a subject. Use the following loop without asking for more detail after every step.

1. Call `plan` with a specific subject. Choose `animal`, `human`, `plant`, `product` or `general` if automatic classification misses. Identify the reference silhouette, scale, distinctive parts, contacts and motion requirements. State any inferred proportions.
2. Call `build` with the current revision and an operations array. Include the major sections, secondary forms, material assignments and UVs. Set `landmarks` to required node IDs. Use `proportions` to check aspect ratios and `contacts` for landmarks that must stay together in motion. Set `focus` to the most distinctive part. The anglerfish generator can build directly in an empty scene. For other subjects the agent supplies the design. Use `refine` with operations for existing work.
3. Study both the text report and image. Look at proportions and negative space before surface detail. Check intersections, silhouette faceting, material separation, texture scale, deformation and lighting. Compare against references from more than one angle. If the client cannot see images, save a PNG for a vision-capable reviewer and disclose the gap.
4. Address repair findings in order of visual importance. Use `refine` with the latest revision. Finish shape edits before binding a mesh. Inspect the result again with `review` and use additional views or frames via `openweld_preview` for anything obscured. Continue until remaining differences are resolved or report the specific limitation. Export the editable scene and requested assets. A technical pass is never a claim of photographic accuracy.

The following commands run from the application directory. A new file needs no revision. For existing scenes use the revision returned by `read` or the previous update, including its embedded quotes. MCP uses the same options as the JSON argument. The updater and project commands keep the working directory unchanged.

```sh
node agent.mjs realism midnight.json "Make an anglerfish"
node agent.mjs realism midnight.json '{"action":"review","detail":true}' views.png
node agent.mjs export midnight.json midnight.glb
node agent.mjs export midnight.json midnight.png '{"stage":"abyss","yaw":-0.63,"frame":25,"width":2560,"height":1664}'
node agent.mjs export midnight.json midnight.mp4 '{"stage":"abyss","seconds":8,"fps":30,"width":1920,"height":1080}'
```

Here is an example for a new flexible form. The first pass creates a tapered section and a local ridge. The second pass binds the refined surface to an animated chain. Replace the revision with the exact response value from the first pass. For MCP include a revision on both calls.

```json
{
  "action": "build",
  "subject": "A flexible antenna",
  "profile": "animal",
  "motion": false,
  "landmarks": ["Body"],
  "focus": "Body",
  "proportions": [{"id":"Body","axes":["y","x"],"min":2.3,"max":4.5}],
  "operations": [
    {"op":"material","id":"Hide","props":{"color":"#6a645e","roughness":0.49}},
    {"op":"add","node":{"id":"Body","kind":"mesh","mat":"Hide","geo":{"type":"anatomy","rings":[[-1,0.04,0.06],[0,0.33,0.25],[1,0.08,0.09]],"forms":[[0.48,0.23,0.16,0.12,0.08]],"rows":8,"segments":12}}}
  ]
}
```

```json
{
  "action": "refine",
  "revision": "REPLACE_WITH_REVISION",
  "motion": true,
  "operations": [{"op":"rigChain","id":"Bend","meshes":["Body"],"points":[[0,-1,0],[0,0,0],[0,1,0]],"axis":2,"degrees":8,"cycles":2}]
}
```

### Shapes and review options

- **anatomy** interpolates rings of height, X radius, Z radius and optional X and Z center. Each localized form is an array of height fraction, angular fraction in turns, height spread, angular spread and signed depth. Increasing height gives outward normals. Use positive radii.
- **sweep** accepts XYZ `points` and varying positive `radii`. It transports the cross section along the path. Both forms use `rows`, `segments` and `caps`. Use the **Mottled hide**, **Cuticle** and **Fin membrane** finishes for baked color, roughness and tangent-space normals.
- **rigChain** creates 2–64 bones from world-space points, binds unparented meshes without existing tracks or skin, and adds a phase-shifted loop. Rotation axis is 0, 1 or 2. Use `degrees`, `cycles` and `phase` for amplitude, loop count and phase lag in radians.
- **cleanFaces** filters zero-area triangles from direct mesh indices. Vertices and bindings stay in order. Check non-manifold edges and winding manually. Open boundaries can be intentional.
- **contacts** accepts entries like `{"a":{"id":"Tip","vertex":71},"b":{"id":"Socket"},"max":0.002}`. Omit a vertex index to use the node origin. The report measures maximum sampled world distance. Proportions use the world-aligned box at frame zero. Motion samples up to nine evenly spaced frames on the selected clip. A passing sample can miss an issue between frames.
- **pixels** sets an approximate subject size of 256–8192 pixels, default 1800. Curvature estimates control tessellation. The anglerfish also accepts an integer `seed` and `gape` and `lure` multipliers from 0.75 to 1.25. Its surface loop measures a sampled 97.5th percentile deviation against the analytic body at up to three densities. Generic section and sweep curves use local second differences.
- **passes** limits the automatic edit loop to 1–5 iterations, default 3. It can add UV projection, apply finishes inferred from names, improve primitive sampling, soften product edges and clean collapsed faces. It avoids resampling pinned or bound vertex layouts. Candidate edits are discarded if new repair categories appear or measured problems fail to improve. Topology inspection is limited to 350,000 triangles per surface and 1.1 million per pass. Skips are reported.
- **proof** defaults to true. A local Chromium renderer fits four views and measures silhouette coverage, cropping, contrast and high or low clipping. It adjusts wide-shot zoom up to twice. PNGs appear alongside the scene or directly in MCP. `proof:false` skips rendering. A renderer failure leaves geometry available and reports the problem. A focus crop intentionally includes surrounding parts.
- **stage** can be `abyss` or `portrait` on a single PNG or MP4 export. This separate real-time pass uses an orbit camera, shadows, and optional marine haze and particles. Use `yaw` and `pitch` in radians for a still and `zoom` for framing. Export regular contact sheets without a stage. Stage video uses `off` or `studio` for sound. It supports 64–4096 pixels per side and 1–60 fps up to 60 seconds. GLB carries the model, materials and animation. The camera treatment and atmospheric effects are rendered separately.

## Updates

The launcher in 2.1 and later checks the stable release in this project's GitHub repository when you start the local server or MCP, at most once per 12 hours. It sends no scene data. Updates are downloaded in the background, signature and file hashes are verified, and a runtime self-test runs before activation. Restart the server and reconnect MCP to pick up a new version. Projects and application source are never overwritten. A downloaded runtime lives under `.openweld` next to `agent.mjs`. Direct imports from source use the checkout. Opening the standalone HTML file directly always uses that file's bundled version.

Open **Software updates** in the connected editor's project menu. You can also use these commands.

```sh
node agent.mjs update status
node agent.mjs update check
node agent.mjs update off
node agent.mjs update on
node agent.mjs update rollback
```

The manual check also installs a newer verified version. Rollback restores the prior runtime and turns automatic updates off. Set `OPENWELD_AUTO_UPDATE=0` before starting a process to suppress background checks. Offline launches keep working. To upgrade an earlier app, extract the latest package in a separate folder and point the new agent and editor at your existing scene.


## Start

These commands run from the built distribution. From a source checkout, run `npm ci` and `npm run build` in the repository first, then change into `dist`. The Nova and Solace examples below document controls for compatible character rigs. The personal project files are separate from this engine distribution.

**Explore locally.** Open `OpenWeld.html` in a current WebGL 2 browser. Drag to orbit, right-drag to pan, and scroll to zoom. Use the project name at the top left to open the watch, the bending flower, the character, the vase or an empty scene. Click the clip name at the bottom to switch actions. Space plays the animation. The character has Idle, Wave, Walk and Turntable clips.

**Work with an agent.** On macOS, double-click `Launch OpenWeld.command`. This opens the local editor and creates `Workspace/scene.json` on first use. The terminal window owns the server. Control C stops it. The CLI and MCP tools require Node.js 22 or newer. All commands below run from the OpenWeld folder. A different scene can be served directly.

```sh
node agent.mjs init scene.json orbit
node agent.mjs serve scene.json --open
```

Use a second terminal or have the agent run commands on the same file. Changes appear within about a second when the editor is idle. The local server listens on a random loopback port and only serves this scene and the editor. To use a fixed port, run `node agent.mjs serve scene.json 5097`. Keep the served file in a trusted local folder. A standalone HTML window uses a separate browser draft. Choose **Export → OpenWeld project** for a durable copy. Opening another scene replaces the active draft. Undo can restore the last scene during that session. Local storage may be unavailable for large models or restricted browser settings.

**Try a complete edit.** The included `Examples/Orbit-patch.json` changes Orbit’s color scheme and adds a new motion called Lookout. Apply it once to a fresh Orbit project using the commands below. In the standalone editor, paste the file into Agent console and choose Apply batch.

```sh
node agent.mjs apply scene.json Examples/Orbit-patch.json
node agent.mjs check scene.json '{"clip":"Lookout","frames":[0,24,48,72],"ids":["Head"]}'
node agent.mjs render scene.json review.png '{"clip":"Lookout","frames":[0,24,48],"views":["front","iso"],"width":420,"height":420}'
node agent.mjs export scene.json lookout.glb
node agent.mjs undo scene.json
```

## Production lab

Open **Production lab** under the scene tree. Each operation can also be made through the Agent console. Checkpoints and merge controls are in **Versions**. The browser stores named checkpoints on the current device and origin. To branch, restore the shared starting checkpoint, make an edit and save another checkpoint. To merge someone else's project file, first select the checkpoint you both started from. Merge compares fields and ID-addressed collections. Conflicting edits and competing changes to ordered arrays need manual resolution. Download a portable copy for backups.

### Review and refine

Call `openweld_review` after building the first pass. It returns measurements and proposed `ops` without writing. Preview proposals, or pass `apply:true` and a fresh `revision` to commit the selected candidate. Check the resulting frames and listen to the score before delivery. Keep intentional crops and unusual mixes when the brief calls for them.

- `{"action":"camera","samples":16}` tests the line of sight to tracked origins against opaque static geometry at each sampled pose. Ten candidate yaw offsets compete per shot. Use `subject` for an explicit target. Near-crop counts compare vertical extent to field height. Transparent, skinned and morphing surfaces are excluded from blocker tests. Inspect untracked shots separately.
- `{"action":"motion","ids":["Foot_L","Foot_R"],"ground":0,"tolerance":0.025,"samples":120}` reports joint travel, sliding within the contact band, penetration and peak speed and acceleration. Choose markers at contact points.
- `{"action":"mix"}` measures sample peaks, stereo balance, three frequency bands, pitch use and a likely key. Suggested EQ and master trims are starting points. Check both mono and stereo.
- `{"action":"match","time":0,"rounds":2,"reference":"data:image/png;base64,…"}` needs an existing Director key and an embedded PNG, WebP or JPEG. Each round renders eight variations around the closest candidate. Search compares color and edges at several scales and adjusts yaw, tilt, field and exposure. It does not infer hidden geometry.
- `node agent.mjs review scene.json camera` runs the same check locally. Supply extra options as a final JSON argument. **Storyboard** renders the midpoint of each cut to a printable PNG, up to 48 shots.

### Procedural sets and motion

Generate repeatable landscapes, trees and set dressing in **Generate**. Save a recipe as an editable JSON batch. Review imported recipes before applying. For example, try this array in a blank project.

```json
[
  {"op":"material","id":"Copper","props":{"color":"#ffedce","finish":"Patina","amount":0.8,"metalness":0.65}},
  {"op":"add","node":{"kind":"mesh","id":"Grove","mat":"Copper","geo":{"type":"scatter","seed":21,"count":30,"region":[18,0,14],"source":{"type":"arbor","levels":5,"height":4,"seed":11}}}},
  {"op":"add","node":{"kind":"mesh","id":"Ground","mat":"Porcelain","geo":{"type":"terrain","size":[26,22],"span":5,"relief":0.6,"segments":128,"seed":21}}}
]
```

`terrain` builds a Y-up height field. `arbor` builds tapered branching forms. `scatter` accepts field, street, shoal and ring patterns with `min` and `max` scales, a `region` and a source geometry. Try Patina, Oxidized iron, Fingerprint or Crackle glaze finishes. Director `grade` supports `shafts` and `caustics` from 0–4, `drift` from 0–1 and `shadows:false`. These lighting effects appear in the film render.

For a drop test in a blank project, use **Simulate → Bake simulation**. The equivalent batch follows.

```json
[
  {"op":"add","node":{"id":"Bell","kind":"mesh","mat":"Porcelain","p":[0,3,0],"geo":{"type":"sphere","radius":0.35}}},
  {"op":"simulate","bodies":[{"id":"Bell","radius":0.35,"mass":1,"restitution":0.74,"material":"brass"}],"sound":"rings"}
]
```

Simulation uses gravity, floor and sphere contacts, drag and optional buoyancy under a horizontal `fluid` height. Add `flow:[1,0,0]` and a relative body `density` below one to float. Set `mass:0` to pin a body. For a spring use `springs:[{"a":"A","b":"B","rest":1,"stiffness":80,"damping":2,"breakRatio":1.8}]`. Position keys and impact cues are baked together. Use matching production and animation durations or `sound:false`. Existing position keys or a matching sound track require explicit `overwrite:true`. Physics is limited to root bodies and spherical proxies.

Use `{"op":"navigate","id":"Rover","to":[7,-3],"avoid":["Arch","Wall"],"cell":0.25,"clearance":0.45}` to bake the shortest cardinal grid path in X/Z, retaining height. Obstacles use expanded rest-pose bounds. Use a separate clip for moving obstacles.

### Instruments and gameplay

In **Sound**, import recordings, select a melodic cue and expand **Source → Sample instrument**. Map a recording to each MIDI root and strike level. The closest pitch and velocity play on each note of that track. Mute the original take to keep it out of the mix. `{"op":"sampler","track":"lead","zones":[{"track":"takes","cue":"sample","root":60,"strength":0.7}]}` copies an embedded sample into the lead's bank. Send an empty list to restore synthesis. Other voices include `string` (feedback string), `morph` (two wavetables) and `grains` (overlapping synthesized grains). `{"type":"chamber","width":9,"height":4,"length":16,"absorption":0.35,"mix":0.28}` adds stereo early reflections by sparse convolution.

Choose the `echoes` template and open **Play**. Move with the arrow keys, WASD, a controller or drag. Space pauses. Collect gold rings, avoid red hazards and repair with cyan pickups. The player is a root node. The JSON course defines start, negative-Z travel, X/Y range, duration, required rings and entities. A rule such as `{"event":"gate","minimum":4,"from":"start","next":"open","node":"Door","visible":false,"message":"Open","sound":740}` fires on the first matching event. Trigger types are gate, hazard, boost and miss. Use `{"op":"game","props":…}` with the complete course. Choose **Export → Playable game** or export `.html` to create a self-contained flight game. The runtime uses the project's 3D assets and a separate interactive soundtrack.

### Pair a browser

Start the downloaded app with its launcher. From the local project menu, choose **Pair with GitHub Pages → Pair and open**. This grants the hosted OpenWeld editor read and write access to the current project. A new tab loads the same scene through a message channel between the two tabs. Keep the local tab open and point your agent at the same project file. Revision conflicts pause synchronization. Choose **Stop sharing** to disconnect. The local app still runs MCP, file access and updates. No cloud account or hosted relay is required. Only pair with a hosted editor you trust.

## Director

Open **Echoes**, **Stillwater**, **Vanta 35** or **Aurelia** from the project menu. **Sound → Director** puts the camera above the score. Select the numbered keys to jump between lenses. Move the playhead and choose **Key** to interpolate to a new view, or **Cut** for a hard switch. Edit aim, vertical field height in scene units, yaw, tilt, roll, vertical field of view in degrees, focus distance multiplier, blur and exposure. With Follow set, aim is an offset from the animated node’s world origin. Use **Lighting** for sky colors, fog, bloom, environment and lights. Preview and export from **Video → Director** or use **Sound → Export** for the studio mix.

```sh
node agent.mjs init lake.json stillwater
node agent.mjs export lake.json cover.png '{"filmTime":12.25}'
node agent.mjs export lake.json lake.mp4 '{"mode":"director","sound":"studio","fps":24}'
node agent.mjs export lake.json soundtrack.wav
```

For an existing scene send `openweld_apply` with the latest revision and an operations array. The first shot enables Director. On an unscored scene it starts an empty mix. To update one key, use its exact time and just the changed fields. Use `remove:true` to delete it.

```json
[
  {"op":"shot","time":0,"props":{"aim":[0,1,0],"field":4,"yaw":-18,"tilt":12,"ease":"smooth"}},
  {"op":"shot","time":3,"props":{"aim":[0,1,0],"field":3,"yaw":12,"fov":38}},
  {"op":"shot","time":4,"props":{"aim":[0,1,0],"field":1.2,"cut":true,"blur":0.08}},
  {"op":"production","props":{"grade":{"zenith":"#263257","horizon":"#966056","nadir":"#130a1b","bloom":2}}}
]
```

Use `openweld_studio` with `{"view":"director"}` to get the camera track. Check the start, cuts and end via `openweld_preview` with `{"filmTime":1.5}`. Time is in seconds. Use 16:9 sizes. Each key’s outgoing ease can be linear, smooth or hold. A cut holds the prior angle until that key. When changing edit length the animation stretches to fit. Camera keys keep their times. Inspect timing warnings after retiming.

The Director renderer supports one reflective water plane. Use a plane mesh rotated `[-90,0,0]` with a material such as `{"color":"#352967","water":true,"ripple":1.2}`. Set ripple from 0 to 8. Surface reflections, additive blending, fog, camera tracks and grading are renderer features. The normal modeling view and exported GLB can look different. Keep a native project file with the film.

## Exploded views and product films

Choose **Meridian 36** from the project menu and click **Video**. The preview starts at the labeled view. Drag the time slider to the beginning and click **Play** to see the complete film. Pick a style, set the title, duration, resolution, frame rate and sound, then click **Save MP4**. Closing the panel cancels a render in progress.

| Video style | Agent mode | Camera and edit |
| --- | --- | --- |
| Product spot | `product` | Two close-ups, a reveal and a title shot. A single object gets a turntable reveal. |
| Explainer | `explainer` | The assembly opens, each part gets a close-up with a caption, then the product comes together. |
| Exploded view | `assembly` | One continuous shot of the parts separating, holding and returning. |
| Turntable | `orbit` | A full orbit with an ordinary animation clip. |

### Prepare your own assembly

1. Start with separate objects. Group details that should travel together. A fused mesh needs to be separated before it can open.
2. Choose **Export → Create exploded view**. Pick a group or the whole model. Automatic layouts use visible children at the first branching level. Radial spreads the parts around a ring. Stack spaces them along X, Y or Z. A designed layout uses saved offsets.
3. Set the distance and stagger. Each row has a label, a one-line explanation and a displacement along the three local axes. Uncheck an object to leave it behind. Keep a fixed part checked with zero offsets to include it in the explanation.
4. Click **Create animation**. The editor opens the new clip halfway through. Inspect the separation from several angles. The ordinary timeline lets you adjust the motion. To create a variation from an existing layout, select that clip, open **Video** and choose **New exploded view**. This keeps the previous clip.
5. Use **Video** to preview the film. The studio camera, lighting, focus and text are applied during video rendering. Turn off **Titles and labels** for a clean render. Save the native project for editable captions and film settings stored on the assembly. An animated GLB includes the component motion. Rendered text, camera edits and audio stay in the movie.

The overview displays individual callouts for up to eight parts. Above eight it displays a count, and the explainer still visits each part. Use short labels and allow roughly three seconds per close-up. Automatic spacing uses bounds. Inspect the result for occlusion and overlaps. The Meridian example illustrates a watch mechanism and uses artistic animation for the moving train. It is unsuitable for manufacturing or service instructions.

### Reproduce the films

Run these commands in the built distribution, using fresh filenames. Change both width and height to 3840 and 2160 for 4K.

```sh
node agent.mjs init watch.json meridian
node agent.mjs export watch.json parts.mp4 '{"mode":"assembly","seconds":12,"width":1920,"height":1080,"sound":"effects"}'
node agent.mjs export watch.json spot.mp4 '{"mode":"product","seconds":16,"sound":"score"}'
node agent.mjs export watch.json inside.mp4 '{"mode":"explainer","seconds":34,"sound":"score"}'
node agent.mjs export watch.json watch.glb
```

The same movie settings are accepted by `openweld_export`. For instance, send `{"name":"inside.mp4","clip":"Exploded view","mode":"explainer","seconds":34,"fps":30,"labels":true,"sound":"score"}`. Use a simple filename. Output goes into the scene's exports folder. An omitted clip selects the first assembly or creates a temporary automatic layout. The turntable uses an ordinary clip. For projects with a production timeline the default film sound is `studio`. Otherwise the default is `off`. Choose `score` for original synthesized music with effects, or `effects` for mechanical sounds alone. The explainer uses on-screen text.

Movie export uses local WebGL 2 and WebCodecs with H.264 encoding. Sound additionally needs AAC encoding. The sound selector is disabled when the encoder is unavailable. Try a current Chrome browser for local exports. Choose even 16:9 dimensions from 448 × 252 through 3840 × 2160, 12–60 fps and 2–180 seconds. The default is 1920 × 1080 at 30 fps. The export keeps up to 350 MB of compressed video in memory. Reduce resolution or duration for larger jobs.

### Author a clip through an agent

Read the current revision. Send an operation array with that revision to `openweld_apply`. For a quick layout, use `[{"op":"explode","name":"Layers","axis":"z","seconds":12}]`. Valid axes are `radial`, `x`, `y` and `z`. Set `parent` to a group ID to limit the operation. To control the layout exactly, provide `parts` in the desired explanation order. These IDs match Meridian.

```json
[
  {
    "op": "explode",
    "name": "Five layers",
    "seconds": 12,
    "fps": 30,
    "stagger": 0.22,
    "distance": 1,
    "motion": "Sweep",
    "parts": [
      {"id":"Case","label":"Case","offset":[0,0,0],"caption":"The case anchors the strap."},
      {"id":"Calibre","label":"Movement","offset":[0,0,1.52],"caption":"The gear train drives the hands."},
      {"id":"Display","label":"Dial","offset":[0,0,3.02],"caption":"The raised markers divide the hour."},
      {"id":"Handset","label":"Hands","offset":[0,0,4.38],"caption":"All three hands turn around a common axis."},
      {"id":"Bezel_unit","label":"Bezel and crystal","offset":[0,0,5.8],"caption":"The crystal protects the face."}
    ]
  }
]
```

List 2–128 distinct visible objects. A parent and its descendant cannot both be listed. Offsets are relative to the parent at rest, scaled by `distance` in (0, 20]. The optional `anchor` is a point in the part's own local coordinates for its callout. The optional `motion` copies a regular clip's tracks onto the new timescale. Put animated details below the moving groups so their own tracks remain independent. Set `stagger` from 0 through 0.75. Use a new clip name or set `replace:true` to rebuild an existing assembly. Use `openweld_check` at the first, middle and last frames to confirm the poses before export.

## Sprite sheets

Choose **Export → Sprite sheet** to sample one clip. Rows rotate the model around Y with the camera and lights fixed. Columns share the framing of the entire animation and omit the duplicated loop end. Choose orthographic or perspective projection, studio, flat or banded shading, edge thresholding, an outline and optional palette. Preview the sheet and save a transparent PNG or a ZIP with pixel coordinates, angles and frame numbers.

For agents, call `openweld_preview` with `{"sprites":true}`. Use `openweld_export` with `{"sprites":true,"name":"swim.zip","width":96,"height":96,"directions":8,"count":8}`. Width and height are per cell. The ZIP contains `sheet.png` and `sheet.json`. Inspect each cell's visible pixel count and edge contacts. Increase `padding` if the outline touches a cell edge. Use `frames` to choose specific sample frames, `startAngle` and `step` in degrees to change heading order, or `elevation` for a high angle. To hide captions on a regular multi-view preview set `labels:false`.

```sh
node agent.mjs init fish.json anglerfish
node agent.mjs export fish.json sprites.zip '{"sprites":true,"shading":"banded","bands":4,"outline":true}'
node agent.mjs render fish.json flat.png '{"projection":"orthographic","shading":"flat","view":"front","transparent":true}'
```

## Sound studio

Click **Sound** in a scene, or choose **New audio session** from the project menu to work without a model. The first time you open Sound in a 3D scene, OpenWeld creates a starter arrangement. Save the project to keep it. Changes return to the main editor when you leave the desk. Use **Save** for a local JSON copy. Use **Export** for rendered files.

- **Sound** edits a cue's source, timing, strength, pitch and spatial controls. Click inside a track to seek, drag a block to move it and use the magnet to snap to sixteenths. Use **+ Cue** to add a source to the selected track. Click the track name to adjust its channel. Use **Master** to set duration, tempo, peak ceiling, room and loop smoothing.
- **Import** accepts browser-decodable audio and single-tempo MIDI. Imported mono and stereo recordings are embedded as 48 kHz PCM. The two channels of a stereo source stay separate through trim, pitch and split. Downmix multichannel files to stereo before import. Start a recording with the microphone button, grant access in your browser and click it again to stop. No audio is uploaded. The clip starts at the playhead. Set offset and fades under **Envelope and editing**. Place the playhead inside a non-repeating sample to split it.
- **Piano roll** works on a track’s independent notes. Use the piano button next to Track or select an individual note and open Piano roll. Click a cell to add a note, stack pitches to build chords, drag a note to move it or drag the right edge to resize. Use velocity and gate to shape a selected note. Right-click to erase. Grid, transpose and instrument controls affect independent notes across the track. Repeating patterns, bound events and multi-step cues keep the **Step editor** with one pitch per step. Notes are MIDI numbers, with zero reserved for a rest. MIDI export writes sequence notes, including pad roots. Synth timbres, generated harmonics, effects and recordings belong to the WAV.
- **Mixer** controls level, mute and solo. **Channel** sets two-band EQ, compression, pan, reverb send and gain automation. Automation uses ascending pairs such as `[[0,0],[2,-12],[4,0]]`. The master applies a single peak-based gain reduction to avoid clipping. Stems are stereo floating-point WAVs with the same trim as the 24-bit master.
- **Effects** adds deterministic 3D sparks, smoke, flame, splash, shards or dust. Set gravity, spread, position, size, density and time. These are particle approximations. **Design** adds titles, panels, symbols and vector shapes in a normalized 16:9 frame. Use **SVG frame** to export the visible graphics at the playhead.
- **Library** captures tracks, cues, materials, static model subtrees, motion clips, graphics and effects. Export a `.library` file for another project. Motion assets require matching node IDs. A model capture excludes rigging and simulation. Use the native project to transfer those.
- **Inspector** reports geometry counts, timing issues, missing bindings, audio levels, clipped samples and potentially cropped graphics. Check the render visually as well.
- **Export** saves the mix, selected track, cue, stem ZIP, variations, MIDI, inspection report, library, SVG or video. Variation packs use deterministic seeds. A deterministic source with no random components can sound identical across takes. The loop button repeats playback. The separate master loop option smooths the sample seam.

### Processing and phrase editing

**Sound → Inserts** adds up to eight effects per track. Use the arrows to change processing order and On to bypass. Processing precedes channel EQ, compression, automation and sends. Available inserts are highpass, lowpass, bell, drive, chorus, width and tremolo. Ask `openweld_sound` for `catalog` to see ranges and defaults. The new voices are `felt`, `reed` and `analog`. Use `shutter` for a mechanical shutter and `shore` for water ambience.

The following example edits the piano track in Stillwater. The phrase range includes start and excludes end, in beats. A grid of 0.25 is a sixteenth note. Set `copy:true` to duplicate the selection. Transpose is semitones, shift is beats, and length and velocity are multipliers. Sample clips, steps and object triggers stay in place. A failed operation rejects the batch.

```json
[
  {"op":"track","id":"piano","props":{"inserts":[{"type":"highpass","hz":80},{"type":"chorus","mix":0.2}]}},
  {"op":"phrase","track":"piano","start":0,"end":4,"copy":true,"shift":8,"transpose":12,"grid":0.25,"velocity":0.44,"length":0.8}
]
```

### Compose and design

**Create** in Sound offers an editable score or individual layered sounds at the playhead. Scores replace the audio tracks after confirmation. Edit notes on each track, change instruments, or adjust room send, tempo-synced echo and beat ducking in **Channel**. A patch cue can use a different preset or a custom layer array.

```sh
node agent.mjs init song.json session
node agent.mjs sound song.json '{"action":"compose","style":"tides"}'
node agent.mjs sound song.json '{"action":"preview","start":10,"seconds":5}' preview.wav
node agent.mjs export song.json track.wav
node agent.mjs init effects.json blank
node agent.mjs sound effects.json Examples/foley.json
node agent.mjs export effects.json effects.wav
```

With `openweld_sound` include the exact revision for edits. Request `catalog` for recipes. For `compose` set `style` to `tides`, `lantern` or `vector`. Choose a tempo, transpose in semitones, set `swing` from 0 to 0.6 and supply `chords` or a `motif` of [beat, MIDI note, gate in beats] triples. Each entry in `form` is a four-bar section. Choices are intro, verse, lift, hook, break and outro. To write entirely new music, omit style and send `parts` with instrument and notes.

```json
{"action":"design","parts":[{"instrument":"tines","notes":[[0,60,1,0.8],[0,67,1,0.6],[1,64,1,0.7]]}],"effects":[{"time":1,"duration":2,"layers":[{"source":"sine","hz":[440,880,740],"db":-14,"decay":2},{"source":"noise","cutoff":[230,3100,400],"filter":"band","amp":[0,1,0],"db":-15}]}]}
```

Use `design` to append effects or parts. The name of a sound recipe goes in `preset`. A custom patch combines up to 24 layers with sine, noise, fm, pulse or partials sources. Curves use evenly spaced values. Pitch in Hz, cutoff, amplitude, pan and modulation index are automatable. Set `count` and `grain` in seconds for a cloud of grains. Use `inspect` for levels, clipping, DC offset, stereo balance and correlation. Request `preview` with a start and up to eight seconds to audition WAV in supported clients. Revise and check the mix before export. Save the project for further editing.

### Agent workflow

Use `openweld_studio` with `view` set to `catalog`, `project`, `events` or `inspect`. The project view supplies the revision and editable arrangement. Events resolve node triggers to seconds. Inspect renders and measures the mix. Submit operations through `openweld_apply` with the latest revision.

From the distribution folder, start a new audio session and apply a patch.

```sh
node agent.mjs init music.json session
node agent.mjs apply music.json Examples/Sound-patch.json
node agent.mjs export music.json music.wav
node agent.mjs export music.json music.mid
node agent.mjs export music.json stems.zip
node agent.mjs export music.json levels.json
```

The example uses these operations.

```json
[
  {"op":"production","props":{"seconds":8,"bpm":120,"room":0.4,"loop":true}},
  {"op":"track","id":"track1","props":{"name":"Arpeggio","gain":-3,"send":0.25}},
  {"op":"cue","track":"track1","id":"line","props":{"kind":"keys","time":0,"duration":8,"notes":[62,69,65,69,60,67,64,67],"repeat":true,"beats":0.5}},
  {"op":"track","id":"bass","props":{"name":"Low end","gain":-4}},
  {"op":"cue","track":"bass","id":"root","props":{"kind":"bass","time":0,"duration":8,"notes":[38,36,34,33],"repeat":true,"beats":4}}
]
```

Set `production` props for the master, including `mode`, `clip`, `seconds`, `seed`, `room`, `bpm`, `master` and `ceiling`. The `reset` flag regenerates the default tracks. Track, cue, graphic and effect operations upsert an ID. Use `remove:true` for deletion. Use `capture` with `id`, `kind` and `source` to store an asset, then `instantiate` with `id` and `to` to restore under a new ID. Give a track ID for cues.

Attach a cue or emitter to a part with `node`. For `trigger` choose `time` (seconds), `frame` (also set the numeric frame), `release`, `open`, `return`, `seat` or `chapter`. Linked times are offsets in seconds. Release and seat are inferred from the moving part's separation keys. Spatial position is sampled at the event. Specify `pan`, `distance` and `occlusion` manually for other listener positions. Surface selection prefers an explicit cue material, then the assigned material's `acoustic` field, then a name or material heuristic. Material resonance, occlusion and room reflections are synthesized approximations.

```json
[
  {"op":"production","reset":true,"props":{"mode":"assembly","clip":"Exploded view","seconds":16}},
  {"op":"cue","track":"contact","id":"snap","props":{"kind":"latch","time":0,"duration":0.3,"node":"Bezel_unit","trigger":"seat","material":"glass"}},
  {"op":"effect","id":"scatter","props":{"kind":"sparks","time":0,"duration":0.5,"node":"Calibre","trigger":"release","count":60}},
  {"op":"graphic","id":"brand","props":{"kind":"label","text":"MERIDIAN 36","time":0,"duration":16,"x":0.17,"y":0.1,"size":36,"color":"#f8d79a"}}
]
```

The example above fits the `meridian` template. Use `openweld_export` with `{"name":"launch.mp4","sound":"studio"}` to include the mix. WAV, MID, ZIP, SVG, JSON and library exports use the same tool. Select a single sound with `{"name":"latch.wav","stem":"contact","cue":"snap"}` or a seeded pack with `{"name":"latches.zip","stem":"contact","cue":"snap","variants":12}`.

Sessions support 2–180 seconds and 24 tracks, with a maximum of 512 events per track and 2048 total. Embedded sample data is limited to 32 MB of base64 text. Stem packs support 600 track-seconds. Up to 100 variations can be rendered in one ZIP, limited to 300 seconds of output. MIDI import supports type 0 and 1 with a single tempo. Live monitoring, plug-in hosting and tempo maps are outside this version.

## Botanical example

Open `Examples/Dandelion.html` for the interactive study. Drag to orbit, scroll to zoom or toggle studio lighting. Select **Dandelion at dusk** in the editor to edit the same flower. The generator creates a curved stalk, seed bodies and individual tapered filament meshes. It infers the back of the bloom and relative scale from a single view. The sunset is a separate procedural environment.

```sh
node agent.mjs init flower.json dandelion
node agent.mjs export flower.json flower.glb
```

## MCP for autonomous agents

OpenWeld implements twelve tools over standard input and output. Use the absolute paths for your copy. Set the command to the absolute Node executable if your client does not see Node on its PATH. From the built distribution folder, run `claude --mcp-config mcp.example.json` for a single Claude Code session. The supplied example is relative to that working directory.

```json
{
  "mcpServers": {
    "openweld": {
      "command": "node",
      "args": ["/path/to/OpenWeld/agent.mjs","mcp","/path/to/OpenWeld/Workspace/scene.json"]
    }
  }
}
```

For smaller models, append `--compact` to the MCP command arguments after the scene filename. The client sees eight everyday tools with shorter schemas. Reads show up to 16 nodes. Pass `nextOffset` back as `offset` for the next page. Use `dryRun:true` in `openweld_apply` to validate edits without saving, then submit them with the same revision and omit dryRun. Older clients may still call `voidweld_*` and `astra_*` tools directly.

The server works without a browser window. Start the editor separately if you want to watch it work. A new MCP file starts blank. The launcher starts with Orbit when there is no existing project.

| Tool | Use |
| --- | --- |
| openweld_guide | Read a short overview. Use topic for a specific section or full for the entire manual. |
| openweld_sound | Compose music, design layered effects, inspect a mix or audition a WAV excerpt. |
| openweld_read | Return a revision and summary. Request ids, material, clip, or full for details. Summary rows contain ID, kind, parent, geometry type and material. |
| openweld_create | Replace the current document using template and revision. Templates are blank, session, anglerfish, prism, dandelion, orbit, kelp, vessel and meridian. |
| openweld_apply | Submit operations and the exact revision string returned by read, including any embedded quotes. The full batch must build successfully before a write. |
| openweld_texture | Embed a file from the textures folder using material, channel, filename and revision. |
| openweld_studio | Read the editable arrangement, resolved cues, instrument catalog or measured levels. |
| openweld_realism | Plan, build, refine or review the scene using the realism workflow. |
| openweld_check | Pass clip, frames, ids and optional detail. Inspect world bounds per frame and requested transforms at the final sample. Detail checks for welded edge counts and coincident triangle vertices. |
| openweld_review | Inspect cameras, motion, mix or match a Director camera to an image. Use the lab guide for examples. |
| openweld_preview | Return a PNG directly to the client. Supports camera, position, lookAt, zoom, views, frames, samples, width, height and transparent. |
| openweld_export | Supply name such as prototype.glb, sheet.png or spot.mp4. Writes to exports beside the project. Reusing a name replaces that export. |
| openweld_undo | Supply revision to exchange the current document with the previous disk revision. |

Read the latest revision after an edit conflict. Never force a stale patch over another editor’s changes. A failed batch leaves the file unchanged. The sibling .previous file stores one disk undo. Keep project milestones under separate names for longer histories.

## A useful prompt for an agent

> Use OpenWeld to build a product shot of a brushed steel desk clock with a walnut base. Read the guide and current document first. Assemble separate named parts in consistent units. Make timekeeping a real motion clip. Review front, back and three-quarter previews. Check the hands for clipping and inspect the sweep at several frames. Revise any visible issues. Deliver a self-contained GLB and a path-traced PNG. Report anything that was not verified.

## Operating the editor

- **Model** changes local transforms and offsets existing keyed channels by the same amount. Drag a colored axis letter to scrub. Click a mesh to select it. Use the transform handles or type numbers. Drag a node onto another in the tree to reparent at rest. Drop on the empty tree to detach. Avoid reparenting keyed parts without correcting their local tracks.
- **Rig** shows the bind pose. Click a joint, rotate it, add a child bone or solve an ancestor chain toward a world target. Select a mesh in the tree, then Bind skin and list its bone IDs, root first. A rigid component can simply be parented to a bone.
- **Animate** writes changed transform channels as keys on the current clip. Set starting keys with K before moving to the next frame. A single key holds for the whole clip. Drag the ruler to scrub. Drag diamonds to retime. Select a diamond and press Delete to remove it. Use clip settings to change interpolation or retime a clip.
- **Materials** are shared by ID. On a selected mesh, choose a swatch to assign it. Advanced material accepts procedural finishes and embedded texture maps. Surface edits affect every user of the material.
- **Render** makes a still from the current view or a named camera. Export also offers a zipped PNG sequence. Start small for long clips. The ZIP is assembled in memory. Press Tab to enlarge the viewport. The shortcuts button lists other commands.
- **Agent console** applies JSON operations manually. It does not execute JavaScript or translate prose. Use an external model through MCP or the command line for natural-language authoring.

## Command line and JavaScript

```sh
node agent.mjs init new.json blank
node agent.mjs read new.json
node agent.mjs read scene.json Head,Arm_L
node agent.mjs apply new.json operations.json
node agent.mjs apply new.json - < another-batch.json
node agent.mjs check scene.json '{"detail":true,"clip":"Walk","frames":[0,6,12,18,24]}'
node agent.mjs render scene.json pose.png '{"clip":"Wave","frame":18,"samples":64,"width":1200,"height":1200}'
node agent.mjs export scene.json pose.stl '{"clip":"Wave","frame":18}'
node agent.mjs import imported.json model.glb
```

Init and import only create new scene files. Apply accepts a JSON array or an object with operations and revision. Rendering, file import and texture-backed GLB export use a temporary headless Chromium browser with an isolated profile. Chrome, Edge and several Playwright Chromium paths are detected. Set OPENWELD_BROWSER to the executable path to override detection. Rendering needs WebGL 2. GPU path tracing additionally needs floating-point color buffers.

The bundled ES module is also a programmable geometry API. Agents can compute meshes, procedural arrays, texture data, numerical solvers and arbitrary motion in their own scripts, then supply only the resulting data to OpenWeld. The following example constructs a shape, measures the result and saves a GLB without opening the editor.

```js
import { blank, applyOps, report, writeAsset } from './agent.mjs'
import { writeFile } from 'node:fs/promises'
let scene = applyOps(blank(), [
  {op:'add',node:{id:'Helix',kind:'mesh',mat:'Porcelain',
    geo:{type:'tube',radius:.05,segments:180,points:Array.from({length:80},(_,i)=>[Math.cos(i/5),i/25,Math.sin(i/5)])}}},
  {op:'key',id:'Helix',keys:[{f:0,r:[0,0,0]},{f:96,r:[0,360,0]}]}
])
console.log(report(scene))
await writeFile('helix.glb', await writeAsset(scene,'glb'))
```

## Scene contract

Right-handed world, Y up, positive Z toward a front camera. Use consistent units. glTF interprets one unit as a meter. Positions p, Euler XYZ rotations r in degrees, and scale s are local triples. Defaults are zero position, zero rotation and unit scale. Angles interpolate numerically, so 0 to 360 makes a full turn. IDs are stable ASCII letters, digits, underscore and hyphen, up to 120 characters. Set label for a human-readable name.

```json
{
  "version":1,
  "name":"Example",
  "materials":{"Brass":{"color":"#daa96a","roughness":0.28,"metalness":0.92}},
  "nodes":[
    {"id":"Pivot","kind":"bone","p":[0,1,0]},
    {"id":"Rotor","kind":"mesh","parent":"Pivot","mat":"Brass","geo":{"type":"round","size":[2,0.25,0.32],"radius":0.09}}
  ],
  "clips":[{"name":"Spin","fps":24,"end":96,"ease":"linear","keys":{"Pivot":[{"f":0,"r":[0,0,0]},{"f":96,"r":[0,0,360]}]}}]
}
```

Keep at least one clip. The first frame is 0 and end is inclusive. Each key may specify p, r, s or w independently. Channels hold outside their keys. Clip ease accepts linear, smooth or step. A key may override ease for its outgoing interval. Prefer clip-wide step when exporting discrete motion. Rotations and smooth curves are sampled at frame intervals for GLB.

| Operation | Fields |
| --- | --- |
| scene | name and/or studio with theme, exposure and lights. Themes are Studio, Arctic, Dusk, Paper and Carbon. |
| add | node with id, kind and optional parent, p, r, s, label, visible. Kinds are group, bone, mesh, light and camera. Mesh requires geo and mat. |
| set | id and props. Shallow patch to the node, keeping its ID. Setting parent here preserves local coordinates. |
| geo | id and props. Shallow patch to the geometry. |
| material | id and props. Supply a six-digit hex color on new materials. |
| copy | id, to, optional props and mirror axis x, y or z. Copies descendants and tracks. Mirror is a local reflection. |
| reparent | id and parent or null. Preserve rest-world transform where TRS decomposition permits. |
| remove | id. Removes the subtree and associated tracks. Rebind surviving skins before removing referenced bones. |
| bind | id and skin, or null to unbind. |
| clip | name and optional props such as fps, end, ease or keys. Creates the clip if absent. |
| key | id, optional clip and either key or keys. Same-frame fields merge. |
| unkey | id, optional clip and optional f. Omitting f removes the entire node track. |
| ik | id of end joint, target world triple, chain length and optional iterations. Supply clip and f to bake keys. Without a clip this edits the rest pose. Use tip for a local endpoint on the end bone. |

## Geometry

For repeated details, use an array with one static source and up to 20,000 transforms. Each copy may provide position, XYZ rotation in degrees and positive scale. The engine combines them into a single mesh and retains the transforms in the project. Select a separate animated parent for groups that move independently. Arrays support up to two million source vertices after duplication.

```json
{"type":"array","source":{"type":"box","size":[0.2,1,0.3]},"copies":[{"p":[-1,0,0]},{"p":[0,0,0],"r":[0,0,30]},{"p":[1,0,0],"s":[1,2,1]}]}
```

Materials also accept `iridescence` from 0 to 1 and `additive:true` for luminous transparent layers.

Each geo is self-contained. Standard shapes include box, round, plane, sphere, ico, cylinder, capsule, cone, torus and text. size is a triple for boxes and planes. radius, height, top, bottom, tube, arc in degrees, detail, segments, rows, sides and open apply where appropriate. A cylinder runs along Y. Text accepts text, fontSize, depth, curves and bevel. Text is centered in XY and uses the bundled Helvetiker Bold font.

- **mesh** takes vertices, indices for triangles or faces for convex polygons. Use counterclockwise winding from outside. Optional normals and uv are per vertex. Duplicate vertices at texture seams. Triangulate concave faces before import.
- **loft** takes rings of [y, radiusX, radiusZ, centerX, centerZ] from bottom up. Only y and radiusX are required. power 2 is elliptical. Higher powers round a rectangular section. caps defaults to true.
- **lathe** revolves points of [radius, y] about Y. **tube** sweeps radius along Catmull-Rom points of [x,y,z]. Set closed for a loop.
- **extrude** takes a planar polygon points, optional holes, bevel and height along Z. **merge** takes parts, an array of geometry objects. **boolean** takes two closed geometries a and b with mode subtract, union or intersect. Avoid coplanar faces and check the output topology.
- **sculpt** evaluates a signed-distance field inside a cube from negative extent to positive extent. Default extent is 1 and resolution is 56. Give it ordered strokes. Use p for the center, radius for a ball, radii for an ellipsoid, box with radii and round for a rounded box, or end and tip for a tapered capsule. Set symmetric true to reflect on X. Each stroke accepts blend and op of union, subtract or intersect. Leave several cells of space around the surface. Increase resolution to capture detail. A single sculpt supports 12–164 cells per side within a work limit.
- **Modifiers** include smooth, subdivide from 1 to 5, twist and bend in degrees, taper, noise and frequency, scale, rotate, offset, flat and project. UV projections are xy, xz, yz, cylindrical or spherical. Boolean and merged meshes need UV projection for textures. The upper vertex limit per mesh is five million. Practical limits depend on memory.
- **Shape keys** are geo.shapes, each with name and either delta triples per generated vertex or brushes. Brushes use center, radius and move local triples with smooth radial falloff. The mesh w and animation w are arrays of one weight per shape. Editing topology changes the correspondence of explicit deltas and skin weights.

```json
[
  {"op":"add","node":{"id":"Pod","kind":"mesh","mat":"Porcelain","geo":{"type":"sculpt","resolution":64,"strokes":[{"radii":[0.36,0.25,0.6]},{"p":[0,0,0.2],"end":[0.72,0,-0.3],"radius":0.24,"tip":0.07,"symmetric":true,"blend":0.2}],"shapes":[{"name":"Lift","brushes":[{"center":[0.72,0,-0.3],"radius":0.6,"move":[0,0.42,0]}]}]}}},
  {"op":"key","id":"Pod","keys":[{"f":0,"w":[0]},{"f":48,"w":[1]},{"f":96,"w":[0]}]}
]
```

## Texturing a mesh

Select a mesh and open **Textures** in the Inspector. **Make unique** copies the current material before changing it on just that mesh. Otherwise edits affect all users of the material. Drop a PNG, JPEG or WebP onto the viewport for base color, or click or drop on a specific channel. Browser imports accept images up to 8192 pixels on each axis. Base color starts with a white tint. Metalness and roughness uploads set the corresponding scalar to 1. Color and emission use sRGB. Other slots carry data. The normal map uses the OpenGL tangent convention. The roughness channel reads green, metalness reads blue, and occlusion and height read red. Grayscale images work in all four slots.

Choose a **Finish** for a generated surface. The ƒ symbol marks a generated channel. An uploaded image takes precedence. Removing the uploaded image exposes that finish again. **Plain** removes generated channels. UV choices include original coordinates, planar projections, cylindrical and spherical. Repeat, offset, angle in degrees and Flip V act on the whole material. Normal gain controls relief in the shading. **Export UV layout** saves a transparent 2048 × 2048 guide. **Export texture maps** saves image files plus a JSON recipe of material values. **Apply texture set** reads one such ZIP and creates a separate material on the selected mesh, with the maps baked. The other meshes keep their existing materials. The recipe uses filenames, while a live scene embeds images as data URIs.

Agents can attach a local map by material ID. The command embeds the file in a revisioned scene. The editor can also take JSON operations through Agent console. Use openweld_texture over MCP with a simple filename in the textures directory beside the scene, the latest revision, the material ID and the channel name.

```sh
node agent.mjs texture scene.json Shell map ./weave.png
node agent.mjs texture scene.json Shell normalMap ./normal.png
```

```json
[
  {"op":"material","id":"FieldCloth","props":{"color":"#475866","finish":"Ripstop","roughness":0.68,"repeat":[8,4],"offset":[0,0],"rotation":0,"normalGain":0.7}},
  {"op":"set","id":"Storm_shell","props":{"mat":"FieldCloth"}}
]
```

## High-density surfaces and fitted characters

**Geometry → Refine mesh** splits every triangle into four per pass. The new vertices inherit interpolated UVs, explicit skin influences and shape deltas. To raise detail in the silhouette, load a grayscale image in Height first, then check Bake height. Depth is in mesh-local units. Gray at the midlevel stays put. Pixels above that level push outward. Use a small depth for cloth, such as 0.0004 in a metre-based scene. The height image remains available for bump shading. Set Bump scale to zero or remove the image to see only the baked geometry. A mesh with no stored weights uses proximity weighting again. Refinement converts the current construction to triangles. Keep a copy of the original procedural shape.

The operation `{"op":"refine","id":"Storm_shell","levels":1}` uses one subdivision pass. To displace through code, include strength, midlevel and a height object with integer width, height and a flat row-major data array of grayscale bytes. Use zero passes to move existing vertices only. The per-mesh limit is 1.5 million output triangles, with up to four whole-mesh passes or seven local passes. Splitting alone increases sample density. Visible detail comes from the map or subsequent sculpting.

Use **Body proportions** on a native project with a figure profile. For example, try this batch on NOVA. Ratios range from 0.85 to 1.15 with 1 as the starting design. Undo will reverse a fit. Inspect elbow, wrist and belt clearance after adjustments. This is a rest-pose fitting operation. It does not simulate collisions or tailor arbitrary imported characters.

```json
[{"op":"proportions","values":{"head":1.02,"shoulders":0.97,"chest":1,"waist":1.02,"hips":1.03,"palms":1}}]
```

For a custom Y-up rig, tag the bones and surfaces you intend to fit with a fitZone name. The lower-level refit operation takes an object of zones. Each zone has ascending sections of [height, width multiplier, depth multiplier, vertical offset, horizontal offset]. The last two entries are optional. Values interpolate in rest space. The method expects a translation-only joint hierarchy, locally untransformed custom surface vertices, and automatically computed inverse binds. Keep morphing facial meshes outside the zones and move their parent instead. Rigid primitives follow the fit at their origins. 

```json
[{"op":"refit","zones":{"core":[[0.9,1,1],[1.1,0.98,1],[1.38,0.95,1],[1.46,1,1]]}}]
```

## Rigging, lighting and output

A bone rotates around its local origin. Limit the IK solver with limits of [[minX,minY,minZ],[maxX,maxY,maxZ]] on each ancestor. IK is a finite iterative CCD solve. Check the residual world position with openweld_check, especially for constrained or unreachable targets.

A skin contains bones in parent-first order with a common root first. Omitting weights calculates normalized proximity weights against bone segments. falloff defaults to 2. Explicit weights use one row per vertex, up to four pairs of [zero-based bone index, weight]. Imported skins may include inverse bind matrices. Drive animation through the skeleton. Rigid parts remain ordinary parented meshes in GLB. Weighted rigs export as glTF skins. A skinned surface is normalized to scene root for glTF compatibility.

Materials accept color, roughness, metalness, clearcoat, clearcoatRoughness, transmission, thickness, ior, opacity, sheen, double, emissive and glow. Embed PNG, JPEG or WebP data URIs as map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap or bumpMap. Use repeat [u,v] and flipY as needed. Procedural finish options are Leather, Brushed, Sunburst, Marble, Walnut, Linen, Stone, Ripstop, Webbing, Softshell, Skin pores, Knurled, Scuffed and Hazel iris. Depending on the finish these bake color, normal and roughness maps. Use amount to adjust tint. Explicit maps take precedence.

Lights use power, color and light set to point or sun. Sun direction is from the light’s position to the origin. A camera points down its local negative Z axis. Set fov in vertical degrees. Use the camera ID to render from it. The scene editor preview uses its own orbit camera.

For PNGs choose view or views from iso, front, back, side, left, top and bottom. Use frames and clip for contact sheets, up to 24 tiles. width and height apply to each tile. To compose manually, give position, lookAt and zoom. samples 0 gives the fast preview. Positive samples use a five-bounce GPU path tracer, with denoise true by default. Transparent renders remove the floor. Balanced GPU pacing waits for each path-tracing tile to finish and inserts an idle interval. It is enabled by default. It limits the work queued at once and does not guarantee a GPU percentage. Set balanced to false for maximum throughput. High resolutions and sample counts can still take several minutes. Use samples 0 for review sheets. The path tracer approximates clearcoat by adjusting the primary specular lobe because a separate coat rendered black on the tested GPU. The editor and exported GLB retain the authored clearcoat values.

Native JSON is the editable master. GLB stores geometry, materials and animation, including hidden nodes. GLB readers do not reproduce the editor construction history, studio lighting or every shader exactly. OBJ and STL export visible posed geometry only. STL is unitless. Check watertightness, scale and manufacturing requirements separately. Import supports self-contained, uncompressed triangle GLB, OBJ geometry and STL. OpenWeld exports carry clip timing and control groups in scene extras. The importer recovers these when present and falls back to 30 fps if the timing is missing or invalid. Bake instances, custom shaders, compressed meshes and unsupported extensions first. Topology checks are diagnostics and cannot certify visual realism, rig quality, self-intersection freedom or printability.

## Performance controls and local detail in 1.1

Use `node agent.mjs read scene.json` for the channel names. A channel drives every shape with the same name. Give independent targets unique names. In a native project, the optional `performance.groups` maps each Inspector group name to a list of channel names. A slider change records the value on the current frame. You can send both eyes as a single edit and preserve the other controls on the affected surfaces.

```json
[
  {"op":"channels","clip":"Solace","f":180,"values":{"Blink_L":1,"Blink_R":1}},
  {"op":"channels","clip":"Solace","f":182,"values":{"Blink_L":0,"Blink_R":0}}
]
```

Weights run from 0 to 1 inclusive. A missing channel, an invalid weight or an out-of-range frame rejects the edit. The native document is authoritative for construction, material profiles and subsequent editing.

For concentrated detail, click the intended area in the viewport, then choose **Geometry → Refine mesh → Local sphere**. The picker transfers the clicked point on the posed triangle back to its rest pose. Check the center and radius in local mesh units. The estimate is a worst case. The sphere can affect multiple layers of a mesh, so inspect thin surfaces from the side too.

```json
[
  {"op":"refine","id":"Sleeve_L","levels":1,"region":{"center":[0.184,1.102,0.017],"radius":0.045}}
]
```

The refinement pass identifies matching edges across UV seams by position and splits adjacent faces to fit. It preserves separate UVs and interpolates explicit skin weights and shape deltas. With a height image, displacement fades through the outer 26 percent of the radius. Refinement bakes procedural shapes. Save a copy before a large edit. Coincident vertices on overlapping layers may share a seam.

### High resolution stills

Studio raster renders overlapping tiles for large images. The default tile size is 1536 pixels. The CLI accepts tileSize from 64 through 4096. The final canvas still uses system memory. A single 8192 × 8192 RGBA surface alone takes 256 MiB. Use 7680 × 4320 for a landscape 8K still. Path tracing is limited to 4096 pixels per axis. Contact sheets share a total budget of 8192 × 8192 pixels and 16384 pixels per axis.

```sh
node agent.mjs render NOVA-Solace.openweld.json portrait.png '{"width":7680,"height":4320,"clip":"Solace","frame":275,"position":[0.11,1.607,0.65],"lookAt":[0,1.58,0.05],"tileSize":1536}'
```

The Solace project uses an optional raster material profile for skin, eyes, hair and cloth. The movie uses its own lights, depth of field and shot list. GLB preserves the animation and physical materials. The portrait shader and cinematic setup run in OpenWeld.

## Cloth and motion caches in 1.2

In the scene menu, choose **+ → Cloth panel**. A grid starts one metre above the origin. Set the size in metres, choose an attachment and supply the Z component of wind in metres per second. The editor simulates the selected clip and adds the fabric. To rerun it, use **Cloth physics**, choose the surface and edit the settings. Close the dialog to cancel. Undo restores the previous state. Each wind multiplier acts on the currently stored wind track.

The same operation is available to agents. Apply this batch to a blank OpenWeld document and press Space.

```json
[
  {"op":"material","id":"Ocean","props":{"color":"#fff9ec","finish":"Silk twill","roughness":0.65,"double":true}},
  {"op":"fabric","id":"Banner","mat":"Ocean","width":0.6,"length":0.42,"cols":17,"rows":13,"p":[0,1,0]},
  {"op":"drape","id":"Banner","recipe":{"cols":17,"rows":13,"pins":[0,16],"wind":[[0,0,0,1.2],[35,0.6,0,3.2],[96,0,0,1.3]],"noise":0.35,"self":true,"substeps":6,"iterations":7,"stiffness":{"bend":2.8}}}
]
```

### Pattern and solver

- A fabric panel is a triangle mesh on the XY plane, hanging along negative Y. Optional parent, p and r set its frame. Rows begin at the top. A pin fixes the zero-based index row × cols + column to its animated target. Keep the simulated geometry in metres with unit scale. Grid dimensions count particles, including both ends for an open panel.
- **drape** also works on explicit meshes with UVs and a rectangular pattern. The mesh must cover every grid sample. A wrapped surface uses wrap true and a cyclic column axis. A custom gridIndices array chooses one rest vertex per particle. Optional limits give one maximum distance per particle from the animated surface. A flat pattern takes [width, length] and can have a narrower gather width at the seam. Without flat, the bind pose defines the rest lengths.
- **wind** takes ordered [frame, x, y, z] rows. **noise** adds time-varying gusts. Each entry in colliders is [boneA, boneB, radius] in metres. The capsule follows the two bone origins. A sphere uses the same bone twice. Optional self contacts separate nonlocal particles with a spatial hash. Contacts are discrete. Thin panels, fast movement and small obstacles can still intersect.
- Material fields include mass per particle in kg, gravity, drag, air and contact skin. The stretch, shear and bend fields of stiffness are XPBD compliance values. Lower values produce stiffer links. Bending is approximated with second-neighbour distances. Use more substeps for fast motion and more iterations for tight constraints. The per-panel limit is 16,000 particles. Start small and preview an entire motion cycle.
- On a new bake, supply a complete recipe. On subsequent bakes, omitted recipe fields come from the previous bake. The operation replaces the cache on one surface. To remove the bake, use `{"op":"unsimulate","id":"Banner"}`. Rerun the solve after changing the underlying rig, rest pattern, timing or colliders. Rebuild bindings after topology changes. Solace stores one simulation clip per surface.
- In the Solace scene, try `{"op":"drape","id":"Silk_tail","clip":"Solace","windScale":0.7}`. This preserves the gathered pattern, pins, animated collision capsules and material settings. The two sleeves are Sleeve_L and Sleeve_R. In the CLI or MCP summary, simulations lists mesh IDs and sample counts. A drape batch runs synchronously in the CLI. The editor's Cloth physics dialog uses a worker with cancellation.

### Interchange

The native scene stores signed, quantized local displacement samples per frame, interpolates between them, and refreshes the surface normals and bounds. A UV lattice drives garment surfaces. Guide indices bind generated hair fibres to simulated chains. GLB export converts caches to standard morph tracks, using a bounded temporal basis and a pivoted fallback for long sequences. Viewers that limit the number of simultaneous targets may lose motion. The full physics state, custom shaders and cinema pass stay in OpenWeld. Reimporting the GLB recovers the portable geometry and tracks, without the solver recipe.

## Facial performance in 1.3

Select a node, choose **Face**, then look in **Performance**. **Gesture** adds an expression in the current clip. **Gaze** aims the eyes at a position in world space. The initial position comes from the active viewport camera. Results are ordinary editable keys. Undo restores the previous take.

Save the following array as `take.json`. On a copy of the Solace project, use `node agent.mjs apply NOVA-Solace.openweld.json take.json`. The same operations work through the Agent console or `openweld_apply`.

```json
[
  {"op":"gesture","clip":"Solace","f":44,"attack":3,"hold":1,"release":6,
   "values":{"Blink_L":1,"Blink_R":1},"offsets":{"Blink_R":1}},
  {"op":"focus","clip":"Solace","from":51,"to":72,"fade":4,
   "target":[-0.09,1.64,0.94],"eyes":["Eye_L","Eye_R"]},
  {"op":"gesture","clip":"Solace","f":192,"attack":10,"hold":9,"release":15,
   "values":{"Smile_L":0.7,"Smile_R":0.52,"Dimple_L":0.38,"Cheek_R":0.42,"Tighten":0.31},
   "offsets":{"Smile_R":1,"Cheek_R":2}}
]
```

- **gesture** blends the sampled animation toward each requested value and back using smoothstep. Duration units are frames. Attack and release are positive integers. Hold is a nonnegative integer. An offset shifts one channel in time. Every affected frame must be inside the clip. Multiple edits execute in array order. As with channels, the weights of any other shapes on a keyed object are sampled into the same key.
- **focus** uses the animated parent transform of each eye, a local +Z optical axis and a fixed point in world metres. It bakes rotations at every whole frame in the inclusive range. Fade blends the beginning and end with the previous keys. A point behind an eye or at its origin is rejected. Supply custom bone names in eyes for another compatible rig. The shot builder also accepts an animated target function through the JavaScript aim API.
- **correctives** is an optional array on a mesh node. Each entry assigns a derived shape to a function of other shape weights on the same mesh. Inputs are clamped to 0 through 1. Drivers are evaluated after interpolation and their results are baked at whole frames for GLB. They never appear as editable performance channels. Correctives cannot reference other derived shapes. A sample rule is `{"target":"LidArc_L","mode":"arc","inputs":["Blink_L"]}`. Arc evaluates 4x(1−x), inverse evaluates 1−x, product multiplies the inputs and union evaluates one minus the product of their complements. Each target needs an authored shape delta.
- **Lip controls** include Lip_lift, Lower_drop, Jaw_slide_L, Jaw_slide_R, Seal, Funnel, Dimple_L and Dimple_R. A full Seal offsets the primary opening components at the lip margin. Strong combinations can still intersect. Scrub the result from more than one angle.
- **Portable motion** can be adjusted on each simulated node with `{"op":"set","id":"Silk_tail","props":{"motionBudget":196,"motionTolerance":0.00027}}`. The budget caps the number of exported motion shapes from 1 to 240. Tolerance in metres is the stopping criterion for the residual on the simulation samples. The budget can be reached first. Larger values for the budget increase both file size and viewer requirements. The native scene retains the original caches.

## Tissue, timing and strands in 1.4

On Solace, open **Face** and go to frame 254. In **Performance**, choose **Muscles** in the Controls list. Compare the left and right cheek pads as you scrub back to frame 222. The **Muscles** button bakes coupled motion. **Groom** rebuilds one strand layer. In **Gaze**, enable the lid option to key the upper lids after aiming the eyes. These are also available as agent operations.

Save this example as `response.json` and apply to a copy of the native project using `node agent.mjs apply NOVA-Solace.openweld.json response.json`.

```json
[
  {"op":"recruit","clip":"Solace","from":213,"to":295,"links":[
    {"source":"Cheek_L","target":"Pad_L","rise":92,"fall":163,"delay":22,"gain":0.9,"mix":0.8},
    {"source":"Cheek_R","target":"Pad_R","rise":105,"fall":175,"delay":32,"gain":0.9,"mix":0.8}
  ]},
  {"op":"lidFollow","clip":"Solace","from":213,"to":295,"lag":36,"strength":0.95},
  {"op":"groom","id":"Crown_flow","props":{"density":15,"clump":0.38}}
]
```

### Facial motion

- **recruit** takes a list of channel links. Delay, rise and fall use milliseconds. Gain and bias act on the source before smoothing, then the activation is clamped to [0, 1]. Mix blends that result into the old target. Default values are 0 ms delay, 62 ms rise, 128 ms fall, unit gain and mix, and zero bias. Each link reads from the same pre-edit state. For a cascade, use multiple operations in sequence. The filter runs from frame zero to warm up. Writes are confined to the inclusive frame range. As with all keys, interpolation can affect adjacent unkeyed frames. Bake onto a copy if you want to compare takes.
- **lidFollow** uses mean local eye pitch, a response time in milliseconds and the maximum blink weight to keep full closure. Defaults are Eye_L and Eye_R, Look_down, 36 ms and unit strength. Apply after editing gaze and blinks.
- Nova has independent left and right controls for the cheek pad (Pad), cheek suction (Buccal), jaw tension (Clench) and nostril movement (Flare). Mentalis lifts the chin. Fold_L and Fold_R are computed from the expression. Tune the driving controls for these creases.
- The source includes a chart solver in `src/tissue.js`. Give `tissueField` a rectangle [xmin, ymin, xmax, ymax], a grid step in the same units and a list of bands. Each band pulls a region around an insertion toward an origin using width, distance and optional falloff. The returned function samples horizontal, vertical and thickness displacement. An optional pin(x,y) in [0,1] resists sliding. See `human/malar.mjs` for Nova's attachments. The solver approximates volume response from local area compression. The resulting shapes are baked during scene generation.

### Strand geometry

The groom geometry type stores at least two guides. Each guide has the same number of XYZ points, at least three, ordered from root to tip. Adjacent guides define a strip. The strand count is density times the number of strips. Each strand costs six triangles per section. Seeded variation preserves the existing children of a strip when adding density. Keep the total number of strand samples per layer at or below 1,000,000.

```json
{
  "type":"groom",
  "guides":[[[0,0,0],[0,0.02,-0.02],[0,0.02,-0.05]],[[0.01,0,0],[0.011,0.022,-0.02],[0.012,0.02,-0.05]]],
  "density":24,"radius":0.000045,"frizz":0.00068,"clump":0.43,"seed":19,"sections":16,"spread":0.0012
}
```

The **groom** operation accepts the scalar fields above. Radius, spread and frizz are in scene units, metres in Solace. Clump ranges from 0 to 1. Sections range from 3 to 128. The editor displays radius in micrometres, spread and frizz in millimetres. The gathered locks pivot about a damped attachment. Crown hair follows the head. Free windblown locks have a separate simulation. GLB stores tessellated hair, so retain the native scene to edit guides or density later.

## Full-face simulation in 1.7

Open the Solace project, click **Face** and select **Muscles** under Controls. Orbital_L and Orbital_R control the two sides of the eye region. The OrbitalStop corrections remove this motion during full closure. After you adjust the expression or use the **Muscles** timing panel, click **Simulate tissue** to rebuild the secondary deformation on all 18 surfaces. The solve runs in a worker. Closing the dialog cancels it. Undo restores the previous result.

An agent can apply this example to a copy of NOVA-Solace.openweld.json with the CLI, Agent console or MCP server.

```json
[
  {"op":"gesture","clip":"Solace","f":211,"attack":12,"hold":9,"release":15,
    "values":{"Orbital_L":0.44,"Orbital_R":0.36,"Cheek_L":0.58}},
  {"op":"recruit","clip":"Solace","from":211,"to":270,
    "links":[{"source":"Cheek_L","target":"Pad_L","delay":28,"rise":84,"fall":135}]},
  {"op":"muscles","id":"Midface","clip":"Solace",
    "settings":{"strength":0.69,"stiffness":1,"damping":31,"substeps":4,"iterations":9}}
]
```

- **strength** scales shortening from 0 to 2. Use 0 to isolate the base rig. **stiffness** scales the edge and volume constraints from 0.15 to 5. **damping** controls velocity decay per second from 0 to 300. **substeps** and **iterations** each accept 1 through 12. Omitted values keep the previous setting.
- The solve uses the mesh’s muscle recipe and the full clip. Keep one keyed take per muscle surface since baking replaces that mesh’s internal deformation basis. Retain a separate project per take. Run the operation after changing the source channels. The baked modes are hidden in the channel list. Their signed values carry shape corrections in the native project and GLB.
- In the source, `src/fascia.js` solves a block of tissue for each patch. The bottom layer and outer walls remain fixed. Fibres pull against attachments. Compliant constraints resist stretch and preserve signed tetrahedral volume. `human/facialVolume.mjs` defines the curved grid, contact masks, surface bindings and 29 contractile bands on each side. Rebuild the model after modifying the recipe in source.
- The 3D response is an additive deformation on top of the larger facial movements. An orthogonal basis of 18 shared modes approximates the free surface. See `muscles.stats` on Midface for minimum and maximum volume ratio, peak displacement and the measured reduction error at the lattice samples. A flipped tetrahedron rejects the edit.
- `Midface` owns a single curved volume from forehead to chin. The solver applies the same frame weights to every linked surface. Each binding can reference a row of another surface to preserve a seam or bind a lash to its root. The masks reduce relative motion near the lids and lip edges. The original correctives still drive contact.
- The **Muscles** control group adds InnerBrow_L, InnerBrow_R, CornerDown_L and CornerDown_R. The timing panel can couple the inner and outer brow, the brow knit and mouth corner, or the cheek and lower lid. The editor and CLI bake the same state. A zero contraction removes the extra simulated motion.
- Keep the surface order and vertex indices stable during a bake. If you retessellate a surface that owns a seam, update the binding offsets in the generator and regenerate the project. Prefer changing the source recipe before attaching the volume.
- Solace stores the performance at 24 keys per second. Its clip uses `"interpolation":"monotone"` for linear segments. The engine uses Hermite curves with slope limits, then evaluates corrective shapes. Step and smooth segments keep their own easing. The film samples every half frame. Frame 246 in Studio corresponds to frame 492 in the movie.
- The motion viewer measures movement at 58 landmarks per side. Select any region, then choose **Movement** or **Tissue only**. The former measures the distance from the local rest pose. The latter isolates the extra displacement from the volume. Skin response tracks signed color changes in the selected region. The remaining meters show control weights across the whole face. **Vectors** projects the motion onto the rendered image and hides the overlay during the rear shot. Regenerate the viewer after changing a take.

## Gathered hair

`src/locks.js` sweeps an elliptical section along each 3D guide path using parallel transport. Chignon_0 through Chignon_14 describe the folds. Twist_0 through Twist_14 contain escaping fibres. Try this edit on a copy of the scene.

```json
[
  {"op":"groom","id":"Chignon_4","props":{"density":16,"clump":0.29}},
  {"op":"groom","id":"Twist_4","props":{"density":5,"frizz":0.0016}}
]
```

For a new silhouette edit the millimetre paths in `human/groom.mjs`. The Gather joint lags behind the head during a turn. Tendril_0 through Tendril_5 each carry a separate free end. Their rest frames sit under the elastic and their rotation tracks contain wind and angular lag. The rendered hair also uses a 64³ density field in attachment space for self-shadowing. The portable GLB preserves geometry and joint motion with standard materials. The custom density shader stays in OpenWeld.


## Smile and skin controls in 1.7

The editor’s **Smile** and **Skin** buttons are in the Performance panel on Nova. Key a smile, then run **Simulate tissue** to rebuild the shared muscle modes and update circulation. **Skin** alone recomputes the color chart from the current animation. Undo restores the previous settings and chart.

An agent can run these operations in one transaction on a copy of NOVA-Solace.openweld.json. This example adds a restrained smile before Nova turns.

```json
[
  {"op":"smile","clip":"Solace","from":5,"to":65,"intensity":0.51,"lead":0.027,"laugh":0.26},
  {"op":"muscles","clip":"Solace","id":"Midface"},
  {"op":"dermis","clip":"Solace","settings":{"circulation":1.08,"pulse":0.72,"recovery":0.84,"rate":68,"oil":0.88,"texture":1.03,"scatter":1.14}}
]
```

- The smile overlays the current take with its original endpoints. It works on linked Smile_L and Smile_R channels and adds available cheek, eyelid, lip roll, stretch, jaw, brow and breath responses. Use at least eight native frames. Intensity and laugh range from 0 to 1. Lead ranges from −0.1 to 0.1 of the duration. Positive values start on Nova’s right. The left and right phases shift in opposite directions.
- Stretch_L and Stretch_R draw the corners sideways. Roll_L and Roll_R turn the lip margin. They have separate muscle attachments. The outer jaw and midface use matching edge displacements and common normals beyond the mouth corners. Keep the shared vertex ordering intact when modifying these patches.
- The skin bake expects Nova’s Brow_and_lids, Midface and Lower_lip_and_jaw meshes in the original local coordinates and a clip of at most 3,600 intervals. Run it after editing the animation. The muscles operation refreshes an existing skin chart automatically. Use dermis separately for settings changes. Rate accepts 35 to 160 beats per minute. Recovery accepts 0.1 to 4 seconds. Other controls accept 0 to 2.
- The renderer uses a 32 × 44 chart per native frame. Triangle area change drives a pressure response. Pressure, expression effort and recovery determine local coloration. The pulse affects the final shading. Oil, texture and scatter set the surface highlights, pore relief and light spread. The full screen-space scattering pass is in the film renderer. The models are artistic approximations.
- Select **Skin response** in the motion player to inspect projected landmarks. The signed index is a sampled chart value before lighting, pulse and artist color mixing. Positive values indicate relative warming, negative values indicate blanching. It has no medical interpretation. The CSV includes both sides.
