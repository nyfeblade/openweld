import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { manifest, newer } from '../../src/updates.js'
import { entries } from './entries.js'

const feed = 'releases/desktop/openweld.json'
const repository = 'https://github.com/nyfeblade/openweld'

// Only the first landing of a signed version on the publishing branch counts.
// A re-pack, a rollback or a site-only commit must not reset its date or range.
function published(git, publisher, current) {
  const log = git(
    'log',
    '--first-parent',
    '--reverse',
    '--diff-filter=AM',
    '-z',
    '--format=%H%x00%cs%x00%s',
    '--',
    feed,
  )
  const fields = log.split('\0')
  const releases = []
  for (let i = 0; i < fields.length - 1; i += 3) {
    const [commit, date, subject] = fields.slice(i, i + 3)
    const envelope = git('show', commit + ':' + feed)
    let version
    try {
      // Verify the signature and version without imposing today's runtime file list on older builds.
      version = manifest(envelope, publisher, []).version
    } catch {
      console.warn('Ignoring unverified historical desktop manifest at ' + commit)
      continue
    }
    const previous = releases.at(-1)
    if (newer(version, current) || (previous && !newer(version, previous.version))) continue
    releases.push({ version, date, commit, subject })
  }
  return releases
}

function summary(subject) {
  const line = subject.trim().replace(/^(?:feat|fix|perf|refactor|release|chore)(?:\([^)]+\))?!?:\s*/i, '')
  if (/^(?:merge |fixup!|squash!)/i.test(line)) return ''
  if (
    /^(?:(?:bump|publish|prepare|release|ship|cut|build)\s+)?(?:openweld\s+)?(?:version\s+)?(?:to\s+)?v?\d+(?:\.\d+){1,2}(?:\s+\(#\d+\))?$/i.test(
      line,
    )
  )
    return ''
  return line
}

function releaseEntry(git, { version, date, commit, subject }, previous) {
  // Use subjects only. Ignore website, docs and CI changes between desktop releases.
  const changes =
    previous && commit
      ? git(
          'log',
          '--no-merges',
          '-z',
          '--format=%s',
          '-n',
          '50',
          previous.commit + '..' + commit,
          '--',
          'src',
          'index.html',
          'build.mjs',
          'examples',
          'Launch OpenWeld.command',
        ).split('\0')
      : []
  const notes = [...new Set([subject, ...changes].map(summary).filter(Boolean))].slice(0, 5)
  const entry = { version, date, commit, title: 'OpenWeld ' + version, notes }
  if (!notes.length)
    notes.push('The desktop download and browser studio now include OpenWeld ' + version + '.')
  if (previous && commit)
    entry.action = [
      'Compare with v' + previous.version,
      repository + '/compare/' + previous.commit + '...' + commit,
    ]
  return entry
}

// The site build already authenticated the current manifest and archive.
// The optional editorial entries override generated notes without changing the feed.
export function releaseHistory(current, publisher, { cwd = process.cwd(), authored = entries } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const releases =
    existsSync(join(cwd, '.git')) && git('rev-parse', '--is-shallow-repository').trim() === 'false'
      ? published(git, publisher, current)
      : []
  const items = [...authored]
  if (releases.at(-1)?.version !== current && !items.some((e) => e.version === current)) {
    // Local preview before committing a pack, or a source archive with no Git metadata.
    const date = statSync(join(cwd, feed)).mtime.toISOString().slice(0, 10)
    releases.push({ version: current, date, subject: '' })
  }
  for (const [i, release] of releases.entries()) {
    const override = items.findIndex((e) => e.version === release.version)
    if (override >= 0) {
      items[override] = { commit: release.commit, ...items[override] }
      continue
    }
    const entry = releaseEntry(git, release, releases[i - 1])
    const after = items.findLastIndex(
      (e) => e.date > entry.date || (e.date === entry.date && e.version && newer(e.version, entry.version)),
    )
    items.splice(after + 1, 0, entry)
  }
  return items
}
