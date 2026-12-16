// Génère resources/icon.png (1024 px, fond transparent) à partir du logo F, rendu par le Chrome installé.
// Usage : node scripts/make-icon.mjs — electron-builder en tire ensuite .icns (macOS) et .ico (Windows).
import { fileURLToPath } from 'node:url'
import { chromium } from 'patchright'

const F = 'M25 84V16h53v14H40v15h28v14H40v25z' // même tracé que LOGO_PATH (src/renderer/src/ui.tsx)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" style="display:block">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#341009"/><stop offset="1" stop-color="#140605"/>
    </linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="a"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="36" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="a"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="184" fill="url(#bg)"/>
  <rect x="102" y="102" width="820" height="820" rx="182" fill="none" stroke="#FF3B1F" stroke-opacity=".25" stroke-width="4"/>
  <g filter="url(#glow)">
    <path d="${F}" transform="translate(512 512) scale(6) translate(-51.5 -50)" fill="none" stroke="#FF3B1F" stroke-width="3.5" stroke-linejoin="round"/>
  </g>
</svg>`

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
await page.setContent(`<body style="margin:0">${svg}</body>`)
await page.screenshot({ path: fileURLToPath(new URL('../resources/icon.png', import.meta.url)), omitBackground: true })
await browser.close()
