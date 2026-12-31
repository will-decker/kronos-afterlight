// Draw the exploded profile illustration from the same geometry data as the site.
// Run from the repository root with Node and Chrome. No rendering service needed.
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { chromium } from 'playwright'

const model = 'masters/KRONOS - Mechanism.glb'
const profile = readFileSync('public/media/lathe.bin')
const data = JSON.parse(gunzipSync(profile))
const bytes = profile.length + statSync('public/media/bezel.png').size
const master = statSync(model).size
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  const image = await page.evaluate(
    ({ data, bytes, master }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 2400
      canvas.height = 1350
      const ctx = canvas.getContext('2d')
      ctx.scale(1.5, 1.5)
      const bg = ctx.createRadialGradient(745, 470, 0, 740, 455, 875)
      bg.addColorStop(0, '#10283c')
      bg.addColorStop(0.72, '#071321')
      bg.addColorStop(1, '#040b14')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 1600, 900)
      const gold = '#ffba73',
        white = '#f3f1e9',
        blue = '#95deff',
        muted = '#abc1cd'
      function line(points, color, width, opacity, fill) {
        ctx.beginPath()
        for (const [x, y] of points) ctx.lineTo(x, y)
        if (fill) {
          ctx.fillStyle = fill
          ctx.fill()
        }
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.globalAlpha = opacity
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      function type(text, x, y, size, color, space = 0, align = 'left', font = 'Arial') {
        ctx.fillStyle = color
        ctx.letterSpacing = space + 'px'
        ctx.font = size + 'px ' + font
        ctx.textAlign = align
        ctx.fillText(text, x, y)
      }
      const caption = (s, x, y, a = 'left') => type(s, x, y, 16, muted, 2, a, 'Menlo, monospace')
      const tau = 2 * Math.PI
      const N = (n, fn) => Array.from({ length: n }, (_, j) => fn(j))
      const pose = (node, n) => data.tracks.find((t) => t.node === node && t.n === n).samples.slice(-n)
      const zAt = (i) => (i < 4 ? pose(24, 3)[2] : i < 6 ? pose(25, 3)[2] : i >= 9 ? pose(i + 8, 3)[2] : 0)
      const k = 41,
        side = 0.38,
        along = Math.sqrt(1 - side * side)
      const project = (x, y, z) => [k * (side * x - along * z), -k * y]
      const pt = (r, z, t) => project(r * Math.cos(t), r * Math.sin(t), z)
      const ring = (r, z) => N(149, (j) => pt(r, z, (j * tau) / 148))
      ctx.save()
      ctx.translate(813, 467)
      ctx.rotate(-0.282)
      ctx.setLineDash([8, 9])
      line(
        [
          [-770, 0],
          [770, 0],
        ],
        gold,
        1.3,
        0.65,
      )
      ctx.setLineDash([])
      const surfaces = data.surfaces
        .map(({ i, path }) => {
          const points = N(path.length / 4, (j) => [path[4 * j], path[4 * j + 1] + zAt(i)])
          return { i, points, z: points.reduce((a, p) => a + p[1], 0) / points.length }
        })
        .sort((a, b) => a.z - b.z)
      for (const { i, points } of surfaces) {
        const glass = i >= 9,
          brass = i === 1 || i === 7 || i === 5
        const color = glass ? blue : brass ? gold : '#e1e6e9'
        const maxR = Math.max(...points.map((p) => p[0]))
        if (glass) {
          const rim = points.find((p) => p[0] === maxR)
          const g = ctx.createLinearGradient(0, -k * maxR, 0, k * maxR)
          g.addColorStop(0, '#9beaff62')
          g.addColorStop(0.4, '#337a9338')
          g.addColorStop(0.85, '#173e7344')
          g.addColorStop(1, '#a38cfc80')
          line(ring(...rim), color, 1.2, 0.78, g)
        }
        // A few meridians and rings reveal how each silhouette is turned.
        const count = glass ? 22 : 36
        for (let j = 0; j < count; j++) {
          const t = (j * tau) / count
          line(
            points.map(([r, z]) => pt(r, z, t)),
            color,
            0.78,
            glass ? 0.44 : brass ? 0.29 : 0.18,
          )
        }
        points.forEach(([r, z], j) => {
          if (r < 0.01 || (j % (glass ? 4 : 5) !== 0 && maxR !== r)) return
          line(ring(r, z), color, maxR === r ? 1.05 : 0.7, glass ? 0.49 : brass ? 0.39 : 0.23)
        })
        for (const t of [tau / 4, (3 * tau) / 4]) {
          line(
            points.map(([r, z]) => pt(r, z, t)),
            color,
            1.5,
            0.91,
          )
        }
      }
      // Rotate the nine blades about their individual pins. The first
      // 84 vertices trace the front face of the extruded leaf in this GLB.
      const blade = data.parts.find((p) => p.i === 8).data
      for (let id = 8; id < 17; id++) {
        const [dx, dy] = data.nodes[id].t
        const q = pose(id, 4)
        const angle = 2 * Math.atan2(q[2], q[3]),
          c = Math.cos(angle),
          s = Math.sin(angle)
        const outline = N(85, (j) => {
          const p = (j % 84) * 6
          const [x, y, z] = blade.slice(p, p + 3).map((v) => v / 10000)
          return project(dx + x * c - y * s, dy + x * s + y * c, z)
        })
        line(outline, gold, 1.55, 0.82, '#96582323')
      }
      // Mark the ribs on the two outer collars from the repeated templates.
      for (const part of data.parts.filter((p) => p.count > 120)) {
        const vertices = N(part.data.length / 6, (j) =>
          part.data.slice(6 * j, 6 * j + 3).map((x) => x / 10000),
        )
        const r = Math.max(...vertices.map(([x, y]) => Math.hypot(x, y)))
        const zs = vertices.map((p) => p[2] + zAt(part.i))
        for (let i = 0; i < part.count; i++) {
          const t = (tau * i) / part.count
          line(
            [pt(r, Math.min(...zs), t), pt(r, Math.max(...zs), t)],
            gold,
            1,
            Math.cos(t) > 0 ? 0.66 : 0.15,
          )
        }
      }
      for (const { i, points } of surfaces.filter((s) => s.i === 0 || s.i === 4 || s.i === 6)) {
        if (Math.max(...points.map((p) => p[0])) < 2.9) continue
        line(
          points.map(([r, z]) => pt(r, z, 2.1)),
          gold,
          2.4,
          1,
        )
      }
      ctx.restore()
      caption('BLOODSHOT MASTER', 70, 80)
      caption('WEB LENS DATA', 509, 80)
      type((master / 1e6).toFixed(1) + ' MB', 66, 169, 83, white, -3.5)
      line(
        [
          [415, 141],
          [467, 141],
        ],
        muted,
        2.3,
        1,
      )
      line(
        [
          [452, 126],
          [467, 141],
          [452, 156],
        ],
        muted,
        2.3,
        1,
      )
      type(Math.round(bytes / 1000) + ' KB', 506, 169, 83, gold, -3.5)
      type('KRONOS', 1532, 82, 24, white, 5, 'right')
      type('90 mm   /   f/4', 1530, 115, 17, muted, 1, 'right', 'Menlo, monospace')
      for (const [j, [n, name]] of [
        [data.surfaces.length, 'PROFILES'],
        [data.parts.length, 'PART TEMPLATES'],
        [data.tracks.length, 'MOTION TRACKS'],
      ].entries()) {
        const x = 853 + j * 236
        type(String(n), x, 785, 42, white, -1.5)
        caption(name, x, 822)
      }
      return canvas.toDataURL('image/png').split(',')[1]
    },
    { data, bytes, master },
  )
  writeFileSync('proof/lens.png', Buffer.from(image, 'base64'))
} finally {
  await browser.close()
}
