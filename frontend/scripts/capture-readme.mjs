// One-off README screenshot capture against the running local stack (v0.3.0).
// Run from frontend/: node scripts/capture-readme.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = 'http://127.0.0.1:5173'
const OUT = new URL('../../assets/screenshots/', import.meta.url).pathname

const ALBUM_ID = 'e4b0638c-e846-5364-8866-0a7dc7636f52' // Master of Puppets
const SCOTT_BURNS_ID = '9061ac2c-7579-5904-be6d-d485f014edec'

const targets = [
  {
    name: 'overview-albums.png',
    url: '/graph?view=albums&layout=community',
    waitFor: '.producer-graph-canvas',
  },
  {
    name: 'overview-bands.png',
    url: '/graph?view=bands&layout=community',
    waitFor: '.producer-graph-canvas',
  },
  {
    name: 'producer-graph.png',
    url: `/producers/${SCOTT_BURNS_ID}/graph?view=albums`,
    waitFor: '.producer-graph-canvas',
  },
  {
    name: 'album-detail.png',
    url: `/albums/${ALBUM_ID}`,
    waitFor: 'main h1',
  },
  {
    name: 'producers.png',
    url: '/producers',
    waitFor: 'main h1',
  },
]

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
try {
  for (const target of targets) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    try {
      await page.goto(`${BASE}${target.url}`, { waitUntil: 'networkidle', timeout: 60_000 })
      await page.waitForSelector(target.waitFor, { timeout: 30_000 })
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `${OUT}${target.name}` })
      console.log('captured', target.name)
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
