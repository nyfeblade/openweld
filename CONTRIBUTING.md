# Contributing to OpenWeld

Start with a small scene that demonstrates the behavior you want to change. Describe the expected result and include a command, operation list or reproducible set of editor steps. Use original examples that can be shared.

## Where to look

- `src/engine.js` evaluates scenes, operations, rigs and animation.
- `src/node.js` implements revision checks, disk writes, the CLI, MCP and the editor server.
- `src/ui.js`, `src/view.js` and `src/worker.js` handle the editor, viewport and automated rendering.
- `src/sculpt.js`, `src/refine.js`, `src/finish.js` and `src/imports.js` handle geometry and materials.
- `src/tissue.js`, `src/drape.js`, `src/fibers.js` and `human/` contain character and simulation code.
- `src/assembly.js` creates exploded animation clips. `src/film.js`, `src/filmLight.js` and `src/titles.js` direct the shots.
- `src/filmPanel.js` and `src/filmAudio.js` handle previews. `src/score.js` synthesizes sound and `src/mp4.js` packages the encoded footage.
- `src/director.js` interpolates camera keys and `src/water.js` renders reflections. The camera and audio editors live in `src/studio/` alongside the sequencer and effects.
- `src/lab/` contains camera and audio checks, reference search, procedural worlds, physics, navigation, the flight game, project merging and paired editing. Test changes with `test/lab.test.mjs`.
- `src/collection/` builds Echoes, Stillwater, Vanta 35 and Aurelia, including their music and sound effects. The site uses the game exporter for Expedition. The hosted films use the scene generators with a separate edit for Vanta 35 in `site/vanta.js`.
- `src/examples.js` defines the bundled scenes. The sample edit is in `Orbit-patch.json`.

## Before submitting

1. Install dependencies with `npm ci`. Run `npm run verify` after your change. The tests use temporary files for MCP calls.
2. Add a regression test to `test.mjs`, `test/collection.test.mjs` or `test/mcp.test.mjs` as appropriate. Keep older scenes readable. A rejected edit should preserve the previous scene.
3. For a visual change, compare a fixed camera and pose before and after. Check the standalone editor and the local server. For a new operation, include a small example in Guide.md.
4. Keep generated builds, local settings, private scenes and logs out of the patch. If dependencies change, review their terms and update the build's notices and checked-in notices together.

## Stable builds

Run `npm run verify` and inspect the examples before packaging. Use `OPENWELD_AUTO_UPDATE=0` while testing a local development server to suppress network checks. A build from source requires no release credentials.

The official distribution uses a pinned Ed25519 public key in `scripts/release-public.pem`. A maintainer increments the version in `package.json` and updates the lockfile, then runs `npm run release:pack` with the matching private key file outside the checkout. The default is `~/.config/openweld/release-signing.pem` with a fallback to the existing `~/.config/voidweld/release-signing.pem`. Set `OPENWELD_SIGNING_KEY` to use another file. Commit `releases/desktop/OpenWeld-App.zip` and `releases/desktop/openweld.json` together with the corresponding source. The older feeds directly under `releases/` stay at 2.4.0 for launchers with smaller download limits. Never commit the private key.

Forks distributing independent updates should set their own HTTPS origin in `src/updates.js` and replace the public key before building. Only a new app download changes the trusted launcher, its origin and verification key. Changes to the launcher itself require a fresh installation.

## Website

Run `npm ci` and `npm run build:site` at the repo root. Preview with `python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/pages` and visit [localhost](http://127.0.0.1:8080/). Use relative URLs for site resources so they also work under `/openweld/` on [GitHub Pages](https://nyfeblade.github.io/openweld/).

Edit the landing page in `site/`. The homepage and its editable Resonance project use the same loft geometry and animation in `site/resonance.js`. The listening room uses a custom lighting shader and amplitude peaks from each recording in `site/music.json`. Keep the original Glass Tides arrangement in the downloadable Resonance project. The editor shows the regular material preview. The Orbit viewer in the showcase uses the engine's example, rig and lighting. The editor and two interactive examples come from the signed release archive, which the site build verifies using the public key. Publishing a new app package updates the version, download and hosted studio together. The embedded films and music in `site/media` are original OpenWeld project exports. Keep local workspaces outside this directory.

Publishing a signed desktop version on `main` automatically adds it to the [changelog](https://nyfeblade.github.io/openweld/changelog/). The Pages build reads the signed manifests from Git history and links each new version to its release commit and the comparison with its predecessor. Use descriptive commit subjects. Up to five distinct summaries from the release commit and intervening app changes appear in the notes. Use a full Git checkout to preview the complete history locally.

For custom release notes, add the matching version to [the changelog entries](site/changelog/entries.js). Handwritten notes take precedence. Give website updates a unique, stable slug. Keep entries in reverse chronological order and link to a project or guide when readers can try the change.

The hosted films use stereo PCM16 masters in `site/scores/` at 48 kHz. The site build pairs them with the editable film designs in `site/foley.js` through `site/soundtracks.js`. The same renderer runs in `src/studio/foleyLab/`. Run `node --test test/foleyLab.test.mjs test/collection.test.mjs` after changing the sounds or picture timing. Keep [recording credits](docs/Recordings.md) with any distributed mix. To render the hosted cut after `npm run build` and `npm run build:site`, run the following at the repository root. Substitute `vanta`, `meridian`, `pelagic` or `aurelia` for `stillwater` to render the other films. The reel uses the finished video as a reference for its sound project. The full-resolution files stay outside the site. Use a compressed copy for the gallery.

```sh
node dist/agent.mjs export dist/pages/stillwater/stillwater.openweld.json stillwater.mp4 '{"width":1920,"height":1080,"fps":24,"sound":"studio","mode":"director"}'
```

The Pages workflow checks site builds in pull requests that touch the site, its assets, or its workflow. Only main can publish. After deployment, check the display modes, gallery, reel, launch link, ZIP and setup tabs at desktop and phone widths.
