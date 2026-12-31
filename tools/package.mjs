// Package only the public build or the files needed for a clean rebuild.
// Verify every entry by unpacking it in memory before promoting the archive.
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import { strict as assert } from 'node:assert'
const proof = process.argv.includes('--proof')
const directory = proof ? '.studio/packages' : 'output'
mkdirSync(directory, { recursive: true })
const sourceFiles = [
  '.gitignore',
  'README.md',
  'LICENSE',
  'ASSETS.md',
  'package.json',
  'package-lock.json',
  'index.html',
  'offline.mjs',
  'vite.config.ts',
  'tsconfig.json',
  'studio.sh',
  'setup-git.sh',
  'src',
  'tools',
  'public',
  'art',
  'film',
  'masters/KRONOS - Mechanism.glb',
  'proof/landscape',
  'proof/water',
  'proof/Water.md',
  'proof/Lens.md',
  'proof/lens.png',
  'proof/QA.md',
  'proof/film/web.json',
  'proof/film/controls.json',
  'proof/film/wide.json',
  'proof/film/tall.json',
  'proof/film/wide-arc.json',
  'proof/film/tall-arc.json',
  'proof/captures',
]
function files(root, names) {
  const map = {}
  function add(name) {
    const pathname = join(root, name)
    if (statSync(pathname).isDirectory()) {
      for (const entry of readdirSync(pathname, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name),
      )) {
        if (!entry.name.startsWith('.') && !entry.isSymbolicLink()) add(join(name, entry.name))
      }
      return
    }
    assert.ok(!name.startsWith('/') && !name.includes('..'))
    const bytes = readFileSync(pathname)
    const store = /\.(mp4|m4a|webp|woff2|png|bin|jpg)$/i.test(name)
    map[name] = [new Uint8Array(bytes), { level: store ? 0 : 7 }]
  }
  for (const name of names) add(name)
  return map
}
function make(name, map) {
  const file = join(directory, 'KRONOS-Afterlight-' + name + '.zip')
  const bytes = zipSync(map)
  const content = unzipSync(bytes)
  assert.equal(Object.keys(map).length, Object.keys(content).length)
  for (const [path, [data]] of Object.entries(map)) assert.deepEqual(content[path], data, path)
  writeFileSync(file + '.tmp', bytes)
  renameSync(file + '.tmp', file)
  console.log(file, Object.keys(map).length, 'verified files,', (bytes.length / 1e6).toFixed(2), 'MB')
}
const dist = files('dist', ['index.html', 'assets', 'media', 'mark.svg', 'credits.txt', 'afterlight.jpg'])
for (const gate of ['wide', 'tall']) {
  const t = JSON.parse(Buffer.from(dist['media/' + gate + '.json'][0]))
  if (!proof) assert.equal(t.reels.length, 4)
  for (const { first, length } of t.reels)
    assert.equal(dist['media/' + gate + '-r' + first + '.mp4'][0].length, length)
}
for (const match of Buffer.from(dist['index.html'][0])
  .toString()
  .matchAll(/(?:src|srcset|href)="([^"]+)"/g)) {
  const source = match[1]
  if (source.startsWith('#')) continue
  assert.ok(source.startsWith('./') && source.slice(2) in dist, 'External or missing ' + source)
}
make('site', dist)
make('source', files('.', sourceFiles))
