// The layout is a preference of this editor, independent of the shared scene.
export function panels() {
  const key = 'openweld-panels-v1',
    root = document.documentElement
  let values = {}
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem('voidweld-panels-v1'))
    if (stored && typeof stored === 'object') values = stored
  } catch {}
  const handles = [...document.querySelectorAll('.split')]
  function layout() {
    for (const [index, k] of ['l', 'r', 'tl'].entries()) {
      if (!Number.isFinite(values[k]) || innerWidth <= 920) {
        root.style.removeProperty('--' + k)
        continue
      }
      const limit =
        index === 2 ? Math.min(innerHeight * 0.5, innerHeight - 330) : innerWidth * (index ? 0.315 : 0.28)
      root.style.setProperty('--' + k, Math.max([178, 232, 115][index], Math.min(values[k], limit)) + 'px')
    }
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(values))
    } catch {}
  }
  handles.forEach((el, i) => {
    const k = ['l', 'r', 'tl'][i]
    el.onpointerdown = (e) => {
      if (e.button) return
      el.setPointerCapture(e.pointerId)
      const box = el.parentElement.getBoundingClientRect()
      el.onpointermove = (e) => {
        values[k] = i === 0 ? e.clientX - box.left : i === 1 ? box.right - e.clientX : box.bottom - e.clientY
        layout()
      }
    }
    el.onlostpointercapture = () => {
      el.onpointermove = null
      save()
    }
    el.ondblclick = () => {
      delete values[k]
      layout()
      save()
    }
  })
  window.addEventListener('resize', layout)
  layout()
}
const entries = [
  ['realism', 'Realism review', 'Sparkles', 'detail inspect geometry anatomy'],
  ['agent', 'Agent console', 'Terminal', 'operations MCP'],
  ['studio', 'Studio lighting', 'Sun', 'theme background'],
  ['production', 'Sound studio', 'AudioWaveform', 'DAW music record midi audio'],
  ['finish', 'Finish film', 'Clapperboard', 'captions subtitles edit reels movie master export srt vtt mp4'],
  ['gamepack', 'Game assets', 'Box', 'game zip glb export assets sprites godot'],
  ['film', 'Product film', 'Video', 'movie video mp4 exploded'],
  ['sprites', 'Sprite sheet', 'Grid3x3', 'pixel orthographic banded flat export game'],
  ['render', 'Render image', 'Aperture', 'export png'],
  ['cad', 'CAD · Sketch and extrude', 'Hexagon', 'dimension part profile STEP IGES DXF'],
  ['fit', 'Frame selection', 'Scan', 'camera'],
  ['focus', 'Maximize viewport', 'Maximize', 'fullscreen'],
  ['mode:Model', 'Model workspace', 'Box'],
  ['mode:Rig', 'Rig workspace', 'Bone', 'bind skeleton'],
  ['mode:Animate', 'Animate workspace', 'Clapperboard', 'keyframes'],
  ['bones', 'Toggle skeleton', 'Bone', 'bones'],
  ['out:glb', 'Export animated GLB', 'Box', 'model gltf'],
  ['out:obj', 'Export OBJ', 'Hexagon'],
  ['out:json', 'Save project', 'Save', 'json'],
  ['open', 'Open or import', 'FolderOpen'],
  ['rename', 'Rename project', 'Pencil'],
  ['keys', 'Keyboard shortcuts', 'Keyboard'],
]
export function commands({ modal, icon, act, warn }) {
  modal(
    'Find command',
    '<input aria-label="Command search" placeholder="Search tools and workspaces…" id="commandQuery"><div id="commands"></div>',
    null,
  )
  const list = document.querySelector('#commands'),
    q = document.querySelector('#commandQuery')
  let active = 0,
    matches = []
  function choose(i) {
    if (!matches[i]) return
    q.closest('dialog').close()
    act(matches[i][0], document.querySelector('#viewlabel')).catch(warn)
  }
  function show() {
    const text = q.value.trim().toLowerCase()
    matches = entries.filter((row) => row.join(' ').toLowerCase().includes(text))
    list.innerHTML =
      matches
        .map(
          ([, label, glyph], i) =>
            '<button class="' + (i === active ? 'on' : '') + '">' + icon(glyph) + label + '</button>',
        )
        .join('') || '<p>No matching command</p>'
    Array.from(list.children).forEach((el, i) => {
      el.onclick = () => choose(i)
    })
    list.children[active]?.scrollIntoView({ block: 'nearest' })
  }
  q.oninput = () => {
    active = 0
    show()
  }
  q.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      choose(active)
    }
    if (matches.length && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      active = (matches.length + active + (e.key === 'ArrowDown' ? 1 : -1)) % matches.length
      show()
    }
  }
  show()
  q.focus()
}
