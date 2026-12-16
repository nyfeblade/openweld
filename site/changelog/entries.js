// Optional release notes and website updates, newest first. Signed releases appear automatically.
export const entries = [
  {
    version: '2.12.0',
    date: '2026-12-16',
    title: 'Foley Lab joins OpenWeld Sound',
    notes: [
      'Open Sound and choose Foley Lab to build an effect against a 3D scene or a video. Follow motion to time a layer, or record a tap to capture how a material rings.',
      'Lock the sounds you like, try another take and listen with the score before updating the cue. The project keeps the layers and a stereo render together.',
      'All five films and the showreel have new effects. Open Stillwater and solo Blade entry or Blade lift to hear the two halves of a paddle stroke.',
    ],
    action: ['Edit Stillwater', '../stillwater/'],
    images: ['foley-lab.jpg'],
  },
  {
    version: '2.11.2',
    date: '2026-12-16',
    title: 'Live water in the scene editor',
    notes: [
      'Water reflects the scene in Material view. Scrub the timeline or press Play to see the ripples move with the film.',
      'Stillwater opens on the lake with a new paddler. His elbows bend as he pulls, and the paddle turns as it clears the water.',
      'All five films have new scores. The showreel cuts on the beat, Vanta 35 leaves space for the shutter, and you can hear the balance ticking inside Meridian 36.',
    ],
    action: ['Edit Stillwater', '../stillwater/'],
    images: ['stillwater-editor.jpg'],
  },
  {
    slug: 'stillwater',
    date: '2026-12-16',
    title: 'Lantern light on Stillwater',
    notes: [
      'The lantern casts warm light across the paddler’s face and hands. Small ripples follow each stroke and fade into the lake.',
      'The mountain ridges keep their detail as the camera cuts to the flock crossing the sun. The same changes are in the editable Director project and the showreel.',
    ],
    action: ['Watch Stillwater', '../media/stillwater.mp4?v=2.11.1-stillwater2'],
    images: ['stillwater.jpg?v=2.11.1-stillwater2'],
  },
  {
    slug: 'film-collection',
    date: '2026-12-16',
    commit: '85fea7e215e9ccd4038cded0d1dc94365d9e53c6',
    title: 'Four films rebuilt in 1080p',
    notes: [
      'Aurelia, Stillwater, Meridian 36 and Pelagic have new camera moves, lighting and animation. All four keep their original scores.',
      'Like Vanta 35, each film now opens in Director so you can change the shots or remix the audio.',
    ],
    action: ['Watch the showreel', '../media/reel.mp4?v=2.11.1-stillwater2'],
    images: ['aurelia.jpg', 'stillwater.jpg', 'dial.jpg', 'pelagic.jpg'],
  },
  {
    version: '2.11.1',
    date: '2026-12-16',
    commit: '173bd00385a115055759452ebc44288b335efec0',
    title: 'Vanta 35 dial correction',
    notes: [
      'The film speed numbers now sit around the rear dial, with ISO 400 aligned to the red index. The leather grain on the film door matches the sides of the camera.',
    ],
    action: ['Open Vanta 35', '../vanta/'],
    images: ['vanta-back.jpg'],
  },
  {
    version: '2.11.0',
    date: '2026-12-16',
    commit: '936445aed35a477bdf2f6af2f7a174f8a6b3903b',
    title: 'CAD parts, live instruments and Vanta 35',
    notes: [
      'Sketch parts in millimetres, edit hole positions and export DXF drawings or STEP assemblies. Import STEP and IGES files to inspect and animate their surfaces.',
      'Mix a virtual ensemble with individual mic positions in a shared room. The rebuilt Vanta 35 also brings a working nine-blade aperture and a new 20-second film.',
    ],
    upgrade:
      'Upgrading from 2.4? Save your projects and unzip the new download in a fresh folder. The CAD tools and recorded instruments exceed the old updater’s size limit.',
    action: [
      'Read the CAD guide',
      'https://github.com/nyfeblade/openweld/blob/main/Guide.md#cad-parts-and-drawings',
    ],
    images: ['vanta.jpg'],
  },
  {
    slug: 'listening-room',
    date: '2026-12-16',
    commit: '1e4d75f90dc0476a3d416f7d7974b8e1391d516a',
    title: 'A seven-track listening room',
    notes: [
      'Play original OpenWeld recordings from Glasshouse to The Last Booth. The short films and showreel also have new scores made in OpenWeld Sound.',
    ],
    action: ['Listen to the playlist', '../#music'],
  },
  {
    slug: 'orbit-flight',
    date: '2026-12-16',
    commit: 'c3c90a2c8d5b6d0ffac2bdbe6b7fd6df6f248ac3',
    title: 'Give Orbit a jetpack',
    notes: [
      'Replay 55 agent edits from the first coat of paint to liftoff. Inspect the operations, edit an intermediate scene or download the animated GLB.',
    ],
    action: ['Try the agent demo', '../flight/'],
    images: ['liftoff.jpg'],
  },
  {
    version: '2.4.0',
    date: '2026-12-14',
    commit: '094ba3571d02bf9c1a06e15a379ea45d2f3a66dd',
    title: 'Production lab and paired editing',
    notes: [
      'Test camera positions, render storyboards and build terrain in Production lab. Pair the hosted editor with your local agent to see edits in the browser.',
      'Sound gained sampled instruments. The new game exporter powers Expedition, a playable dive through a submerged city.',
    ],
    action: ['Play Expedition', '../expedition/'],
    images: ['expedition.jpg'],
  },
  {
    version: '2.3.0',
    date: '2026-12-14',
    commit: '09559ea6b844a037eb00f0a280c5bbec4f662e0a',
    title: 'Director and the piano roll',
    notes: [
      'Cut between cameras and time shots to the score in Director. Edit chords in the piano roll and apply stereo effects. Stillwater, Vanta 35 and Aurelia shipped as editable films.',
    ],
    action: ['Open Stillwater', '../stillwater/'],
    images: ['stillwater-studio.jpg'],
  },
  {
    slug: 'browser-studio',
    date: '2026-12-14',
    commit: 'f8b50ac4e12582b5a8b2f4470fa1a54506c20a36',
    title: 'OpenWeld in the browser',
    notes: [
      'The first public site brought the editor and interactive projects to GitHub Pages. Visitors can open a scene and save their edits without installing the desktop app.',
    ],
    action: ['Launch studio', '../studio/'],
  },
  {
    version: '2.2.2',
    date: '2026-12-14',
    commit: 'ed6c0016830f03e58528827af94f88f18a98fc9e',
    title: 'Meridian 36 engravings',
    notes: [
      'The watch now carries the OpenWeld name on its dial and clasp. The project previews show the updated lettering.',
    ],
    action: ['Open Meridian 36', '../meridian/'],
    images: ['dial.jpg'],
  },
  {
    version: '2.2.1',
    date: '2026-12-14',
    commit: 'c8232b1d87098f3db89f89216fff70b5f0cfbf19',
    title: 'Launcher path fix',
    notes: ['OpenWeld and Voidweld clients can now start the agent through a symbolic link to the launcher.'],
  },
  {
    version: '2.2.0',
    date: '2026-12-14',
    commit: 'f5a05534830cad9d72ef67e1d89612c85907cfa8',
    title: 'Voidweld became OpenWeld',
    notes: [
      'New projects save as .openweld.json. Existing Voidweld and Astra projects, sound libraries and agent tools continue to work.',
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-14',
    commit: '276d5790299d730ddd43ca42a4bc44e2a9eb231d',
    title: 'Realism review and signed updates',
    notes: [
      'Measure proportions, refine curved surfaces and compare rendered views of a model. Voidweld also gained signed updates and Midnight, an animated anglerfish study.',
    ],
    action: ['Explore Midnight', '../midnight/'],
    images: ['midnight.jpg'],
  },
  {
    version: '2.0.0',
    date: '2026-12-14',
    commit: 'dd1377f4d38fe1c5a5d6cb6951bfc72af1acf4c7',
    title: 'The first public studio',
    notes: [
      'Voidweld combined 3D modeling, animation, sound and film export in one local editor. Agents could edit the same project through the Model Context Protocol.',
    ],
    action: ['Explore Dandelion', '../dandelion/'],
    images: ['dandelion.jpg'],
  },
]
