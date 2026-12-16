import { flightReport } from './flight.js'
export function flightPanel({ modal, field, line, opt, apply, state, selected, clip }) {
  const ids = state.nodes.filter((n) => !n.parent).map((n) => n.id)
  if (!ids.length || !clip) throw Error('Create a root object and a clip first.')
  const el = (id) => document.getElementById(id)
  const fields = [
    ['speed', 'Entry speed · m/s', 72],
    ['mass', 'Mass · kg', 2250],
    ['area', 'Wing area · m²', 27],
    ['thrust', 'Rated thrust · N', 20200],
    ['bank', 'Bank · degrees', 40],
    ['load', 'Target load · g', 1.31],
    ['power', 'Power · %', 23],
    ['wind', 'Crosswind · m/s', 0],
    ['scale', 'Scene units per metre', ids.length === 1 && ids[0] === 'Vesper' ? 1 : 0.01],
  ]
  const manual = [
    ['stickRoll', 'Aileron · %', 0],
    ['stickPitch', 'Elevator · %', 0],
    ['trim', 'Pitch trim · %', 0],
  ]
  const advanced = [
    ['altitude', 'Entry altitude · m', 100],
    ['temperature', 'Temperature offset · °C', 0],
    ['critical', 'Critical Mach', 0.71],
    ['stability', 'Pitch stability', 1],
    ['yaw', 'Rudder authority', 1],
    ['span', 'Span · m', 12.84],
    ['washout', 'Rest twist · degrees', 2],
    ['inertia', 'Inertia multiplier', 1],
    ['gust', 'Tip gust · m/s', 0],
    ['rudder', 'Rudder · %', 0],
    ['compliance', 'Wing travel · cm/g', 6.2],
    ['frequency', 'Bending · Hz', 3.3],
    ['damping', 'Bend damping', 0.17],
    ['bowRatio', 'Midspan ratio', 0.12],
    ['bowHz', 'Midspan · Hz', 9.1],
    ['twistDegrees', 'Torsion · °/g', 0.33],
    ['twistHz', 'Torsion · Hz', 5.8],
    ['twistDamping', 'Twist damping', 0.22],
  ]
  const elevons = ['ElevonL', 'ElevonR']
  const panels = state.nodes.filter((n) => n.flex && ids.includes(n.parent))
  const canLink = elevons.every((id) => state.nodes.some((n) => n.id === id))
  const grid = (items) =>
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 24px">' +
    items
      .map(([key, label, n]) =>
        line(label, field('owAir' + key, n, 'type="number" step="any" style="width:86px"')),
      )
      .join('') +
    '</div>'
  function values() {
    const read = (k) => el('owAir' + k).valueAsNumber
    const direct = el('owManual').checked
    return {
      altitude: read('altitude'),
      profile: {
        temperatureOffset: read('temperature'),
        criticalMach: read('critical'),
        staticMargin: read('stability'),
        rudderPower: read('yaw'),
        mass: read('mass'),
        area: read('area'),
        thrust: read('thrust'),
        span: read('span'),
        washout: read('washout'),
        inertiaScale: read('inertia'),
        wingCompliance: read('compliance') / 100,
        bendHz: read('frequency'),
        bendDamping: read('damping'),
        bowRatio: read('bowRatio'),
        bowHz: read('bowHz'),
        twistDegrees: read('twistDegrees'),
        twistHz: read('twistHz'),
        twistDamping: read('twistDamping'),
      },
      speed: read('speed'),
      wind: [read('wind'), 0, 0],
      controls: [
        {
          at: 0,
          ...(direct
            ? {
                manual: true,
                roll: read('stickRoll') / 100,
                pitch: read('stickPitch') / 100,
                ...(el('owAutoTrim').checked ? {} : { trim: read('trim') / 100 }),
              }
            : { bank: read('bank'), load: read('load') }),
          power: read('power') / 100,
          rudder: read('rudder') / 100,
          tipGust: read('gust'),
        },
      ],
      unitsPerMeter: read('scale'),
      flex: el('owBakeFlex')?.checked ?? true,
      links: el('owLinkElevons')?.checked
        ? elevons.map((id, i) => ({ id, elevator: -1, aileron: i ? 1 : -1, flaps: 7.45, limit: 23 }))
        : [],
    }
  }
  modal(
    'Flight path',
    '<p>Animate a root facing −Z over the current clip. The graph previews the same controls from level flight at the selected altitude.</p>' +
      line('Aircraft', '<select id="airTarget">' + opt(ids, selected) + '</select>') +
      grid(fields) +
      '<div><label><input type="checkbox" id="owManual"> Manual stick and rudder</label></div><div id="owManualFields" hidden>' +
      '<label><input type="checkbox" id="owAutoTrim" checked> Set trim once at entry speed</label>' +
      grid(manual) +
      '</div>' +
      '<details><summary>Wing dynamics</summary>' +
      grid(advanced) +
      '</details>' +
      (panels.length
        ? '<div><label><input id="owBakeFlex" type="checkbox" checked> Animate wing flex on direct child meshes</label><small id="flexStatus"></small></div>'
        : '') +
      (canLink
        ? '<label><input id="owLinkElevons" type="checkbox"> Bake both elevons into this clip</label>'
        : '') +
      '<canvas id="airTrace" width="1200" height="172" style="width:100%;margin:10px 0 4px"></canvas><p id="airStatus"></p><label><input id="airReplace" type="checkbox"> Replace overlapping motion on selected nodes</label>',
    () =>
      apply(
        [
          {
            op: 'flight',
            id: el('airTarget').value,
            clip: clip.name,
            overwrite: el('airReplace').checked,
            ...values(),
          },
        ],
        'Bake flight path',
      ),
    'Bake motion',
    true,
  )
  function syncFlex() {
    if (!panels.length) return
    const enabled = panels.filter((n) => n.parent === el('airTarget').value)
    const existing = enabled.some((n) => clip.keys[n.id]?.some((key) => key.w))
    el('owBakeFlex').disabled = !enabled.length
    el('owBakeFlex').checked = !!enabled.length && !existing
    el('flexStatus').textContent = existing
      ? 'This clip has wing keys. Enable flex and replace overlapping motion to rebake them.'
      : enabled.length + ' flexible meshes'
  }
  el('airTarget').addEventListener('change', syncFlex)
  syncFlex()
  function plot() {
    const g = el('airTrace').getContext('2d'),
      out = el('airStatus')
    g.fillStyle = '#101821'
    g.fillRect(0, 0, 1200, 172)
    try {
      const report = flightReport({ ...values(), seconds: Math.max(0.1, clip.end / clip.fps) })
      const data = report.trace
      for (const [cols, colors, title, x, scale] of [
        [[4], ['#75e5da'], 'SPEED · M/S', 20, 1],
        [[2], ['#fcce72'], 'HEIGHT · M', 420, 1],
        [[8, 9], ['#86c0ff', '#ec98d0'], 'L / R LIFT · KN', 820, 0.001],
      ]) {
        const values = data.slice(1).flatMap((row) => cols.map((col) => row[col] * scale))
        const lo = Math.min(...values),
          hi = Math.max(...values)
        g.font = '17px monospace'
        g.fillStyle = colors[0]
        g.fillText(title + '  ' + lo.toFixed(1) + ' — ' + hi.toFixed(1), x, 32)
        if (cols.length > 1) {
          g.fillStyle = colors[1]
          g.fillText('R', x + 41, 32)
        }
        cols.forEach((col, i) => {
          g.strokeStyle = colors[i]
          g.lineWidth = 3
          g.setLineDash(i ? [8, 7] : [])
          g.beginPath()
          data
            .slice(1)
            .forEach((row) =>
              g.lineTo(
                x + (350 * row[0]) / data.at(-1)[0],
                152 - (94 * (row[col] * scale - lo)) / Math.max(0.1, hi - lo),
              ),
            )
          g.stroke()
        })
      }
      out.textContent =
        'Peak ' +
        report.peakG.toFixed(2) +
        ' g    /    Stall ' +
        report.stallSeconds.toFixed(2) +
        ' s    /    Height change ' +
        report.heightChange.toFixed(1) +
        ' m    /    Peak roll ' +
        report.peakRollDegreesPerSecond.toFixed(0) +
        '°/s    /    Tip travel ' +
        (report.peakFlexM * 100).toFixed(1) +
        ' cm    /    Midspan ' +
        (report.peakBowM * 100).toFixed(1) +
        ' cm    /    Twist ' +
        report.peakTwistDegrees.toFixed(2) +
        '°    /    Mach ' +
        report.peakMach.toFixed(2) +
        '    /    Slip ' +
        report.peakSlipDegrees.toFixed(1) +
        '°    /    Entry trim ' +
        (100 * report.trimSetting).toFixed(1) +
        '%'
    } catch (e) {
      out.textContent = e.message
    }
  }
  function syncManual() {
    const active = el('owManual').checked
    el('owManualFields').hidden = !active
    el('owAirbank').disabled = el('owAirload').disabled = active
    el('owAirtrim').disabled = el('owAutoTrim').checked
    plot()
  }
  el('owManual').onchange = el('owAutoTrim').onchange = syncManual
  for (const [key] of [...fields, ...advanced, ...manual]) el('owAir' + key).oninput = plot
  syncManual()
}
