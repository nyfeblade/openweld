import './player.js'
const $ = (s) => document.querySelector(s)
const all = (s) => [...document.querySelectorAll(s)]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

import('./viewfinder.js')
  .then(({ viewfinder }) => viewfinder($('.viewer')))
  .catch(() => {
    $('#camera').hidden = true
  })

const nav = $('#nav')
function menu(open) {
  nav.classList.toggle('open', open)
  $('.menu').setAttribute('aria-expanded', String(open))
}
$('.menu').onclick = () => menu(!nav.classList.contains('open'))
document.addEventListener('click', (event) => {
  if (!event.target.closest('.menu')) menu(false)
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    menu(false)
    $('.menu').focus()
  }
})
document.addEventListener('focusin', (event) => {
  if (!event.target.closest('header')) menu(false)
})
matchMedia('(max-width:840px)').onchange = () => menu(false)

let stopPreview
const gallery = $('#gallery')
function slide(direction) {
  const projects = all('.project:not([hidden])')
  if (projects.length < 2) return
  const width = projects[1].offsetLeft - projects[0].offsetLeft
  const end = gallery.scrollWidth - gallery.clientWidth
  const at = gallery.scrollLeft
  const next = direction > 0 && at >= end - 2 ? 0 : direction < 0 && at <= 2 ? end : at + width * direction
  gallery.scrollTo({ left: next, behavior: reduced.matches ? 'instant' : 'smooth' })
}
$('#next').onclick = () => slide(1)
$('#prev').onclick = () => slide(-1)

function choices(key, select) {
  const buttons = all('[data-' + key + ']')
  for (const button of buttons)
    button.onclick = () => {
      for (const btn of buttons) btn.setAttribute('aria-pressed', String(button === btn))
      select(button.dataset[key])
    }
}
function arrows() {
  const disabled = gallery.scrollWidth <= gallery.clientWidth + 1
  $('.arrows').setAttribute('aria-disabled', String(disabled))
  $('#prev').disabled = $('#next').disabled = disabled
}
new ResizeObserver(arrows).observe(gallery)
choices('filter', (type) => {
  stopPreview?.()
  $('#vanta').hidden = !['all', 'film'].includes(type)
  for (const card of all('.project')) card.hidden = type !== 'all' && !card.dataset.type.split(' ').includes(type)
  gallery.scrollLeft = 0
  arrows()
})
choices('preview', (name) => {
  for (const img of all('[data-screen]')) img.hidden = img.dataset.screen !== name
  $('.screen').setAttribute('aria-label', 'Enlarge ' + name + ' preview')
})
choices('route', (name) => {
  for (const tab of all('.steps')) tab.hidden = tab.id !== name
})
for (const button of all('.command button')) {
  button.onclick = async () => {
    const code = button.previousElementSibling
    try {
      await navigator.clipboard.writeText(code.textContent)
      button.classList.add('copied')
      $('#feedback').textContent = 'Command copied'
      setTimeout(() => {
        button.classList.remove('copied')
        $('#feedback').textContent = ''
      }, 1700)
    } catch {
      window.getSelection().selectAllChildren(code)
      $('#feedback').textContent = 'Command selected. Use your copy shortcut.'
    }
  }
}

const dialog = $('dialog')
const media = $('#media')
function preview(title, caption, ...items) {
  stopPreview?.()
  $('#player-title').textContent = title
  $('#caption').textContent = caption
  $('#project-actions').hidden = true
  media.replaceChildren(...items)
  dialog.showModal()
}
$('.screen').onclick = () => {
  const img = $('.screen img:not([hidden])').cloneNode()
  img.loading = 'eager'
  preview('OpenWeld studio', img.alt, img)
}
for (const link of all('[data-player]')) {
  link.onclick = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const { player, title, caption } = link.dataset
    const track = document.createElement(player)
    track.src = link.href
    track.controls = true
    track.playsInline = true
    track.setAttribute('aria-label', title)
    const content = []
    if (player === 'audio') {
      const cover = link.querySelector('img').cloneNode()
      cover.loading = 'eager'
      content.push(cover)
    }
    track.addEventListener('error', () => {
      const download = document.createElement('a')
      download.href = link.href
      download.download = ''
      download.textContent = 'Download the file to play it on your device.'
      $('#caption').replaceChildren(download)
    })
    preview(title, caption, ...content, track)
    const slug = link.dataset.project
    if (slug) {
      $('#edit-project').href = './' + slug + '/'
      $('#raw-project').href = './' + slug + '/' + slug + '.openweld.json'
      $('#project-actions').hidden = false
    }
    track.play().catch(() => {}) // The native controls remain available if autoplay is blocked.
  }
}
$('dialog button').onclick = () => dialog.close()
dialog.onclick = (event) => {
  if (event.target !== dialog) return
  const box = dialog.getBoundingClientRect()
  if (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  )
    dialog.close()
}
dialog.onclose = () => {
  for (const track of media.querySelectorAll('audio,video')) {
    track.pause()
    track.removeAttribute('src')
  }
  media.replaceChildren()
}
window.addEventListener('pagehide', () => {
  if (dialog.open) dialog.close()
})

function fallback() {
  $('#bot').hidden = true
  $('.poster').hidden = false
  $('.motion').hidden = true
  $('.tools').hidden = false
  const images = {
    render: ['orbit', 'Rendered Orbit-07 robot'],
    wire: ['wire', 'Wireframe of the Orbit-07 mesh'],
    rig: ['rig', 'Orbit-07 with its joints highlighted'],
  }
  choices('mode', (name) => {
    const [file, description] = images[name]
    $('.poster').src = './media/' + file + '.webp'
    $('.poster').alt = description
  })
  $('[data-mode=render]').click()
}

async function orbit() {
  const canvas = $('#bot')
  canvas.addEventListener('webglcontextlost', () => queueMicrotask(fallback))
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
  if (!context) return fallback()
  const { start } = await import('./orbit.js')
  start($('.stage'), context)
}
const stage = $('#robot').content.firstElementChild
let started = false
$('#orbit').onclick = () => {
  preview('Orbit-07', 'Drag to rotate. Double-click to reset the view.', stage)
  if (!started) {
    started = true
    orbit().catch(fallback)
  }
}

// Load one small, silent cut only when the visitor pauses over a film.
// The full film (and its audio) still requires an explicit click.
for (const link of all('[data-preview-src]')) {
  function startPreview() {
    if (reduced.matches || navigator.connection?.saveData || dialog.open || link.hidden) return
    stopPreview?.()
    let cut
    const timer = setTimeout(() => {
      cut = document.createElement('video')
      cut.playsInline = true
      cut.muted = true
      cut.setAttribute('aria-hidden', 'true')
      cut.src = link.dataset.previewSrc
      const art = link.querySelector('.art') || link
      art.append(cut)
      cut.onplaying = () => cut.classList.add('show')
      cut.onended = stop
      cut.play().catch(stop)
    }, 220)
    stopPreview = stop
    function stop() {
      clearTimeout(timer)
      cut?.pause()
      cut?.remove()
      if (stopPreview === stop) stopPreview = null
    }
    link.onblur = link.onpointerleave = link.onpointerdown = link.onkeydown = stop
  }
  link.onpointerenter = (e) => {
    if (e.pointerType === 'mouse') startPreview()
  }
  link.onfocus = () => {
    if (link.matches(':focus-visible')) startPreview()
  }
}
reduced.addEventListener('change', () => stopPreview?.())
document.addEventListener('visibilitychange', () => stopPreview?.())
