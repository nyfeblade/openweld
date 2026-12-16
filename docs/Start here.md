# OpenWeld

Open **OpenWeld.html** in a WebGL 2 browser for the standalone editor. It keeps its own draft. Choose **Export → OpenWeld project** to save a durable copy.

Existing v1 scenes from Voidweld and Astra open directly. Legacy agent calls still work. Exports use the new `.openweld.json` extension. Browser drafts can be local to a single page, so export any existing draft before switching to the new editor.

## Realism and updates

Open **Examples/Anglerfish.html** for an interactive deep-sea study. Choose **Midnight · Anglerfish** or **OpenWeld · Prism** from the project menu in the editor. Press `/` to find a command. Use **Realism review** to plan, inspect or run targeted repairs. The [guide](Guide.md#realism-review) includes an agent example.

Launch the local app for signed [automatic updates](Guide.md#updates). The project menu has **Software updates**. Opening an HTML file alone uses the version on disk.

## Sound and dandelion

Use the project menu for a new audio session or click **Sound** to score the current animation. Choose **Create** to compose music or add layered effects. To generate game sprites, open **Export → Sprite sheet** in the 3D editor. Open **Examples/Dandelion.html** to inspect the botanical model. See the [studio guide](Guide.md#sound-studio) for controls and export settings.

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
