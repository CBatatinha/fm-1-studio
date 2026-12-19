import { test, expect } from '@playwright/test'
import { encode, eot, fixture, off, on } from './midi-fixture'

test('convert a MIDI offline, review changes, export valid JSON and save', async ({
  page,
  context,
}) => {
  await page.goto('./')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true)
  await context.setOffline(true)
  await page.reload()
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Song Library' })
    .click()
  await page.getByRole('button', { name: 'Import MIDI', exact: true }).click()
  await page.getByLabel('MIDI file', { exact: true }).setInputFiles({
    name: 'practice.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(fixture()),
  })
  await expect(
    page.getByText('Source file loaded.', { exact: false }),
  ).toBeVisible()
  const workspace = page.getByRole('navigation', { name: 'MIDI workspace' })
  await expect(
    workspace.getByRole('button', { name: 'Analyze', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Synth Bass', exact: true }),
  ).toBeVisible()
  await expect(page.getByText('Refrain', { exact: false })).toBeVisible()
  await workspace.getByRole('button', { name: 'Channels', exact: true }).click()
  await page
    .getByRole('combobox', { name: 'Destination for Synth Bass' })
    .selectOption('4')
  await expect(
    page.getByRole('combobox', { name: 'Destination for Synth Bass' }),
  ).toHaveValue('4')
  await page
    .getByRole('combobox', { name: 'Destination for Synth Bass' })
    .selectOption('0')
  await workspace.getByRole('button', { name: 'Patterns', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(
    'Confirm the fixed time signature',
  )
  await page
    .getByRole('checkbox', {
      name: 'Use this fixed meter throughout the arrangement',
    })
    .check()
  await page
    .getByRole('combobox', { name: 'Timing strategy', exact: true })
    .selectOption('beats')
  await expect(page.locator('.roll-svg rect').first()).toBeVisible()
  await page.getByRole('button', { name: 'Play pattern', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Stop pattern', exact: true }),
  ).toBeVisible()
  await workspace.getByRole('button', { name: 'Practice', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'F2', exact: true }),
  ).toBeVisible()
  await workspace
    .getByRole('button', { name: 'Arrangement', exact: true })
    .click()
  await expect(page.locator('.midi-clip').first()).toBeVisible()
  await workspace.getByRole('button', { name: 'Export', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Artist', exact: true })
    .fill('Fixture artist')
  await page.getByRole('button', { name: 'Preview JSON', exact: true }).click()
  const json = JSON.parse((await page.locator('.midi-json').textContent())!)
  expect(json.id).toBe('fixture-artist-synthetic-practice')
  expect(json.verification).toBe('partial')
  expect(
    json.patterns
      .flatMap((p: { hits: { start: number }[] }) => p.hits)
      .map((h: { start: number }) => h.start),
  ).toEqual([0, 33])
  await page
    .getByRole('button', { name: 'Add to library', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Synthetic practice', exact: true }),
  ).toBeVisible()
  await page.reload()
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Song Library' })
    .click()
  await expect(
    page.getByRole('button', { name: 'Synthetic practice', exact: true }),
  ).toBeVisible()
})

test('offer alternatives and preserve the existing library ID on replacement', async ({
  page,
}) => {
  await page.goto('./')
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  await nav
    .getByRole('button', { name: 'MIDI Import Studio', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'MIDI Import Studio', exact: true })
    .waitFor()
  const input = page.getByLabel('MIDI file', { exact: true })
  await input.setInputFiles({
    name: 'invalid.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from([0, 1]),
  })
  await expect(page.getByRole('alert')).toContainText('Standard MIDI')
  await input.setInputFiles({
    name: 'practice.midi',
    mimeType: 'audio/midi',
    buffer: Buffer.from(fixture()),
  })
  await page.getByRole('button', { name: 'Patterns', exact: true }).click()
  await page
    .getByRole('checkbox', {
      name: 'Use this fixed meter throughout the arrangement',
    })
    .check()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Song title', exact: true })
    .fill('The Look')
  await page
    .getByRole('textbox', { name: 'Artist', exact: true })
    .fill('Metronomy')
  const existing = page.getByRole('combobox', {
    name: 'Existing song',
    exact: true,
  })
  await expect(
    page.getByRole('button', { name: 'Add to library', exact: true }),
  ).toBeDisabled()
  await existing.selectOption({ label: 'Save as alternative arrangement' })
  await expect(
    page.getByText('Song ID · metronomy-the-look-alt-2'),
  ).toBeVisible()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download JSON', exact: true }).click()
  expect((await downloaded).suggestedFilename()).toBe(
    'metronomy-the-look-alt-2.json',
  )
  await existing.selectOption('draft-5')
  await expect(page.getByText('Song ID · draft-5')).toBeVisible()
  await page
    .getByRole('button', { name: 'Replace library song', exact: true })
    .click()
  await nav.getByRole('button', { name: 'Song Library', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'The Look', exact: true }),
  ).toBeVisible()
})

test('export five independent pitched tracks, including channel four', async ({
  page,
}) => {
  await page.goto('./')
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'MIDI Import Studio' })
    .click()
  const midi = encode(
    Array.from({ length: 5 }, (_, i) => [
      { type: 'trackName', deltaTime: 0, text: `Source ${i + 1}` },
      on(i, 60 + i),
      off(i, 60 + i, 480),
      eot(),
    ]),
    480,
  )
  await page.getByLabel('MIDI file', { exact: true }).setInputFiles({
    name: 'five-pitched.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(midi),
  })
  await page.getByRole('button', { name: 'Channels', exact: true }).click()
  await page
    .getByRole('combobox', { name: 'Track role for channel 4' })
    .selectOption('Lead')
  await page
    .getByRole('textbox', { name: 'Track name for channel 4' })
    .fill('Second synth')
  for (let i = 0; i < 5; i++) {
    await page
      .getByRole('combobox', { name: `Destination for Source ${i + 1}` })
      .selectOption(String(i))
  }
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('button', { name: 'Preview JSON' }).click()
  const song = JSON.parse((await page.locator('.midi-json').textContent())!)
  expect(song.tracks).toHaveLength(5)
  expect(song.tracks[3]).toMatchObject({
    name: 'Second synth',
    role: 'Lead',
    sound: 'Bright lead with light vibrato',
  })
  expect(
    song.patterns.flatMap((p: { notes: { pitch: number }[] }) =>
      p.notes.map((n) => n.pitch),
    ),
  ).toEqual([60, 61, 62, 63, 64])
})
