const filters = document.querySelector('.filters')
const updates = [...document.querySelectorAll('article')]
function show(kind) {
  for (const button of filters.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === kind))
  }
  for (const update of updates) update.hidden = kind !== 'all' && kind !== update.dataset.kind
  document.querySelector('[role=status]').textContent = updates.filter((u) => !u.hidden).length + ' updates'
}

filters.hidden = false
filters.addEventListener('click', (event) => {
  const button = event.target.closest('button')
  if (!button) return
  show(button.dataset.filter)
  if (location.hash) history.replaceState(null, '', location.pathname + location.search)
})

// Back/forward navigation can select an entry that the current filter hides.
window.addEventListener('hashchange', () => {
  const target = document.getElementById(location.hash.slice(1))
  if (target?.hidden) {
    show('all')
    target.scrollIntoView()
  }
})
