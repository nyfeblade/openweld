# OpenWeld

OpenWeld is a local 3D authoring studio with a versioned JSON scene format. An agent can read a scene, change it in one transaction, evaluate poses, inspect rendered images and export the result. The editor and the agent use the same geometry and motion code. No login, API key, cloud renderer or bundled language model is involved.

## CAD parts and drawings

Choose **CAD parts** on the left of the 3D workspace. Start with a blank scene for a new assembly. The sketch uses millimetres in local XY and extrudes along positive Z. One millimetre equals one viewport unit. CAD coordinates [X, Y, Z] map to scene [X, Z, −Y].

1. Choose a centred rectangle, a circle or a polygon. For polygons, **Draw points** starts a new outline. Click around its perimeter, then close the profile. Edit exact XY coordinates in the list. Omit the closing vertex.
2. Click in the sketch to drill through the part. Each row gives X, Y and diameter. Use up to 64 holes, clear of each other and the edge. Origin and depth are in mm.
3. **Build solid** creates a selectable part. Reopen **CAD parts** and select its name to change the dimensions. The saved project contains the profile, local volume in mm³, surface area in mm² and a display mesh. Save the project JSON to retain the editable profile.
4. **Profile DXF** saves the flat local contour, round holes and optional dimensions. Disable **Include dimensions** for clean geometry. **Part STEP** exports a single part. The main export menu offers **STEP assembly** for a scene of dimensioned parts. STEP uses analytic solids with placement and finish colours. Rebuild after direct mesh edits. Change dimensions instead of applying non-uniform scale.

Open a STEP, STP, IGES or IGS file through **Open / import**. OpenWeld tessellates the available surfaces for viewing, transforms, animation and mesh exports. The tree follows the component groups and colours supplied by the reader. Original feature history and constraints are unavailable. Save as OpenWeld JSON to keep scene changes. OpenWeld embeds the original exchange file in the project and returns it byte-for-byte for unchanged assemblies in their original format. For STEP files with one uniquely matched closed solid per imported body, you can also move, rotate or uniformly scale the components, combine them with new parts and export STEP again. This creates a flat list of solids. Ambiguous matches, directly edited meshes and mixed surface assemblies cannot be rebuilt this way. There is no IGES writer for changed geometry.

```sh
node agent.mjs init mount.json blank
node agent.mjs cad mount.json '{"action":"part","name":"Plate","profile":{"shape":"rectangle","width":96,"height":56,"radius":6,"depth":6,"holes":[[0,0,24]]}}'
node agent.mjs cad mount.json '{"action":"part","name":"Collar","position":[0,0,6],"profile":{"shape":"circle","diameter":36,"depth":12,"holes":[[0,0,24]]}}'
node agent.mjs cad mount.json inspect
node agent.mjs export mount.json Mount.step
node agent.mjs export mount.json Plate.dxf '{"part":"Plate"}'
node agent.mjs import reopened.json Mount.step
```

Use `openweld_cad` with `action` set to `inspect` or `part`. Supply the current `revision` on edits. Include `id` only to replace an existing profile. Supply polygon vertices as `points`, for example `[[0,0],[40,0],[30,20],[0,20]]`. For `openweld_export` use `name` with the desired extension, optional `part` and optional `dimensions` for DXF.


## Realism review

Try the examples **Midnight · Anglerfish** or **OpenWeld · Prism** from the project menu. Press `/` for command search. Drag a panel edge to resize it or double-click to reset. Choose **Realism review** for the selected project. **Plan** suggests modeling steps, **Review views** inspects the current scene, and **Run repairs** stores the brief and applies compatible changes in one undo step. A selected mesh supplies a default close-up when the saved brief has no focus.

### Feline reconstruction

Open **Photo fit → Build feline head**, or choose **Feline reconstruction** in the project menu. You can start with an empty scene. Reconstructing creates a separate preview. **Open result** replaces the active scene in one undo step. The project contains all the photos, including check views. Keep a copy before sharing.

1. Choose two to eight cropped photos. Keep two or more fit views with different angles. Mark at least six fixed points in each photo and five in common. Use the four eye corners, the bottom of the nose and the two nostrils first. Add the chin, centre of the upper lip and whisker pads where visible. Left and right follow the picture. Choose an outward direction under **Outline** and click where a straight line with that normal touches the skull. Skip the ears and whiskers.
2. Estimate yaw and pitch. Positive yaw puts the camera on the right. Positive pitch looks down. The eye corners initialise roll and scale. **Track from previous** uses a local image pyramid with forward and reverse checks. Review amber suggestions and replace them by clicking. The tracker is intended for nearby frames. Large pose changes need manual marks.
3. Mark upper and lower lids, pupils and ear positions for individual expressions. **Trace** accepts extra points along each eyelid from the inner corner toward the outer one. Exclude the corners. A traced lid overrides its single midpoint. **Check only** registers a camera on the shared head in the first pose. Check frames do not drive the common shape, expressions or colour solve.
4. Choose **Reconstruct**. A feline anatomical prior supplies the initial surface. The solver triangulates shared points, jointly adjusts the cameras and shape, updates silhouette contacts and rejects uphill steps. It estimates exposure, blends visible colours into one coat, and uses local contrast to guide strand direction. The static groom includes a gravity bend. Pinna shape, lid openings, iris colour and pupil position can vary across exposures. **Refine colour** tests bounded colour corrections against fresh renders of the fit views. It keeps only improvements in combined tone and edge agreement.
5. Compare the matched views and orbit the head. **Clay** removes colour and hair. **Edge differences** highlights local gradient discrepancies. The report includes landmark and outline errors in pixels, fit history, and the current matched image correlations. The measurements describe the annotated shape controls and the rendered pixels. They do not measure identity. Pose changes, focus and lighting affect scores. Unseen surface depth and colour are estimates.
6. Adjust **Shape, eyes and fur** and reconstruct again. Signed shape controls act relative to the fit. The new scene contains the head, nose and mouth, whiskers, ears, eyelid rims, irises, corneas and cameras. The expression controls use relative vertex and pigment changes. The matched preview uses a soft lighting rig and models reflections on a spherical tear film. Other viewports may light the scene differently. Projects with many large references can exceed browser storage limits. Use **Save project** for a local file.

### Photo fit

Select an unskinned mesh in a still pose and choose **Photo fit** in the left sidebar. The fit works locally. Saving a project with references embeds the photos in its JSON, including when that project is shared. A GLB export omits the photos, measurements and procedural coat.

1. Frame the subject and choose **Add photo**. Under **Landmarks and contours**, click a stable feature in the model to create a pin. Click the corresponding point in the photo. Each pin refers to a vertex, so keep the topology fixed after marking it.
2. Adjust yaw, pitch and roll in degrees to approximate the next camera. Select an existing pin by name to mark the same point in another photo. Use six or more well-spaced, visible points per view. Skip occluded features. A contour mark constrains the outermost extent of the selected mesh in the indicated direction. Use it on the outside silhouette, avoiding concave edges and fur tips.
3. Choose **Fit cameras & shape**. One view registers a camera and preserves the current shape. For a common shape, use at least two fit photos from different angles with four or more shared points and sufficient parallax. New projects use up to 24 named morph targets from the selected mesh. The shape weights apply to all meshes sharing these names. Meshes without targets support registration and sparse reconstruction. Work on an unkeyed pose because animation keys can override the fitted rest weights.
4. Enable **Check only** for a view to exclude it from the shared shape, triangulation and subsequent colour sampling. Its own pins still register the camera and any configured expression controls. Those fitted parameters limit how much the check can tell you about anatomical accuracy.
5. Compare the neutral and fitted projections with **Before fit**, **Errors** and **Overlay**. White rings and bars mark observations. The coloured dots show where the model lands. The table reports unweighted root mean square distances in source pixels for fixed points, moving points and contour tangents separately. Contours use signed distances along the specified normal. The solve discounts outliers and uses prior constraints, so individual errors can increase.
6. For an indexed mesh with an embedded diffuse texture, **Sample colour & light** estimates a directional light and blends smoothed colour corrections into visible vertices. It replaces vertex colours on that mesh when saved. Re-sample after changing pins or excluding a photo, then save and reopen to view the correction. Shadows and highlights may affect estimates. **Save to project** records the change in undo history. Save a project copy to keep it on disk.

**Agent use.** Run a read-only fit of a project with saved pins using `node agent.mjs realism scene.json '{"action":"photoFit","photoIndex":0}' comparison.png`. The same arguments work with `openweld_realism`. The index starts at zero. Set `proof` to `false` for a numerical run without a browser and `detail` to `true` for per-point deviations and sparse 3D positions. Applying a fit requires `commit` set to `true` and the current `revision`. Only geometry weights and fitted camera data change. Colour sampling is available in the editor.

**Authoring.** The scene's `portrait` section holds a local frame, a list of positive and optional negative morph name pairs, mesh vertex indices and observations for up to twelve views. The solver uses perspective cameras, a shared bounded shape and per-view mobile features. Camera seeds contain yaw, pitch, roll, horizontal and vertical offsets, image width at the frame origin and camera distance. All lengths are in local frame units. A point observation uses top-left pixel coordinates and an optional confidence weight. A named subset such as `"focus":{"name":"Muzzle","points":["Nose","Mouth","Chin"]}` reports its error separately. That subset does not change the observation weights. Moving points use `mobile` and `articulation` entries in each view. The fitted 3D points are ray intersections in scene coordinates. Scale comes from the starting model.

The feline controls in `src/realism/feline.js` expect a compatible head in a common local frame with the muzzle along positive Z and Y up. Nose, jaw, ear and lid controls have separate influence masks. Eye construction uses an inset iris with a refracting cornea. Optional `fur.fibre` values for `undercoat`, `clump` and `scattering` range from 0 to 1. The viewport and Photo modes approximate directional single scattering on individual strands. Other renderers may use a simpler material.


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

`terrain` builds a Y-up height field. Try **Lit terrain** in the Production lab. For static landscapes set `geo.lighting` to `{"sun":[0.7,0.22,-1],"strength":0.8,"albedo":[0.42,0.32,0.17],"bounces":2}`. The terrain bakes horizon occlusion, sun visibility and diffuse color transfer into vertex colors for GLB. Use a positive sun Y, linear RGB reflectance and strength in 0–1, and zero to four bounces. The calculation considers only this height field in local coordinates. Other meshes and animated lights require runtime shading. `arbor` builds tapered branching forms. `scatter` accepts field, street, shoal and ring patterns with `min` and `max` scales, a `region` and a source geometry. Try Patina, Oxidized iron, Fingerprint or Crackle glaze finishes. Director `grade` supports `shafts` and `caustics` from 0–4, `drift` from 0–1 and `shadows:false`. These lighting effects appear in the film render.

**Surveyed and eroded terrain** uses the same terrain geometry and lighting controls. Supply `elevation` as a flat list of (segments + 1) squared samples in scene units, row-major from negative Z to positive Z with X changing fastest. The grid replaces the noise height. Use `erosion` with either source. Heights, rainfall depth and horizontal distances must use the same units. The following recipe applies 16 passes of erosion and one bounce of static lighting.

```json
{"op":"add","node":{"kind":"mesh","id":"Valley","mat":"Porcelain","geo":{"type":"terrain","size":[220,200],"segments":128,"relief":38,"span":65,"seed":75,"erosion":{"iterations":16,"rain":0.034,"capacity":1.29,"abrasion":0.21,"talus":0.94,"creep":0.1},"lighting":{"sun":[0.62,0.55,-1],"bounces":1}}}}
```

The solver routes rainfall along the steepest of eight directions, transports sediment, deposits material as capacity drops and settles loose slopes. Use 0–128 iterations and at most 67,108,864 cell passes. Rain ranges from zero to the larger grid interval, capacity from 0–4, abrasion from 0–1 and creep from 0–0.2. Talus is the nonnegative rise over run at which slopes start to relax. Inspect the resulting silhouette at your delivery resolution. The solver is a visual model for art direction.

For offline processing, `src/lab/erosion.js` exports `decodeTerrain(pixels, width, depth)` for Terrarium RGB or RGBA bytes and `erode(heights, width, depth, {dx, dz, ...options})` for rectangular grids up to 4,194,304 samples. Output includes a new height field in `elevation`, per-cell accumulated flow in `runoff` and packed linear `rgba` bytes. Red and green store the X and Z surface normal components remapped to 0–1. Blue stores flow on a log scale and alpha encodes multiscale convexity. The maximum terrain mesh resolution is 512 segments. Resample larger sources for the editable mesh, keeping a dense texture for shading. Keep source licenses and credits with the project.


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

## Cinema

Direct a story in **Sound → Director**. Start by naming what someone wants, what stops them, the choice they make, and what that choice costs. Give an object or line from the opening a new meaning in the ending. Block the action in a regular animation clip before adding close-ups. A single project runs up to 180 seconds. For longer films, use one project per reel.

1. **Cast** links an actor to animated node IDs and an optional voice track. Use a head or body pivot facing local +Z with Y up, a blink group centered on the eyes, a mouth centered on the lips, or a jaw with an X hinge. Only link controls the character actually has. Set height in scene units. Use separate tracks for separate speakers.
2. **At playhead** adds an acting beat. Write what changes, select a gesture and optionally choose a gaze target. Time a listener's reaction before their reply. Use `still` to suppress the added motion, including blinks. Existing clip animation continues. Jaw rotation and mouth stretching follow measured voice energy. This works especially well for stylized characters. It does not identify phonemes.
3. Choose a shot size on beats that deserve a cut. In **Production lab → Review**, run **Plan shots**. Inspect the proposal before applying it. Applying it replaces the camera keys. **Review edit** reads timing, repeated camera setups, overlapping lines and missing bindings without changing the scene.
4. Choose a lighting preset, then refine the key, rim, contact shadows, bloom and grade. Use **Focus on** independently of **Follow**. For a rack focus, keep the camera still and set different focus nodes on two keys without a cut. Focus × trims each distance.
5. In Sound, set **Mix role** on each channel. On the master enable **Match dialogue takes** for uneven sample recordings and try **Music ducking** at 4 dB. Listen for breathing room and an uninterrupted bed of room tone at cuts. Inspect and audition the mix before exporting with Studio sound.

### Agent example

For a quick first pass on a conversation, link each head to a track with role `dialogue`. Send `{"action":"film","fromDialogue":true,"coverage":true,"look":"portrait"}` or use **Draft from dialogue** in Production lab. The draft uses cue starts, pauses and speaker changes to plan listener reactions, close-ups and two-shots. It cannot infer a line's meaning. Review the proposal before applying it, since it replaces acting beats and camera keys. Select an acting marker on the timeline to jump to that gesture and refine it.

For a staged scene with two heads named Keeper and Courier and a prop named Ticket, send this to `openweld_review`. The proposed camera moves follow the blocking and keep the first pair's screen axis. The cast and beat lists replace their respective lists only when supplied.

```json
{
  "action":"film","coverage":true,"look":"dusk",
  "actors":[{"id":"Ada","head":"Keeper","height":1.7},{"id":"Kit","head":"Courier","height":1.4}],
  "beats":[
    {"time":0,"actor":"Ada","frame":"pair","lookAt":"Courier","intent":"Wait for the fare"},
    {"time":3,"actor":"Kit","frame":"insert","lookAt":"Ticket","emotion":"doubt","intent":"Offer an expired ticket"},
    {"time":5.4,"actor":"Ada","frame":"close","lookAt":"Ticket","emotion":"concern","intent":"Recognize the handwriting"},
    {"time":8,"actor":"Kit","frame":"medium","emotion":"relief","intent":"The gate opens"}
  ]
}
```

Check the proposal, then send the same request with `apply:true` and the latest `revision`. Supply just `{"action":"film"}` to inspect an existing edit. Use `openweld_studio` with `view:"director"` for the cast, beats, camera keys and channel roles. Use `openweld_review` camera for sight lines and `openweld_preview` with `filmTime` just before and after each cut. Inspect headroom, gaze direction and whether the action reads without dialogue. Rework the keys, gestures and audio before exporting. A clean report is no guarantee the story works.

- `production.actors` takes up to 24 unique IDs with optional head, eyes, jaw, mouth, track, height and strength. `production.beats` takes up to 512 entries requiring actor and time in seconds. Optional fields are duration, intent, strength, lookAt (node ID), emotion (listen, concern, surprise, doubt, resolve, relief, still), and frame (wide, pair, medium, close, insert). Coverage needs a head, takes up to 256 framed beats, starts at zero and uses lookAt for inserts. Set the other actor's head as lookAt to choose a partner.
- Set track `role` to dialogue, music, effects or normal. Set `production.levelVoice` to match active sample levels within roughly ±6 dB. `production.duckDb` takes 0–18 dB. Active dialogue drives a smoothing envelope on music. Effects keep their original balance. Export stems together to retain this interaction.
- `look` accepts daylight, dusk, moonlight or portrait. Each writes editable `production.grade` values. `cinema:true` locks the lighting direction and enables diffusion, contact shadows and color controls. Set keyTint and rimTint to six-digit hex colors. Set azimuth in degrees, contrast 0.5–1.8, saturation 0–2, temperature −1–1, split 0–1, contact 0–3, vignette and streaks 0–2, grain 0–0.1. Set shutter in degrees 0–360 and integer samples 1–8. Try 168 degrees with 3 samples at 24 fps. Preview playback uses one time sample for responsiveness. Rendered stills via filmTime and MP4 exports accumulate subframes within each shot. More samples cost more render time.
- Cast animation, focus, graphics and lighting are Director effects. Keep the native project for revisions. GLB exports the underlying clip. Use `openweld_export` with `{"name":"scene.mp4","mode":"director","sound":"studio","fps":24,"width":1920,"height":1080}` for picture and sound.

## Director

Open **Stillwater**, **Vanta 35** or **Aurelia** from the project menu. **Sound → Director** puts the camera above the score. Select the numbered keys to jump between lenses. Move the playhead and choose **Key** to interpolate to a new view, or **Cut** for a hard switch. Edit aim, vertical field height in scene units, yaw, tilt, roll, vertical field of view in degrees, focus distance multiplier, blur and exposure. With Follow set, aim is an offset from the animated node’s world origin. Use **Lighting** for sky colors, fog, bloom, environment and lights. Preview and export from **Video → Director** or use **Sound → Export** for the studio mix.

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

## Game assets

Open **Export → Game assets · ZIP** or ask `openweld_export` for a ZIP. This exports the scene as an asset to import in a game engine. Use HTML export separately to play an OpenWeld game.

```json
{"name":"creature.zip","gamePack":true,"triangleBudget":55000,"optimize":true,"sprites":true,"directions":8,"count":12,"width":128,"height":128,"outline":true}
```

```sh
node agent.mjs init fish.json anglerfish
node agent.mjs export fish.json fish.zip '{"gamePack":true,"triangleBudget":55000,"optimize":true,"sprites":true}'
```

- Unzip and import `model.glb` as glTF 2.0 with embedded images, Y up, distances in metres. Cameras and scene lights are removed. Add your engine's lighting and collision. Test clip transitions, root motion and scale against a known object. Key performances that should play in the engine. Director staging, film grading, overlays and effects stay in OpenWeld.
- Read `manifest.json` or the `game` field of the agent result. A fresh glTF reader checks the exported binary, including bounds, finite mesh data, skin influences and sampled poses. Check warnings, material extensions and poses in the target engine. Profile on the intended hardware.
- The default triangle budget is 100,000. Set your own per asset. `optimize:true` reduces eligible indexed meshes on an export copy. It keeps borders and vertex attributes, including skin weights. Morph surfaces, simulation caches and other protected geometry can leave a model over budget. Review silhouettes, joints and shading at the intended viewing distance. Texture resolution stays unchanged.
- `sprites:true` adds transparent `sprites.png` and `sprites.json`. Slice top-left pixel rectangles, pick one angle row, advance columns at `playbackFps` and use the normalized pivot. The atlas is rendered from the source scene. Select a sprite clip with `clip`. GLB carries all keyed clips.
- A Sound production with tracks adds `mix.wav` (stereo PCM, 48 kHz, 16-bit) and authored captions are included as WebVTT when present. Set `audio:false` to omit that material. Audition loop seams. Use individual Sound exports for interactive effects.

For an independent check in a source checkout, install Godot 4 and run `npm run check:godot -- fish.zip`. Set `GODOT` to its executable path if needed. The check imports into a temporary project and compares mesh, skin, bone, clip, audio and atlas data against the manifest. It reports textured surfaces and samples bone motion. Inspect the result visually and test performance in your own scene.

## Final assembly and mastering

Open **Export → Finish film** from the editor or Sound. Start with the current project, then add projects saved with Sound. Arrange chapters, set source in/out times, dissolve into a reel and adjust its gain and audio fades. **Play** auditions the assembled master with a reduced-resolution preview. **Save edit** builds a ZIP containing the edit and source projects. **Open edit** restores it. Render caches stay separate.

An agent can call `openweld_export` with this example. The active scene needs a production. The output stays in the exports folder.

```json
{"name":"final.mp4","finish":{"reels":[{"scene":"@current","title":"Arrival"}],"captions":[{"start":0.25,"end":1.7,"text":"[Waves]"}],"captionMode":"track","language":"eng","master":{"target":-16,"ceiling":-1.5}},"sidecars":true}
```

For several projects, save an edit such as `Cut.finish.json`. Put project files under its folder for the CLI. With MCP use paths relative to the workspace, including for references inside the edit. Use `"finish":"Cut.finish.json"` or supply the object inline.

```json
{
  "width": 1920, "height": 1080, "fps": 24,
  "reels": [
    {"scene":"dock.openweld.json","title":"At the dock","in":0.5,"out":6,"fadeIn":0.1,"captions":"dialogue"},
    {"scene":"sea.openweld.json","title":"At sea","dissolve":0.5,"gain":-2,"fadeOut":1.2}
  ],
  "captionMode":"track", "language":"eng", "captionFile":"film.srt",
  "master":{"target":-16,"ceiling":-1.5}
}
```

```sh
node agent.mjs finish Cut.finish.json delivery.mp4 --sidecars
node agent.mjs finish Cut.finish.json levels.json
```

- Up to 64 reels and 15 minutes, 16:9 through 3840 × 2160, at 24, 25, 30, 48, 50 or 60 fps. Times are seconds. Trims and dissolves snap to frames. An incoming dissolve blends the picture and crossfades audio at equal power. Chapter boundaries fall at dissolve midpoints. The MP4 carries chapter metadata. Player support varies.
- Import plain SRT or WebVTT, type cues, or set `caption` on dialogue cues and choose **From dialogue cue text**. No transcription is required to export a movie. A reel accepts a `captions` array, SRT/VTT text, or `"dialogue"`. The default reads `production.captions`. Source cues follow trims. Whole-film `captionFile` or inline `captions` stay on the final clock. Overlaps stack. Choose `track` for selectable text, `burn` for visible subtitles or `off` to omit the MP4 track. Use a three-letter language code. SRT and VTT files carry plain text.
- Mastering uses 48 kHz stereo, K-weighted gated loudness and 4× peak estimation based on [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770). Choose −36 to −9 LUFS and −12 to 0 dBTP. Gain is capped at +18 dB. The linked limiter leaves 0.4 dB for AAC. Check report notes and remeasure encoded deliveries when a strict ceiling matters. Report readings describe PCM before encoding. Use `master.enabled:false` to measure without normalization or limiting.
- MP4 requires browser H.264 and AAC support. The sidecar option writes a 24-bit WAV, master report, and SRT and VTT when cues exist. Target .wav, .json, .srt or .vtt individually for browser-free CLI export. Keep output filenames separate from sources.
- For straight cuts of whole reels, optionally supply a `picture` path per reel pointing to an original matching OpenWeld MP4. This reuses AVC samples and remixes audio from projects. All caches must have matching settings, frame counts and codec configuration. Verify that the caches match the latest visual edits. Remove them for new renders, trims, dissolves or burned text.

## Sprite sheets

Choose **Export → Sprite sheet** to sample one clip. Rows rotate the model around Y with the camera and lights fixed. Columns share the framing of the entire animation and omit the duplicated loop end. Choose orthographic or perspective projection, studio, flat or banded shading, edge thresholding, an outline and optional palette. Preview the sheet and save a transparent PNG or a ZIP with pixel coordinates, angles and frame numbers.

For agents, call `openweld_preview` with `{"sprites":true}`. Use `openweld_export` with `{"sprites":true,"name":"swim.zip","width":96,"height":96,"directions":8,"count":8}`. Width and height are per cell. The ZIP contains `sheet.png` and `sheet.json`. Inspect each cell's visible pixel count and edge contacts. Increase `padding` if the outline touches a cell edge. Use `frames` to choose specific sample frames, `startAngle` and `step` in degrees to change heading order, or `elevation` for a high angle. To hide captions on a regular multi-view preview set `labels:false`.

```sh
node agent.mjs init fish.json anglerfish
node agent.mjs export fish.json sprites.zip '{"sprites":true,"shading":"banded","bands":4,"outline":true}'
node agent.mjs render fish.json flat.png '{"projection":"orthographic","shading":"flat","view":"front","transparent":true}'
```

## Sound studio

### Foley Lab

Open **Sound → Foley Lab** to edit an effect against the scene. If a project contains multiple effects, select the cue first. **Create → New effect** adds another cue. For a film without a 3D scene, use **Load clip** to attach a local video. Its audio stays muted. Reattach it when reopening a standalone project file.

1. Set **Start** on the project timeline. Choose **Timing** to set a length of 2–30 seconds and a frame rate of 12–120 fps. Step through the picture with the arrow keys and turn on **Snap** to move a layer by whole frames.
2. Add up to 16 layers. Choose a sound source, import audio or use **Learn material** on an isolated tap. **Follow motion** analyzes a region of the picture and can shape the level or place impacts at motion peaks.
3. Draw the amplitude envelope. Set the pitch and stereo position, then solo a layer to hear its contribution. **Lock take** preserves a sound when **New take** varies the remaining layers.
4. Enable **Full mix** to audition the result through the project mixer. **Add to Sound** or **Update cue** places a stereo render and its editable design in the same cue. Use Sound’s undo command to revert the change.

**Save** inside Foley Lab writes a `.foley.json` design. **Export** offers the rendered sound, layers, variations and reusable library assets. Save in Sound to keep the entire OpenWeld project, including any imported audio.

Try the [Stillwater project](https://nyfeblade.github.io/openweld/stillwater/). Choose **Foley Lab**, solo **Blade entry** and listen at frame 56. Switch to **Blade lift** at frame 87 to hear the runoff. The [showreel project](https://nyfeblade.github.io/openweld/reel/) uses the finished cut as a video reference at 30 fps.

### Sampler, speech and MP3

**New audio session → Create → Sampler** prints a playable instrument at the playhead. Type a short English phrase, set speed, MIDI root and vocoder mix, then choose **Add at playhead**. The offline voice uses the CMU Pronouncing Dictionary, a formant synthesizer and a 25-band vocoder. It spells unfamiliar words and reads digits individually. Keep phrases under eight seconds. A source track can replace the synthetic voice. Use its offset to select up to eight seconds of audio.

**Break slicer** uses the built-in drummer or up to 16 seconds from a track. Set the original BPM. The sampler changes speed and pitch together to fit the session. Each number selects one sixteenth note, starting at 0. For reversal, −1 selects the first slice backwards and −2 the second. Enter up to 48 steps. A repeated slice reuses its key. **Turntable** uses the same sources for scratches. Instruments print their sample data into ordinary editable tracks, which stay playable after the original recording is removed.

**Build Cut the Power** creates the 100-bar, 168 BPM arrangement from scratch. It replaces the audio tracks after confirmation. Undo restores the previous session. The arrangement includes the kit performance, slices, scratches, synthesizers, speech and automation. For long sessions, export stems one track at a time if a ZIP exceeds the 1080 track-second budget.

```sh
node agent.mjs init song.json blank
node agent.mjs sound song.json '{"action":"resample","recipe":{"kind":"power"}}'
node agent.mjs export song.json master.mp3
node agent.mjs export song.json master.wav
```

Use `openweld_sound` with `action` set to `catalog` for all instrument names. For edits use `resample` with the current revision and a `recipe`, for example `{"kind":"vox","text":"Bring it back","wet":0.6}` or `{"kind":"break","source":"drums","offset":1,"order":[0,1,2,3,4,4,-5,-1]}`. Set `replace` to true outside the recipe to allow the complete song to overwrite existing music. Stereo MP3 uses bundled LAME at 48 kHz. The editor exports at 320 kbps. The CLI and `openweld_export` also accept `bitrate` of 128, 192 or 256.


### Producer and model exchange

Open **Sound → Producer** to compare two editable takes. This runs locally, including the composer, instruments and mix analysis. You can use the studio on its own or connect a model.

1. Select **New score** or **Current mix**. For a new score choose a lead, tempo, seed and form. Each section lasts four bars. Try `intro verse hook break hook outro`. In a current mix, protect any tracks you want left alone.
2. Pick a direction or adjust the six controls. The direction box looks for words such as *warm*, *bright*, *sparse*, *varied*, *forward*, *bigger hook*, *deep*, *dry* and *lush*. Individual sliders override the corresponding keywords. A model can interpret more detailed instructions through Model exchange.
3. Click **Produce**. The editor renders A, plays requested changes into a new take and checks up to four automatic mix passes. A pass is kept if its measured distance to the mix targets falls without increasing clipped samples. Explicit creative changes are retained in B for your judgment. Manual skips the automatic passes.
4. Use the green play button or Space. Switch with A and B while playing or click a section to seek. The two streams run in sync. The louder take is attenuated to match whole-song stereo RMS for this comparison. The exported music retains its mastered level. The timeline and its blue transport still play the saved arrangement.
5. **Use take** copies the selected production to the timeline in one undoable edit. Save your project. The preview pair is temporary. **Prefer A** and **Prefer B** separately update a six-number preference profile in local browser storage. Reset the direction to use the profile. **Forget** clears the stored values.

**What the meters mean**

The report includes stereo peak, RMS and relative energy in three approximate frequency bands. Lead is the ratio in dB between the estimated lead and backing track powers before master processing. Hook lift is the mean hook RMS in dB minus the mean verse RMS in dB. A dash means there is no comparable part or marked section. The mix targets vary with genre. They describe technical goals, and the listener decides which version sounds right.

**Use a model through files**

Open **Model exchange** before producing to download a composition brief. After producing, the brief contains a comparison and editable note data near your playhead. If the model handles audio, include **A/B WAV**. The excerpt contains up to eight seconds of A, 350 ms of silence and the same passage of B. OpenWeld does not upload files. Paste the JSON answer into Model reply and preview it. A response such as the following uses B as the starting point for another comparison.

```json
{"choice":"B","reason":"Give the melody a little more room.","revise":{"controls":{"space":0.35,"presence":0.2},"rounds":2}}
```

**Use a tool-capable agent**

Call `openweld_sound` with `action:"listen"` to inspect the current render and score. The following read-only request makes a fresh comparison.

```json
{"action":"produce","producer":{"source":"new","ensemble":"acoustic","lead":"solo","form":["verse","hook","outro"],"seed":77,"direction":"warm, varied, bigger hook","rounds":2},"includeAudio":true,"seconds":5}
```

Omit includeAudio for text clients. Optional start and seconds are in seconds. To save, repeat the same producer object with the returned revision and takeId at the top level and `choice:"A"` or `choice:"B"`. Pass `replace:true` to replace existing music with a new score. A mismatched take or stale project revision is rejected. An accepted edit saves the prior scene for undo. The client can pass the returned suggestedProfile on its next request.

The CLI accepts the same JSON. With includeAudio, supply the WAV output path as the last argument.

```sh
node agent.mjs init song.json session
node agent.mjs sound song.json '{"action":"produce","producer":{"source":"new","ensemble":"electronic","lead":"wire","form":["verse","hook"]},"includeAudio":true}' audition.wav
```

- **Ensembles** include acoustic, cinematic and electronic. Choose a lead from grand, solo, vocal, wire, prism, felt, tines and mallet. Set seed, bpm, swing, transpose, form, optional chord names per bar and an optional motif of [beat within 16, MIDI note, duration in beats] triples. The existing three-minute session limit includes the release tail.
- **Controls and profile** take presence, lift, warmth, bass, movement and space from −1 to 1. Positive movement revoices passing notes. Negative movement softens and shortens them. The lift control targets Producer scores tagged with both verse and hook sections.
- **Edits** are an array inside producer. Each specifies a track ID and op. The phrase operation uses the existing beat-based phrase editor. A replace operation takes start and end in absolute beats and a notes array of [absolute beat, key, gate, velocity, pan, expression] rows. Choose independent notes on one instrument. A mix operation accepts props for gain, pan, low, high, send, echo, delayBeats, comp and inserts. Explicitly edited tracks are excluded from automatic changes for that run. Pass locks as an array of protected track IDs. Solo, mute, dialogue and effects are respected.
- **Instruments** include a fractional-delay plucked string called wire with pick position 0.05–0.95 and damping 0–1. The vocal instrument blends synthesized vowels or humming. Use syllable and target from ah, eh, ee, oh, oo and mm. Breath and vibrato take 0–1, bend takes cents and glide takes seconds. It cannot pronounce lyrics. These controls live in the sixth note field and the Source panel. Keep the project to retain expression and mixer settings. MIDI exports notes and timing.
- **JavaScript** exports produce, excerpt, brief, readReply, learn and conduct from agent.mjs. The asynchronous conduct(doc, initial, critic, turns) passes the model adapter a summary, an interleaved stereo Float32Array, sampleRate, start, seconds and turn. Return {choice, revise} to continue, or {choice} to stop. The adapter can use wav(audio) to encode the excerpt. The function returns production and log without writing to disk. It runs at most six turns and needs no network unless your adapter uses one.

To reproduce the demo from source, run `npm run build`, `node scripts/blue-hour.mjs Sound` and `node scripts/producer-example.mjs Sound`. Keep the [recording credits](Recording/Recordings.md) with the music, including Alexander Holm's Salamander Grand Piano v3 credit.

### Record a quartet

Open **Examples/Night-Ferry.html** or import **Examples/Night-Ferry.openweld.json** in OpenWeld 2.11. Press Play and allow time for the first local render. The pickup enters about ten seconds in. Listen to the saxophone leave space for the piano replies. The arranger writes the replies when it creates the score. Moving a saxophone note later leaves the other parts in place.

For a new take choose **Sound → Create → Arrangement → Night Ferry · Tenor quartet**. Alternatively, send this request to `openweld_sound` in an empty scene, replacing CURRENT with the revision from `openweld_read`.

```json
{"action":"compose","style":"quartet","seed":767,"revision":"CURRENT"}
```

The example runs just over two minutes at a nominal 94 BPM. Its 48 bars share a flexible clock. The four instruments occupy seven channels, separating the piano hands and the kick, shells and cymbals. Try `"form":["intro","hook","outro"]` for a shorter arrangement. Each entry contributes four bars. Use `humanize` to vary timing and touch and `grit` to set tape drive and texture. Keep the seed fixed when comparing changes.

1. **Shape the tenor.** Select a note on **Tenor / ribbon**. Set **Source → Tenor articulation** to `tongue` for a fresh attack, `slur` to connect from a nearby pitch, `accent` to emphasize a note, `ghost` for a quiet passing note or `fall` for a descending tail. Leave a gap longer than 300 ms for an inhalation. The `solo` instrument takes concert MIDI pitches. Its strongest register in this arrangement is 46–74. A new note interrupts the previous one.
2. **Let the piano ring.** Select a grand track, extend the pedal on a note in **Source** and raise **Channel → String resonance**. This feeds the channel into modeled strings while the dampers are open. Use `resonance` from 0 to 1 on a piano part. Zero disables the extra ringing.
3. **Place the microphones.** Set each channel’s microphone position and depth, then adjust **Master → Mic spill**. The session setting `spill` ranges from 0 to 1. Other active microphones pick up delayed, filtered copies of the source. Closely spaced microphones count as one station. Muting the source silences its spill. Each source stem carries its own contributions to the other microphones.
4. **Print the session.** Save an OpenWeld project to retain every control. Choose **Export → Stereo WAV** for the master or **All stems · ZIP** for separate tracks. Import all seven stereo files at time zero and unity gain with no additional master processing. MIDI preserves played note timing at one nominal tempo. Keep the project or WAVs for articulation, tone, mic placement and pitch curves.

The tenor uses 105 recorded takes. Slurs, inhalations, finger noises, string resonance and mic spill are simulated. Held notes can repeat a portion of the recording. The ensemble was arranged from individual notes. For distribution, keep the Alexander Holm piano attribution and license in **Third-party notices.txt**.

From the source directory run `node scripts/night-ferry.mjs Sound Stems dry.wav` to rebuild the score, MIDI, mix report, 24-bit stereo master, seven float stems and an optional dry reference. Omit the final path to skip the reference. Omitting the stem directory as well prints only the project, MIDI, report and master.

### Record a trio

Open **Examples/Last-Booth.html** and press Play. Allow time for the first offline render. To start another arrangement, choose **Sound → Create**, select **The Last Booth · Studio trio** and set the feel before generating. Alternatively call `openweld_sound` with the current scene revision and this request in an empty project.

```json
{"action":"compose","style":"trio","grit":0.79,"seed":767}
```

The default score lasts 144.84 seconds at a nominal 88 BPM. A single clock changes pace with the phrases. The drummer, bassist and piano hands add independent timing and dynamics. For a shorter take, supply `"form":["intro","verse","hook","solo","outro"]`. Each entry adds four bars. Use `humanize` to scale the timing variation, `swing` for offbeats and `grit` from 0 to 1 for the tape drive and performance noise. Compose again with the same seed to reproduce a take. Save edits before using `replace:true`.

- **Source** edits a single event. Hold a piano note past release with `pedal` in seconds. Upright articulations include `pluck`, `mute`, `ghost`, `noise` and `release`. Open and closed hats share a choke group.
- **Channel** controls the mic send, lateral position, depth, tape and texture. **Master** places the ensemble in one room. Tape and the room are simulations. Changing a channel can change the shared compressor response.
- To write notes directly use `{"action":"compose","bpm":100,"parts":[{"instrument":"grand","notes":[[0,60,0.5,0.65,0,{"pedal":0.6}]]}]}`. The tuple is beat, MIDI key, gate in beats, velocity, pan and optional expression. The other recorded instrument names are `upright` and `studioKit`.
- The project stores the full performance. MIDI carries performed note starts and durations against a fixed tempo. Use the project or audio for continuous pitch, pedal mechanics, room and tape. The kit has a finite set of hits and the upright source has one recorded dynamic. The sample engine cannot substitute for every technique.
- From the source checkout, `node scripts/last-booth.mjs Sound Stems` rebuilds the score, 24-bit WAV, MIDI, mix report and six stereo float stems. Sum all six at unity from time zero. Include the credit for Alexander Holm's Salamander Grand Piano v3, CC BY 3.0. See **Third-party notices.txt** and the accompanying recording notes.

Click **Sound** in a scene, or choose **New audio session** from the project menu to work without a model. The first time you open Sound in a 3D scene, OpenWeld creates a starter arrangement. Save the project to keep it. Changes return to the main editor when you leave the desk. Use **Save** for a local JSON copy. Use **Export** for rendered files.

- **Sound** edits a cue's source, timing, strength, pitch and spatial controls. Click inside a track to seek, drag a block to move it and use the magnet to snap to sixteenths. Use **+ Cue** to add a source to the selected track. Click the track name to adjust its channel. Use **Master** to set duration, tempo, peak ceiling, room and loop smoothing.
- **Import** accepts browser-decodable audio and single-tempo MIDI. Imported mono and stereo recordings are embedded as 48 kHz PCM. The two channels of a stereo source stay separate through trim, pitch and split. Downmix multichannel files to stereo before import. Start a recording with the microphone button, grant access in your browser and click it again to stop. No audio is uploaded. The clip starts at the playhead. Set offset and fades under **Envelope and editing**. Place the playhead inside a non-repeating sample to split it.
- **Piano roll** works on a track’s independent notes. Use the piano button next to Track or select an individual note and open Piano roll. Click a cell to add a note, stack pitches to build chords, drag a note to move it or drag the right edge to resize. Use velocity and gate to shape a selected note. Right-click to erase. Grid, transpose and instrument controls affect independent notes across the track. Repeating patterns, bound events and multi-step cues keep the **Step editor** with one pitch per step. Notes are MIDI numbers, with zero reserved for a rest. MIDI export writes sequence notes, including pad roots. Synth timbres, generated harmonics, effects and recordings belong to the WAV.
- **Mixer** controls level, mute and solo. **Channel** sets two-band EQ, compression, pan, reverb send and gain automation. Automation uses ascending pairs such as `[[0,0],[2,-12],[4,0]]`. The master applies a single peak-based gain reduction to avoid clipping. Stems are stereo floating-point WAVs with the same trim as the 24-bit master.
- **Effects** adds deterministic 3D sparks, smoke, flame, splash, shards or dust. Set gravity, spread, position, size, density and time. These are particle approximations. **Design** adds titles, panels, symbols and vector shapes in a normalized 16:9 frame. Use **SVG frame** to export the visible graphics at the playhead.
- **Library** captures tracks, cues, materials, static model subtrees, motion clips, graphics and effects. Export a `.library` file for another project. Motion assets require matching node IDs. A model capture excludes rigging and simulation. Use the native project to transfer those.
- **Inspector** reports geometry counts, timing issues, missing bindings, audio levels, clipped samples and potentially cropped graphics. Check the render visually as well.
- **Export** saves the mix, selected track, cue, stem ZIP, variations, MIDI, inspection report, library, SVG or video. Variation packs use deterministic seeds. A deterministic source with no random components can sound identical across takes. The loop button repeats playback. The separate master loop option smooths the sample seam.

### Acid breaks and custom arrangements

Open **Examples/Afterimage.html** or **Examples/Undertow.html** directly in a desktop browser. Each contains the DAW and an editable project. Wait for **Ready** and press Space. The main project menu has both songs too. **Create → Arrangement → Afterimage · Acid breaks** generates a fresh score, with adjustable tempo, form, swing, key and intensity. Replacing an existing arrangement asks for confirmation.

- **Afterimage** runs 32 bars at 174 BPM. Select track 06, then **Source → Step editor**. Choose Cutoff in the step lane and change a step. Try a shorter repeating list under **Source → Step automation**. Use **Channel** to change its sidechain. Track 04 has the sliced drum fills under **Inserts**.
- **Undertow** is a two-minute arrangement at 160 BPM. It uses overlapping patterns on ten tracks. The first full melody enters around 0:24, the drums recede at 0:48, and the final return starts at 1:24. Edit each clip separately. The stereo scope and log-frequency spectrum follow the master at the playhead.
- In the source checkout, run `node scripts/afterimage.mjs Sound Stems` and `node scripts/undertow.mjs Sound` to rebuild the projects, MIDI, reports and 48 kHz stereo WAVs. The optional second directory for Afterimage receives aligned float stems and a mix reconstruction check. MIDI carries timing, velocity and gates. Use the project to preserve synthesis, modulations, processing and routing.

For an agent, read the current revision first. Use `openweld_sound` on an empty project with the following payload, or request `catalog` for parameters.

```json
{"action":"compose","revision":"CURRENT","style":"breakcore","bpm":174,"seed":767,"form":["intro","verse","lift","hook","break","lift","hook","outro"],"truePeak":true}
```

To write music directly, send parts with individual notes, a single step sequence, or several patterns on one channel. The following example makes two bars. Each lane repeats independently. Start positions and beats per step use quarter notes. Use zero for a rest. A single pattern can hold 128 steps and play for up to 60 seconds.

```json
{
  "action":"compose","revision":"CURRENT","bpm":174,
  "saturation":0.38,"truePeak":true,"ceiling":-2,
  "parts":[
    {"id":"pulse","instrument":"breakkit","send":0,
     "steps":[36,0,42,0,38,0,42,40,0,0,36,0,38,42,0,46],"cycles":2,
     "locks":{"velocity":[1,0.4,0.8,0.32]}},
    {"id":"bass","instrument":"acid",
     "keyInput":{"track":"pulse","depth":0.4,"attack":2,"release":110},
     "patterns":[
       {"start":0,"steps":[41,0,53,48],"cycles":4,"locks":{"slide":[0,0,0.45,0],"cutoff":[0.2,0.48,0.75]}},
       {"start":4,"steps":[41,0,48,0,53,51,48,0],"cycles":2,"locks":{"gate":[1.7,0.6],"resonance":0.75}}
     ]}
  ]
}
```

`velocity` is a 0–2 multiplier. `gate` runs from 0.02–4 steps and `timing` from −0.45 to +0.45 step. `cutoff`, `resonance`, `slide` and `accent` use 0–1. Slide needs a previous sounding note in the same clip. The acid voice responds to all four. Supersaw responds to cutoff and slide. The break kit accepts accents. Its main keys are 35/36 kick, 37 rim, 38/40 snares, 39 clap, 41/43/45/47/48/50 toms, 42/44/46 hats, 49 crash, 51 ride, 52 reverse cymbal, 53 bell, 54 tambourine, 56 cowbell, 70 shaker and 75 clave. A missing drum gate lets the hit ring out.

For sidechain ducking use a separate kick part to isolate the kick. `keyInput.track` taps the source after inserts and fader rides, before any ducking. Solo preserves a silent key feed. Mute disables it. Depth is 0–1 and attack/release are in milliseconds. Master saturation controls a soft clipper. The optional stereo-linked peak limiter uses four-times interpolation and look-ahead. Different decoders and meters can give slightly different true peaks. Leave headroom for lossy delivery. Export stems together to include the same bus gain as the full mix. The simultaneous stem pack and Live modes have a 600 track-second limit. Use the full master or individual channel exports on longer sessions such as Undertow.

### Live performance and drum sequencing

Choose **Sound → Live → Load Slipstream** to open the Sundive soundtrack. This replaces audio tracks after confirmation. Jam loops the original channels. Select a scene or press **1–8** to switch levels on the next beat. Drag faders during playback, then save the current balance as a scene. Live sessions allow up to 600 track-seconds in total.

**Record take** starts a fresh pass. Change scenes and faders during the performance, then click **Keep take** or let the playhead reach the end. The last setting holds for the rest of the song. Use **Play** to hear the saved take with master processing. Live auditions use pre-rendered stems, so final master compression and peak reduction can differ. **Draw gain** edits the yellow curves by dragging directly on a track. Shift-click a lane to clear its curve. Use Undo to recover a previous take.

**Beat** provides seven drum lanes. Click a step to toggle it or Shift-click to cycle accents. **Listen** loops the pattern as you edit. Choose bars, swing and fills, then **Print track** to add editable notes at the playhead. Print time is in seconds. Each row represents one bar of sixteenths, with a dot for silence and digits 1–9 for velocity. Use 1–16 bars and up to 512 hits per printed track.

Agents can use these bodies with `openweld_sound` and the current revision. The first example creates the full seven-channel, 16-bar arrangement with five mix scenes. The second adds a drum track to an existing project.

```json
{"action":"compose","style":"sundive","bpm":144,"replace":true}
```

```json
{"action":"design","beat":{"preset":"breaks","bars":4,"start":0,"swing":0.18,"fill":true}}
```

The catalog includes groove presets, lane order, voices and insert ranges. Use `prism` for a detuned lead, `bloom` for harmony, `reese` for low end or `mallet` for short, bright notes. Supply up to eight `mixScenes` as objects with a name and a levels map from track IDs to decibels (−60 for silence, 0 for full level). A track's `ride` is an ascending list of up to 4096 pairs of seconds and linear gain, from 0 to 1, applied after its effects. Set production `glue` from 0 to 1 to link compression on the stereo bus. Exporting a stem ZIP with scenes includes Live.json with the playback timing, levels and filenames. Recorded rides are baked into the printed stems. For a reusable interactive mix, export before recording a pass.

### Processing and phrase editing

**Sound → Inserts** adds up to eight effects per track. Use the arrows to change processing order and On to bypass. Processing precedes channel EQ, compression, automation and sends. Available inserts are highpass, lowpass, bell, drive, chorus, width, tremolo, chamber, compressor, pingpong, phaser, transient, glitch and crusher. Ask `openweld_sound` for `catalog` to see ranges and defaults. The new voices are `felt`, `reed` and `analog`. Use `shutter` for a mechanical shutter and `shore` for water ambience.

The following example edits the piano track in Stillwater. The phrase range includes start and excludes end, in beats. A grid of 0.25 is a sixteenth note. Set `copy:true` to duplicate the selection. Transpose is semitones, shift is beats, and length and velocity are multipliers. Sample clips, steps and object triggers stay in place. A failed operation rejects the batch.

```json
[
  {"op":"track","id":"piano","props":{"inserts":[{"type":"highpass","hz":80},{"type":"chorus","mix":0.2}]}},
  {"op":"phrase","track":"piano","start":0,"end":4,"copy":true,"shift":8,"transpose":12,"grid":0.25,"velocity":0.44,"length":0.8}
]
```

### Glitch · beat repeat

Use **Sound → Inserts → Glitch · beat repeat** to capture the first slice of each group and retrigger it on the project grid. The rack processes the stereo track before channel automation. Supply this insert in a track’s `inserts` array to repeat just the fourth bar in 4/4.

```json
{"type":"glitch","startBeat":12,"durationBeats":4,"beats":0.125,"repeats":8,"reverse":2,"pitch":0,"step":1,"ramp":-2,"decay":0.08,"fade":3,"mix":0.85}
```

- Count from zero in quarter notes. A slice of 0.125 beats is a 32nd note. Set `durationBeats` to 0 to continue to the end. Audio outside the selected region stays untouched by this insert.
- `repeats` counts the first pass. Use 1–32. Set `reverse` to 0 for forward, 1 for backward or 2 for alternating direction.
- `pitch` is the initial transposition in semitones. `step` adds semitones per repeat and `ramp` sweeps within each slice. Playback speed stays between one quarter and four times the original. Faster playback wraps within the captured audio. Slower playback uses only part of the slice.
- `decay` removes that fraction of the previous gain on each repeat. A value of 0.5 halves the level each time. `fade` in milliseconds smooths splices and region edges. `mix` blends the result with the dry signal. The processor rounds each slice from its absolute beat position so fractional frame intervals cannot accumulate timing drift.

### Foley, recorded materials and moving sound

Open **Examples/Breakwater.openweld.json** and choose **Sound** for a 28-second, 17-track example. Solo the boots, shutter or turbine. Change the listening space to Dry, compare with Hall, then restore the original to hear how much the reflections contribute.

Open **Breakwater · Foley scene** from the project menu or use `node agent.mjs init scene.json breakwater`. For a new cue, use **Create → Foley at playhead**. Choose a source, then shape it under **Sound → Source**. A larger object lowers the resonances, hardness changes the contact transient, and damping shortens the ring. Drag the activity graph to vary motion or intensity. Enter more space-separated values to increase resolution. The movement menu creates a starting path. Drag the points on the top view or edit exact XYZ positions. Select a scene object to enable **Follow object**. Each edit renders in the audio worker and can be undone. **Loop in game bank** affects exported mono emitters only.

Agent example for `openweld_sound` with the current revision

```json
{"action":"design","seconds":9,"effects":[
  {"id":"boots","foley":"walk","material":"stone","space":"hall","duration":2.7,"path":[[-4,-1,2],[0,-1,1]],"roughness":0.8,"density":0.6},
  {"id":"catch","foley":"drop","material":"brass","time":2.55,"loss":0.61,"hardness":0.82,"sizeFactor":0.7},
  {"id":"pass","foley":"turbine","space":"yard","time":3.2,"duration":4.6,"activity":[0.42,0.92,1,0.71],"path":[[-110,6,8],[110,6,8]],"gain":5}
]}
```

Use `catalog` for defaults. A Foley effect expands to a regular `kind:"foley"` cue on an editable track. It accepts the same time, trigger, node, pitch, velocity, pan, attack, fade and repeat fields as other non-musical sounds.

- **Contact** uses `strike`, `drop`, `walk`, `scrape` or `rustle`. Try different `material` choices or let `auto` use the scene material of a linked object. Set `sizeFactor` from 0.2 to 5. Hardness, roughness, loss and density range from 0 to 1. Density sets walking cadence or event rate. A larger loss shortens ringing. Extreme pitch shifts are bounded.
- **Environment** uses `wind`, `rain`, `fire`, `surf` or `splash`. Continuous beds use two independent noise fields. Set `width` from 0 for a single point to 1 for wide stereo.
- **Machinery and game sounds** use `turbine`, `impeller`, `exhaust`, `rolling`, `chatter`, `vent`, `actuator`, `touchdown` and `plasma`. Layer independently pitched intake and exhaust tracks around a turbine. Use rolling for loaded wheel contact, chatter for rattling fittings and vent for ducts. The turbine follows an activity curve through multiple rotating tones and turbulent noise. Activity is an array of 1 to 32 evenly spaced values from 0 to 1. Short contacts such as a single strike use their own timing.
- **Space** can be `dry`, `cabin`, `studio`, `hall`, `hangar` or `yard`. Set `reflections` and `occlusion` from 0 to 1. Manual `path` accepts up to 32 equally timed [x,y,z] positions relative to the listener in metres, X right and Y up. Use `node` with `follow:true` and optional `listener:[x,y,z]` to sample scene transforms instead. Keep coordinates within ±400 metres and speed below 235 m/s. A path supersedes distance. On recorded sample cues, selecting a space combines the channels into a mono emitter. Choose **Original recording** to restore the original stereo routing.
- **Material capture** uses an isolated tap on an object. Import or record it in Sound and trim to include the transient and ringing. Select a contact or rain cue, choose **Learn from a recorded tap**, then mute the original track. For an agent design, add `"capture":{"track":"mic","cue":"tap"}` to the effect. The analyzer examines up to three seconds and stores up to 16 resonances with estimated decay. An agent can supply `modes:[[440,0.18,1],[845,0.09,0.3]]` directly, up to 24 triples of frequency in Hz, amplitude decay time in seconds and coupling. No recording is needed to play the inferred profile. Noisy or overlapping sources can bias estimates.
- **Game delivery** under **Export → Game Foley** or `openweld_export` with `{"name":"sounds.zip","foleyBank":true}` writes a 48 kHz mono PCM16 WAV for each resolved, unmuted Foley cue and a Bank.json manifest. Each raw source is peak normalized to −2 dBFS before spatialization and track or master processing. Velocity is stored separately. For continuous sounds set `gameLoop:true` and keep initial and final activity close. The bank blends a generated overlap across the seam. Use `variant` to change the seed, and keep the whole bank within 256 emitters and 180 seconds. A regular stereo WAV or stem pack includes the complete acoustic mix.

Motion uses finite travel time, variable resampling, interaural timing, head shadow, air absorption, first-order image reflections and an eight-line diffuse tail. Leave extra time for distant sounds and room decay.

#### Moving listener and obstacles

Use **Sound → Master → Add moving listener**. Edit the Soundstage JSON to walk around the source or behind a wall. An agent can send the same data to `openweld_sound`. This fan becomes clearer as the listener passes the right edge of a steel partition.

```json
{
  "action":"design", "seconds":8,
  "soundstage":{
    "listener":[[0,-4,1.6,0,0],[5,4,1.6,0,-25],[7,4,1.6,-2,-50]],
    "boxes":[
      {"min":[-10,-1,-10],"max":[10,0,10],"material":"concrete"},
      {"min":[-8,0,-2],"max":[0.2,4,-1.85],"material":"metal"}
    ]
  },
  "effects":[{"id":"fan","foley":"impeller","activity":[0.46,0.84,0.7],"duration":7,"path":[[0,1,-4]],"space":"dry","reflections":0.9}]
}
```

- The session listener applies to Foley and spatial recordings with a path or scene-following node. Positions become world coordinates. A single path point anchors a stationary emitter. A cue using only distance stays listener-relative. Use **Remove stage** for the original relative paths.
- Use 1–256 ascending listener keys of [session seconds, x, y, z, yaw degrees]. The listener faces −Z at zero yaw. Positive yaw turns left. Limits are 0–180 seconds, ±400 m, ±3600°, 150 m/s and 720°/s.
- Supply up to 48 solid axis-aligned boxes within ±500 m. Materials are concrete, glass, metal, foam, textile, water or wood. Walls reduce level and filter high frequencies. Gaps between boxes make doorways. A floor can occupy y from −1 to 0.
- The renderer solves the moving listener position at arrival and follows up to four strong reflecting faces per cue. The boxes replace preset early reflections. Use `reflections:0` to disable bounces, or `space:"dry"` to keep just box reflections without a diffuse room tail. Mesh acoustics, diffraction and personalized ear responses remain outside this approximation.
- Run `node scripts/soundstage.mjs Sound` in the source folder for Threshold, a 22-second editable walk through a workshop. Run `node scripts/foley-bank.mjs Sound/Game` to regenerate the dry 18-voice Riftcoast bank.

#### Hybrid Foley and directional sources

Import a recording into **Sound**, trim it, then select a Foley cue. Use **Layer a field recording** to embed 0.25–12 seconds starting at the selected take’s trim point. Mute the original recording if you only want the processed layer. Set **Recorded mix** to zero for a direct comparison. The **Recording credit** is retained in Bank.json.

With a sample cue named `take` on track `dock`, an agent can add a moving motor using `openweld_sound`.

```json
{
  "action":"design",
  "effects":[{
    "foley":"exhaust", "duration":6, "activity":[0.42,0.95,0.65],
    "path":[[-70,4,-8],[0,3,-7],[80,5,-12]], "directivity":-0.8,
    "texture":{"track":"dock","cue":"take","blend":0.72,"grain":0.33,
      "speed":1.1,"scatter":0.85,"tracking":0.25,"source":"Dock recording"}
  }]
}
```

The renderer sums three overlapping raised-cosine grains, limits high frequencies before large upward rate shifts, matches the level and follows the procedural source envelope. Grain length ranges from 0.06 to 1.8 seconds. Use large grains for recognizable details and shorter grains for steady textures. Position scatter ranges from sequential (0) to random (1). Playback rate accepts 0.35–2. Tracking from 0 to 1 adds pitch changes driven by activity. The random seed and variant determine the selection. The embedded mono data counts toward the session sample limit.

Directivity ranges from −1 toward the rear of the moving source through 0 for equal radiation to +1 forward. Set `emissionAxis:[1,0,0]` for a fixed speaker pointing toward +X. Reflection rays use the outgoing angle at the source. Both Foley and spatial recordings support this setting. Game banks print the source before direction and distance processing.

Run `node scripts/breakers.mjs Sound` for an editable seaside listening scene with two directional passes. It reads the excerpts embedded in the Riftcoast example.

#### Riftcoast recording credits

The recording pages on Freesound list these sounds under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The project embeds short mono excerpts of the public HQ MP3 previews, converted to 48 kHz PCM16. The bank mixes those excerpts with procedural layers. The passenger cabin and windshield clips stand in for cockpit airflow and rain. The result is a designed sound for a fictional aircraft.

| Track | Recording and author | Start | Duration | High-pass | HQ preview |
| --- | --- | ---: | ---: | ---: | --- |
| idle | [Planes Idle · clif_creates](https://freesound.org/people/clif_creates/sounds/251967/) | 2 s | 4 s | 41 Hz | [251967.mp3](https://cdn.freesound.org/previews/251/251967_3530854-hq.mp3) |
| roar | [Jet Plane 1 · clif_creates](https://freesound.org/people/clif_creates/sounds/251959/) | 9.47 s | 1.48 s | 30 Hz | [251959.mp3](https://cdn.freesound.org/previews/251/251959_3530854-hq.mp3) |
| vent | [intinflight.aiff · klangfabrik](https://freesound.org/people/klangfabrik/sounds/156645/) | 2 s | 4 s | 30 Hz | [156645.mp3](https://cdn.freesound.org/previews/156/156645_181941-hq.mp3) |
| surf | [sea-waves.wav · keithpeter](https://freesound.org/people/keithpeter/sounds/124405/) | 14 s | 5 s | 58 Hz | [124405.mp3](https://cdn.freesound.org/previews/124/124405_1848966-hq.mp3) |
| rain | [Soft Rain on Car Windshield.wav · eRobb4](https://freesound.org/people/eRobb4/sounds/344463/) | 4 s | 4 s | 84 Hz | [344463.mp3](https://cdn.freesound.org/previews/344/344463_2435274-hq.mp3) |

The embedded clips allow a fully offline rebuild. To re-extract them with FFmpeg, save the five previews in a folder under the numeric names shown and run `node scripts/foley-bank.mjs Sound/Game /path/to/previews` from the OpenWeld source directory. Decoders may differ by a few sample values.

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

With `openweld_sound` include the exact revision for edits. Request `catalog` for recipes. For a section-based `compose` set `style` to `tides`, `lantern`, `vector`, `breakcore`, `trio` or `quartet`. Choose a tempo, transpose in semitones, set `swing` from 0 to 0.6 and supply `chords` or a `motif` of [beat, MIDI note, gate in beats] triples. Each entry in `form` is a four-bar section. Choices are intro, verse, lift, hook, break and outro. Trio and quartet also accept solo. To write entirely new music, omit style and send `parts` with instrument and notes.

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

Sessions support 2–180 seconds and 24 tracks, with up to 6,144 events in total. Tracks using only `grand`, `upright`, `studioKit` or `solo` support up to 2,048 events each. Other tracks support 512 events each. Embedded sample data is limited to 32 MB of base64 text. Stem packs support 1,080 track-seconds. The built-in recorded instruments are bundled separately from imported audio. Up to 100 variations can be rendered in one ZIP, limited to 300 seconds of output. MIDI import supports type 0 and 1 with a single tempo. Live monitoring, plug-in hosting and tempo maps are outside this version.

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
| openweld_review | Plan a film, inspect cameras, motion, mix or match a Director camera to an image. Use the lab guide for examples. |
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
- **Flexible assemblies** use two signed shape weights shared by separate panels, trim, lights or other parts. Set a mesh property with `{"op":"set","id":"Plate","props":{"flex":{"axis":"x","bend":"y","center":0,"root":1.05,"tip":6.42}}}` and animate it with `{"op":"key","id":"Plate","keys":[{"f":0,"w":[0,0]},{"f":30,"w":[-0.1,0.35]}]}`. The weights displace the negative and positive tips along the bend axis in parent units. Use matching local axes, distances and curves on siblings. Position, rotation and nonuniform scale in the rest pose are taken into account. Both axes must differ. Distance from center up to root stays rigid. A cubic cantilever curve reaches full deflection at tip, with the offset held beyond it. Subdivide long panels before binding. The rig generates relative position and normal targets named FlexNegative and FlexPositive. Both transfer to GLB and reduced game exports. Use on rigid meshes without skinning, simulation or other shape keys. This describes elastic motion and does not simulate material failure.
- **Elastic assemblies** can also bow and twist. For a swept panel use `{"axis":"x","bend":"y","root":1.05,"tip":6.42,"elastic":[[0.05,-0.46],[0.085,2.81]],"segments":9}` as the `flex` property. Each elastic axis point is [bend coordinate, remaining coordinate] in the parent’s space. Supply the point at the root followed by the point at the tip. Here the remaining axis is Z. The line between the points is the center of twist.
- This recipe uses six signed weights. The first two are tip travel. The next two, BowNegative and BowPositive, add a displacement that peaks halfway along the flexible length and vanishes at both ends. TwistNegative and TwistPositive are tip angles in radians. They ramp smoothly along the span. Positive twist raises the −Z edge when bending along Y. For example, `"w":[0.36,0.32,0.045,0.036,-0.061,-0.056]` gives unequal upward bends and a small nose-down twist. When upgrading an existing pair, append four zeros to every rest and animation weight array first, in the same edit batch. A linearized twist works best at small angles.
- Optional `segments` from 2 to 32 subdivides long edges in the flexible span before binding. Use this on sparse surfaces without a packed atlas. The process preserves attribute seams and can add many triangles. Start at 6–10 and check the result in a reduced export. The simplifier weighs the six displacements and transfers signed position and normal targets to the retained vertices.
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

Choose **Daylight** for window reflections and directional shadows. Select a scene camera from the viewport menu to inspect its framing. A project can set `studio.camera` to a camera ID for the opening view. Set that camera node’s `aim` to a world point for the orbit distance and automatic focus. The camera transform controls its orientation.

In **Render**, try **Photo · 12 samples** to preview the shot, then **Photo · 48 samples** for the final image. Photo combines raster passes in linear light, sampling the pixel, lens and main light to soften edges, defocus and shadows. It requires floating-point WebGL render targets and supports up to 4096 pixels per side. Use path tracing to sample indirect light.

```sh
node agent.mjs render scene.json detail.png '{"photo":48,"width":1600,"height":1200,"fStop":8,"focusDistance":0.6,"softness":0.28}'
```

Choose either `photo` (1–256 passes) or `samples` (path tracing). On perspective cameras, a lower `fStop` gives a shallower depth of field. Use 0 for all sharp or 0.5–128 for a physical aperture. Set `focusDistance` in metres or use 0 for the target. In Photo, `softness` controls the spread of the main light from 0 to 1.

For a short coat, select a mesh and open **Surface fur** in the geometry inspector. Strands inherit colour from the surface and follow rigid transforms and shape keys. Use a static or shape-key mesh without skin, flex or simulation. A patch can set the same parameters.

```json
{"op":"set","id":"Coat","props":{"fur":{"count":80000,"length":0.009,"radius":0.0001,"direction":[0,-1,0],"lift":0.42,"scatter":0.23,"seed":71}}}
```

Length and radius use local mesh units. To groom a mesh, add one local growth vector per vertex in `geo.comb`. Its magnitude scales the length and a zero vector masks growth. The viewport and Studio raster use a subset of the roots, targeting at most 150,000 per scene. Photo and path tracing target up to 950,000 across the scene, with up to 600,000 per mesh. Multiple shape keys can lower the preview density. GLB carries the recipe in `extras.openweldFur` and the optional comb field in `_OWCOMB`. Other viewers will generally display only the base surface unless you supply baked strands separately.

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

## Flight

Use **Export → Bake flight path** to animate a root object facing local −Z in the current clip. Set metres to scene units, aircraft mass, area, thrust, speed, bank, load, motor power and wind. The graph is a level-entry reference. The bake keeps your root's starting position and attitude. Rescale the path with unitsPerMeter. Cancel preserves all keys. Confirming adds editable transform keys suitable for GLB export.

An agent can call `openweld_flight` for a read-only telemetry trace before baking. It accepts seconds (0.1–120), speed in m/s, altitude in metres for atmospheric density, wind [x,y,z] in m/s, a profile and up to 120 controls ordered by start time. Trace positions are metres. Each segment replaces the prior command. Use bank in degrees, load in g, power 0–1.4 (omit for initial trim), and optional flaps, gear and brake booleans. The local game model uses Y up, positive right bank and seconds. It estimates motion for fictional craft in open air, without terrain or runway contacts. It is unsuitable for real-world flight planning or training.

Send the following operation to openweld_apply with a current revision. Change the target and clip names to match the project. Baking covers the clip (maximum 120 seconds, 7200 frames). Existing rotation or position keys require explicit overwrite. Scale and shape keys survive.

```json
{"op":"flight","id":"airframe","clip":"Pass","speed":72,"unitsPerMeter":0.01,"profile":{"mass":2250,"area":27,"thrust":20200},"controls":[{"at":0,"bank":40,"load":1.31,"power":0.23},{"at":3,"bank":0,"load":1,"power":0.24}]}
```

### Wings and moving surfaces

Open **Wing dynamics** in the flight dialog to vary span, twist, inertia, tip gust and rudder. The right graph overlays port and starboard lift in kN. Increasing inertia slows the initial roll response. A gust can unload one wing before the other. The solver estimates forces on eight tapered wing sections, integrates angular momentum with finite actuator rates and carries local flow separation between steps. The coefficients describe fictional vehicles. OpenWeld and Riftcoast share the airframe equations. The game supplies local gusts and the ground model.

- Select **Manual stick and rudder** to drive control surfaces directly. For agents use `{"manual":true,"roll":0.2,"pitch":0.1,"rudder":0.03,"power":0.4}` in a control segment. Each axis ranges from −1 to 1. Positive means right roll, pull up or nose right. Omit `bank` and `load` in manual mode. Optional `trim` is a signed absolute pitch trim from −1 to 1. It persists until changed and begins at a steady-flight estimate. There is no automatic leveling in manual mode.
- Air data includes `mach`, `indicatedSpeed` in m/s, `dynamicPressurePa`, `temperatureK` and `sideslipDegrees`. Try `temperatureOffset` in °C (−45 to 45), `criticalMach` (0.45–0.91), `staticMargin` as a pitch stability multiplier (0.45–1.8) or `rudderPower` (0.35–1.7) in the profile.
- Profile settings include `span` in metres (4–30), `washout` in degrees from root to tip (0–8) and `inertiaScale` (0.45–3). Defaults are 12.84, 2 and 1.
- The solver projects eight section loads onto three damped modes per wing. Vertical velocity, twist angle and twist rate change the next step’s lift and drag. Set `wingCompliance` in metres per g (0–0.18, default 0.062), `bendHz` (1–8, default 3.3) and `bendDamping` as a damping ratio (0.05–0.9, default 0.17). Zero compliance locks all three modes. The dialog shows compliance in centimetres per g.
- For independent midspan bending set `bowRatio` (0–0.45, default 0.12 of tip compliance) and `bowHz` (2–18, default 9.1). Twist depends on local lift, separation and control deflection. Set `twistDegrees` per equivalent g (0–1.4, default 0.33), `twistHz` (1–15, default 5.8) and `twistDamping` (0.06–0.9, default 0.22). These are elastic changes around the rest twist set by `washout`.
- Read signed tip heights from `leftFlexM` and `rightFlexM`. The other signed columns are `leftBowM`, `rightBowM`, `leftTwistDegrees` and `rightTwistDegrees`. Summary fields `peakFlexM`, `peakBowM` and `peakTwistDegrees` give peak magnitudes during integration. To resolve rapid ringing, use a clip frame rate above twice the highest mode frequency.
- The `flight` operation animates direct child meshes carrying a `flex` descriptor. Use X as the span axis and Y for bending on a standard −Z aircraft. The first two shape weights are the signed left and right tip heights times `unitsPerMeter`. On meshes with `flex.elastic`, the next two weights are scaled midspan travel and the fifth and sixth are twist angles in radians. With `flex.yield`, weights seven and eight are the scaled permanent bends. Read `leftSetM`, `rightSetM`, `leftDamage` and `rightDamage` in telemetry. All three mesh formats can share a clip. Uncheck **Animate wing flex on direct child meshes** or set `flex:false` on the operation to skip these shape tracks. Use `overwrite:true` to replace existing weights. Each mesh can also have a hinge link. The bake permits up to 144,000 panel frames across all flex meshes.
- Control segments can set `roll` (−1 to 1 for a rate command) in place of `bank`. Positive rolls right. Set `rudder` from −1 to 1. `tipGust` is opposite updraft at the two tips, −12 to 12 m/s. Positive lifts the right wing. Wind remains a uniform world vector.
- In `openweld_flight`, match each row to `columns`. Left and right lift are in newtons, separation is a fraction from 0 to 1, and control angles are degrees. Peak roll rate and the largest absolute difference between wing loads cover the full simulation. The short trace samples selected frames, with zero loads at the initial frame before integration.
- For **Vesper**, open a new clip, choose **Bake both elevons into this clip** and set the scale to 1 if working in metres. Existing clips stay unchanged. Reusing a clip with overlapping keys requires **Replace overlapping motion on selected nodes**.
- In the `flight` operation, `links` can drive up to 24 distinct descendants of the root, with at most 72,000 linked frames in total. Put each origin at its hinge. The selected local Euler component (`x`, `y`, `z`, default `x`) starts at the node’s rest rotation. Add the surface angles times `aileron`, `elevator` and `rudder` gains (−10 to 10). Add travel times `flaps`, `gear` or `brake` in degrees at full deployment (−360 to 360). Link gains `flexLeft`, `flexRight`, `bowLeft` and `bowRight` add degrees per metre of travel (−360 to 360). Use `twistLeft` or `twistRight` as angle multipliers (−10 to 10). Optional `limit` bounds the absolute change in degrees, default 180. Linked child position, scale and unrelated shape animation survive.

This batch creates a new four-second Vesper clip with independent hinge tracks. The second segment levels the bank after a gust. Use an unused clip name.

```json
[
  {"op":"clip","name":"CoastalTurn","props":{"end":120,"fps":30}},
  {"op":"flight","id":"Vesper","clip":"CoastalTurn","speed":83,
   "profile":{"span":12.84,"washout":2,"inertiaScale":1},
   "controls":[{"at":0,"bank":42,"load":1.35,"power":0.4,"tipGust":1.2},{"at":2,"bank":0,"load":1,"power":0.25}],
   "links":[{"id":"ElevonL","aileron":-1,"elevator":-1,"flaps":7.45,"limit":23},{"id":"ElevonR","aileron":1,"elevator":-1,"flaps":7.45,"limit":23}]}
]
```

## Surface modeling

Use **Add → Section loft** for a fuselage, fairing, shoe or vessel. Open **Geometry → Edit geometry** to adjust the section table. Use **Formed panel** for lids, vents and curved covers. Under **Textures → Layered surface**, inspect the three channels, adjust wear and thickness, and drag on any map to add a UV stroke. Hold Shift for a straight axis. Use Row to stamp fasteners. You can edit the layer stack in JSON. A texture set ZIP carries the recipe and PNGs. The base color tints the result. Roughness and metalness multiply their maps and default to 1 when a surface is present. Use white for untinted paint. Explicit maps take precedence by channel. Remove a layered surface to restore the previous finish.

An agent can send this array to openweld_apply with the latest revision.

```json
[
 {"op":"material","id":"Titanium","props":{"color":"#b8c9d6","clearcoat":0.32,"surface":{"style":"Alloy","size":1024,"seed":7,"grain":0.3,"wear":0.48,"relief":1.2,"layers":[{"from":[0.16,0.8],"to":[0.84,0.8],"width":0.018,"height":-1.4,"count":12,"metalness":0.96,"color":"#757674"}]}}},
 {"op":"add","node":{"kind":"mesh","id":"Shell","mat":"Titanium","geo":{"type":"shell","stations":[[-2,0.04,0,0.08],[-1,0.64,0.13,0.48],[0.7,0.7,0.08,0.52],[2,0.35,0,0.29]],"exponent":0.76,"tiles":[2,3],"steps":5,"segments":64}}},
 {"op":"add","node":{"kind":"mesh","id":"Vent","mat":"Titanium","p":[0,0.642,0],"r":[-90,0,0],"geo":{"type":"panel","size":[0.8,1,0.05],"radius":0.07,"bevel":0.007,"bend":34,"steps":28,"slots":[[0,0.24,0.54,0.1],[0,0,0.54,0.1],[0,-0.24,0.54,0.1]]}}}
]
```

- Shell stations use increasing [z, half width, center Y, half height, optional center X]. Shape-preserving cubic interpolation avoids overshoot. The exponent controls the cross section from rounded rectangle toward ellipse at 1. Use caps false for open ends. Set tiles to repeat along circumference and length.
- Panel size is width, height and thickness. Bend wraps the width around Y in degrees. Slots use local [x, y, width, height, optional radius]. Leave bevel clearance. The front and rear share a planar UV layout. Use boxUV on an unwrapped or raw mesh for tiled materials at a fixed scale in scene units. Box projection splits seams and is unsuitable for unique detail baking or meshes with existing weights and morphs.
- Surface styles include Alloy, Enamel, Carbon, Brushed, Rubber and Ceramic. Size is a power of two from 128 to 2048. Use wear and grain in 0–1, relief in 0–4. Layers run in order. Each defines from, optional to in normalized bottom-left UV coordinates, width in UV units, optional color, roughness, metalness and opacity in 0–1, height in −12 to 12 reference pixels at 1024 resolution, and count. One stamp with two endpoints draws a line. A larger count distributes dots. Normals are tangent space +Y. Packed RGB carries occlusion, roughness and metalness.
- **Textures → UV atlas & weathering** unwraps a mesh automatically. Try `{"op":"atlas","id":"Shell","angle":51,"gutter":4}` after the example above. Projection charts follow connected faces. The packer splits folds and tests crosscuts on long islands. Angle controls the projection cone in degrees (10–72). Lower values trade more seams for less stretch. Gutter reserves 1–16 pixels per island side at a reference size of 512. Preview the coverage or export a UV layout. The panel keeps the original geometry recipe. `{"op":"atlas","id":"Shell","remove":true}` restores its UVs.
- To preserve an existing layered paint pattern and add unique weathering, use `{"op":"atlas","id":"Shell","angle":51,"gutter":4,"weather":{"edges":0.54,"grime":0.35,"seed":88,"samples":12,"stride":3,"reach":0.08,"occluders":["Vent"]}}`. The operation copies shared materials, optionally to a new ID set by `to`. Surfaces without a layer stack get Enamel. Edit strokes in the source UV layout. The compiler maps them to the packed tile, rotates normal detail into the new tangent frames and adds chipped edges, spatial grime and cavity shading. Inspect channels in the atlas panel after applying. Export texture maps for the baked PNGs or export GLB for the complete asset. Reapply a baked map set only to matching packed UVs. The editable scene stores generator settings on `geo.atlas`.
- Edges and grime range from 0 to 1. The seed controls the local noise field. Ambient occlusion uses 0–32 rays per site, spacing of 1–4 pixels, up to 4,194,304 rays per map. Reach is 0.001–1 times the local diagonal. The mesh casts on itself. Up to 32 additional rigid occluders can contribute in the rest pose. Choose neighbors that move together. These shadows stay painted during motion. The checked game ZIP records source atlas coverage and bake counts under the material in `surfaces`. The reducer retries folded UVs with nearby vertices locked, keeping the original mesh if needed. `atlases` reports the delivered triangle count, signed UV area and fold count measured after reimport. Subpixel faces have no pixel center of their own. Increase map resolution or split an asset if small features disappear.
- Use clean final topology up to 120,000 triangles. Rigid and skinned meshes are supported. Supply one weight row per original vertex. Seams inherit those weights and rigChain uses the original positions. Remove the atlas before refining topology or baking a simulation. Morph targets and motion caches need their original vertex order. Remove previously imported maps before packing. Keep the default texture transform for weather. For UVs alone, bake detail or add imported maps **after** packing. A UV-only unwrap remaps any existing procedural pattern to the new layout. Changing the generator can repack the charts.
- For a unique bake, align dense and light static meshes in the rest pose. Give the light mesh non-overlapping UVs in a single 0–1 tile. Choose it, then **Textures → Bake mesh detail**. Or apply `{"op":"bakeDetail","id":"Cover","source":"Sculpt","to":"Baked","size":256,"cage":0.056,"samples":12,"padding":4}`. Cage is the maximum projection distance on either side in target-local units. Optional reach sets ambient occlusion radius. Zero samples skips AO. The method projects the first intersection along each shading normal. Close or nested shells can capture the wrong surface. Bake separated parts individually. For the side-by-side inspection example use Local origins or set space to local so the two meshes line up. Use 64–1024 square powers of two, at most 32 ambient rays and 4,194,304 total AO samples. A new material gets PNG maps and detailBake statistics. Review misses. The source remains. Remove it from a delivery copy before exporting.
- Run `node scripts/inspection-cover.mjs` in the source tree for a side-by-side dense and baked example. Export a game ZIP, then inspect surfaces, rgba8MipBytes, triangle counts and clips in manifest.json. The texture estimate assumes uncompressed RGBA8 with mipmaps. It excludes driver overhead, geometry and framebuffers. Review close shots at glancing angles, test the moving joints in the destination engine, and examine a lower-budget export at its actual viewing distance.

### Prepare scanned assets

From an OpenWeld source checkout with dependencies installed, choose an uncompressed static scan. Keep any external buffer and texture images together under its folder. Preserve the author, source link and redistribution license alongside the result.

```sh
node scripts/prepare-scan.mjs cliff.glb cliff.json 11000,2450,460 scene
node scripts/prepare-scan.mjs cliff.gltf cliff.deflate 11000,2450,460 stream
node --test test/scan.test.mjs
```

- **scene** produces an editable OpenWeld project. Load the JSON and inspect Scan_LOD0. Switch visibility to compare the other levels. Keep a single level for a regular GLB export. The importer copies the base color, normal, occlusion, roughness and metalness maps with the glTF texture orientation. PNG, JPEG and WebP images may be embedded or local.
- **stream** writes geometry only for custom renderers. Riftcoast pairs each stream with a shared set of WebP material maps. Inflate the zlib stream, read its first little-endian uint32 as the UTF-8 JSON header length, and advance past those four bytes and the header to the next four-byte boundary. Each entry in `levels` gives byte offsets from that boundary for float32 positions, normals, UVs and unsigned indices of the reported bit width. The schema is `openweld-scan-1`.
- Provide one to six descending triangle targets from 32 to 4,000,000. Review the printed bounds, achieved triangle counts and simplifier error estimates. Seams and boundaries can prevent further reduction. Use the optional final argument `--smooth` on natural surfaces split by hard shading. It merges only corners with exactly matching positions and UVs and rebuilds the normals.
- The CLI reads the first indexed triangle primitive in mesh-local space. Apply transforms before exporting the source. It expects one buffer, float positions, normals and UV0, integer indices, and dense accessors. Mesh selection for scripts is available through `readScan(doc, bytes, {mesh, primitive})` in `src/realism/scan.js`. Use `scanContainer(bytes)` to open a GLB, then `scanLevels(geometry, targets)` and `scanStream(levels)`. It skips scene hierarchy and advanced material extensions. Animated, compressed, sparse and transformed-UV sources need preparation first.

### Bake directional impostors

When thousands of distant plants or props share a silhouette, use the CPU baker in `src/realism/impostor.js`. It accepts static Three.js BufferGeometry parts in a shared local coordinate frame. It works without a GPU or browser. To bake a scan from the preceding section, supply its geometry and decoded RGBA pixels.

```js
import { impostor } from './src/realism/impostor.js'
const { rgba, detail, layout } = impostor(
  [{ geometry, map: { width, height, data: pixels }, cutoff: 0.27 }],
  { views: 4, elevations: [0, 36, 74], size: 384, samples: 3 }
)
```

Each azimuth occupies a column starting at +Z and moving toward +X. Each elevation uses one row, in degrees above the horizon. Frames share a bounding sphere. Draw a square of side `layout.diameter` centered at `layout.center`. Supply dense float position and normal attributes. Textured parts also need UVs. Set `map.flipY` for bottom-origin UVs. Optional `tint` multiplies RGB. The default alpha cutoff is 0.45.

Both arrays store top-first RGBA bytes with dimensions in `layout`. The color atlas preserves the input color encoding. Its alpha records supersampled coverage. In the second atlas, RGB is the normalized view-space normal mapped from −1…1 to 0…255. Alpha encodes signed depth divided by the framing diameter and offset by 0.5, with closer surfaces brighter. Treat this atlas as data, preserving the fourth channel. Use the color coverage to discard empty pixels. Start with 256-pixel cells, four views and two samples per axis. Keep the assembled atlas under 16,777,216 pixels and each supersampled cell at most 4096 pixels across. Keep near geometry when close silhouettes or parallax matter.

## Building a playable aircraft

Choose **Vesper · Flight rig** in the project menu. In Model, select Monocoque or GillsL in the scene tree. Edit the station list in Geometry or use Textures → Layered surface to add detail. Try a short stroke on one preview, then Apply surface. Use Make unique first to limit a material edit to one part. Play Preflight, then inspect Undercarriage and the left and right elevon clips. Export → Game assets creates a checked GLB, a channel audit and a budget report. The file uses Y up, forward −Z and metres.

For the agent workflow, call `openweld_create` with template `vesper` and the current revision on a new scene. Read `openweld_guide` topics `fabrication`, `flight` and `game` on demand. After opening a scene, inspect it with `openweld_preview` before exporting.

```sh
node agent.mjs init aircraft.json vesper
node agent.mjs export aircraft.json aircraft.zip '{"gamePack":true,"triangleBudget":62000,"optimize":true}'
```

The example combines section lofts, curved vent panels, baked inspection covers, custom indexed meshes, glass and separate pivot groups. Select Monocoque and open UV atlas & weathering to see the unique hull tile and contact shading from seven neighboring parts. OpenWeld generates texture maps when it loads the editable project. The GLB contains baked textures and keyed motions. Flight controls, weather and landing logic are game systems. See the [modeling guide](Guide.md#surface-modeling) for the operation schema.

## Light volumes

Import the deterministic CPU baker from the packaged agent or the source module. Each cell stores whether it is occupied and its linear diffuse reflectance. Different heights may be open in the same column. Here the plane at y = 4 represents a thin roof.

```js
import { lightVolume } from './agent.mjs'
const size = [32, 12, 32]
const cells = 32 * 12 * 32
const albedo = new Uint8Array(cells * 3).fill(90)
const solid = new Uint8Array(cells)
for (let z = 5; z < 27; z++)
  for (let x = 5; x < 27; x++) solid[x + 32 * (4 + 12 * z)] = 1
const rgba = lightVolume({ size, spacing: [2, 1, 2], sun: [1, 2, 0], solid, albedo })
```

Upload the returned bytes to a linear RGBA8 texture with trilinear spatial interpolation. X is the fastest index, Y is up and Z is the outer slice. Divide the world point relative to the minimum corner by size times spacing for texture coordinates. RGB estimates local diffuse fill from open sky and the first surface in each sampled direction. Alpha measures visibility of a fixed sun. Vary the direct contribution for cloud cover and keep the diffuse component in shadow. Small offsets along the geometric normal reduce surface leaks.

Use 8–96 directions and 1–128 cell crossings per diffuse ray. Defaults are 32 and 28. The solver caps the grid at 2,097,152 cells and 700 million potential diffuse steps. Moving geometry needs separate shadows. Changing the sun direction, scene geometry or surface colours requires a new bake. This is a runtime sidecar for a game engine. A standard GLB viewer will use the model's own materials and lights.

## Real-time environment exports

The JavaScript exports in runtime.mjs include `decodeTerrain` and `erode` for Terrarium RGB height fields, `cloudCells` for a periodic 3D noise texture, and `oceanTile`, `waveTrain` and `elevation` for water. Use `elevation(x,z,time,scale)` to sample the shared long-wave field. The smaller waves are visual. Both volume generators return packed RGBA8 bytes, size and texture depth through size or frames. The weather volume is independent of scene geometry. Rebuild the game from source to bake its selected tiles.
