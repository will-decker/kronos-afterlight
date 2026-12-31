// Keep the film and the browser on the same geometry, optics and water.
// This small adapter recognises the explicitly shared subset in sea.metal.
// Naga checks the desktop GLSL and emits WGSL at build time. No compiler
// or third-party shader runtime is sent to the browser.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { translate } from 'naga-wasm'
import assert from 'node:assert/strict'
const read = (file) => readFileSync(file, 'utf8')
const src = 'src/shore/'
const ocean = read('film/sea.metal'),
  optical = read('film/radiance.metal')
function part(s, first, last) {
  const i = s.indexOf(first),
    j = s.indexOf(last, i + first.length)
  assert.ok(i >= 0 && j > i, 'Missing shader section ' + first)
  return s.slice(i, j)
}
const bands = part(ocean, 'constant WaveBand wind', '// Deep-water').match(/\{[\d.,f-]+\}/g)
assert.equal(bands.length, 22)
const constants =
  'const WaveBand wind[22]=WaveBand[22](\n' +
  bands.map((b) => '    WaveBand(' + b.slice(1, -1) + ')').join(',\n') +
  '\n);\n'
const hash = String.raw`
// Bloodshot's scalar cell noise, from shader_registry.blood (MIT).
float krhash(uint x){
  x=(x ^ 61u) ^ (x >> 16u);
  x*=9u;
  x^=x >> 4u;
  x*=668265261u;
  x^=x >> 15u;
  return float(x >> 8u)*(1.0/16777216.0);
}
float saturate(float x){return clamp(x,0.,1.);}
`
const util =
  part(optical, 'inline float sq', 'inline float krhash') +
  hash +
  part(optical, 'inline float hashcell', 'inline float haze') +
  part(optical.slice(optical.indexOf('inline float haze')), 'inline float haze', '\n}') +
  '\n}\n'
const sky =
  part(ocean, 'struct Shore', 'inline Shore shore_cam') +
  part(ocean, 'inline float3 viewray', 'constexpr sampler') +
  part(ocean, 'inline float3 negative_from_print', 'constant WaveBand wind')
const water = part(ocean, '// Deep-water', 'kernel void seascape')
const body = (util + sky + constants + read(src + 'surface.glsl') + water)
  .replace(/\binline\s+/g, '')
  .replace(/,\s*texture2d<float> walls/g, '')
  .replace(/,\s*walls\b/g, '')
  .replace('walls.sample(valley_sampler,uv,level(lod))', 'lookup(uv,lod)')
  .replace('copysign(x,az)', 'sign(az)*x')
  .replaceAll('as_type<uint>', 'uint')
  .replaceAll('int2', 'ivec2')
  .replaceAll('float2', 'vec2')
  .replaceAll('float3', 'vec3')
  .replaceAll('atan2', 'atan')
  .replace(/\bnoise2\b/g, 'valleyNoise')
  .replace(/(\d)\.([ef])/g, '$1.0$2')
  .replace(/(\d)f\b/g, '$1')
  .replace('vec3 v=0.0;', 'vec3 v=vec3(0.);')
  .replace(
    'return v;\n}\n\nvec3 lake',
    'return v+disturbance(x,u.tapA,footprint)+disturbance(x,u.tapB,footprint)+disturbance(x,u.tapC,footprint);\n}\n\nvec3 lake',
  )
  .replace(
    'return aperture(w,o,d,c,distance);',
    `
    float glints=catchlight(hit.xz,u.tapA,footprint,micro)+catchlight(hit.xz,u.tapB,footprint,micro)+catchlight(hit.xz,u.tapC,footprint,micro);
    c+=vec3(.516,.212,.047)*glints*(.45+line);
    return aperture(w,o,d,c,distance);`,
  )
  .replace(
    'float cosine=saturate(dot(-d,n));',
    `
    if(u.inspection.x>.5){
        vec3 study=u.inspection.x<1.5 ? facetColor(n) : sky;
        return aperture(w,o,d,study,distance);
    }
    float cosine=saturate(dot(-d,n));`,
  )
  .replace('const float eps=', 'float eps=')
  .replace('int j=0;j<5;j++', 'int j=0;j<4;j++')
assert.ok(body.includes('disturbance(x,u.tapC'))
assert.ok(body.includes('lookup(uv,lod)'))
assert.ok(body.includes('facetColor(n)') && body.includes('catchlight(hit.xz'))
const params =
  'vec4 eye; vec4 view; vec4 frame; vec4 bufferSize; vec4 tapA; vec4 tapB; vec4 tapC; vec4 inspection;'
const core = body + read(src + 'exposure.glsl') + read(src + 'develop.glsl')
const gl =
  '#version 300 es\nprecision highp float;\nprecision highp int;\nlayout(std140) uniform Params { ' +
  params +
  ' } u;\nuniform highp sampler2D plates;\nin vec2 st;\nout vec4 outColor;\nvec4 lookup(vec2 uv,float lod){return textureLod(plates,uv,lod);}\n' +
  core
// Naga lowers a dynamically indexed constant array to a private local copy.
// Store the 22 bands in one read-only block instead. The driver can cache
// all 704 bytes once, rather than making each surface solve repeat the copy.
const breeze = core
  .replace(
    /const WaveBand wind\[22\]=[\s\S]*?\n\);/,
    'layout(set=0,binding=3,std140) uniform Wind { vec4 bands[44]; } breeze;',
  )
  .replace(
    'WaveBand band=wind[j];',
    'vec4 a=breeze.bands[2*j]; vec4 b=breeze.bands[2*j+1]; WaveBand band=WaveBand(a.x,a.y,a.z,a.w,b.x,b.y);',
  )
assert.ok(breeze.includes('uniform Wind') && breeze.includes('breeze.bands'))
const bank = bands.flatMap((b) => [...b.slice(1, -1).split(',').map(parseFloat), 0, 0])
assert.equal(bank.length, 176)
assert.ok(bank.every(Number.isFinite))
const native =
  '#version 450\nlayout(set=0,binding=0,std140) uniform Params { ' +
  params +
  ' } u;\nlayout(set=0,binding=1) uniform texture2D walls;\nlayout(set=0,binding=2) uniform sampler brush;\nlayout(location=0) in vec2 st;\nlayout(location=0) out vec4 outColor;\nvec4 lookup(vec2 uv,float lod){return textureLod(sampler2D(walls,brush),uv,lod);}\n' +
  breeze
let gpu
try {
  gpu = translate({ from: 'glsl', to: 'wgsl', parseOptions: { stage: 'fragment' }, source: native })
} catch (error) {
  mkdirSync('.studio/qa', { recursive: true })
  writeFileSync('.studio/qa/lake.frag', native)
  console.error(error.message.slice(0, 1000))
  process.exit(1)
}
// Keep the slower reference shader out of the site and the offline editions.
// Build it from exactly the same wave constants for the optional A/B test.
if (process.argv.includes('--control')) {
  const literal = translate({
    from: 'glsl',
    to: 'wgsl',
    parseOptions: { stage: 'fragment' },
    source: native.slice(0, -breeze.length) + core,
  })
  mkdirSync('.studio/qa/bands', { recursive: true })
  writeFileSync('.studio/qa/bands/literal.wgsl', literal)
}
mkdirSync(src + 'programs', { recursive: true })
for (const [name, code] of [
  ['glsl', gl],
  ['wgsl', gpu],
]) {
  assert.ok(!code.includes(String.fromCharCode(96)))
  const str =
    '// Generated by tools/shore.mjs from film/sea.metal and src/shore/*.glsl\nexport default \x60' +
    code.trimEnd() +
    '\n\x60\n'
  const data = str + (name === 'wgsl' ? `export const bank = new Float32Array([${bank.join(',')}])\n` : '')
  const file = src + 'programs/' + name + '.ts'
  if (process.argv.includes('--check')) assert.equal(data === read(file), true, name + ' is out of date')
  else writeFileSync(file, data)
  console.log(name, code.split('\n').length, 'lines', code.length, 'bytes')
}
