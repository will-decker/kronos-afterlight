import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync, renameSync } from 'node:fs'
import { build } from 'esbuild'
import { strict as assert } from 'node:assert'

const mime = {
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  mp4: 'video/mp4',
  m4a: 'audio/mp4',
  json: 'application/json',
  png: 'image/png',
  bin: 'application/octet-stream',
  wasm: 'application/wasm',
}
function asset(path) {
  const type = mime[path.split('.').pop()]
  assert.ok(type, 'Unexpected asset ' + path)
  return 'data:' + type + ';base64,' + readFileSync(path).toString('base64')
}
async function bundle(entry) {
  const js = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'es2022',
  })
  return js.outputFiles[0].text.replaceAll('</script', '<\\/script')
}
const entry = await bundle('src/entry.ts')
const style = readdirSync('dist/assets').find((n) => n.endsWith('.css'))
const css = readFileSync('dist/assets/' + style, 'utf8').replace(
  /url\(([^)]+)\)/g,
  (_, url) => 'url(' + asset('dist/assets/' + url) + ')',
)
const files = {}
const proof = process.argv.includes('--proof')
for (const gate of ['wide', 'tall']) {
  const film = JSON.parse(readFileSync('dist/media/' + gate + '.json', 'utf8'))
  if (!proof) assert.equal(film.reels.length, 4, 'All four reels are needed to publish an offline copy.')
  for (const r of film.reels)
    assert.equal(statSync('dist/media/' + gate + '-r' + r.first + '.mp4').size, r.length)
  for (const key of [0, 1, 2, 3, 4, 5, 'strip', 'fan'])
    assert.ok(statSync('dist/media/' + gate + '-' + key + '.webp').size > 0)
}
for (const f of readdirSync('dist/media').sort()) {
  if (f.startsWith('.')) continue
  files[f] = asset('dist/media/' + f)
}
// The small first photograph belongs to the parser, independent of the
// heavier MP4 data. Reuse the same URLs for the player, even from file://.
const tall = files['tall-0.webp'],
  wide = files['wide-0.webp']
delete files['tall-0.webp']
delete files['wide-0.webp']
const script =
  'window.__krMedia=' +
  JSON.stringify(files) +
  ';\n' +
  'window.__krMedia["wide-0.webp"]=document.querySelector("#poster img").src;\n' +
  'window.__krMedia["tall-0.webp"]=document.querySelector("#poster source").srcset;\n' +
  entry
const html = readFileSync('index.html', 'utf8')
  .replace(/<meta (?:property="og:|name="twitter:)[^>]*>/g, '')
  .replace(/<link\s+rel="preload"[^>]*>/g, '')
  .replaceAll('./mark.svg', asset('public/mark.svg'))
  .replace('./media/tall-0.webp', tall)
  .replace('./media/wide-0.webp', wide)
  .replace(/<link\s+rel="stylesheet"\s+href="\/src\/style\.css"[^>]*>/, () => '<style>' + css + '</style>')
  .replace('<script type="module" src="/src/entry.ts"></script>', () => '<script>' + script + '</script>')
assert.ok(html.includes('window.__krMedia='))
const dir = proof ? '.studio/proof' : 'output'
mkdirSync(dir, { recursive: true })
function saveTitle(name, html) {
  const path = dir + '/KRONOS - ' + name + '.html'
  writeFileSync(path + '.tmp', html + '\n<!--\n' + readFileSync('public/credits.txt', 'utf8') + '\n-->\n')
  renameSync(path + '.tmp', path)
  console.log(path, (statSync(path).size / 1e6).toFixed(2), 'MB')
}
saveTitle('Afterlight', html)

// A portable lesson with only the camera, one valley texture and both stills.
// It can be opened on its own, without a server, movie files or the 3D viewer.
const needs = ['wide-2.webp', 'tall-2.webp', 'valley.webp', 'shore.wasm']
for (const key of needs) assert.ok(files[key], key)
const lake = Object.fromEntries(needs.map((k) => [k, files[k]]))
const lesson = `<!doctype html>
<html lang="en" class="water-study" data-standalone>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#030710">
<title>KRONOS 6×7 · Water study by Will Decker</title>
<link rel="icon" href="${asset('public/mark.svg')}">
<style>${css}</style>
</head>
<body><noscript>Enable JavaScript to explore the lake.</noscript>
<script>window.__krMedia=${JSON.stringify(lake)};
${await bundle('src/shore/study.ts')}</script></body></html>`
assert.ok(!lesson.includes('data:video/') && !lesson.includes('data:audio/'))
saveTitle('Water study', lesson)
