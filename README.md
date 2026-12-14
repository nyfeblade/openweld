# Voidweld

Voidweld is an open-source 3D editor and digital audio workstation for people and coding agents. Model a prop, animate its parts, attach sounds to the motion, and render the finished film locally. The browser editor, command line and Model Context Protocol (MCP) server all read and write the same JSON scene.

![Voidweld Sound playing a six-track watch project](docs/sound.jpg)

## Sound

Choose **New audio session** in the project menu to compose without a model. For a synchronized example, open **Meridian 36** and click **Sound**. Adjust instruments, timing, automation and effects, then export stereo WAVs, stems, MIDI or a video. The [studio guide](Guide.md#sound-studio) includes an agent workflow and current limits.

## Dandelion at dusk

![Dandelion rendered from generated geometry against a procedural sunset](docs/dandelion.jpg)

Open `dist/Examples/Dandelion.html` after building. The interactive study contains 198 seed bodies, a tapered stalk and individual filament geometry. Drag to orbit and choose **Studio light** to inspect the model. [Generate an editable scene and GLB](Guide.md#botanical-example).

## Product films

Open the project menu, choose **Meridian 36**, then click **Video** to preview the watch opening into five assemblies. Choose **Export → Create exploded view** to animate your own parts. A product spot, a captioned explainer, a continuous exploded view and a turntable are available as MP4 exports. The editor and agent share [the same film controls](Guide.md#exploded-views-and-product-films).

![Five layers of the Meridian 36 watch in a Voidweld explainer](docs/meridian.jpg)

## Run from source

Use Node.js 22 or newer and npm. From the repository root run the following commands.

```sh
npm ci
npm run build
npm start
```

Open the local URL printed by the server if the browser stays closed. The first launch creates the Orbit robot in `Workspace/scene.json`. Leave the server running to see edits made by an agent. Stop it with Control C.

For a standalone editor, open `dist/Voidweld.html` in a WebGL 2 browser. Standalone mode stores its own draft. Use **Export → Voidweld project** to save it to disk.

## Connect Claude Code

With the editor running, open a second terminal in the **same source folder**. If you have Claude Code installed, run the following command.

```sh
npm run claude
```

This starts Claude Code with the [example configuration](mcp.example.json) for that session. Check `/mcp` in Claude Code for the Voidweld connection. Claude Code handles its own sign-in, permissions, and model usage. For other clients, see the [MCP setup guide](Guide.md#mcp-for-autonomous-agents) and the [Claude Code MCP documentation](https://code.claude.com/docs/en/mcp).

Try this prompt on a fresh Orbit scene.

> Use Voidweld to inspect the scene and make a preview. Change Orbit’s orange panels to cobalt blue and give it a short, curious head tilt in a new clip. Keep the existing clips. Check the head transform at the start, middle and end. Show a preview and export orbit-blue.glb.

The editor reloads saved changes while idle. The exported model appears in `Workspace/exports`. If MCP starts before the editor, it creates a blank scene. To start from Orbit in that case, use the project menu in the editor or ask the agent to create Orbit **only if the scene is empty**.

For a reproducible demo without a model account, run this once on a fresh Orbit project after starting the editor.

```sh
node dist/agent.mjs apply Workspace/scene.json Orbit-patch.json
node dist/agent.mjs check Workspace/scene.json '{"clip":"Lookout","frames":[0,24,48],"ids":["Head"]}'
node dist/agent.mjs export Workspace/scene.json Workspace/orbit.glb
```

## Existing projects

Open your previous v1 JSON scene directly. You can also open a standalone `.astra` file. A new native export uses `.voidweld.json`. Use a copy when you want to preserve the original on disk. Earlier GLB metadata is supported on import.

New connections use the server name `voidweld` and tools such as `voidweld_read`. Update your client to point to this build's `agent.mjs` and keep the same scene path. Existing scripts can call the older tool names directly. To move a standalone browser draft between folders, export it in the previous editor and open the resulting JSON here.

## What the agent can do

| Tools | Purpose |
| --- | --- |
| `voidweld_read`, `voidweld_guide` | Read the current scene revision, selected nodes and command reference. |
| `voidweld_create`, `voidweld_apply`, `voidweld_undo` | Start a scene, submit a batch of edits, or swap the current and previous disk revisions. |
| `voidweld_texture` | Embed local PNG, JPEG or WebP images from the scene's textures folder. |
| `voidweld_check`, `voidweld_preview` | Measure geometry and transforms, then render a still or a contact sheet. |
| `voidweld_studio` | Inspect the mix, cue times and instrument catalog. |
| `voidweld_export` | Save models, images, movies, WAVs, stems, MIDI, SVG, reports and asset libraries. |

Voidweld supports procedural meshes, custom topology, boolean operations, materials, rigging, inverse kinematics, keyframes, shape targets, cloth, strand grooming and facial controls. Advanced operations need compatible scene data. Examples include a watch, robot, flower, vase, dandelion and an empty audio session.

The editor and local server need no model account. A connected AI client can send tool results, including images and scene data, to its provider. Use the summary or select individual IDs when possible. Keep personal assets outside the repository or under the ignored Workspace folder. Only serve projects that you trust.

## Development

```sh
npm run verify
```

This runs the engine tests, builds the standalone editor and agent, and exercises the MCP server in a temporary folder. To include a PNG preview and an MP4 export on macOS or Linux, run `VOIDWELD_TEST_RENDER=1 npm run verify`. Preview, film rendering, model import and textured GLB export need a locally installed Chromium-based browser with WebGL 2. Set `VOIDWELD_BROWSER` to the browser executable if automatic detection fails.

See the [authoring reference](Guide.md) for geometry, materials, animation and interchange. See [contributing](CONTRIBUTING.md) for the module map and test workflow.

## License

Voidweld's original source is offered under the [MIT License](LICENSE). Bundled libraries, icons and fonts retain their own [notices and terms](Third-party%20notices.txt).
