# OpenWeld

Open **OpenWeld.html** in a WebGL 2 browser for the standalone editor. It keeps its own draft. Choose **Export → OpenWeld project** to save a durable copy.

Existing v1 scenes from Voidweld and Astra open directly. Legacy agent calls still work. Exports use the new `.openweld.json` extension. Browser drafts can be local to a single page, so export any existing draft before switching to the new editor.

## CAD and audio

Choose **CAD parts** to draw a profile in millimetres. Use **Build solid** to extrude it. Select the part and choose **Edit dimensions** in the inspector to revise it, or save STEP and DXF. Use **Open / import** for STEP and IGES assemblies. See **CAD parts and drawings** in Guide.md for exchange limits.

For a full breakbeat session, choose **New audio session → Create → Build Cut the Power**. Choose **Sampler** to type a phrase, slice a break or make an instrument. Use **Export → Stereo MP3** for a 320 kbps mix.

## Play Night Ferry

In the editor, import **Examples/Night-Ferry.openweld.json** and press Play. Give OpenWeld time to render the first mix locally. The saxophone joins the band around 0:10. Select a note on **Tenor / ribbon** and use **Source → Tenor articulation** to change its attack. On a piano channel, try **Channel → String resonance** with the sustain pedal held. Use **Master → Mic spill** to hear how much of each instrument reaches other microphones.

To write another take, choose **Create → Arrangement → Night Ferry · Tenor quartet**. Save existing edits before replacing an arrangement. Use **Export → OpenWeld project** to preserve the performance and **Export → All stems · ZIP** to mix the seven tracks elsewhere. Keep the piano credit from **Third-party notices.txt** with distributed audio. See [the tenor guide](Recording/Solo.md) for a short playable phrase.

## Play The Last Booth

In the editor, import **Examples/Last-Booth.openweld.json** and press Play. The studio first renders 52 bars of piano, double bass and drums locally. Pick a note in the timeline to edit its performance. Use Channel for tape, texture and mic placement, and Master for the shared room. For sharing, keep the piano attribution in **Third-party notices.txt**. The **Recording** folder includes articulation and room notes.

## Try Vesper

Open the project menu beside the OpenWeld mark and select **Vesper · Flight rig**. Press Play for the preflight clip. Select Monocoque or GillsL in the hierarchy and open **Geometry → Edit geometry** to change the cross sections or the slotted plates. Open **Textures → UV atlas & weathering** on Monocoque to inspect the unique finish, rebake the surface and save the maps. The Export menu checks for texture folds when reducing triangles. **Export → Bake flight path** animates a root over the active clip. For a complete walk-through see [Building a playable aircraft](Guide.md#building-a-playable-aircraft).

Use a fresh clip to drive Vesper’s 25 flexible parts from the flight solver. Selecting the existing Preflight clip preserves its authored wing curves by default. To replace those curves, enable wing flex and overlapping motion in the flight dialog. The left and right channels in the exported GLB use the same parent-space units as the model.

## Design sound effects

Open **Sound → Foley Lab**. Select a layer and press Space to listen. Use **Full mix** to hear it with the project, then **Add to Sound** or **Update cue** and save the project. The [Stillwater film](https://nyfeblade.github.io/openweld/stillwater/) includes an editable paddle stroke.

## Try the soundstage

Open **Examples/Threshold.openweld.json** and choose **Sound**. Follow the listener from the workshop to the exterior and inspect the walls in Master. **Examples/Riftcoast.openweld.json** contains the game’s 18 individual sound sources. Preview them one at a time. The game combines and automates those voices in response to the camera, aircraft, ground and weather.

## Deliver a game asset or film

Choose **Export → Game assets · ZIP** for a checked animated GLB, optional mesh reduction, sprite atlas and 16-bit WAV when the project has audio. Read the [game asset guide](Guide.md#game-assets) for engine import checks.

Choose **Export → Finish film** to assemble projects, set transitions, import or write captions and master the soundtrack. Save an editable ZIP or export the finished MP4. The [finishing guide](Guide.md#final-assembly-and-mastering) includes agent and command-line examples.

## Realism and updates

Open **Examples/Anglerfish.html** for an interactive deep-sea study. Choose **Midnight · Anglerfish** or **OpenWeld · Prism** from the project menu in the editor. Press `/` to find a command. Use **Realism review** to plan, inspect or run targeted repairs. The [guide](Guide.md#realism-review) includes an agent example.

Launch the local app for signed [automatic updates](Guide.md#updates). The project menu has **Software updates**. Opening an HTML file alone uses the version on disk.

## Sound and dandelion

Select **Breakwater · Foley scene** from the project menu for a 17-track procedural soundscape. Press Play, try changing the space on a cue and export the dry sources using **Game Foley**.

Use the project menu for a new audio session or click **Sound** to score the current animation. Choose **Create** to compose music or add layered effects. To generate game sprites, open **Export → Sprite sheet** in the 3D editor. Open **Examples/Dandelion.html** to inspect the botanical model. See the [studio guide](Guide.md#sound-studio) for controls and export settings.

## Direct a scene

In **Sound → Director**, use **Cast** to link an animated head to a voice track. Select the dialogue role for the channel. **Production lab → Review → Draft from dialogue** can propose reaction beats and new shots. Select a beat in the acting lane to adjust the gesture. The [cinema guide](Guide.md#cinema) includes a complete agent example.

## Play Expedition

[Fly through eight rings](https://nyfeblade.github.io/openweld/expedition/) with the arrow keys, WASD, a controller or touch. To change the course, choose **ECHOES** from the project menu and open **Production lab → Play**. Use **Versions** to save checkpoints in this browser.

To let the hosted editor share your local file, select **Pair with GitHub Pages** in the local project menu. Approve only if you trust the hosted editor. Keep the local tab open and select **Stop sharing** to disconnect.

## Direct an original film

Choose Stillwater, Vanta 35 or Aurelia in the project menu. Open **Sound → Director** and press Play. Adjust the numbered camera keys, or select a note and open Piano roll. **Inserts** changes a channel's sound. See the [Director guide](Guide.md#director) for the same workflow with an agent.

## Make a product film

Choose **Meridian 36** in the top-left project menu, then open **Video**. Drag the slider to the start, click **Play**, choose a style and click **Save MP4**. For your own model choose **Export → Create exploded view**. Use separate parts and group details that should stay together. The [film guide](Guide.md#exploded-views-and-product-films) covers labels, offsets, sound and agent commands.

## Use OpenWeld with Claude Code

For live edits, use Node.js 22 or newer and Claude Code. Open a terminal in this extracted folder. Start the editor first.

```sh
node agent.mjs serve Workspace/scene.json --open
```

On macOS you can also double-click **Launch OpenWeld.command**. The first launch creates the Orbit robot. Open the printed address if your browser stays closed.

In a second terminal in this same folder, start a [Claude Code session with MCP](https://code.claude.com/docs/en/mcp).

```sh
claude --mcp-config mcp.example.json
```

Check `/mcp` in Claude Code. Then try the following prompt on the sample project.

> Use OpenWeld to inspect Orbit. Make the blue panels silver and add a curious head tilt. Keep the original clips, render a preview and export orbit-blue.glb.

The export goes into **Workspace/exports**. Keep the first terminal open to see live edits. Close it with Control C when finished. The session configuration leaves your persistent Claude Code settings unchanged.

Claude Code handles sign-in and model usage. Scenes and previews read by an agent can be sent to its provider. To edit a personal project, work on a copy of the native JSON and point both commands at that copy. See [Guide.md](Guide.md) for the complete command reference. A local Chromium-based browser is required for automated image previews and textured GLB export.
