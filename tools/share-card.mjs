// Capture the real opening photograph with its type and credit. Run after npm run build.
import { preview } from 'vite'
import { chromium } from 'playwright'
import { renameSync } from 'node:fs'
const server = await preview({ preview: { host: '127.0.0.1', port: 5279, strictPort: true }, logLevel: 'error' })
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })
  // The actual poster is stable even on machines with no GPU.
  await page.route('**/assets/*.js', route => route.abort())
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(async () => {
    const credit = document.createElement('p')
    credit.className = 'credit'
    credit.textContent = 'A camera study by Will Decker'
    document.querySelector('#lens').append(credit)
    await document.querySelector('#poster img').decode()
    await document.fonts.ready
  })
  await page.addStyleTag({ content: `
    :root { --pad:64px }
    #stage header {top:51px}
    header .brand {font-size:23px}
    #orbit-home,footer,.tools,.choices {display:none!important}
    #lens {top:55%;width:42%}
    #lens h1 {font-size:37px;line-height:1.14}
    #lens .credit {font:500 18px/1.4 Manrope,sans-serif;letter-spacing:.025em;margin:21px 0 0;color:#e7dccc}
    #journey #stage #poster img {
      width:auto; transform:translate(4.8%,-1.9%) scale(.958);
      mask-image:linear-gradient(90deg,transparent,#000 18% 94%,transparent),linear-gradient(transparent,#000 3% 96%,transparent);
      mask-composite:intersect;
    }
  ` })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'public/afterlight.tmp.jpg', quality: 93 })
  renameSync('public/afterlight.tmp.jpg', 'public/afterlight.jpg')
} finally {
  await browser?.close()
  await server.close()
}
