import { expect, test } from '@playwright/test'
import demo from '../public/songs/after-hours.json' with { type: 'json' }
const nav = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('navigation').getByRole('button', { name, exact: true })

test('studio transport, loop, mixer, keyboard and views', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') process.stderr.write(message.text() + '\n')
  })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'After Hours' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'F2', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'F♯2', exact: true }),
  ).toHaveClass(/black/)
  await page.getByRole('button', { name: 'Mute Sub Bass' }).click()
  await expect(
    page.getByRole('button', { name: 'Mute Sub Bass' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Next section' }).click()
  await expect(page.locator('.time-readout b')).toHaveText('05 : 01')
  await page.getByRole('slider', { name: 'Practice tempo' }).fill('150')
  await page.getByRole('button', { name: 'Loop bar 5', exact: true }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Pause', exact: true }),
  ).toBeVisible()
  await expect(page.locator('.time-readout b')).not.toHaveText('05 : 01', {
    timeout: 3000,
  })
  await expect(page.locator('.time-readout b')).toHaveText('05 : 01', {
    timeout: 3000,
  })
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('button', { name: 'Chords', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Chord progression' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Next chord' }).click()
  await expect(page.locator('.chord-card.selected')).toContainText('Fmaj7')
  await page.getByRole('button', { name: 'Piano Roll', exact: true }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.locator('.roll-svg rect').count()).resolves.toBeGreaterThan(
    1,
  )
  await page.getByRole('button', { name: 'Mark section practiced' }).click()
  await expect(page.getByText('1/4 sections practiced')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('validate, preview, persist and restore a library backup', async ({
  page,
}) => {
  await page.goto('./')
  await nav(page, 'Song Library').click()
  await page.getByRole('button', { name: 'Import songs', exact: true }).click()
  const input = page.getByRole('textbox', { name: 'Or paste JSON' })
  await input.fill('{oops')
  await page.getByRole('button', { name: 'Preview import' }).click()
  await expect(page.getByRole('alert')).toContainText('not valid JSON')
  await input.fill(
    JSON.stringify({ ...demo, id: 'test-song', title: 'Practice import' }),
  )
  await page.getByRole('button', { name: 'Preview import' }).click()
  await expect(
    page.getByRole('heading', { name: 'Import preview · 1 song' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Import 1 song', exact: true }).click()
  await page.getByRole('button', { name: 'Favorite Practice import' }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export library' }).click()
  const backup = await downloadPromise
  const backupPath = await backup.path()
  expect(backupPath).toBeTruthy()
  await page.reload()
  await nav(page, 'Song Library').click()
  await expect(
    page.getByRole('button', { name: 'Favorite Practice import' }),
  ).toHaveAttribute('aria-pressed', 'true')
  const context = await page.context().browser()!.newContext()
  const fresh = await context.newPage()
  await fresh.goto(page.url())
  await nav(fresh, 'Song Library').click()
  await fresh.getByRole('button', { name: 'Import songs', exact: true }).click()
  await fresh.locator('input[type=file]').setInputFiles(backupPath!)
  await expect(
    fresh.getByRole('heading', { name: 'Import preview · 11 songs' }),
  ).toBeVisible()
  await fresh.getByLabel('Matching songs').selectOption('replace')
  await fresh
    .getByRole('button', { name: 'Import 11 songs', exact: true })
    .click()
  await expect(
    fresh.getByRole('button', { name: 'Favorite Practice import' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await context.close()
})

test('mobile sequencer and offline PWA', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'After Hours' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'After Hours' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  )
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await nav(page, 'Drum Machine').click()
  await expect(
    page.getByRole('button', { name: 'Kick step 1', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Kick step 1', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Kick step 1', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Play pattern' }).click()
  await expect(page.locator('.playing-step').first()).toBeVisible()
  await page.getByRole('button', { name: 'Stop pattern' }).click()
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await nav(page, 'Chord Explorer').click()
  await page.getByLabel('Quality').selectOption('Minor seventh')
  await expect(
    page.getByRole('heading', { name: 'C minor seventh' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Hear chord' }).click()
})

test('create a playable song using the graphical editor', async ({ page }) => {
  await page.goto('./')
  await nav(page, 'Song Library').click()
  await page.getByRole('button', { name: 'Create song', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Title', { exact: true }).fill('My first arrangement')
  await dialog.getByRole('button', { name: 'Sections', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByLabel('Section name').fill('Intro')
  await dialog.getByRole('button', { name: 'Tracks', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByLabel('Name', { exact: true }).fill('First melody')
  await dialog.getByRole('button', { name: 'Patterns', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add', exact: true }).last().click()
  await dialog
    .getByRole('combobox', { name: 'Pitch', exact: true })
    .selectOption('64')
  await dialog.getByRole('button', { name: 'Clips', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByRole('button', { name: 'Save song' }).click()
  await expect(
    page.getByRole('heading', { name: 'My first arrangement' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Piano Roll', exact: true }).click()
  await expect(page.locator('.roll-svg text')).toHaveText('E4')
})

test('hide drafts by default and filter saved organization labels', async ({
  page,
}) => {
  await page.goto('./')
  await nav(page, 'Song Library').click()
  const library = page.locator('.library-grid')
  const draft = library.getByRole('button', { name: 'The Look', exact: true })
  await expect(draft).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Show drafts' }).check()
  await expect(draft).toBeVisible()
  await page.getByRole('checkbox', { name: 'Show drafts' }).uncheck()
  await expect(draft).toHaveCount(0)

  await library.getByRole('button', { name: 'Edit After Hours' }).click()
  const dialog = page.getByRole('dialog')
  await dialog
    .getByRole('textbox', { name: 'Genre', exact: true })
    .fill('Synth pop')
  await dialog
    .getByRole('textbox', { name: 'Folder', exact: true })
    .fill('Practice set')
  await dialog.getByRole('button', { name: 'Save song' }).click()
  await expect(library.getByText('Folder · Practice set')).toBeVisible()

  await page.reload()
  await nav(page, 'Song Library').click()
  await page
    .getByRole('combobox', { name: 'Artist', exact: true })
    .selectOption('FM-1 Originals')
  await page
    .getByRole('combobox', { name: 'Genre', exact: true })
    .selectOption('Synth pop')
  await page
    .getByRole('combobox', { name: 'Folder', exact: true })
    .selectOption('Practice set')
  await expect(library.locator('article')).toHaveCount(1)
  await expect(
    library.getByRole('button', { name: 'After Hours', exact: true }),
  ).toBeVisible()
})

test('show only sounding notes with separate track colors and identify the live bar', async ({
  page,
}) => {
  await page.goto('./')
  await nav(page, 'Song Library').click()
  await page.getByRole('button', { name: 'Import songs', exact: true }).click()
  const tracks = [
    { id: 'green', name: 'Green synth', role: 'Bass', color: '#70c6a0' },
    { id: 'purple', name: 'Purple synth', role: 'Lead', color: '#ac90ed' },
  ]
  await page.getByRole('textbox', { name: 'Or paste JSON' }).fill(
    JSON.stringify({
      ...demo,
      id: 'live-colors',
      title: 'Live colors',
      bpm: 30,
      timeSignature: [1, 4],
      sections: [{ id: 'live', name: 'Live bar', bars: 2 }],
      tracks,
      patterns: tracks.map(({ id }, i) => ({
        id,
        name: id,
        length: 960,
        hits: [],
        chords: [],
        notes: [
          { pitch: 60, start: 0, duration: 480, velocity: 0.8 },
          { pitch: 62 + i * 2, start: 480, duration: 480, velocity: 0.8 },
        ],
      })),
      clips: tracks.map(({ id }) => ({
        trackId: id,
        patternId: id,
        sectionId: 'live',
        start: 0,
      })),
    }),
  )
  await page.getByRole('button', { name: 'Preview import' }).click()
  await page.getByRole('button', { name: 'Import 1 song', exact: true }).click()
  await page.getByRole('button', { name: 'Live colors', exact: true }).click()
  const key = page.getByRole('button', { name: 'C4', exact: true })
  const future = page.getByRole('button', { name: 'D4', exact: true })
  await expect(future).not.toHaveClass(/upcoming/)
  await page.getByRole('button', { name: 'Loop bar 1', exact: true }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(key).toHaveAttribute('title', 'C4 · Green synth, Purple synth')
  await expect(key).toHaveCSS('background-image', /linear-gradient/)
  await expect(future).not.toHaveClass(/sounding|upcoming/)
  await page.getByRole('button', { name: 'Mute Purple synth' }).click()
  await expect(key).toHaveAttribute('title', 'C4 · Green synth')
  await expect(key).toHaveCSS('background-color', 'rgb(112, 198, 160)')
  await page.getByRole('button', { name: 'Loop bar 2', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Loop bar 2', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(future).toHaveAttribute('title', 'D4 · Green synth')
  await expect(key).not.toHaveClass(/sounding/)
})
