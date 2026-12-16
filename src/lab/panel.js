import { validate, applyOps } from '../engine.js'
import { openFilm } from '../film.js'
import { reviewFilm } from './direct.js'
import { reviewCamera } from './review.js'
import { motion } from './checks.js'
import { match } from './match.js'
import { mergeProjects, vault } from './history.js'
import { gameFile, expedition } from './game.js'
import { compile } from '../studio/plan.js'
function read(file, mode = 'readAsText') {
  if (!file) throw Error('Choose a file first.')
  if (file.size > 32000000) throw Error('Choose a file under 32 MB.')
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r[mode](file)
  })
}
export function labPanel({ doc, modal, esc, dialog, saveFile, selected, commit, apply }) {
  const tabs = ['Review', 'Storyboard', 'Generate', 'Simulate', 'Play', 'Versions']
  const button = (id, title, primary = false) =>
    `<button type="button" data-lab="${id}" class="${primary ? 'primary' : 'border'}">${title}</button>`
  const opts = (items, current) =>
    items.map((v) => `<option ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join('')
  const roots = doc.nodes.filter((n) => !n.parent && ['mesh', 'group'].includes(n.kind)).map((n) => n.id)
  const shots = doc.production?.shots || []
  const cuts = shots.filter((k, i) => i === 0 || k.cut)
  const header = `<div id="labTabs">${tabs.map((n) => button(n, n)).join('')}</div><div id="labContent"></div><div id="labFeedback" role="status"></div>`
  modal('Production lab  /  ' + doc.name, header, null, '', true)
  const $ = (id) => dialog.querySelector('#' + id)
  const result = $('labFeedback'),
    body = $('labContent')
  const status = (msg) => (result.textContent = msg)
  const change = (batch, name) => {
    apply(batch, name)
    dialog.close()
  }
  const download = (name, value) => saveFile(name, JSON.stringify(value), 'application/json')
  let proposals = [],
    tab = '',
    worker
  const line = (...s) => '<div class="labRow">' + s.join('') + '</div>'
  const panel = (title, text, contents) => `<section><h3>${title}</h3><p>${text}</p>${contents}</section>`
  const pages = {
    Review: () =>
      panel(
        'Story and pacing',
        'Review timing, dialogue and repeated angles. To propose new shots, mark shot sizes in Director → Cast. Applying coverage replaces camera keys.',
        line(
          button('film', 'Review edit'),
          button('coverage', 'Plan shots'),
          button('conversation', 'Draft from dialogue'),
        ),
      ) +
      panel(
        'Shot visibility',
        'Check the line of sight to tracked subjects. Test alternate camera positions at nine moments in each shot.',
        line(
          button('scan', 'Check cameras', true),
          button('probe', 'Measure selected motion'),
          button('mix', 'Analyze score'),
        ),
      ) +
      panel(
        'Match a reference',
        'Choose the time of a camera key and an image. Compare 17 renders by color, contrast and edge placement.',
        line(
          `<select aria-label="Camera key" id="refTime">${shots.map((q) => `<option value="${q.time}">${q.time} s · ${esc(q.name || q.follow || 'Camera')}</option>`).join('')}</select><input aria-label="Reference" type="file" id="refFile" accept="image/png,image/jpeg,image/webp">`,
          button('match', 'Compare'),
        ),
      ) +
      '<div id="labCompare"></div><div id="labReport"></div><div id="labApply" hidden>' +
      button('accept', 'Apply suggested edits', true) +
      '</div>',
    Storyboard: () =>
      panel(
        'Shot list',
        esc(cuts.length + ' shots · ' + (doc.production?.seconds ?? 0) + ' seconds') +
          ' · Render a contact sheet from up to 48 cuts.',
        line(button('render', 'Render storyboard', true), button('sheet', 'Save PNG')),
      ) + '<div id="boardView"></div>',
    Generate: () =>
      panel(
        'Procedural geometry',
        'Change the seed to grow a new variation. You can edit the resulting object or save its construction steps for another project.',
        line(
          `<select id="world" aria-label="Generator">${opts(['Terrain', 'Coral', 'Tree', 'City', 'Forest', 'Shoal', 'Stone circle', 'Lit terrain'])}</select><label>Seed <input id="seed" type="number" min="0" max="1000000" value="46"></label>`,
          button('make', 'Add geometry', true),
          button('recipe', 'Export recipe'),
        ),
      ) +
      panel(
        'Recipe library',
        'Import a JSON array of OpenWeld operations. Review the changes before applying them in one undo step.',
        line('<input type="file" id="pack" accept=".json">', button('read', 'Inspect recipe')),
      ) +
      '<div id="labReport"></div><div id="labApply" hidden>' +
      button('accept', 'Apply recipe', true) +
      '</div>',
    Simulate: () =>
      panel(
        'Dynamics & sound',
        'Drop a new sphere, or use an existing root object with a spherical collider. Bakes animation and contact sounds into the first clip. Use a matching production duration for audio.',
        line(
          `<select id="body" aria-label="Body">${opts(['New sphere', ...roots])}</select><select aria-label="Surface" id="material">${opts(['brass', 'glass', 'stone', 'wood', 'rubber', 'steel'])}</select><label>Radius <input id="radius" type="number" min=".01" max="20" step=".05" value=".4"></label>`,
        ) +
          line(
            `<label>Floor Y <input id="floor" type="number" value="0"></label><label>Bounce <input id="bounce" type="number" min="0" max="1" step=".05" value=".74"></label><label><input id="wet" type="checkbox"> Buoyancy</label><label><input id="audio" type="checkbox" checked> Foley</label>`,
          ) +
          line(button('drop', 'Bake simulation', true)),
      ) +
      panel(
        'More controls',
        'Use the simulate operation in the Agent console to add more bodies, springs, break points, gravity and currents.',
        button('simRecipe', 'Save setup as recipe'),
      ),
    Play: () =>
      panel(
        'Playable project',
        doc.game
          ? 'Fly through gold rings and avoid hazards. Edit the course below and save a self-contained game with keyboard, touch and controller input.'
          : 'Choose a root object to fly through a starter course. For best results use a player about one unit across.',
        line(
          `<select id="pilot" aria-label="Player">${opts(roots, doc.game?.player || selected)}</select>`,
          button('course', 'Save course', true),
          button('game', 'Export game'),
          button('launch', 'Play now'),
        ),
      ) +
      `<textarea id="rules" aria-label="Game configuration" rows="12">${esc(JSON.stringify(doc.game || { ...expedition(), rules: [] }, null, 2))}</textarea>`,
    Versions: () =>
      panel(
        'Save a checkpoint',
        'Store a named copy in this browser. Restore a checkpoint to branch from it, or download a portable copy.',
        line(
          '<input id="checkpoint" placeholder="Checkpoint name" maxlength="60">',
          button('snapshot', 'Save checkpoint', true),
        ) +
          line(
            '<select id="versions" aria-label="Checkpoints"></select>',
            button('restore', 'Restore'),
            button('copy', 'Download'),
            button('forget', 'Delete'),
          ),
      ) +
      panel(
        'Merge another edit',
        'Select the shared checkpoint above and choose the other project file. Independent edits combine. Conflicts leave this project intact.',
        line('<input type="file" id="incoming" accept=".json">', button('merge', 'Merge file')),
      ) +
      panel(
        'Reuse a look',
        'Bring camera lighting and material settings from the selected checkpoint into this project. Materials match by name.',
        button('look', 'Use saved look'),
      ),
  }
  async function reload() {
    const list = await vault('list')
    if ($('versions')) $('versions').innerHTML = opts(list.reverse())
  }
  function fresh(prefix) {
    let n = 1
    while (
      doc.nodes.some((x) => x.id === prefix + n) ||
      doc.materials[prefix + n] ||
      doc.production?.tracks.some((t) => t.id === prefix + n)
    )
      n++
    return prefix + n
  }
  function spawn() {
    const seed = +$('seed').value,
      kind = $('world').value,
      id = fresh(kind.replace(' ', ''))
    const source = { type: 'arbor', height: 3, levels: 6, seed }
    const types = {
      Terrain: { type: 'terrain', relief: 1.8, size: [16, 16] },
      'Lit terrain': {
        type: 'terrain',
        relief: 2.6,
        size: [16, 16],
        segments: 128,
        lighting: { sun: [0.7, 0.26, -1], strength: 0.85, bounces: 2 },
      },
      Tree: { ...source, fan: 1.2 },
      Coral: { ...source, fan: 0.18, spread: 1.13 },
      Forest: { type: 'scatter', count: 40, region: [14, 0, 14], source: { ...source, levels: 4 } },
      City: {
        type: 'scatter',
        count: 120,
        pattern: 'street',
        gap: 2,
        region: [28, 9, 28],
        source: { type: 'box' },
      },
      Shoal: {
        type: 'scatter',
        pattern: 'shoal',
        count: 170,
        source: { type: 'sphere', segments: 8, radius: 0.08, scale: [3, 1, 0.66] },
      },
      'Stone circle': {
        type: 'scatter',
        pattern: 'ring',
        count: 36,
        region: [10, 0, 10],
        source: { type: 'box', size: [1, 0.55, 0.7] },
      },
    }
    const colors = ['#7c9e8c', '#f45646', '#795131', '#7a97ad', '#367259', '#6fcfdc', '#9b8872', '#95a48a']
    return [
      { op: 'material', id, props: { color: colors[$('world').selectedIndex], roughness: 0.54 } },
      { op: 'add', node: { kind: 'mesh', id, mat: id, geo: { ...types[kind], seed } } },
    ]
  }
  function simulation() {
    const radius = +$('radius').value,
      make = $('body').selectedIndex === 0,
      id = make ? fresh('Orb') : $('body').value
    const floor = +$('floor').value
    return [
      ...(make
        ? [
            { op: 'material', id, props: { color: '#ec9746', metalness: 0.65, roughness: 0.25 } },
            {
              op: 'add',
              node: {
                kind: 'mesh',
                mat: id,
                id,
                geo: { type: 'sphere', radius },
                p: [0, floor + radius + 3, 0],
              },
            },
          ]
        : []),
      {
        op: 'simulate',
        floor,
        sound: $('audio').checked ? fresh('Hits') : false,
        ...($('wet').checked ? { fluid: floor + 1.6 } : {}),
        bodies: [
          { id, radius, material: $('material').value, restitution: +$('bounce').value, density: 0.65 },
        ],
      },
    ]
  }
  function propose(ops, text) {
    proposals = ops || []
    $('labApply').hidden = !proposals.length
    $('labReport').textContent = text
  }
  async function run(id) {
    status('')
    if (tabs.includes(id)) {
      tab = id
      body.innerHTML = pages[id]()
      dialog
        .querySelectorAll('#labTabs button')
        .forEach((b) => b.setAttribute('aria-pressed', b.dataset.lab === id))
      if (id === 'Versions') await reload()
      return
    }
    if (id === 'accept') return change(proposals, 'Apply ' + tab)
    if (id === 'make' || id === 'drop') return change(id === 'make' ? spawn() : simulation(), tab)
    if (id === 'recipe' || id === 'simRecipe')
      return download('OpenWeld-recipe.json', id === 'recipe' ? spawn() : simulation())
    if (id === 'read') {
      const ops = JSON.parse(await read($('pack').files[0]))
      applyOps(doc, ops)
      propose(ops, JSON.stringify(ops, null, 2))
    }
    if (['film', 'coverage', 'conversation'].includes(id)) {
      const r = reviewFilm(doc, { coverage: id !== 'film', fromDialogue: id === 'conversation' })
      propose(
        r.ops,
        [
          r.seconds + ' s · ' + r.shots.length + ' shots · ' + r.lines + ' lines · ' + r.beats + ' beats',
          ...(id === 'conversation'
            ? [
                'Applying this draft replaces acting beats and camera keys. Review gestures and add story intent after applying.',
              ]
            : []),
          ...r.notes,
          ...r.shots.map(
            (s) =>
              s.time +
              's · ' +
              (s.subject ?? 'Free camera') +
              ' · ' +
              s.duration +
              ' s' +
              (s.focus ? ' · focus ' + s.focus : ''),
          ),
        ].join('\n'),
      )
    }
    if (id === 'scan') {
      const r = reviewCamera(doc, { repair: true })
      const n = r.entries.reduce((s, x) => s + x.blocked.length, 0)
      propose(
        r.ops,
        r.entries.length
          ? `${r.entries.length} tracked shots · ${n} obstructed samples\n` +
              r.entries
                .map(
                  (q) =>
                    `${q.time}s   ${q.target}   ${q.blocked.length ? q.blocked.length + ' blocked by ' + q.blocked[0][1] : 'Clear'}${q.offset ? '   Shift ' + q.offset + '°' : ''}${q.nearCrop ? '   Check framing' : ''}`,
                )
                .join('\n')
          : 'Set Follow on a camera key to check its subject.',
      )
    }
    if (id === 'probe') {
      const a = motion(doc, { ids: [selected] }).probes[0]
      propose(
        [],
        `${a.id} · 48 intervals\nTravel   ${a.travel.toFixed(3)}  ·  Peak speed   ${a.peakSpeed.toFixed(3)} /s\nBelow ground   ${a.below.toFixed(3)}  ·  Slide near Y = 0   ${a.slip.toFixed(3)}`,
      )
    }
    if (id === 'mix') {
      if (!doc.production) throw Error('Add a score first.')
      status('Rendering and measuring all channels…')
      const url = URL.createObjectURL(new Blob([document.getElementById('openweld-recordings')?.textContent??'',__AUDIO_SOURCE__], { type: 'text/javascript' }))
      worker = new Worker(url)
      URL.revokeObjectURL(url)
      const r = await new Promise((ok, no) => {
        worker.onmessage = (e) => (e.data.error ? no(Error(e.data.error)) : ok(e.data))
        worker.onerror = (e) => no(Error(e.message))
        worker.postMessage({ plan: compile(doc), review: true })
      })
      worker.terminate()
      const a = r.report
      propose(
        r.ops,
        `${a.peakDB} dB peak   ·   ${a.rmsDB} dB RMS   ·   ${a.clipped} clipped samples\nLikely key   ${r.key?.name ?? 'Unclear'}\nLow / mid / high    ${r.bandsDB.join('  /  ')} dB relative\n${a.issues.join('\n') || 'No mix warnings.'}\n${r.ops.length ? JSON.stringify(r.ops) : ''}`,
      )
      status('')
    }
    if (id === 'match') {
      const ref = await read($('refFile').files[0], 'readAsDataURL')
      const r = await match(doc, { reference: ref, time: +$('refTime').value }, (canvas) => {
        if ($('labCompare'))
          $('labCompare').innerHTML =
            `<img alt="Reference" src="${esc(ref)}"><img alt="Best camera render" src="${canvas.toDataURL()}">`
      })
      propose(
        r.ops,
        `${r.attempts} renders  ·  Image difference ${r.original} → ${r.loss}  ·  Lower is closer.`,
      )
    }
    if (id === 'render') {
      if (!cuts.length) throw Error('Set a camera key in Director first.')
      const film = await openFilm(doc, { mode: 'director', width: 640, height: 360 })
      try {
        const canvas = document.createElement('canvas')
        const n = Math.min(48, cuts.length),
          cols = Math.min(4, n)
        canvas.width = 480 * cols
        canvas.height = 320 * Math.ceil(n / cols)
        $('boardView').replaceChildren(canvas)
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#0b1018'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        for (let i = 0; i < n && dialog.open; i++) {
          const x = (i % cols) * 480,
            y = Math.floor(i / cols) * 320,
            k = cuts[i]
          ctx.drawImage(
            film.draw(
              ((k.time + (cuts[i + 1]?.time ?? doc.production.seconds)) * 0.5) / doc.production.seconds,
            ),
            x + 5,
            y + 5,
            470,
            264,
          )
          ctx.fillStyle = '#cedcea'
          ctx.font = '18px monospace'
          ctx.fillText(
            i + 1 + '    ' + k.time + 's    ' + (k.name || k.follow || 'Shot'),
            x + 13,
            y + 299,
            450,
          )
          await new Promise((r) => setTimeout(r, 0))
        }
      } finally {
        film.close()
      }
    }
    if (id === 'sheet') {
      const c = $('boardView').querySelector('canvas')
      if (!c) throw Error('Render the storyboard first.')
      saveFile('Storyboard.png', await new Promise((ok) => c.toBlob(ok)), 'image/png')
    }
    if (['course', 'game', 'launch'].includes(id)) {
      const game = { ...JSON.parse($('rules').value), player: $('pilot').value }
      if (id === 'course') return change([{ op: 'game', props: game }], 'Edit game')
      const html = gameFile({ ...doc, game })
      if (id === 'game') saveFile('OpenWeld-game.html', html, 'text/html')
      else {
        const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
        window.open(url, '_blank', 'noopener')
        setTimeout(() => URL.revokeObjectURL(url), 60000)
      }
    }
    if (id === 'snapshot') {
      const key = new Date().toISOString() + ' · ' + ($('checkpoint').value.trim() || doc.name)
      await vault('save', key, doc)
      await reload()
      status('Checkpoint saved on this device.')
    }
    if (['restore', 'copy', 'merge', 'forget', 'look'].includes(id)) {
      const key = $('versions').value
      if (!key) throw Error('Save or choose a checkpoint first.')
      const saved = await vault('read', key)
      if (id === 'copy') download('Checkpoint.openweld.json', saved)
      if (id === 'forget' && confirm('Delete this saved checkpoint?')) {
        await vault('delete', key)
        await reload()
      }
      if (id === 'look') {
        const ops = Object.keys(doc.materials)
          .filter((k) => Object.hasOwn(saved.materials, k))
          .map((id) => ({ op: 'material', id, props: saved.materials[id] }))
        if (saved.production?.grade) ops.push({ op: 'production', props: { grade: saved.production.grade } })
        if (!ops.length) throw Error('No matching materials or grade.')
        change(ops, 'Reuse look')
      }
      if (id === 'restore') {
        commit(validate(saved), 'Restore checkpoint', true)
        dialog.close()
      }
      if (id === 'merge') {
        const incoming = validate(JSON.parse(await read($('incoming').files[0])))
        const merged = mergeProjects(saved, doc, incoming)
        if (merged.conflicts.length)
          throw Error('Resolve conflicting fields before merging. ' + merged.conflicts.slice(0, 5).join(', '))
        commit(validate(merged.doc), 'Merge project', true)
        dialog.close()
      }
    }
  }
  dialog.addEventListener('close', () => worker?.terminate(), { once: true })
  const active = $('labTabs')
  function setBusy(b) {
    dialog.querySelectorAll('[data-lab]').forEach((x) => (x.disabled = b))
  }
  const dispatch = async (id) => {
    setBusy(true)
    try {
      await run(id)
    } catch (e) {
      status(e.message)
    } finally {
      if (active.isConnected) setBusy(false)
    }
  }
  for (const panel of [active, body])
    panel.onclick = (e) => {
      const id = e.target.closest('[data-lab]')?.dataset.lab
      if (id) dispatch(id)
    }
  dispatch('Review')
}
