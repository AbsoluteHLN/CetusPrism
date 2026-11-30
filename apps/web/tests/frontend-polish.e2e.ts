/** Frontend polish contract for the web client: the v4 anatomy stays free of
 * the older engine's decorations, the sidebar's trailing actions stay
 * reachable from the keyboard, and the field keeps the engine's height.
 * Every assertion reads real browser geometry. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import { launchWebScaffold, seedSession } from './scaffold.ts'

const SEED = fileURLToPath(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url))

it('keeps the v4 surfaces clean and the sidebar actions reachable', async () => {
  const scaffold = await launchWebScaffold({})
  onTestFinished(() => scaffold.close())
  await seedSession(scaffold, await readFile(SEED, 'utf8'), 'polish-session')
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', reducedMotion: 'reduce' })
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await page.locator('[data-sidebar-new-session]').waitFor()

  // The sidebar row's trailing actions must stay in the focus order: the
  // resting state is transparent, not removed from the render tree.
  const actions = page.locator('[class*="rowActions"]').first()
  await actions.waitFor()
  const resting = await actions.evaluate(node => {
    const style = getComputedStyle(node)
    return { display: style.display, opacity: style.opacity, pointerEvents: style.pointerEvents }
  })
  expect(resting.display).not.toBe('none')
  expect(Number(resting.opacity)).toBeLessThan(1)
  expect(resting.pointerEvents).toBe('none')

  // A keyboard user reaches the action, and the row then reveals it.
  const button = actions.locator('button').first()
  await button.focus()
  await expect.poll(() => actions.evaluate(node => Number(getComputedStyle(node).opacity))).toBe(1)
  await expect.poll(() => actions.evaluate(node => getComputedStyle(node).pointerEvents)).toBe('auto')

  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '设置', exact: true })
  await settings.waitFor()

  // The appearance gallery is the densest surface in the product: every
  // control there carries the engine's control attributes.
  await settings.getByRole('button', { name: '外观与皮肤', exact: true }).click()
  const gallery = settings.locator('[data-hln-appearance]')
  await gallery.waitFor()
  await page.waitForTimeout(300)

  // The older engine paints its corner ticks and its neon underline on the
  // very same attributes. The v4 anatomy has neither, so no surface or
  // control may carry a pseudo-element any more.
  const decorations = await page.evaluate(() => {
    const leaking: string[] = []
    for (const element of document.querySelectorAll('[data-hln-ui-surface], [data-hln-ui-control]')) {
      for (const part of ['::before', '::after'] as const) {
        const content = getComputedStyle(element, part).content
        if (content !== 'none') leaking.push(`${element.getAttribute('data-hln-ui-surface') === null ? 'control' : 'surface'} ${part} ${content}`)
      }
    }
    return leaking
  })
  expect(decorations).toEqual([])

  // The field keeps the engine's height: the frame is a field, and its box
  // answers with the field token rather than a second, competing measure.
  await settings.getByRole('button', { name: '执行底座', exact: true }).click()
  const field = settings.locator('[data-hln-ui-field]').first()
  await field.waitFor()
  const measured = await field.evaluate(node => ({
    height: getComputedStyle(node).height,
    token: getComputedStyle(document.documentElement).getPropertyValue('--hln-ui-field-height').trim(),
  }))
  expect(measured.token).not.toBe('')
  expect(measured.height).toBe(measured.token)
})
