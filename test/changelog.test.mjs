import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { generateKeyPairSync, sign } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { digest, runtimeFiles } from '../src/updates.js'
import { releaseHistory } from '../site/changelog/releases.js'
import { changelog } from '../site/changelog/render.js'

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'openweld-notes-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const date = '2026-12-16T18:00:00Z'
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const feed = 'releases/desktop/openweld.json'
  const write = (file, data) => {
    const path = join(cwd, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data)
  }
  const git = (...args) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
        GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
        GIT_AUTHOR_NAME: 'Test',
        GIT_COMMITTER_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_EMAIL: 'test@example.invalid',
      },
    }).trim()
  const commit = (subject) => {
    git('add', '.')
    git('commit', '-qm', subject)
    return git('rev-parse', 'HEAD')
  }
  const pack = (version, key = privateKey, paths = runtimeFiles) => {
    const sha256 = digest(version)
    const files = Object.fromEntries(paths.map((name) => [name, sha256]))
    const payload = JSON.stringify({ format: 1, version, bytes: 1, sha256, files })
    write(
      feed,
      JSON.stringify({ payload, signature: sign(null, Buffer.from(payload), key).toString('base64') }),
    )
  }
  const read = (version, authored = []) => releaseHistory(version, publicKey, { cwd, authored })
  return { write, commit, pack, read, git }
}

test('the site derives each published release once and keeps the correct commit range', (t) => {
  const { write, commit, pack, read, git } = fixture(t)
  git('init', '-q')
  pack('2.9.0', undefined, ['runtime.mjs'])
  const start = commit('Release v2.9.0')
  write('src/view.js', 'camera')
  commit('fix(view): Preserve camera angles')
  write('site/index.html', 'gallery')
  commit('Rearrange the gallery')
  pack('2.10.0')
  const second = commit('Release OpenWeld 2.10.0')
  pack('2.10.1', generateKeyPairSync('ed25519').privateKey)
  commit('Untrusted package')
  pack('2.10.0')
  commit('Restore last good release')
  pack('2.11.0')
  write('src/model.js', 'mesh')
  const latest = commit('feat: Add mesh snapping')
  const items = read('2.11.0')
  assert.deepEqual(
    items.map((e) => e.version),
    ['2.11.0', '2.10.0', '2.9.0'],
  )
  assert.deepEqual(
    items.map((e) => e.commit),
    [latest, second, start],
  )
  assert.deepEqual(items[0].notes, ['Add mesh snapping'])
  assert.deepEqual(items[1].notes, ['Preserve camera angles'])
  assert.ok(items[0].action[1].endsWith(second + '...' + latest))
  assert.equal(items[0].date, '2026-12-16')
  assert.deepEqual(items, read('2.11.0'))
  const html = changelog('2.11.0', (s) => s, items)
  assert.match(html, /id="v2\.11\.0"/)
  assert.equal(html.match(/class="latest"/g).length, 1)
})

test('a new signed pack works before commit and authored entries take precedence', (t) => {
  const { pack, read, git, commit } = fixture(t)
  pack('2.11.1')
  assert.equal(read('2.11.1')[0].version, '2.11.1')
  git('init', '-q')
  commit('Release 2.11.1')
  pack('2.11.2')
  assert.equal(read('2.11.2')[0].commit, undefined)
  const latest = commit('Release 2.11.2')
  const story = { slug: 'film', date: '2026-12-16', title: 'A film', notes: ['New footage'] }
  const note = { version: '2.11.2', date: story.date, title: 'Custom title', notes: ['Custom summary'] }
  const edited = [story, note]
  const items = read('2.11.2', edited)
  assert.equal(edited.length, 2)
  assert.deepEqual(
    items.map((e) => e.title),
    ['A film', 'Custom title', 'OpenWeld 2.11.1'],
  )
  assert.equal(items[1].notes[0], 'Custom summary')
  assert.equal(items[1].commit, latest)
  assert.equal(note.commit, undefined)
  assert.doesNotThrow(() => changelog('2.11.2', (s) => s, items))
  assert.throws(() => changelog('2.11.2', (s) => s, [...items, note]), /Invalid changelog ID/)
})
