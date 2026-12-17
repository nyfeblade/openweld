# [![OpenWeld](docs/openweld-cover.jpg)](https://nyfeblade.github.io/openweld/)

[**Launch studio**](https://nyfeblade.github.io/openweld/studio/) · [Try the agent demo](https://nyfeblade.github.io/openweld/flight/) · [Download](https://nyfeblade.github.io/openweld/OpenWeld-App.zip) · [Connect an agent](Guide.md#mcp-for-autonomous-agents) · [Guide](Guide.md)

OpenWeld is an open-source studio for **agent-native 3D modeling, CAD, animation and sound**. You and your AI agent edit the same JSON project. Work in the browser while your agent inspects geometry, adjusts keyframes and renders previews through the command line or [Model Context Protocol (MCP)](Guide.md#mcp-for-autonomous-agents).

[Take the Vanta 35 apart](https://nyfeblade.github.io/openweld/) in the browser, then [open the camera project](https://nyfeblade.github.io/openweld/vanta/) to change the focus pull or retime the shutter sound.

## Give Orbit a jetpack

[![Orbit starts with blue panels, gets orange paint and twin jets, then lifts off. Open the interactive demo.](docs/Orbit-flight.gif)](https://nyfeblade.github.io/openweld/flight/)

[Open the demo](https://nyfeblade.github.io/openweld/flight/) and choose **02 Fit twin jets**. Rotate the robot to see where the jets attach. Choose **03 Lift off** and drag the timeline to see the knees bend before takeoff. **Edit in studio** opens the version you picked, including its meshes, joints, materials and animation clips.

This is a replay of saved edits. It runs in a WebGL 2 browser without an account, API key or model. Choose **View operations** to inspect exactly what changes at each step. For example, this one operation repaints 29 parts that share a material.

```json
[{"op":"material","id":"Tangerine","props":{"color":"#ff5514","metalness":0.24,"roughness":0.26}}]
```

[Animated GLB](https://nyfeblade.github.io/openweld/flight/3/Orbit.glb) · [Editable project](https://nyfeblade.github.io/openweld/flight/3/Orbit.openweld.json) · [All 55 operations](https://nyfeblade.github.io/openweld/flight/Orbit-flight.json) · [How the jetpack works](site/flight/sequence.js)

<details>
<summary>Reproduce the flight using the command line</summary>

**Upgrading from 2.4?** Save your projects first. The current editor includes CAD kernels and recorded instruments that exceed the old updater’s size limit. Download the new package once and open it in a fresh folder.

Unzip the [desktop package](https://nyfeblade.github.io/openweld/OpenWeld-App.zip). In the extracted folder, use Node.js 22 or newer and a fresh filename for the scene.

```sh
curl -fL https://nyfeblade.github.io/openweld/flight/Orbit-flight.json -o Orbit-flight.json
node agent.mjs init flight.json orbit
node agent.mjs apply flight.json Orbit-flight.json
node agent.mjs check flight.json '{"clip":"Liftoff","frames":[0,35,120],"ids":["Orbit","Spine","Head"]}'
node agent.mjs export flight.json flight.glb
node agent.mjs serve flight.json --open
```

Choose **Liftoff** in the clip menu. The patch appends it after the four original clips. The demo puts it first for playback.

</details>

## 3D modeling and animation with an AI agent

Open **OpenWeld.html** from the download to work offline. To connect a local agent, start the editor with `node agent.mjs serve Workspace/scene.json --open` and follow the [MCP setup](Guide.md#mcp-for-autonomous-agents) or [Claude Code instructions](#connect-claude-code). A connected model can inspect a scene, apply edits, check poses at specific frames and export the result.

To try this prompt, download the [flight project](https://nyfeblade.github.io/openweld/flight/3/Orbit.openweld.json) and use its path in place of `Workspace/scene.json` for both the server and your MCP client.

> Give Orbit a softer landing. Keep the jets, colors and existing clips. Make a new clip called SoftLanding. Show me the last second from the side and check whether either foot goes through the floor.

For a [parametric CAD example](Guide.md#cad-parts-and-drawings), connect the agent to a separate blank project.

> Make a 96 × 56 × 6 mm plate with 6 mm corner radii. Center a collar 36 mm in diameter and 12 mm tall on top. Give both parts a shared 24 mm through-hole. Check that the collar sits flush, then export the assembly as STEP and the plate profile as DXF.

The local launcher checks for [signed updates](Guide.md#updates) in the background. Disable them in **Software updates** or with `node agent.mjs update off`.

[Watch the showreel](https://nyfeblade.github.io/openweld/media/reel.mp4) · [Changelog](https://nyfeblade.github.io/openweld/changelog/) · [Browse interactive projects](https://nyfeblade.github.io/openweld/) · [Read the guide](Guide.md) · [Report a problem or suggest an edit](https://github.com/nyfeblade/openweld/issues)

## Made with OpenWeld

[![Vanta 35 rangefinder](site/media/vanta.jpg)](https://nyfeblade.github.io/openweld/media/vanta.mp4)

[Watch Vanta 35](https://nyfeblade.github.io/openweld/media/vanta.mp4) focus, stop down and fire the shutter to *Silver Halide*. [Open the project](https://nyfeblade.github.io/openweld/vanta/) and solo the shutter to hear how it lands between the breakbeat and the tenor solo.

[Play Expedition](https://nyfeblade.github.io/openweld/expedition/) to pilot a diving robot through eight rings in a submerged city.

Open **Production lab** to test camera positions, match a reference, render a storyboard, generate terrain, simulate contacts, export a flight game or merge checkpoints. [Read the lab guide](Guide.md#production-lab).

The projects below open in Director with editable camera keys and a stereo score. Stillwater, Vanta 35 and Aurelia also have separate effects tracks. Select **Play** to preview the film. Save a project file to keep your changes. The app menu still opens the original templates.

| Open project | Watch film | What to try |
| --- | --- | --- |
| [Stillwater](https://nyfeblade.github.io/openweld/stillwater/) | [16 seconds](https://nyfeblade.github.io/openweld/media/stillwater.mp4) | Balance the paddle strokes against *A Light on the Far Bank*. |
| [Vanta 35](https://nyfeblade.github.io/openweld/vanta/) | [20 seconds](https://nyfeblade.github.io/openweld/media/vanta.mp4) | Inspect nine aperture blades and a synthesized shutter release. |
| [Aurelia](https://nyfeblade.github.io/openweld/aurelia/) | [16 seconds](https://nyfeblade.github.io/openweld/media/aurelia.mp4) | Follow the filaments and mix *Lucent* with underwater ambience. |
| [Meridian 36](https://nyfeblade.github.io/openweld/meridian/) | [16 seconds](https://nyfeblade.github.io/openweld/media/meridian.mp4) | Time the watch assembly to *Escapement*. |
| [Pelagic](https://nyfeblade.github.io/openweld/pelagic/) | [16 seconds](https://nyfeblade.github.io/openweld/media/pelagic.mp4) | Track the shark through a shoal to *Blind Sound*. |

The [Director guide](Guide.md#director) shows how to author camera moves and preview a shot by time. [Sound](Guide.md#processing-and-phrase-editing) covers polyphonic editing, channel inserts and beat-based operations.

The hosted editor runs in your browser with WebGL 2. It supports project files and JSON batches in the Agent console. H.264 and AAC export depend on browser support. Start the local package for live agent access, file synchronization and signed automatic updates. To share a local project with the hosted editor, choose **Pair with GitHub Pages** in the local app and approve the connection.

## Realism review

An agent can construct a subject, measure proportions and attachment points, refine curved surfaces, build a weighted joint chain and inspect four rendered views in one workflow. The editor exposes the same checks in **Realism review**. Press `/` for command search or drag a panel border to resize it.

![Midnight, an animated anglerfish rendered in OpenWeld](docs/anglerfish.jpg)

Try **Examples/Anglerfish.html** in the download or use these commands in the app folder.

```sh
node agent.mjs realism midnight.json "Make an anglerfish"
node agent.mjs export midnight.json midnight.glb
node agent.mjs export midnight.json midnight.mp4 '{"stage":"abyss","width":1920,"height":1080,"seconds":8}'
```

Midnight is generated from an original parametric design. The generator builds the anatomy, materials and 14-bone rig, then measures surface error at successive resolutions. The [review sheet](docs/anglerfish-review.png) shows four views. For other subjects, the agent designs the scene using [operations and constraints](Guide.md#realism-review). Automated checks cannot certify photorealism. The CLI needs a local Chromium-based browser for rendered views and textured exports.

## Game sprites

Choose **Export → Sprite sheet** to turn one animated model into a transparent PNG with a row for each direction. The ZIP adds coordinates and timing data. The [sprite guide](Guide.md#sprite-sheets) covers the camera, shading, outline and palette options.

![Eight views and eight poses of the Midnight anglerfish](docs/sprites.png)

## Sound

[Listen to seven OpenWeld tracks](https://nyfeblade.github.io/openweld/#music), from the piano trio on *The Last Booth* to the chopped breaks on *Glasshouse*. Select a track, drag the waveform to seek, or download the mix. [Instrument credits](docs/Recordings.md) cover the playlist and film scores.

Choose **New audio session** in the project menu. The **Create** tab builds editable musical arrangements and layered effects. Try a [sound design reel](examples/foley.json) or a [score for Midnight](examples/midnight.json) using the `sound` command. For a synchronized example, open **Meridian 36** and click **Sound**. Adjust instruments, timing, automation and effects, then export stereo WAVs, stems, MIDI or a video. The [studio guide](Guide.md#sound-studio) includes an agent workflow and current limits.

### Foley Lab

[Edit the showreel](https://nyfeblade.github.io/openweld/reel/) or [try Stillwater](https://nyfeblade.github.io/openweld/stillwater/). Choose **Foley Lab** in Sound. Solo **Blade lift** in Stillwater to hear the water fall from the paddle. Foley Lab ships as part of OpenWeld under the [MIT license](LICENSE).

![Stillwater in the Foley Lab editor](site/media/foley-lab.jpg)

Open **Sound → Foley Lab** to design effects against a scene or load a local reference clip. Use **Timing** to set the shot length (2–30 seconds) and frame rate. **Follow motion** can turn movement inside a selected area into an amplitude envelope or a sequence of impacts. **Learn material** analyzes the resonances of a recorded tap.

Build up to 16 layers per cue. Lock the sounds you like and use **New take** to vary the others. **Full mix** auditions the edit through the project's mixer. Choose **Add to Sound** or **Update cue** to commit the stereo render and its editable design together. Save the OpenWeld project to keep both. Reopen a cue from its track, or start another from **Create → New effect**. Imported video is for reference and stays outside the saved project.

The [film designs](site/foley.js) use the same engine as the editor. Their timing maps are in picture frames, including the 30 fps reel. Use **Export** inside Foley Lab for isolated layers, variations or a reusable sound library.

## Dandelion at dusk

![Dandelion rendered from generated geometry against a procedural sunset](docs/dandelion.jpg)

Open `dist/Examples/Dandelion.html` after building. The interactive study contains 198 seed bodies, a tapered stalk and individual filament geometry. Drag to orbit and choose **Studio light** to inspect the model. [Generate an editable scene and GLB](Guide.md#botanical-example).

## Product films

Open the project menu, choose **Meridian 36**, then click **Video** to preview the watch opening into five assemblies. Choose **Export → Create exploded view** to animate your own parts. A product spot, a captioned explainer, a continuous exploded view and a turntable are available as MP4 exports. The editor and agent share [the same film controls](Guide.md#exploded-views-and-product-films).

![Five layers of the Meridian 36 watch in an OpenWeld explainer](docs/meridian.jpg)

## Run from source

Use Node.js 22 or newer and npm. From the repository root run the following commands.

```sh
npm ci
npm run build
npm start
```

Open the local URL printed by the server if the browser stays closed. The first launch creates the Orbit robot in `Workspace/scene.json`. Leave the server running to see edits made by an agent. Stop it with Control C.

For a standalone editor, open `dist/OpenWeld.html` in a WebGL 2 browser. Standalone mode stores its own draft. Use **Export → OpenWeld project** to save it to disk.

## Connect Claude Code

With the editor running, open a second terminal in the **same source folder**. If you have Claude Code installed, run the following command.

```sh
npm run claude
```

This starts Claude Code with the [example configuration](mcp.example.json) for that session. Check `/mcp` in Claude Code for the OpenWeld connection. Claude Code handles its own sign-in, permissions, and model usage. For other clients, see the [MCP setup guide](Guide.md#mcp-for-autonomous-agents) and the [Claude Code MCP documentation](https://code.claude.com/docs/en/mcp).

For models with smaller context windows, append `--compact` to the MCP server arguments in a copy of the configuration. The short guide, paged scene summaries and `dryRun` option help agents review small edits before saving.

Try this prompt on a fresh Orbit scene.

> Use OpenWeld to inspect the scene and make a preview. Change Orbit’s blue panels to silver and give it a short, curious head tilt in a new clip. Keep the existing clips. Check the head transform at the start, middle and end. Show a preview and export orbit-blue.glb.

The editor reloads saved changes while idle. The exported model appears in `Workspace/exports`. If MCP starts before the editor, it creates a blank scene. To start from Orbit in that case, use the project menu in the editor or ask the agent to create Orbit **only if the scene is empty**.

For a reproducible demo without a model account, run this once on a fresh Orbit project after starting the editor.

```sh
node dist/agent.mjs apply Workspace/scene.json Orbit-patch.json
node dist/agent.mjs check Workspace/scene.json '{"clip":"Lookout","frames":[0,24,48],"ids":["Head"]}'
node dist/agent.mjs export Workspace/scene.json Workspace/orbit.glb
```

## Existing projects

OpenWeld was previously called Voidweld. The editor opens v1 JSON scenes, `.voidweld` and `.astra` files, as well as existing sound libraries. A new native export uses `.openweld.json`. Use a copy when you want to preserve the original on disk. Earlier GLB metadata is supported on import.

New connections use the server name `openweld` and tools such as `openweld_read`. Update your client to point to this build's `agent.mjs` and keep the same scene path. Existing scripts can call `voidweld_*` and `astra_*` tools directly. OpenWeld also accepts the old browser and update environment variables. To move a standalone browser draft between folders, export it in the previous editor and open the resulting JSON here.

## What the agent can do

| Tools | Purpose |
| --- | --- |
| `openweld_review` | Compare camera candidates, check movement and mix balance, and match framing to an image. |
| `openweld_realism` | Plan, build, inspect and refine a realistic asset. Returns findings and rendered views. |
| `openweld_read`, `openweld_guide` | Read the current scene revision, selected nodes and command reference. |
| `openweld_create`, `openweld_apply`, `openweld_undo` | Start a scene, submit a batch of edits, or swap the current and previous disk revisions. |
| `openweld_cad` | Create or resize parts from dimensioned profiles and inspect their placement and volume. |
| `openweld_texture` | Embed local PNG, JPEG or WebP images from the scene's textures folder. |
| `openweld_check`, `openweld_preview` | Measure geometry and transforms, then render a still or a contact sheet. |
| `openweld_sound` | Design effects, compose music, measure the mix and preview an audio excerpt. |
| `openweld_studio` | Inspect the mix, cue times and instrument catalog. |
| `openweld_export` | Save models, images, movies, WAVs, stems, MIDI, SVG, reports and asset libraries. |

OpenWeld supports procedural meshes, custom topology, boolean operations, materials, rigging, inverse kinematics, keyframes, shape targets, cloth, strand grooming and facial controls. Advanced operations need compatible scene data. Examples include a watch, robot, flower, vase, dandelion and an empty audio session.

The editor and local server need no model account. A connected AI client can send tool results, including images and scene data, to its provider. Use the summary or select individual IDs when possible. Keep personal assets outside the repository or under the ignored Workspace folder. Only serve projects that you trust.

## Development

```sh
npm run verify
```

This runs the engine tests, builds the standalone editor and agent, and exercises the MCP server in a temporary folder. To include a PNG preview and an MP4 export on macOS or Linux, run `OPENWELD_TEST_RENDER=1 npm run verify`. Preview, film rendering, model import and textured GLB export need a locally installed Chromium-based browser with WebGL 2. Set `OPENWELD_BROWSER` to the browser executable if automatic detection fails.

See the [authoring reference](Guide.md) for geometry, materials, animation and interchange. See [contributing](CONTRIBUTING.md) for the module map and test workflow.

## License

OpenWeld's original source is offered under the [MIT License](LICENSE). Bundled libraries, icons and fonts retain their own [notices and terms](Third-party%20notices.txt).

## Brand assets

The [vector logo](docs/openweld.svg), [compact icon](docs/brand/mark-small.svg), [monochrome mark](docs/brand/mono.svg), [wordmark](docs/brand/wordmark.svg) and [banner](docs/banner.png) are available in this repository. Open **OpenWeld · Prism** from the project menu for the editable 3D emblem. The banner is generated artwork. The anglerfish image comes from the engine.
