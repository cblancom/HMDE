// One-off README screenshot capture against the running local stack (v0.3.0).
// Run from frontend/: node scripts/capture-readme.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = 'http://127.0.0.1:5173'
const OUT = new URL('../../assets/screenshots/', import.meta.url).pathname
const VIEWPORT = { width: 1600, height: 1000 }

const ALBUM_ID = 'e4b0638c-e846-5364-8866-0a7dc7636f52' // Master of Puppets
const SCOTT_BURNS_ID = '9061ac2c-7579-5904-be6d-d485f014edec'

// Graph examples produce two images each: the configuration (everything above
// the canvas) and the graph itself, full width and fully fitted.
const graphTargets = [
  {
    name: 'overview-albums',
    url: '/graph?view=albums&layout=community',
    collapsePanels: true,
    statusText: 'Static layout',
  },
  {
    name: 'overview-bands',
    url: '/graph?view=bands&layout=community',
    collapsePanels: true,
    statusText: 'Static layout',
  },
  {
    name: 'producer-graph',
    url: `/producers/${SCOTT_BURNS_ID}/graph?view=albums`,
    collapsePanels: false,
    freeze: true,
  },
]

const singleTargets = [
  { name: 'album-detail.png', url: `/albums/${ALBUM_ID}`, waitFor: 'main h1' },
  { name: 'producers.png', url: '/producers', waitFor: 'main h1' },
]

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()

async function collapseOverviewPanels(page) {
  for (const label of ['Index', 'Details']) {
    const button = page.getByRole('button', { name: label })
    if ((await button.count()) > 0 && (await button.getAttribute('aria-pressed')) === 'true') {
      await button.click()
      await page.waitForTimeout(300)
    }
  }
}

try {
  for (const target of graphTargets) {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 2 })
    try {
      await page.goto(`${BASE}${target.url}`, { waitUntil: 'networkidle', timeout: 60_000 })
      await page.waitForSelector('.producer-graph-canvas', { timeout: 30_000 })
      if (target.collapsePanels) await collapseOverviewPanels(page)
      if (target.freeze) {
        await page.waitForTimeout(6000)
        await page.getByRole('button', { name: 'Freeze layout' }).click()
        await page.waitForTimeout(500)
      } else {
        await page
          .getByText(target.statusText, { exact: false })
          .first()
          .waitFor({ timeout: 30_000 })
      }
      await page.waitForTimeout(1000)

      const canvas = page.locator('.producer-graph-canvas')
      const box = await canvas.boundingBox()
      const configPath = `${OUT}${target.name}-config.png`
      const graphPath = `${OUT}${target.name}.png`

      await page.screenshot({
        path: configPath,
        clip: { x: 0, y: 0, width: VIEWPORT.width, height: Math.round(box.y) },
      })
      await canvas.screenshot({ path: graphPath })
      console.log('captured', target.name, '(config + graph)')
    } finally {
      await page.close()
    }
  }

  for (const target of singleTargets) {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 2 })
    try {
      await page.goto(`${BASE}${target.url}`, { waitUntil: 'networkidle', timeout: 60_000 })
      await page.waitForSelector(target.waitFor, { timeout: 30_000 })
      await page.waitForTimeout(1500)
      await page.screenshot({ path: `${OUT}${target.name}` })
      console.log('captured', target.name)
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
