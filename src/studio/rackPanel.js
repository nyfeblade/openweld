import { inserts } from './inserts.js'
const glitchNames = {
  startBeat: 'Start · beats',
  durationBeats: 'Length · beats (0 to end)',
  beats: 'Slice · beats',
  repeats: 'Repeats',
  reverse: '0 Fwd · 1 Rev · 2 Alt',
  pitch: 'Pitch · st',
  step: 'Step · st/repeat',
  ramp: 'Sweep · st/slice',
  decay: 'Decay',
  fade: 'Crossfade · ms',
  mix: 'Mix',
}
const names = {
  glitch: 'Glitch · beat repeat',
  compressor: 'Stereo compressor',
  pingpong: 'Ping-pong delay',
  phaser: 'Six-stage phaser',
  transient: 'Transient shaper',
  crusher: 'Bit crusher',
  chamber: 'Room reflections',
  bell: 'Parametric EQ',
  lowpass: 'Low-pass',
  highpass: 'High-pass',
  drive: 'Saturation',
  width: 'Stereo width',
  chorus: 'Chorus',
  tremolo: 'Beat tremolo',
}
export function rackPanel({ button, select, field, slide, track, edit }) {
  function panel() {
    const fx = track().inserts ?? []
    const add = select(
      'insert',
      'Add processor',
      [['', 'Choose an insert'], ...Object.entries(names)],
      '',
      'psWide',
    )
    return (
      `<div class="psForm">${add}<small class="psWide">${fx.length} / 8 inserts · Signal flows top to bottom</small></div>` +
      fx
        .map(
          ({ type, bypass, ...params }, i) => `<section class="psRack">
     <div class="psHead"><b>${i + 1} &nbsp; ${names[type]}</b><span class="grow"></span>
       ${button('rack:bypass:' + i, '', bypass ? 'Bypassed' : 'On', bypass ? 'border' : 'on', 'Toggle ' + names[type])}
       ${i ? button('rack:up:' + i, '', '↑', 'border', 'Move earlier') : ''}${i + 1 < fx.length ? button('rack:down:' + i, '', '↓', 'border', 'Move later') : ''}
       ${button('rack:remove:' + i, 'Trash2', '', '', 'Remove ' + names[type])}</div>
     <div class="psForm" style="opacity:${bypass ? 0.56 : 1}">${Object.entries(inserts[type])
       .map(([key, [lo, hi, v, step]]) => {
         if (type === 'glitch') {
           const widget = ['beats', 'startBeat', 'durationBeats', 'repeats', 'reverse'].includes(key)
             ? field
             : slide
           return widget('rack.' + i + '.' + key, glitchNames[key], params[key] ?? v, lo, hi, step)
         }
         const name =
           ['attack', 'release'].includes(key) && type === 'compressor'
             ? key + ' · ms'
             : key === 'threshold' || key === 'makeup'
               ? key + ' · dB'
               : key === 'cutoff'
                 ? 'Damping · Hz'
                 : key === 'hz'
                   ? 'Frequency · Hz'
                   : key === 'db'
                     ? 'Gain · dB'
                     : key === 'depth' && type === 'chorus'
                       ? 'Depth · ms'
                       : key.slice(0, 1).toUpperCase() + key.slice(1)
         return (key === 'hz' || key === 'beats' ? field : slide)(
           'rack.' + i + '.' + key,
           name,
           params[key] ?? v,
           lo,
           hi,
           step,
         )
       })
       .join('')}</div></section>`,
        )
        .join('')
    )
  }
  function action(op, i) {
    edit(() => {
      const rack = track().inserts
      if (op === 'bypass') rack[i].bypass = !rack[i].bypass
      else if (op === 'remove') rack.splice(i, 1)
      else rack.splice(i + (op === 'up' ? -1 : 1), 0, rack.splice(i, 1)[0])
    })
  }
  function change(key, value) {
    edit(() => {
      const rack = (track().inserts ??= [])
      if (key === 'insert') {
        if (value) rack.push({ type: value })
        return
      }
      const [, i, param] = key.split('.')
      rack[i][param] = value
    })
  }
  return { panel, action, change }
}
