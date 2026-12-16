import { newer } from '../../src/updates.js'
import { entries } from './entries.js'

const dates = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' })

export function changelog(current, escapeText, items = entries) {
  const ids = new Set()
  let previous
  const rendered = items.map(({ slug, version, date, commit, title, notes, upgrade, action, images }, i) => {
    const id = version ? 'v' + version : slug
    if (!id || !/^[a-z0-9.-]+$/.test(id) || ids.has(id)) throw Error('Invalid changelog ID ' + id)
    ids.add(id)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      (i && items[i - 1].date < date)
    )
      throw Error('Invalid changelog date or order for ' + id)
    if (version) {
      if (previous ? !newer(previous, version) : version !== current)
        throw Error('Expected changelog releases starting with ' + current + ' in descending order')
      previous = version
    }
    if (commit && !/^[a-f0-9]{40}$/.test(commit)) throw Error('Invalid commit for ' + id)
    const source = commit
      ? `<a class="commit" href="https://github.com/nyfeblade/openweld/commit/${commit}" aria-label="View commit ${commit.slice(0, 7)} on GitHub">{{icon:GitCommitHorizontal}}${commit.slice(0, 7)}</a>`
      : ''
    const image = images
      ?.map((file) => `<img src="../media/${escapeText(file)}" alt="" ${i > 1 ? 'loading="lazy"' : ''} />`)
      .join('')
    return `<article id="${id}" data-kind="${version ? 'release' : 'website'}" aria-labelledby="title-${id}">
      <div class="meta">
        <a class="permalink" href="#${id}" aria-label="Permalink to ${version ? id : escapeText(title)}">
          ${version ? id : 'Website'}${version === current ? ' <span class="latest">Latest</span>' : ''}{{icon:Link2}}
        </a>
        <time datetime="${date}">${dates.format(new Date(date))}</time>
        ${source}
      </div>
      <div class="notes">
        <h2 id="title-${id}">${escapeText(title)}</h2>
        ${notes.map((text) => `<p>${escapeText(text)}</p>`).join('')}
        ${upgrade ? `<p class="upgrade">${escapeText(upgrade)}</p>` : ''}
        ${action ? `<a class="text-link" href="${escapeText(action[1])}">${escapeText(action[0])} {{icon:ArrowUpRight}}</a>` : ''}
      </div>
      ${image ? `<div class="illustration">${image}</div>` : ''}
    </article>`
  })
  if (!previous) throw Error('No releases in changelog')
  return rendered.join('\n')
}
