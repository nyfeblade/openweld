import { openFoleyLab } from './foleyLab/app.js'
import { place } from './foleyLab/track.js'
import { samplerPanel, printSettings } from './resample/panel.js'
import { producerPanel } from './producer/panel.js'
import { syllables } from './producer/voices.js'
import { liveRoomControls } from './liveRoom.js'
import { analyzer } from './spectrum.js'
import { laneRanges } from './sequence.js'
import { foleyPanel } from './foleyPanel.js'
import { foleyModels } from './foley.js'
import { envelope, drawRide } from './envelope.js'
import { performanceDesk } from './live.js'
import { finishPanel } from '../finish/panel.js'
import {
  production,
  compile,
  clamp,
  round,
  track,
  cue,
  validateProduction,
  voices,
  melodic,
  surfaces,
  triggers,
  fxTypes,
  shapes,
  filmClip,
  modes,
} from './plan.js'
import { notePanel } from './notePanel.js'
import { single } from './phrase.js'
import { roles } from '../director.js'
import { directionPanel } from './directionPanel.js'
import { rackPanel } from './rackPanel.js'
import { arrange } from './craft.js'
import { designs, basicPatch } from './patch.js'
import { styles as scores } from './score.js'
import { audioReport } from './audio.js'
import { capture, instantiate, importLibrary, libraryJSON, inspection, categories } from './library.js'
import { openFilm } from '../film.js'
import { encodeFilm } from '../mp4.js'
import { toPCM, rate } from './synth.js'
import { vectorFrame } from './design.js'
import { validate } from '../engine.js'
import { midi, readMidi } from './midi.js'
const shades = ['#a9c4ff', '#52d4bb', '#7bb8ff', '#c5a1ff', '#efa6cc', '#e8c461', '#69d8e9', '#9ed675']
const tabs = {
  Sound: 'AudioWaveform',
  'Foley Lab': 'Footprints',
  Create: 'Piano',
  Producer: 'Headphones',
  Beat: 'Drum',
  Mixer: 'SlidersVertical',
  Live: 'AudioLines',
  Director: 'Camera',
  Effects: 'Sparkles',
  Design: 'PenTool',
  Library: 'Library',
  Inspector: 'Scan',
}
const icons = {
  tick: 'Timer',
  gear: 'Settings2',
  keys: 'Piano',
  pad: 'Waves',
  step: 'Footprints',
  bass: 'AudioLines',
  swish: 'Wind',
  impact: 'Zap',
  sample: 'Mic',
  latch: 'Disc',
  drums: 'Drum',
}
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1)

const idFor = (list, base) => {
  let k = 1
  while (list.some((a) => a.id === base + k)) k++
  return base + k
}
const num = (x, n = 1) => Number(x.toFixed(n))
const timecode = (s) =>
  [Math.floor(s / 60), Math.floor(s) % 60].map((x) => String(x).padStart(2, '0')).join(':') +
  '.' +
  String(Math.floor((s % 1) * 100)).padStart(2, '0')
const styles = {
  assembly: 'Exploded view',
  product: 'Product spot',
  explainer: 'Explainer',
  orbit: 'Turntable',
  director: 'Director',
}
function peaks(canvas, data, color) {
  const g = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height
  g.clearRect(0, 0, w, h)
  if (!data) return
  let max = 0.045
  for (const x of data) max = Math.max(x, max)
  g.fillStyle = color
  for (let i = 0; i < w; i += 3) {
    let a = 0
    for (
      let j = Math.floor((i * data.length) / w);
      j < Math.min(data.length, ((i + 3) * data.length) / w);
      j++
    )
      a = Math.max(data[j], a)
    const size = Math.pow(a / max, 0.68) * (h - 4)
    if (a > 0.00002) g.fillRect(i, (h - size) / 2, 2, Math.max(1, size))
  }
}
export function desk({ s, selected, icon, esc, saveFile, commit, stats, dialog, stop }) {
  stop()
  let doc = { ...s, production: structuredClone(s.production ?? production(s)) }
  let p = doc.production,
    plan = compile(doc),
    history = [],
    future = [],
    dirty = false,
    tab =
      p.mode === 'director'
        ? 'Director'
        : p.mixScenes?.length
          ? 'Live'
          : p.tracks.some((t) => t.cues.length)
            ? 'Sound'
            : 'Create',
    page = 'Source'
  let ti = 0,
    qi = 0,
    efi = 0,
    gi = 0,
    assetType = 'track',
    si = 0,
    sec = 0,
    loop = true,
    snap = false
  let ctx,
    source,
    playing = false,
    raf,
    epoch = 0,
    buff,
    result,
    film,
    filmID = 0,
    waveID = 0,
    rendering = false,
    closed = false,
    mic,
    recTimer,
    queued = false
  let scope = false
  const analyze = analyzer()
  const visual = () => doc.nodes.some((n) => n.kind === 'mesh') || p.effects.length || p.graphics.length
  const $ = (q) => dialog.querySelector(q),
    $$ = (q) => [...dialog.querySelectorAll(q)]
  const button = (action, i, label = '', cls = '', hint = '') =>
    `<button class="${cls}" data-action="${action}" title="${esc(hint || label || action)}" aria-label="${esc(hint || label || action)}">${i ? icon(i) : ''}${label}</button>`
  const options = (items, value) =>
    items
      .map((x) => {
        const [v, name] = Array.isArray(x) ? x : [x, title(String(x))]
        return `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(name)}</option>`
      })
      .join('')
  const select = (key, label, items, v, cls = '') =>
    `<label class="${cls}">${label}<select data-field="${key}">${options(items, v)}</select></label>`
  const field = (key, label, v, min, max, step = 0.01, cls = '') =>
    `<label class="${cls}">${label}<input data-field="${key}" value="${esc(v)}" ${min == null ? '' : `type="number" min="${min}" max="${max}" step="${step}"`}></label>`
  const slide = (key, label, v, min, max, step = 0.01) =>
    `<label class="psSlide"><span>${label}<output>${num(v, 2)}</output></span><input type="range" data-field="${key}" min="${min}" max="${max}" step="${step}" value="${v}" style="--fill:${(100 * (v - min)) / (max - min)}%"></label>`
  const toggle = (key, label, v) =>
    `<label class="psCheck"><input type="checkbox" data-field="${key}" ${v ? 'checked' : ''}>${label}</label>`
  const u = () => p.tracks[ti],
    q = () => u()?.cues[qi]
  const nodeList = () => [['', 'Unlinked'], ...doc.nodes.map((n) => [n.id, n.id])]
  const status = (msg, error = false) => {
    if (!closed) {
      $('#psStatus').textContent = msg
      $('#psStatus').classList.toggle('psError', error)
    }
  }
  const event = (a, b) => a?.find((x) => x.id === b?.id)
  const actual = () => event(plan.tracks[ti]?.cues, q())
  const tid = () => shades[ti % shades.length]
  const workerURL = URL.createObjectURL(
    new Blob([document.getElementById('openweld-recordings')?.textContent ?? '', __AUDIO_SOURCE__], {
      type: 'text/javascript',
    }),
  )
  const worker = new Worker(workerURL)
  URL.revokeObjectURL(workerURL)
  const jobs = new Map()
  let job = 0
  worker.onmessage = ({ data }) => {
    const cb = jobs.get(data.id)
    jobs.delete(data.id)
    if (cb) data.error ? cb[1](Error(data.error)) : cb[0](data)
  }
  worker.onerror = () => {
    for (const [, a] of jobs) a[1](Error('The audio worker stopped. Reopen Sound to retry.'))
    jobs.clear()
  }
  function request(fmt, opts, sourcePlan = plan) {
    return new Promise((ok, no) => {
      const id = ++job
      jobs.set(id, [ok, no])
      worker.postMessage({ id, plan:sourcePlan, fmt, opts })
    })
  }
  dialog.classList.add('psDesk')
  dialog.style.width = '100vw'
  dialog.innerHTML = `<div id="psRoot">
 <div class="psNav">
 <div class="psBrand">${button('back', 'ChevronLeft', '', '', 'Return to 3D editor')}${document.querySelector('#brand').innerHTML.replaceAll('vwSteel', 'psSteel').replaceAll('vwGlass', 'psGlass')}<span>Sound</span></div>
 <div class="psNavTabs">${Object.entries(tabs)
   .map(([name, i]) => button('tab:' + name, i, '<span>' + name + '</span>', '', name))
   .join('')}</div>
 <div class="psActions">${button('undo', 'Undo2', '', '', 'Undo')}${button('redo', 'Redo2', '', '', 'Redo')}${button('save', 'Save', '', 'border', 'Save project file')}${button('exports', 'Download', 'Export ' + icon('ChevronDown'), 'primary', 'Export')}</div></div>
 <div id="psExports" hidden></div>
 <div class="psStage"><div class="psMonitor"><div class="psScreen" id="psScreen"></div>
 <div id="psCaption"></div></div>
 <section class="psEdit"><div id="psPanel"></div></section></div>
 <div class="psBar">
 <div>${button('newtrack', 'Plus', 'Track', 'border', 'Add track')}${button('roll:new', 'Piano', '', '', 'New instrument track and piano roll')}${button('import', 'Upload', 'Import', '', 'Import audio or MIDI')}${button('record', 'Mic', '', '', 'Record from microphone')}</div>
 <div class="psTransport">${button('loop', 'Repeat2', '', '', 'Loop playback')}${button('first', 'SkipBack', '', '', 'Go to start')}${button('play', 'Play', '', 'psPlay', 'Play or pause')}${button('stop', 'Square', '', '', 'Stop')}<output id="psTime"></output><small id="psEnd"></small></div>
 <div class="psTempo">${button('snap', 'Magnet', '', '', 'Snap to quarter beats')}<label><input id="psBpm" data-field="p.bpm" type="number" min="30" max="240"> BPM</label><span>4 / 4</span><canvas id="psVU" width="230" height="30"></canvas></div>
 </div>
 <div id="psRoll"><div id="psLines"></div></div>
 <div class="psFoot"><span class="psLamp"></span><span id="psStatus" role="status"></span><span class="grow"></span><span id="psCount"></span><i></i>48 kHz &nbsp; · &nbsp; Stereo &nbsp; · &nbsp; 24-bit WAV</div>
 <input id="psFile" hidden type="file" accept="audio/*,.mid,.midi,.library">
 </div>`
  const root = $('#psRoot')
  const live = performanceDesk({
    root,
    project: () => p,
    request,
    edit,
    update: panel,
    button,
    esc,
    status,
    pause,
    context,
    atCursor,
    idFor,
    select: (i) => {
      ti = i
      qi = 0
      tab = 'Sound'
      page = 'Source'
    },
    seek,
  })
  const producer = producerPanel({root,documentState:()=>doc,context,pause,render:panel,active:()=>tab==='Producer',icon,esc,saveFile,
    apply:chosen=>edit(()=>{
      p=doc.production=structuredClone(chosen)
      ti=qi=sec=0
      tab='Sound'
      page='Source'
    },true)
  })
  if(producer.ready())tab='Producer'
  const sizeObserver = new ResizeObserver(() => director.layout(root))
  sizeObserver.observe(root)
  if (!dialog.open) dialog.showModal()
  function timeControls(a, pre) {
    const frame = a.trigger === 'frame'
    return (
      field(
        pre + '.time',
        !a.trigger || a.trigger === 'time' ? 'Start · s' : 'Offset · s',
        a.time,
        -60,
        180,
        0.001,
      ) +
      field(pre + '.duration', 'Length · s', a.duration, 0.01, 60, 0.001) +
      select(pre + '.trigger', 'Sync', triggers, a.trigger ?? 'time') +
      (frame
        ? field(pre + '.frame', 'Frame', a.frame ?? 0, 0, 36000, 1)
        : select(pre + '.node', 'Scene object', nodeList(), a.node ?? ''))
    )
  }
  function listCues() {
    return u().cues.map((a, i) => [i, i + 1 + '  ·  ' + title(a.kind) + (a.node ? '  /  ' + a.node : '')])
  }
  const draft = {
    style: 'tides',
    bpm: scores.tides.bpm,
    transpose: 0,
    energy: 1,
    grit: 0.79,
    humanize: 1,
    swing: scores.tides.swing,
    form: scores.tides.form.join(' '),
  }
  function createPanel() {
    const used = p.tracks.some((t) => t.cues.length)
    return `<div class="psHead">${icon('Piano')}<b>Compose music</b><span class="grow"></span>${button('newFoley','Footprints','New effect','border')}${button('tab:Producer','Headphones','Producer','border')}${button('writeScore', 'AudioLines', used ? 'Replace audio tracks' : 'Create tracks', 'primary')}</div>
    <div class="psForm">
    ${select(
      'draft.style',
      'Arrangement',
      Object.entries(scores).map(([id, s]) => [id, s.name]),
      draft.style,
    )}
    ${field('draft.bpm', 'Tempo · BPM', draft.bpm, 30, 240, 1)}
    ${field('draft.transpose', 'Transpose · st', draft.transpose, -24, 24, 1)}
    ${slide('draft.energy', 'Energy', draft.energy, 0, 1.35)}
    ${['quartet', 'trio'].includes(draft.style) ? slide('draft.grit', 'Grit · tape and touch', draft.grit, 0, 1) + slide('draft.humanize', 'Timing & touch', draft.humanize, 0, 2) : ''}
    ${field('draft.form', 'Sections · 4 bars each', draft.form, null, null, 1, 'psWide')}
    ${slide('draft.swing', 'Swing', draft.swing, 0, 0.6)}<small>${num((draft.form.trim().split(/\s+/).length * 960) / draft.bpm)} s · 4 / 4</small>
    </div><div class="psHead" style="margin-top:24px;margin-bottom:7px">${icon('Footprints')}<b>Foley at playhead</b></div>
    <div class="psRecipes">${Object.entries(foleyModels)
      .map(([id, d]) => button('foley:' + id, 'Plus', esc(d.name), 'border'))
      .join('')}</div>
    <div class="psHead" style="margin-top:24px;margin-bottom:7px">${icon('Waves')}<b>Add sound at playhead</b></div>
    <div class="psRecipes">${Object.entries(designs)
      .map(([id, d]) => button('design:' + id, 'Plus', esc(d.name), 'border'))
      .join('')}</div>`
  }
  const controls = { button, select, field, slide, edit }
  const director = directionPanel({
    ...controls,
    toggle,
    stats,
    project: () => p,
    esc,
    nodes: nodeList,
    seek: (v) => {
      pause()
      seek(v)
    },
    time: () => sec,
    paint: () => {
      panel()
      timeline()
    },
  })
  const roll = notePanel({
    ...controls,
    track: u,
    esc,
    options,
    project: () => p,
    index: () => qi,
    setIndex: (i) => {
      qi = i
    },
    idFor,
    context,
    pause,
    time: () => sec,
    paint: () => {
      panel()
      timeline()
    },
  })
  const acoustics = foleyPanel({ ...controls, toggle, q, p: () => p })
  const rack = rackPanel({ ...controls, track: u })
  function spaceControls(target, group, labels) {
    return Object.entries(labels)
      .map(([k, label]) => {
        const [low, high, def, step] = liveRoomControls[k]
        const fallback = k === 'send' ? 0 : def
        return slide(group + '.' + k, label, target?.[k] ?? fallback, low, high, step)
      })
      .join('')
  }
  function soundPanel() {
    const t = u(),
      a = q()
    if (!t) return empty('Audio tracks', 'Add your first track to start a session.', 'newtrack', 'Add track')
    let out = `<div class="psHead"><span class="psBadge" style="--ink:${tid()}">${icon(icons[a?.kind] || 'AudioLines')}</span><strong>${esc(t.name)}</strong>
   <div class="psSegment">${['Source', 'Channel', 'Inserts', 'Master'].map((v) => button('page:' + v, '', v, page === v ? 'on' : '')).join('')}</div><span class="grow"></span>
   ${button('addcue', 'Plus', 'Cue', 'border', 'Add cue')}${button('deletecue', 'Trash2', '', '', 'Delete cue')}</div>`
    if (page === 'Inserts') return out + rack.panel()
    if (page === 'Master')
      return (
        out +
        `<div class="psForm">
   ${field('p.seconds', 'Duration · s', p.seconds, 2, 180)}${field('p.bpm', 'Tempo · BPM', p.bpm, 30, 240, 1)}
   ${field('p.seed', 'Variation seed', p.seed, 0, 4294967295, 1)}${toggle('p.loop', 'Smooth loop seam', p.loop)}
   ${slide('p.master', 'Gain · dB', p.master, -36, 12, 0.1)}${slide('p.ceiling', 'Ceiling · dB', p.ceiling, -12, 0, 0.1)}${slide('p.room', 'Room size', p.room, 0, 1)}${slide('p.glue', 'Bus compression', p.glue ?? 0, 0, 1)}
   ${slide('p.saturation', 'Soft clip drive', p.saturation ?? 0, 0, 1)}${toggle('p.truePeak', '4× true peak limiter', p.truePeak)}
   <b class="psWide">Recording room</b>
   ${slide('p.spill', 'Mic spill', p.spill ?? 0, 0, 1)}
   ${spaceControls(p.liveRoom, 'liveRoom', { size: 'Room scale', decay: 'Decay · seconds', predelay: 'Pre-delay · ms', damping: 'Absorption', width: 'Stereo spread', lowCut: 'Low cut · Hz', balance: 'Early to late reflections' })}
   ${slide('p.duckDb', 'Music ducking · dB', p.duckDb ?? 0, 0, 18, 0.1)}
   ${toggle('p.levelVoice', 'Match dialogue takes', p.levelVoice)}
   ${select(
     'p.clip',
     'Animation',
     doc.clips.map((c) => [c.name, c.name]),
     p.clip,
   )}
   ${field('p.soundstage', 'Soundstage · listener and boxes (JSON)', p.soundstage ? JSON.stringify(p.soundstage) : '', null, null, 1, 'psWide')}
   ${button('stage', 'Waves', p.soundstage ? 'Remove stage' : 'Add moving listener', 'border')}
   </div><div class="psSummary">${masterReadout()}</div>`
      )
    if (page === 'Channel')
      return (
        out +
        `<div class="psForm">${field('t.name', 'Track name', t.name, null, null, 1, 'psWide')}
   ${select('t.role', 'Mix role', roles, t.role ?? 'normal')}
   ${slide('t.gain', 'Gain · dB', t.gain, -60, 12, 0.1)}${slide('t.pan', 'Pan', t.pan, -1, 1)}
   ${slide('t.low', 'Low · dB', t.low, -18, 18, 0.1)}${slide('t.high', 'High · dB', t.high, -18, 18, 0.1)}
   ${slide('t.comp', 'Compression', t.comp, 0, 1)}${slide('t.send', 'Room send', t.send, 0, 1)}
   ${slide('t.echo', 'Stereo echo', t.echo ?? 0, 0, 0.8)}${field('t.delayBeats', 'Delay · beats', t.delayBeats ?? 0.75, 0.0625, 4, 0.0625)}${slide('t.duck', 'Beat ducking', t.duck ?? 0, 0, 1)}
   <b class="psWide">Studio microphones</b>
   ${spaceControls(t.mic, 'mic', { send: 'Live room send', position: 'Left to right', depth: 'Front to back' })}
   ${t.cues.some((c) => c.kind === 'grand') ? slide('t.resonance', 'String resonance', t.resonance ?? 0, 0, 1) : ''}${slide('t.tape', 'Tape drive', t.tape ?? 0, 0, 1)}${slide('t.texture', 'Performance noise', t.texture ?? 1, 0, 2)}
   ${select('key.track', 'Sidechain input', [['', 'Off'], ...p.tracks.filter((v) => v !== t).map((v) => [v.id, v.name])], t.keyInput?.track ?? '', 'psWide')}
   ${t.keyInput ? slide('key.depth', 'Duck amount', t.keyInput.depth ?? 0.55, 0, 1) + field('key.attack', 'Attack · ms', t.keyInput.attack ?? 2, 0.1, 200, 0.1) + field('key.release', 'Release · ms', t.keyInput.release ?? 110, 5, 2000, 1) : ''}
   ${field('t.automation', 'Gain automation · [seconds, dB]', JSON.stringify(t.automation ?? []), null, null, 1, 'psWide')}
   ${button('point', 'DiamondPlus', 'Add point')}${button('deletetrack', 'Trash2', 'Delete track')}
   </div>`
      )
    if (!a)
      return (
        out +
        button('roll:enter', 'Piano', 'Piano roll', 'border') +
        empty('No cues', 'Start with a sound, import a file, or record a take.', 'addcue', 'Add cue')
      )
    const sources = p.tracks.flatMap((track) =>
      track.cues.filter((q) => q.kind === 'sample').map((q) => track.name + ' / ' + q.id),
    )
    const music = melodic.includes(a.kind)
    if (a.foleyLab && a.kind === 'sample')
      out +=
        button('tab:Foley Lab', 'Footprints', 'Edit in Foley Lab', 'border') +
        button('newFoley', 'Plus', 'New effect', 'border')
    if (a.kind === 'foley' || a.kind === 'sample') out += acoustics.panel()
    out += `<div class="psForm">${select('cue', 'Cue', listCues(), qi, 'psWide')}
   ${select(
     'q.kind',
     'Instrument',
     voices.filter((v) => v !== 'sample' || a.pcm),
     a.kind,
   )}
   ${music ? field('q.beats', 'Beats per step', a.beats ?? 1, 0.125, 32, 0.125) : select('q.material', 'Material', surfaces, a.material ?? 'auto')}
   ${timeControls(a, 'q')}
   ${a.kind === 'vocal' ? select('q.syllable','Vowel',syllables,a.syllable??'ah')+select('q.target','End vowel',syllables,a.target??a.syllable??'ah')+slide('q.breath','Air',a.breath??.16,0,1)+slide('q.vibrato','Vibrato',a.vibrato??.45,0,1)+slide('q.bend','Entry · cents',a.bend??-23,-240,240,1)+slide('q.glide','Glide · seconds',a.glide??.088,0,1,.001):''}
   ${a.kind === 'wire' ? slide('q.pick','Pick position',a.pick??.22,.05,.95)+slide('q.damping','Damping',a.damping??.34,0,1):''}
   ${a.kind === 'grand' ? slide('q.pedal', 'Sustain after key-off · s', a.pedal ?? 0, 0, 12) + toggle('q.pedalDown', 'Pedal down noise', a.pedalDown) + toggle('q.pedalUp', 'Pedal up noise', a.pedalUp) : ''}
   ${a.kind === 'solo' ? select('q.art', 'Tenor articulation', [['', 'Automatic'], ...['tongue', 'accent', 'slur', 'ghost', 'fall'].map((v) => [v, v])], a.art ?? '') + slide('q.bend', 'Entry · cents', a.bend ?? 0, -200, 200) + slide('q.glide', 'Scoop · seconds', a.glide ?? 0.08, 0, 0.35) : ''}
   ${a.kind === 'upright' ? select('q.art', 'Articulation', ['pluck', 'mute', 'ghost', 'release', 'noise'], a.art ?? 'pluck') + slide('q.bend', 'Approach · cents', a.bend ?? 0, -300, 300, 1) + slide('q.glide', 'Slide · seconds', a.glide ?? 0.047, 0, 1, 0.001) : ''}
   ${t.role === 'dialogue' ? field('q.caption', 'Caption', a.caption ?? '', null, null, 1, 'psWide') : ''}
   ${slide('q.velocity', 'Velocity', a.velocity ?? 0.8, 0, 2)}${slide('q.pitch', 'Pitch · st', a.pitch ?? 0, -36, 36, 1)}${slide('q.pan', 'Pan', a.pan ?? 0, -1, 1)}${toggle('q.repeat', 'Repeat', a.repeat)}
   ${music ? field('q.notes', 'MIDI notes · 0 for rest', (a.notes ?? [62, 69, 65, 69]).join(' '), null, null, 1, 'psWide') + toggle('q.fit', 'Fill session', a.fit) + button(single(a) ? 'roll:enter' : 'piano', 'Piano', single(a) ? 'Piano roll' : 'Step editor', 'border') : field('q.interval', 'Repeat every · s', a.interval ?? a.duration, 0.025, 60, 0.001) + (a.path || a.follow ? '' : field('q.distance', 'Distance', a.distance ?? 0, 0, 100)) + slide('q.occlusion', 'Occlusion', a.occlusion ?? 0, 0, 1) + button('copycue', 'Copy', 'Duplicate')}
   </div>
   ${
     music
       ? `<details class="psDetails"><summary>Step automation · ${Object.keys(a.locks ?? {}).length} lanes</summary>
       <p>Enter a single value or a repeating list. Timing and gate use fractions of a step. Clear the field to restore automatic behavior.</p>
       <div class="psForm">${stepLanes(a.kind)
         .map((name) =>
           field(
             'laneText.' + name,
             title(name) + ' · ' + laneRanges[name].join(' to '),
             [a.locks?.[name] ?? ''].flat().join(' '),
             null,
             null,
             1,
             'psWide',
           ),
         )
         .join('')}</div>
       </details>`
       : ''
   }
   ${
     music && (sources.length || t.zones?.length)
       ? `<details class="psDetails"><summary>Sample instrument · ${t.zones?.length || 0} zones</summary>
    <p>Play recordings instead of the synth. Nearest root and strike win. Mute the original recording track to hear only the notes.</p>
    ${sources.length ? `<div class="psForm"><label>Recording<select id="owSource">${sources.map((x, i) => `<option value="${i}">${esc(x)}</option>`).join('')}</select></label><label>Root note<input id="owRoot" type="number" min="1" max="120" value="60"></label><label>Strike<input id="owStrike" type="number" min="0" max="2" value=".8" step=".1"></label>${button('sampler:add', 'Plus', 'Map sample')}</div>` : ''}
    ${t.zones?.length ? `<p>${t.zones.map((z) => z.root + ' / ' + z.strength).join(' · ')}</p>${button('sampler:clear', 'Trash2', 'Clear zones')}` : ''}</details>`
       : ''
   }
   ${a.kind === 'patch' ? `<div class="psForm psPatch">${select('preset', 'Sound design', [['', 'Edit layers'], ...Object.entries(designs).map(([id, d]) => [id, d.name])], '')}${field('q.layers', 'Synthesis layers · JSON', JSON.stringify(a.layers ?? basicPatch), null, null, 1, 'psWide')}${button('tab:Create', 'Plus', 'Designs', 'border')}</div>` : ''}
   <details class="psDetails"><summary>Envelope and editing</summary><div class="psForm">${field('q.attack', 'Attack · s', a.attack ?? 0.001, 0, 60, 0.001)}${field('q.fade', 'Release · s', a.fade ?? 0.02, 0, 60, 0.001)}
   ${a.kind === 'sample' ? field('q.trim', 'Sample offset · s', a.trim ?? 0, 0, 60, 0.001) + button('split', 'Scissors', 'Split at cursor') : button('copycue', 'Copy', 'Duplicate')}
   ${a.kind === 'pad' ? select('q.chord', 'Voicing', ['open', 'major', 'minor'], a.chord ?? 'open') : ''}</div></details>`
    return out
  }
  function masterReadout() {
    const r = result?.report
    return r
      ? `<span>Peak <b>${num(r.peakDB)} dB</b></span><span>RMS <b>${num(r.rmsDB)} dB</b></span><span>Peak reduction <b>${num(-r.trimDB)} dB</b></span>`
      : 'Rendering master…'
  }
  function empty(label, body, action, btn) {
    return `<div class="psEmpty"><strong>${label}</strong><span>${body}</span>${button(action, 'Plus', btn, 'border')}</div>`
  }
  let lane = 'velocity'
  function stepLanes(kind) {
    const names = ['velocity', 'timing', 'gate']
    if (['acid', 'supersaw'].includes(kind)) names.push('cutoff', 'slide')
    if (['acid', 'breakkit'].includes(kind)) names.push('accent')
    if (kind === 'acid') names.push('resonance')
    return names
  }
  function stepValues(a, lane, length) {
    const defaults = { velocity: 1, timing: 0, gate: 1, cutoff: 0.55, resonance: 0.77, slide: 0, accent: 0.5 }
    const values = a.locks?.[lane] ?? defaults[lane]
    return Array.from({ length }, (_, i) => (Array.isArray(values) ? values[i % values.length] : values))
  }
  function laneEditor(a, notes) {
    const menu = stepLanes(a.kind)
    if (!menu.includes(lane)) lane = 'velocity'
    const [lo, hi] = laneRanges[lane],
      values = stepValues(a, lane, notes.length)
    const bars = values
      .map(
        (v, i) => `<label class="psLevel ${notes[i] ? '' : 'rest'}">
      <output>${num(v, 2)}</output><input aria-label="${lane} step ${i + 1}" data-field="lock.${i}" type="range" step="0.01" min="${lo}" max="${hi}" value="${v}" style="--fill:${((v - lo) / (hi - lo)) * 100}%"><small>${i + 1}</small></label>`,
      )
      .join('')
    return `<div class="psHead">${select(
      'lane',
      'Step lane',
      menu.map((name) => [name, title(name)]),
      lane,
    )}
    <span class="grow"></span>${button('resetLane', 'Undo2', 'Clear lane', 'border')}</div>
    <div class="psLevels">${bars}</div>`
  }
  function piano() {
    const a = q(),
      notes = a.notes ?? [62, 69, 65, 69],
      center = notes.find((n) => n > 0) ?? 60
    const low = Math.floor(center / 12) * 12 - 7
    let html = `<div class="psHead">${button('tab:Sound', 'ChevronLeft', 'Source')}<b>${esc(u().name)}</b><span class="grow"></span>${button('transpose:-1', '', '−1 st')}${button('transpose:1', '', '+1 st')}${button('step', 'Plus', 'Step')}</div><div class="psNotes" style="--steps:${notes.length}">`
    for (let k = Math.min(120, low + 24); k >= Math.max(1, low); k--) {
      const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
      const name = names[k % 12] + (Math.floor(k / 12) - 1)
      html +=
        `<span>${name}</span>` +
        notes
          .map((n, i) =>
            button(
              'note:' + i + ':' + k,
              '',
              '',
              n === k ? 'psNoteOn' : name.includes('♯') ? 'psSharp' : '',
              name + ' on step ' + (i + 1),
            ),
          )
          .join('')
    }
    return html + '</div>' + laneEditor(a, notes)
  }
  function mixer() {
    return (
      `<div class="psHead"><strong>Mix console</strong><span class="grow"></span>${button('master', 'SlidersHorizontal', 'Master settings', 'border')}</div><div class="psMixer">` +
      [...p.tracks, null]
        .map((t, i) => {
          const key = t ? 'ch' + i + '.gain' : 'p.master',
            name = t?.name ?? 'Master',
            gain = t ? t.gain : p.master
          return `<div style="--ink:${t ? shades[i % shades.length] : '#f6f6f7'}"><button data-action="${t ? 'channel:' + i : 'master'}">${esc(name)}</button>
     <output>${num(gain)} dB</output><div class="psFader"><canvas width="12" height="220" data-meter="${i}"></canvas><input type="range" min="-60" step=".1" max="12" data-field="${key}" aria-label="${esc(name)} gain" value="${gain}"></div>
     <div>${t ? buttons(t, i) : button('master', 'SlidersHorizontal')}</div></div>`
        })
        .join('') +
      '</div>'
    )
  }
  function buttons(t, i) {
    return (
      button('mute:' + i, '', 'M', t.mute ? 'mute' : '', 'Mute ' + t.name) +
      button('solo:' + i, '', 'S', t.solo ? 'solo' : '', 'Solo ' + t.name)
    )
  }
  function visuals(fx) {
    const pre = fx ? 'fx' : 'g',
      label = fx ? 'Effect' : 'Graphic',
      parts = fx ? p.effects : p.graphics,
      i = fx ? efi : gi,
      a = parts[i]
    const heading = fx ? 'Particle effects' : 'Vector layers'
    if (!a)
      return empty(
        heading,
        fx
          ? 'Place a 3D emitter in the scene or attach it to a moving part.'
          : 'Add text, icons and panels to the film or export them as SVG.',
        'add:' + pre,
        'Add ' + label.toLowerCase(),
      )
    return `<div class="psHead"><b>${heading}</b><span class="grow"></span>${button('add:' + pre, 'Plus', 'Add ' + label.toLowerCase(), 'border')}${button('delete:' + pre, 'Trash2', '', '', 'Delete ' + label)}</div>
   <div class="psForm">${select(
     'item:' + pre,
     label,
     parts.map((x, i) => [i, x.id]),
     i,
   )}
   ${select(pre + '.kind', 'Type', fx ? fxTypes : shapes, a.kind)}
   <label>Color<input type="color" data-field="${pre}.color" value="${esc(a.color ?? '#ffffff')}"></label>${slide(pre + '.opacity', 'Opacity', a.opacity ?? 1, 0, 1)}
   ${timeControls(a, pre)}
   ${
     fx
       ? field('fx.count', 'Particles', a.count ?? 100, 1, 5000, 1) +
         field('fx.size', 'Radius', a.size ?? 0.025, 0.001, 20, 0.001) +
         field('fx.speed', 'Speed', a.speed ?? 2, 0, 50) +
         field('fx.gravity', 'Gravity', a.gravity ?? 4, -50, 50) +
         [0, 1, 2]
           .map((i) => field('pos.' + i, 'XYZ'[i] + ' position', a.position?.[i] ?? 0, -10000, 10000))
           .join('') +
         slide('fx.spread', 'Spread', a.spread ?? 1, 0, 10)
       : field('g.text', 'Text', a.text, null, null, 1, 'psWide') +
         field('g.size', 'Size · px', a.size ?? 48, 1, 2000, 1) +
         toggle('g.static', 'No fade', a.static) +
         slide('g.x', 'Horizontal', a.x ?? 0.5, 0, 1) +
         slide('g.y', 'Vertical', a.y ?? 0.5, 0, 1) +
         button('export:svg', 'Download', 'SVG frame')
   }
   </div>`
  }

  function library() {
    const sources = {
      track: p.tracks,
      cue: u()?.cues ?? [],
      effect: p.effects,
      graphic: p.graphics,
      material: Object.keys(doc.materials).map((id) => ({ id })),
      model: doc.nodes,
      motion: doc.clips.map((c) => ({ id: c.name })),
    }[assetType]
    return `<div class="psHead"><b>Asset library</b><span class="grow"></span>${button('loadlib', 'Upload', 'Import')}${button('export:library', 'Download', 'Save library', 'border')}</div><div class="psForm">
   ${select('assetType', 'Type', categories, assetType)}${select(
     'from',
     'Source',
     sources.map((a) => [a.id, a.name ?? a.id]),
     assetType === 'model' ? selected : sources[0]?.id,
   )}
   ${field('assetName', 'Asset name', '')}${button('capture', 'Plus', 'Capture', 'border')}</div>
   <div class="psAssets">${p.library.map((a, i) => `<div>${icon({ material: 'Circle', cue: 'AudioLines', track: 'AudioWaveform', graphic: 'PenTool', motion: 'Clapperboard', effect: 'Sparkles', model: 'Box' }[a.kind] ?? 'Box')}<span><b>${esc(a.name)}</b><small>${esc(a.kind)}</small></span>${button('use:' + i, 'Plus', 'Use')}${button('removeasset:' + i, 'X', '', '', 'Remove asset')}</div>`).join('') || '<p>Capture a sound, material, motion, model or visual layer to reuse in other projects.</p>'}</div>`
  }
  function checks() {
    return inspection(doc, plan, result ? audioReport(plan, result) : {}, stats)
  }
  function inspector() {
    const r = checks()
    return `<div class="psHead">${icon(r.issues.length ? 'Scan' : 'Check')}<b>${r.issues.length ? r.issues.length + ' items to review' : result ? 'Checks passed' : 'Analyzing…'}</b><span class="grow"></span>${button('export:report', 'Download', 'Report', 'border')}</div>
   <div class="psMetrics">${['tracks', 'cues', 'graphics', 'effects', 'nodes', 'triangles', 'materials', 'clipped'].map((k) => `<div><small>${title(k)}</small><b>${(r[k] ?? 0).toLocaleString()}</b></div>`).join('')}</div>
   <div class="psSummary">${masterReadout()}</div>${r.issues.map((x) => '<p class="psError">' + esc(x) + '</p>').join('')}`
  }
  function panel() {
    root.classList.toggle('owMix', tab === 'Live')
    if (tab !== 'Live') root.classList.remove('owDrawing')
    producer.changed()
    root.classList.toggle('owProducer',tab==='Producer')
    root.classList.toggle('owWide', tab === 'Live' || tab === 'Beat' || tab==='Producer')
    const scroll = $('#psPanel').scrollTop
    $('#psPanel').style.setProperty('--ink', tid())
    $('#psPanel').innerHTML = {
      Sound: soundPanel,
      Director: director.panel,
      Create: () =>
        '<div id="psSampler">' + samplerPanel(p, button, options) + '</div>' +
        createPanel() +
        '<div class="psHead">' +
        button('live:demo', 'AudioLines', 'Load Slipstream in Live', 'border') +
        '</div>',
      Producer: producer.view,
      Mixer: mixer,
      Live: live.manager,
      Beat: live.beat,
      Library: library,
      Effects: () => visuals(true),
      Design: () => visuals(false),
      Inspector: inspector,
      Piano: piano,
      Roll: roll.page,
    }[tab]()
    $('#psPanel').scrollTop = tab === 'Roll' ? 0 : scroll
    if(tab==='Producer')producer.mount()
    if (tab === 'Roll') roll.mount()
    if (tab === 'Sound') acoustics.mount(root)
    for (const el of $$('.psNavTabs button'))
      el.classList.toggle(
        'active',
        el.dataset.action === 'tab:' + (['Roll', 'Piano'].includes(tab) ? 'Sound' : tab),
      )
  }
  function timeline() {
    const w = $('#psLines'),
      sc = $('#psRoll').scrollTop
    const step = p.seconds > 36 ? 5 : p.seconds > 12 ? 2 : 1
    const ticks = Array.from(
      { length: Math.ceil(p.seconds / step) },
      (_, i) =>
        `<span style="left:${((i * step) / p.seconds) * 100}%">${String(i * step).padStart(2, '0')}s</span>`,
    ).join('')
    w.style.setProperty('--grid', (100 * step) / p.seconds + '%')
    let rows = `<div class="psRuler"><div>${icon('Layers')} ARRANGEMENT</div><div data-seek>${ticks}</div></div>`
    rows += director.lane()
    const solo = p.tracks.some((t) => t.solo)
    for (const [i, t] of p.tracks.entries()) {
      const color = shades[i % shades.length]
      const pitched = t.cues.length > 1 && t.cues.every(single)
      const pitches = pitched ? t.cues.map((x) => x.notes[0]) : [0]
      const low = Math.min(...pitches)
      const spread = Math.max(8, Math.max(...pitches) - low)
      const strips = t.cues
        .map((q, j) => {
          const c = event(plan.tracks[i].cues, q)
          if (!c) return ''
          const start = Math.max(0, c.time),
            stop = c.repeat ? p.seconds : Math.min(p.seconds, c.time + c.duration)
          const percent = ((stop - start) / p.seconds) * 100
          if (pitched)
            return `<div class="psStrip psPitch ${ti === i && qi === j ? 'picked' : ''}" title="${esc(q.kind)} · MIDI ${q.notes[0]} · ${num(c.time, 3)} s" data-strip="${i}:${j}" style="top:${80 - ((q.notes[0] - low) / spread) * 66}%;left:${(100 * start) / p.seconds}%;width:${percent}%"></div>`
          return `<div class="psStrip ${ti === i && qi === j ? 'picked' : ''}" title="${esc(q.kind + ' · ' + (q.node || '') + ' ' + num(c.time, 3) + ' s')}" data-strip="${i}:${j}" style="left:${(100 * start) / p.seconds}%;width:${percent}%">${percent > 11 ? '<span>' + esc((q.foleyLab ? 'Foley Lab' : title(q.kind)) + (q.repeat ? '  ↻' : '')) + '</span>' : ''}</div>`
        })
        .join('')
      rows += `<div class="psLane ${t.ride?.length ? 'owTake' : ''} ${i === ti ? 'psChosen' : ''} ${t.mute || (solo && !t.solo) ? 'psMuted' : ''}" style="--ink:${color}">
     <div><button class="psName" data-action="channel:${i}">${icon(icons[t.cues[0]?.kind] ?? 'AudioLines')}<span>${esc(t.name)}</span></button>${buttons(t, i)}<output>${num(t.gain)} dB</output></div>
     <div data-seek class="${pitched ? 'psScore' : ''}" data-row="${i}">${strips}${envelope(t, p.seconds)}<canvas width="2240" height="80" data-wave="${i}"></canvas></div></div>`
    }
    for (const [key, items, color] of [
      ['Effects', plan.effects, '#a7bada'],
      ['Design', plan.graphics, '#d6b572'],
    ]) {
      if (!items.length) continue
      rows += `<div class="psLane psVisual" style="--ink:${color}"><div>${button('tab:' + key, tabs[key], key)}</div><div data-seek>${items.map((a, i) => `<div data-layer="${key}:${esc(a.id)}" class="psStrip" style="top:${(i / items.length) * 100}%;height:${100 / items.length}%;left:${(a.time / p.seconds) * 100}%;width:${(a.duration / p.seconds) * 100}%"></div>`).join('')}</div></div>`
    }
    w.innerHTML = rows + '<div class="psLine"><i></i></div>'
    director.layout(root)
    $('#psRoll').scrollTop = sc
    drawWaves()
    $('#psBpm').value = p.bpm
    const cueCount = plan.tracks.reduce((n, t) => n + t.cues.length, 0)
    $('#psCount').textContent =
      p.tracks.length + (p.tracks.length === 1 ? ' track' : ' tracks') + '   ·   ' +
      cueCount + (cueCount === 1 ? ' cue' : ' cues')
    $('#psEnd').textContent = '/ ' + timecode(p.seconds)
    $('#psCaption').innerHTML = `<span>${esc(doc.name)}</span>${
      visual()
        ? select(
            'p.mode',
            '',
            modes
              .filter((m) => m === 'director' || m === 'orbit' || doc.clips.some((c) => c.assembly))
              .map((m) => [m, styles[m]]),
            p.mode,
          )
        : '<small>MASTER OUTPUT</small>'
    }${visual() ? button('scope', 'AudioLines', scope ? 'Scene' : 'Spectrum', 'border') : ''}`
    $('[data-action=loop]').classList.toggle('on', loop)
    $('[data-action=snap]').classList.toggle('on', snap)
    $('[data-action=undo]').disabled = !history.length
    $('[data-action=redo]').disabled = !future.length
    cursor()
  }
  function drawWaves() {
    for (const c of $$('[data-wave]')) {
      const i = +c.dataset.wave
      peaks(c, result?.tracks.find((t) => t.id === p.tracks[i].id)?.wave, shades[i % shades.length])
    }
  }
  function monitor() {
    const canvas = $('#psScope')
    if (!canvas) return
    const g = canvas.getContext('2d'),
      w = canvas.width,
      h = canvas.height
    g.fillStyle = '#0d1016'
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 24; i++) {
      g.fillStyle = '#1a1e27'
      g.fillRect((i * w) / 24, 0, 1, h)
      g.fillRect(0, (i * h) / 12, w, 1)
    }
    const data = result?.audio
    if (!data) return
    const mid = Math.round(sec * rate),
      target = clamp(mid, 0, Math.max(0, data.length / 2 - 2000))
    analyze(g, data, target, rate, p.bpm, sec)
    for (let channel = 0; channel < 2; channel++) {
      const cy = h * (channel ? 0.884 : 0.713),
        color = channel ? '#9bbcff' : '#6adecc'
      g.strokeStyle = color
      g.lineWidth = 2
      g.beginPath()
      for (let i = 0; i < w; i++) {
        const v = data[(target + i) * 2 + channel] ?? 0
        g.lineTo(48 + i * 0.904, cy - v * h * 0.096)
      }
      g.stroke()
      g.fillStyle = color
      g.font = '18px Mono'
      g.fillText(channel ? 'R' : 'L', 16, cy + 5)
    }
  }
  function meters() {
    const c = $('#psVU'),
      g = c.getContext('2d'),
      data = result?.audio
    g.fillStyle = '#31343d'
    g.fillRect(0, 0, 230, 30)
    for (let k = 0; k < 2; k++) {
      let peak = 0
      if (data && playing)
        for (
          let i = Math.round(sec * rate) * 2 + k;
          i < Math.min(data.length, Math.round(sec * rate) * 2 + 3200);
          i += 2
        )
          peak = Math.max(peak, Math.abs(data[i]))
      const u = clamp(1 + (20 * Math.log10(peak || 0.0001)) / 54)
      for (let j = 0; j < 38; j++) {
        g.fillStyle = j / 38 < u ? (j >= 33 ? '#f9df86' : '#58d4ad') : '#454852'
        g.fillRect(j * 6, 2 + k * 15, 5, 11)
      }
    }
    for (const canvas of $$('[data-meter]')) {
      const i = +canvas.dataset.meter,
        t = result?.tracks.find((x) => x.id === p.tracks[i]?.id) ?? result?.report
      if (!t) continue
      const m = canvas.getContext('2d')
      m.clearRect(0, 0, 12, 220)
      const peak = playing
        ? 20 * Math.log10(t.wave[Math.floor((sec / p.seconds) * t.wave.length)] || 0.00001)
        : t.peakDB
      const height = 220 * clamp(1 + peak / 54)
      m.fillStyle = shades[i % shades.length]
      m.fillRect(0, 220 - height, 12, height)
    }
  }
  function cursor() {
    if (tab === 'Roll') roll.tick()
    $('#psTime').textContent = timecode(sec)
    $('#psLines').style.setProperty('--pos', clamp(sec / p.seconds))
    meters()
  }
  function draw() {
    if (visual() && film) film.draw(sec / p.seconds)
    else monitor()
    cursor()
  }
  function transport() {
    $('[data-action=play]').innerHTML = icon(playing || queued ? 'Pause' : 'Play')
  }
  function pause() {
    producer.stop()
    live.stop()
    queued = false
    playing = false
    cancelAnimationFrame(raf)
    if (source) {
      source.stop()
      source.disconnect()
      source = null
    }
    if (!closed) {
      transport()
      meters()
    }
  }
  function context() {
    ctx ??= new AudioContext()
    ctx.resume()
    return ctx
  }
  function play() {
    producer.stop()
    context()
    if (playing || queued) {
      pause()
      return
    }
    if (!buff) {
      queued = true
      transport()
      status('Preparing audio…')
      return
    }
    if (sec >= p.seconds - 0.001) sec = 0
    source = ctx.createBufferSource()
    source.buffer = buff
    source.loop = loop
    source.connect(ctx.destination)
    epoch = ctx.currentTime - sec
    source.start(0, sec)
    playing = true
    transport()
    const tick = () => {
      if (!playing || closed) return
      sec = ctx.currentTime - epoch
      if (sec >= p.seconds) {
        if (loop) sec %= p.seconds
        else {
          pause()
          sec = p.seconds
          draw()
          return
        }
      }
      draw()
      raf = requestAnimationFrame(tick)
    }
    tick()
  }
  async function updateScreen() {
    let token = ++filmID
    film?.close()
    film = null
    const area = $('#psScreen')
    if (!visual() || scope) {
      area.innerHTML = '<canvas width="960" height="540" id="psScope"></canvas>'
      monitor()
      return
    }
    area.textContent = 'Preparing scene…'
    try {
      const next = await openFilm(doc, { width: 864, height: 486, sound: 'studio' })
      if (token !== filmID || closed) {
        next.close()
        return
      }
      film = next
      film.setShots(p.shots)
      area.replaceChildren(film.canvas)
      draw()
    } catch (e) {
      if (!closed && token === filmID) {
        area.textContent = 'Preview unavailable · ' + e.message
      }
    }
  }
  let pending
  function remix() {
    const id = ++waveID
    buff = null
    status('Rendering audio…')
    clearTimeout(pending)
    pending = setTimeout(async () => {
      try {
        const out = await request()
        if (closed || id !== waveID) return
        result = out
        buff = new AudioBuffer({ length: out.audio.length / 2, numberOfChannels: 2, sampleRate: rate })
        for (let j = 0; j < 2; j++) {
          const data = buff.getChannelData(j)
          for (let i = 0; i < data.length; i++) data[i] = out.audio[i * 2 + j]
        }
        drawWaves()
        monitor()
        meters()
        if (tab === 'Inspector' || tab === 'Mixer' || (tab === 'Sound' && page === 'Master')) panel()
        status('Ready   ·   Peak ' + num(out.report.peakDB) + ' dB')
        if (queued) {
          queued = false
          play()
        }
      } catch (e) {
        if (!closed && id === waveID) {
          pause()
          status(e.message, true)
        }
      }
    }, 75)
  }
  function refresh(redraw = true, mix = true) {
    p = doc.production
    plan = compile(doc)
    ti = clamp(ti, 0, Math.max(0, p.tracks.length - 1))
    qi = clamp(qi, 0, Math.max(0, (u()?.cues.length || 1) - 1))
    gi = clamp(gi, 0, Math.max(0, p.graphics.length - 1))
    efi = clamp(efi, 0, Math.max(0, p.effects.length - 1))
    sec = clamp(sec, 0, p.seconds)
    if (tab === 'Roll' && !u()) tab = 'Sound'
    if (tab === 'Piano' && !melodic.includes(q()?.kind)) tab = 'Sound'
    timeline()
    panel()
    if (redraw) updateScreen()
    else {
      film?.setShots(p.shots)
      film?.setPerformance(plan, mix)
    }
    if (mix) remix()
    else draw()
  }
  function edit(fn, redraw = false, sound = true, scene = false) {
    pause()
    const prev = doc
    try {
      doc = scene ? structuredClone(prev) : { ...prev, production: structuredClone(prev.production) }
      p = doc.production
      fn()
      if (scene) validate(doc)
      validateProduction(p)
      compile(doc)
      history.push(prev)
      if (history.length > 30) history.shift()
      future = []
      dirty = true
      refresh(redraw, sound)
    } catch (e) {
      doc = prev
      p = prev.production
      refresh(false, false)
      status(e.message, true)
    }
  }

  function atCursor() {
    const interval = 60 / p.bpm / 4
    return round(clamp(snap ? Math.round(sec / interval) * interval : sec, 0, p.seconds - 0.02))
  }
  function selectCue(i, j) {
    ti = i
    qi = j
    tab = 'Sound'
    page = 'Source'
    timeline()
    panel()
  }
  function change(key, value) {
    if (key === 'lane') {
      lane = value
      panel()
      return
    }
    if (key.startsWith('lock.')) {
      const x = $('.psLevels').scrollLeft
      edit(() => {
        const values = stepValues(q(), lane, q().notes?.length ?? 4)
        values[Number(key.slice(5))] = value
        ;(q().locks ??= {})[lane] = values
      })
      $('.psLevels').scrollLeft = x
      return
    }
    if (key.startsWith('laneText.'))
      return edit(() => {
        const name = key.split('.')[1]
        if (!value.trim()) {
          if (q().locks) delete q().locks[name]
          return
        }
        ;(q().locks ??= {})[name] = value.trim().split(/[ ,]+/).map(Number)
      })
    if (key.startsWith('mic.') || key.startsWith('liveRoom.'))
      return edit(() => {
        const [group, k] = key.split('.')
        const obj = group === 'mic' ? u() : p
        ;(obj[group] ??= {})[k] = value
      })
    if (key.startsWith('key.'))
      return edit(() => {
        if (key === 'key.track' && !value) delete u().keyInput
        else (u().keyInput ??= {})[key.slice(4)] = value
      })
    if (key.startsWith('ac.')) return acoustics.change(key.slice(3), value)
    if (key.startsWith('roll.')) return roll.change(key.slice(5), value)
    if (key.startsWith('dir.')) return director.change(key.slice(4), value)
    if (key === 'insert' || key.startsWith('rack.')) return rack.change(key, value)
    if (key.startsWith('draft.')) {
      const k = key.slice(6)
      draft[k] = value
      if (k === 'style') {
        const def = scores[value]
        Object.assign(draft, { bpm: def.bpm, swing: def.swing, form: def.form.join(' ') })
      }
      if (['style', 'form', 'bpm'].includes(k)) panel()
      return
    }
    if (key === 'preset') {
      if (value)
        edit(() =>
          Object.assign(q(), {
            layers: structuredClone(designs[value].layers),
            duration: designs[value].duration,
          }),
        )
      return
    }
    if (key === 'assetType') {
      assetType = value
      panel()
      return
    }
    if (key === 'from' || key === 'assetName') return
    if (key === 'cue') {
      selectCue(ti, +value)
      return
    }
    if (key.startsWith('item:')) {
      key.endsWith('fx') ? (efi = +value) : (gi = +value)
      panel()
      return
    }
    let [kind, prop] = key.split('.')
    const v = ['g', 'fx', 'pos'].includes(kind)
    edit(
      () => {
        if (kind === 'pos') {
          const pos = (p.effects[efi].position ??= [0, 0, 0])
          pos[+prop] = value
          return
        }
        const obj = kind.startsWith('ch')
          ? p.tracks[+kind.slice(2)]
          : { t: u(), q: q(), p, fx: p.effects[efi], g: p.graphics[gi] }[kind]
        if (prop === 'soundstage') {
          if (!value.trim()) {
            delete p.soundstage
            return
          }
          value = JSON.parse(value)
        }
        if (prop === 'notes') value = value.trim().split(/[ ,]+/).map(Number)
        if (prop === 'automation' || prop === 'layers') value = JSON.parse(value || '[]')
        if (key === 'p.mode' && value !== 'director') p.clip = filmClip(doc, value).name
        if (key === 'p.clip' && p.mode !== 'director')
          p.mode = doc.clips.find((c) => c.name === value)?.assembly ? 'assembly' : 'orbit'
        if (key === 'q.kind' && obj.kind !== value)
          for (const k of ['art', 'pedalDown', 'pedalUp', 'pedal', 'bend', 'glide', 'cents','target','syllable','vibrato','breath','pick','damping']) delete obj[k]
        if (key === 'q.kind' && melodic.includes(value) && melodic.includes(obj.kind)) {
          obj.kind = value
          return
        }
        if (key === 'q.kind')
          for (const name of ['art', 'bend', 'glide', 'pedal', 'pedalUp', 'pedalDown', 'cents'])
            delete obj[name]
        if (key === 'q.art' && !value) {
          delete obj.art
          return
        }
        if (key === 'q.kind' && melodic.includes(value)) {
          obj.duration = Math.min(60, Math.max(0.02, p.seconds - obj.time))
          obj.repeat = true
          obj.fit = true
          obj.beats = 1
          obj.notes = ['studioKit', 'breakkit'].includes(value)
            ? [36, 42, 38, 46, 36, 36, 38, 42]
            : ['drums', 'kit'].includes(value)
              ? [36, 72, 57, 72, 36, 36, 57, 72]
              : [62, 69, 65, 69, 60, 65, 64, 57]
        } else if (key === 'q.kind') {
          delete obj.locks
          obj.fit = false
          obj.duration = 0.55
          obj.repeat = false
        }
        if (key === 'q.kind' && value === 'foley') {
          obj.foley ??= 'strike'
          obj.duration = foleyModels[obj.foley].duration
        }
        if (key === 'q.node' && !value) delete obj.follow
        if (key === 'q.duration') obj.fit = false
        if (key === 'fx.kind') {
          const cloud = value === 'smoke' || value === 'flame'
          Object.assign(obj, {
            size: cloud ? 0.6 : value === 'dust' ? 0.009 : 0.024,
            gravity: cloud ? -0.22 : 4,
            opacity: cloud ? 0.76 : 1,
            color: {
              smoke: '#9eb3c2',
              flame: '#ff6d17',
              shards: '#d9be91',
              sparks: '#ffb43a',
              splash: '#6db9ef',
              dust: '#f7d49a',
            }[value],
          })
        }
        obj[prop] = value
      },
      v || ['p.mode', 'p.seconds', 'p.clip', 'p.seed'].includes(key),
      !v,
    )
  }
  function addTrack(name, cues = [], extra = {}) {
    const id = idFor(p.tracks, 'track')
    p.tracks.push(track(id, name || 'Track ' + (p.tracks.length + 1), cues, extra))
    ti = p.tracks.length - 1
    qi = 0
    tab = 'Sound'
    page = 'Source'
  }
  function exportMenu() {
    const area = $('#psExports')
    area.hidden = !area.hidden
    area.innerHTML = [
      ['wav', 'Stereo WAV'],
      ['mp3','Stereo MP3 · 320 kbps'],
      ['stem', 'Selected track'],
      ['cue', 'Selected sound'],
      ['zip', 'All stems · ZIP'],
      ...(p.tracks.some((t) => t.cues.some((c) => c.kind === 'foley'))
        ? [['foleyBank', 'Game Foley · ZIP']]
        : []),
      ['variants', '12 variations · ZIP'],
      ['mid', 'MIDI sequence'],
      ...(visual()
        ? [
            ['finish', 'Finish film…'],
            ['mp4', '1080p video'],
            ['4k', '4K video'],
          ]
        : []),
      ...(p.graphics.length ? [['svg', 'SVG at playhead']] : []),
      ['report', 'Inspection report'],
      ['library', 'Asset library'],
      ['json', 'OpenWeld project'],
    ]
      .map(([id, text]) => button('export:' + id, 'Download', text))
      .join('')
  }
  async function output(kind) {
    if (rendering) return
    pause()
    const name = doc.name.replace(/[^A-Za-z0-9_-]+/g, '-')
    if (kind === 'finish') return finishPanel({ doc, esc, saveFile })
    if (kind === 'json') return saveFile(name + '.openweld.json', JSON.stringify(doc), 'application/json')
    if (kind === 'library') return saveFile(name + '.library', libraryJSON(p), 'application/json')
    if (kind === 'svg') return saveFile(name + '.svg', vectorFrame(plan, sec), 'image/svg+xml')
    if (kind === 'mid') return saveFile(name + '.mid', midi(plan), 'audio/midi')
    if (kind === 'report')
      return saveFile(name + '-check.json', JSON.stringify(checks(), null, 2), 'application/json')
    const video = ['mp4', '4k'].includes(kind),
      zip = ['zip', 'foleyBank', 'variants'].includes(kind)
    let master
    if (['cue', 'variants', 'stem'].includes(kind) && !u()) throw Error('Select a track first')
    if (['cue', 'variants'].includes(kind) && !q()) throw Error('Choose a sound first')
    rendering = true
    status('Preparing ' + kind + ' export…')
    root.classList.add('psBusy')
    try {
      if (video) {
        master = await openFilm(doc, {
          sound: 'studio',
          fps: p.grade?.cinema ? 24 : 30,
          width: kind === '4k' ? 3840 : 1920,
          height: kind === '4k' ? 2160 : 1080,
        })
        const movie = await encodeFilm(master, {
          cancelled: () => closed,
          progress: (n, total) => status('Rendering video   ' + n + ' / ' + total),
        })
        if (!closed) saveFile(name + '-' + p.mode + '.mp4', movie, 'video/mp4')
      } else {
        const opts =
          kind === 'foleyBank'
            ? { foleyBank: true }
            : kind === 'stem'
              ? { stem: u().id }
              : ['cue', 'variants'].includes(kind)
                ? { stem: u().id, cue: q().id, variants: kind === 'variants' ? 12 : 0 }
                : {}
        const res = await request(zip ? 'zip' : kind==='mp3'?'mp3':'wav', opts)
        if (!closed)
          saveFile(
            [name, opts.stem, opts.cue, zip ? kind : ''].filter(Boolean).join('-') + (zip ? '.zip' : kind==='mp3'?'.mp3':'.wav'),
            res.bytes,
            zip ? 'application/zip' : kind==='mp3'?'audio/mpeg':'audio/wav',
          )
      }
      status('Exported ' + kind)
    } finally {
      master?.close()
      rendering = false
      root.classList.remove('psBusy')
    }
  }
  async function audioSample(buffer, name, time) {
    const ac = new OfflineAudioContext(1, rate, rate)
    const sound = await ac.decodeAudioData(buffer)
    if (closed) return
    const len = Math.min(rate * 60, sound.length)
    if (sound.numberOfChannels > 2) throw Error('Choose a mono or stereo recording')
    const pcm = toPCM(sound.getChannelData(0).subarray(0, len))
    const channels =
      sound.numberOfChannels === 2 ? { pcmRight: toPCM(sound.getChannelData(1).subarray(0, len)) } : {}
    edit(() => {
      const duration = Math.min(len / rate, 180 - time)
      if (time + duration > p.seconds) p.seconds = time + duration
      addTrack(name, [cue('sample', 'sample', time, duration, { pcm, ...channels, velocity: 1 })], {
        send: 0,
        comp: 0,
      })
    }, true)
  }
  async function record() {
    if (mic) {
      mic.stop()
      return
    }
    pause()
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw Error('Recording requires microphone access in a compatible browser')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (closed) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    const time = atCursor(),
      chunks = []
    try {
      mic = new MediaRecorder(stream)
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop())
      throw e
    }
    mic.ondataavailable = (e) => chunks.push(e.data)
    mic.onstop = async () => {
      clearTimeout(recTimer)
      stream.getTracks().forEach((t) => t.stop())
      mic = null
      if (closed) return
      $('[data-action=record]').classList.remove('mute')
      try {
        await audioSample(await new Blob(chunks).arrayBuffer(), 'Recording', time)
      } catch (e) {
        status(e.message, true)
      }
    }
    mic.start()
    recTimer = setTimeout(() => mic?.stop(), Math.min(60, 180 - time) * 1000)
    $('[data-action=record]').classList.add('mute')
    status('Recording… Click the microphone to finish')
  }
  let closeLab
  function launchLab(fresh) {
    if (closeLab || mic?.state === 'recording') return
    pause()
    const prints = p.tracks.flatMap((t, i) =>
      t.cues.flatMap((c, j) => (c.foleyLab && c.kind === 'sample' ? [{ track: i, cue: j }] : [])),
    )
    const slot = fresh
      ? null
      : (prints.find((c) => c.track === ti && c.cue === qi) ?? (prints.length === 1 ? prints[0] : null))
    const current = slot && p.tracks[slot.track].cues[slot.cue]
    const stage = (design, audio, time) => {
      const next = structuredClone(p)
      const focus = place(next, design, audio, time, slot, Math.min(0, -5 - (p.master ?? 0)))
      return { next, focus, staged: compile({ ...doc, production: next }) }
    }
    const picture = document.getElementById('bundledPicture')
    const reference = picture?.dataset.project === doc.name ? picture : null
    closeLab = openFoleyLab({
      initial: current?.foleyLab,
      fps: doc.clips.find((c) => c.name === p.clip)?.fps,
      seconds: p.seconds,
      time: current ? current.time : Math.min(atCursor(), p.seconds - 2),
      picture: reference?.textContent.trim(),
      movie: reference?.dataset.movie,
      draw: film ? (time) => film.draw(time / p.seconds) : null,
      async preview(design, audio, time) {
        const { staged } = stage(design, audio, time)
        const mix = await request(undefined, undefined, staged)
        const first = 2 * Math.round(time * rate)
        return mix.audio.subarray(first, first + audio.length)
      },
      apply(design, audio, time) {
        const { next, focus } = stage(design, audio, time)
        edit(() => {
          doc.production = p = next
          ti = focus.track
          qi = focus.cue
          sec = time
          tab = 'Sound'
          page = 'Source'
        })
      },
      done() {
        closeLab = null
        if (!closed) draw()
      },
    })
  }
  async function action(data, shift = false) {
    const [a, b, c] = data.split(':'),
      i = Number(b)
    if (rendering) return
    if (live.recording() && !['live:finish', 'live:jam'].includes(data) && !data.startsWith('live:scene:')) {
      if (a === 'stop' || a === 'play') return live.finish()
      status('Keep or cancel the take first.', true)
      return
    }
    if (data === 'tab:Foley Lab' || data === 'newFoley') {
      try {
        launchLab(data === 'newFoley')
      } catch (e) {
        status(e.message, true)
      }
      return
    }
    if (a === 'resample') {
      const song = b === 'power'
      if (song && p.tracks.some(t => t.cues.length) &&
          !window.confirm('Replace the audio tracks with Cut the Power? You can undo this edit.')) return
      const recipe = song ? { kind: 'power' } : printSettings(root, atCursor())
      pause()
      const original = doc
      rendering = true
      root.classList.add('psBusy')
      status(song ? 'Building the drum break, synths and vocals…' : 'Printing a sampler track…')
      try {
        const { next } = await request('resample', { doc, recipe, replace: song })
        if (closed || doc !== original) return
        edit(() => {
          p = doc.production = next
          ti = song ? 0 : p.tracks.length - 1
          qi = 0
          sec = recipe.start ?? 0
          tab = 'Sound'
          page = 'Source'
        }, true)
      } finally {
        rendering = false
        root.classList.remove('psBusy')
      }
      return
    }
    if(a==='producer')return producer.action(b,c)
    if(data==='tab:Producer')pause()
    if (data === 'live:draw') {
      pause()
      root.classList.toggle('owDrawing')
      panel()
      return
    }
    if (data === 'live:demo') {
      if (
        p.tracks.some((t) => t.cues.length) &&
        !window.confirm('Replace audio tracks with Slipstream? You can undo this edit.')
      )
        return
      edit(() => {
        p = doc.production = arrange(doc, { action: 'compose', style: 'sundive', replace: true })
        ti = qi = sec = 0
        tab = 'Live'
      }, true)
      return
    }
    if (a === 'live' || a === 'beat') return live.action(a, b, c, shift)
    if (live.active() || (a === 'tab' && ['Live', 'Beat'].includes(b))) pause()
    if (a === 'sampler') {
      edit(() => {
        const t = u()
        if (b === 'clear') {
          delete t.zones
          return
        }
        const source = p.tracks.flatMap((track) => track.cues.filter((q) => q.kind === 'sample'))[
          +$('#owSource').value
        ]
        if (!source) throw Error('Choose an imported sample')
        const zone = {
          root: +$('#owRoot').value,
          strength: +$('#owStrike').value,
          pcm: source.pcm,
          pcmRight: source.pcmRight,
          trim: source.trim ?? 0,
        }
        ;(t.zones ??= []).push(zone)
      })
      return
    }
    if (a === 'back') {
      dialog.close()
      return
    }
    if (rendering) return
    if (a === 'roll') {
      if (b === 'new' || b === 'enter') {
        if (b === 'new')
          edit(() => {
            addTrack('Piano ' + (p.tracks.length + 1))
          })
        if (!u()) return
        tab = 'Roll'
        roll.enter()
        panel()
        timeline()
        return
      }
      return roll.action(b, +c)
    }
    if (a === 'dir') {
      tab = 'Director'
      return director.action(b, c)
    }
    if (a === 'rack') return rack.action(b, +c)
    if (a === 'writeScore' || a === 'design' || a === 'foley') {
      const score = a === 'writeScore'
      if (
        score &&
        p.tracks.some((t) => t.cues.length) &&
        !window.confirm('Replace this session’s audio tracks with a new score? You can undo this edit.')
      )
        return
      edit(() => {
        const options = score
          ? { ...draft, action: 'compose', replace: true, form: draft.form.trim().split(/[ ,]+/) }
          : { action: 'design', effects: [{ [a === 'foley' ? 'foley' : 'preset']: b, time: atCursor() }] }
        p = doc.production = arrange(doc, options)
        ti = score ? 0 : p.tracks.length - 1
        qi = 0
        if (score) {
          sec = 0
          scope = true
        }
        tab = 'Sound'
        page = 'Source'
      }, true)
      $('#psPanel').scrollTop = 0
      return
    }
    if (a === 'stage')
      return edit(() => {
        if (p.soundstage) delete p.soundstage
        else
          p.soundstage = {
            listener: [
              [0, -3, 1, 0, 0],
              [p.seconds, 3, 1, 0, 0],
            ],
            boxes: [{ min: [-12, -0.6, -12], max: [12, 0, 12], material: 'concrete' }],
          }
      })
    if (a === 'scope') {
      scope = !scope
      timeline()
      await updateScreen()
      return
    }
    if (a === 'play') {
      play()
      return
    }
    if (a === 'loop') {
      loop = !loop
      if (source) source.loop = loop
      timeline()
      return
    }
    if (a === 'snap') {
      snap = !snap
      timeline()
      return
    }
    if (a === 'save') return output('json')
    if (a === 'exports') return exportMenu()
    if (a === 'export') return output(b)
    if (a === 'record') return record()
    if (a === 'loadlib' || a === 'import') {
      $('#psFile').accept = a === 'loadlib' ? '.library' : 'audio/*,.mid,.midi'
      $('#psFile').click()
      return
    }
    if (['stop', 'first'].includes(a)) {
      pause()
      sec = 0
      draw()
      return
    }
    if (a === 'tab' || a === 'page' || a === 'channel' || a === 'master' || a === 'piano') {
      tab = a === 'tab' ? b : a === 'piano' ? 'Piano' : 'Sound'
      page = a === 'page' ? b : a === 'master' ? 'Master' : a === 'channel' ? 'Channel' : 'Source'
      if (a === 'channel') {
        ti = i
        qi = 0
      }
      panel()
      $('#psPanel').scrollTop = 0
      timeline()
      return
    }
    if (a === 'undo' || a === 'redo') {
      const [from, to] = a === 'undo' ? [history, future] : [future, history]
      if (!from.length) return
      pause()
      to.push(doc)
      doc = from.pop()
      dirty = true
      refresh()
      return
    }
    if (a === 'newtrack' || a === 'addcue')
      return edit(() => {
        if (a === 'newtrack' || !u()) addTrack()
        const id = idFor(u().cues, 'cue')
        u().cues.push(cue(id, 'impact', atCursor(), 0.56))
        qi = u().cues.length - 1
        tab = 'Sound'
        page = 'Source'
      })
    if (a === 'mute' || a === 'solo')
      return edit(() => {
        p.tracks[i][a] = !p.tracks[i][a]
      })
    if (a === 'deletecue' && q())
      return edit(() => {
        u().cues.splice(qi, 1)
      })
    if (a === 'deletetrack')
      return edit(() => {
        for (const t of p.tracks) if (t.keyInput?.track === u().id) delete t.keyInput
        p.tracks.splice(ti, 1)
      })
    if (a === 'point')
      return edit(() => {
        const list = (u().automation ??= []),
          time = atCursor()
        const value = prompt('Gain change in dB at ' + time + ' s', '-3')
        if (value == null) return
        u().automation = [...list.filter((x) => x[0] !== time), [time, Number(value)]].sort(
          (a, b) => a[0] - b[0],
        )
      })
    if (a === 'copycue' || a === 'split')
      return edit(() => {
        const x = q(),
          copy = { ...x, id: idFor(u().cues, 'cue'), trigger: 'time', time: atCursor() }
        if (a === 'split') {
          const delta = atCursor() - actual().time
          if (delta < 0.01 || delta > x.duration - 0.01 || x.repeat)
            throw Error('Move the playhead inside a non-repeating sample')
          copy.trim = (x.trim || 0) + delta * 2 ** ((x.pitch || 0) / 12)
          copy.duration -= delta
          x.duration = delta
          x.fade = 0
          copy.attack = 0
        } else if (Math.abs(copy.time - actual().time) < 0.001)
          copy.time = Math.min(p.seconds - 0.02, copy.time + x.duration)
        u().cues.push(copy)
        qi = u().cues.length - 1
      })
    if (a === 'resetLane')
      return edit(() => {
        if (q().locks) delete q().locks[lane]
      })
    if (a === 'note' || a === 'transpose' || a === 'step')
      return edit(() => {
        const notes = (q().notes ??= [62, 69, 65, 69])
        if (a === 'note') notes[i] = notes[i] === +c ? 0 : +c
        else if (a === 'step') notes.push(0)
        else q().notes = notes.map((k) => (k ? clamp(k + i, 1, 120) : 0))
      })
    if (a === 'add' || a === 'delete')
      return edit(
        () => {
          const fx = b === 'fx',
            list = fx ? p.effects : p.graphics
          if (a === 'delete') {
            list.splice(fx ? efi : gi, 1)
            return
          }
          const base = {
            id: idFor(list, b),
            time: atCursor(),
            duration: Math.min(3, p.seconds - atCursor()),
            opacity: 1,
          }
          if (fx) {
            efi = list.length
            list.push({
              ...base,
              kind: 'sparks',
              speed: 2,
              gravity: 3.5,
              spread: 1,
              count: 180,
              size: 0.014,
              color: '#ffb64b',
            })
          } else {
            gi = list.length
            list.push({ ...base, kind: 'title', text: doc.name, size: 66, x: 0.5, y: 0.79, color: '#fff1df' })
          }
          sec = Math.min(p.seconds, atCursor() + base.duration * 0.38)
        },
        true,
        false,
      )
    if (a === 'capture')
      return edit(
        () => {
          const from = $('[data-field=from]').value
          capture(doc, {
            id: idFor(p.library, assetType),
            name: $('[data-field=assetName]').value || from,
            kind: assetType,
            source: from,
            track: u()?.id,
          })
        },
        false,
        false,
      )
    if (a === 'removeasset')
      return edit(
        () => {
          p.library.splice(i, 1)
        },
        false,
        false,
      )
    if (a === 'use')
      return edit(
        () => {
          const x = p.library[i],
            to = 'copy_' + Math.floor(performance.now() * 10)
          instantiate(doc, {
            id: x.id,
            to,
            track: u()?.id,
            time: atCursor(),
            node:
              x.kind === 'material' && doc.nodes.find((n) => n.id === selected)?.kind === 'mesh'
                ? selected
                : null,
          })
          if (x.kind === 'track') ti = p.tracks.length - 1
          if (x.kind === 'cue') qi = u().cues.length - 1
          status('Added ' + x.name)
        },
        true,
        true,
        true,
      )
  }
  function seek(v) {
    sec = clamp(v, 0, p.seconds)
    draw()
  }
  root.onpointerdown = (e) => {
    const lane = e.target.closest('[data-seek]')
    if (!e.target.closest('#psExports,[data-action=exports]')) $('#psExports').hidden = true
    if (
      lane?.dataset.row != null &&
      root.classList.contains('owDrawing') &&
      !rendering &&
      !live.recording()
    ) {
      pause()
      const i = +lane.dataset.row
      return drawRide(e, lane, p.tracks, p.seconds, (points) =>
        edit(() => {
          if (points) p.tracks[i].ride = points
          else delete p.tracks[i].ride
        }),
      )
    }
    if (live.recording() || !lane || rendering || e.target.closest('[data-action]')) return
    const rect = lane.getBoundingClientRect(),
      start = e.clientX,
      strip = e.target.closest('[data-strip]'),
      layer = e.target.closest('[data-layer]')
    const xToTime = (x) => clamp((x - rect.left) / rect.width) * p.seconds
    const resume = playing
    pause()
    if (strip) {
      const [i, j] = strip.dataset.strip.split(':').map(Number)
      ti = i
      qi = j
      tab = 'Sound'
      page = 'Source'
      panel()
    } else if (layer) {
      const [type, id] = layer.dataset.layer.split(':')
      tab = type
      if (type === 'Effects') efi = p.effects.findIndex((a) => a.id === id)
      else gi = p.graphics.findIndex((a) => a.id === id)
      panel()
    }
    seek(xToTime(start))
    let moved = false
    function move(ev) {
      const dx = ev.clientX - start
      if (strip && Math.abs(dx) > 3) moved = true
      if (moved) strip.style.transform = 'translateX(' + dx + 'px)'
      seek(xToTime(ev.clientX))
    }
    function end(ev) {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (closed) return
      if (moved) {
        const v = actual().time + ((ev.clientX - start) * p.seconds) / rect.width
        const next = clamp(snap ? (Math.round((v * p.bpm) / 15) * 15) / p.bpm : v, 0, p.seconds - 0.02)
        edit(() => {
          q().time = round(q().time + next - actual().time)
        })
      } else timeline()
      if (resume) play()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  root.onclick = (e) => {
    const b = e.target.closest('[data-action]')
    if (!b) return
    if (b.dataset.action !== 'exports') $('#psExports').hidden = true
    action(b.dataset.action, e.shiftKey).catch((e) => status(e.message, true))
  }
  root.oninput = (e) => {
    const a = e.target
    if(a.dataset.knob)a.closest('label').querySelector('output').textContent=a.value
    live.input(a)
    if (a.type === 'range') {
      a.style.setProperty('--fill', (100 * (+a.value - a.min)) / (a.max - a.min) + '%')
      const out = a.closest('.psSlide,.psLevel,.psMixer>div')?.querySelector('output')
      if (out) out.textContent = a.value
    }
  }
  root.onchange = async (e) => {
    const el = e.target
    if (live.recording() && el.dataset.field) {
      el.value = p.bpm
      return
    }
    if (el.dataset.print) {
      if (['kind','source'].includes(el.dataset.print))
        $('#psSampler').innerHTML = samplerPanel(p, button, options,
          $('[data-print=kind]').value, el.dataset.print === 'source' ? el.value : '')
      return
    }
    if(el.closest('.prLayout'))return producer.change(el)
    if (el.id === 'psFile') {
      const file = el.files[0]
      el.value = ''
      if (!file) return
      try {
        if (file.name.endsWith('.library')) {
          const text = await file.text()
          edit(
            () => {
              p = doc.production = importLibrary(p, text)
            },
            false,
            false,
          )
        } else if (/\.midi?$/i.test(file.name)) {
          const data = readMidi(new Uint8Array(await file.arrayBuffer()), atCursor())
          edit(() => {
            for (const t of data.tracks) addTrack(t.name, t.cues)
            p.bpm = data.bpm
            p.seconds = Math.max(p.seconds, data.seconds)
          }, true)
        } else await audioSample(await file.arrayBuffer(), file.name, atCursor())
      } catch (e) {
        status(e.message, true)
      }
    } else if (el.dataset.field)
      change(
        el.dataset.field,
        el.type === 'checkbox'
          ? el.checked
          : el.type === 'range' || el.type === 'number'
            ? el.valueAsNumber
            : el.value,
      )
  }
  dialog.onkeydown = (e) => {
    if (e.target.matches('input:not([type=range]),select,textarea')) return
    if(tab==='Producer'&&producer.key(e)){e.preventDefault();return}
    if (tab === 'Live' && /^Digit[1-8]$/.test(e.code) && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      $('[data-action="live:scene:' + (Number(e.code.slice(-1)) - 1) + '"]')?.click()
      return
    }
    if (e.code === 'Space') {
      e.preventDefault()
      action('play')
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      action('save')
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      action(e.shiftKey ? 'redo' : 'undo')
    }
  }
  dialog.addEventListener(
    'close',
    () => {
      if (live.recording()) live.finish()
      closed = true
      closeLab?.()
      clearTimeout(pending)
      sizeObserver.disconnect()
      clearTimeout(recTimer)
      if (mic?.state === 'recording') mic.stop()
      pause()
      producer.close()
      ctx?.close()
      worker.terminate()
      film?.close()
      dialog.onkeydown = null
      dialog.classList.remove('psDesk')
      if (dirty || !s.production) commit(doc, 'Updated production studio')
    },
    { once: true },
  )
  refresh()
  if (visual() && p.mode !== 'director') {
    sec = p.seconds * (p.mode === 'product' ? 0.58 : p.mode === 'explainer' ? 0.267 : 0.45)
    cursor()
  }
}
