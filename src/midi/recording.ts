import type { Pattern } from '../schemas/song'
import type { Plan } from './types'

export function recordingGuide(
  notes: readonly Pattern['notes'][number][],
  hits: readonly Pattern['hits'][number][],
  bar: number,
  blockBars: number,
  preferred: Plan['division'],
  stepLimit: number,
) {
  const countOffGrid = (grid: number) =>
    notes.filter((note) => note.start % grid || note.duration % grid).length +
    hits.filter((hit) => hit.start % grid).length
  const divisions = [
    preferred,
    ...([8, 16, 32] as const).filter((d) => d > preferred),
    ...([32, 16, 8] as const).filter((d) => d < preferred),
  ]
  const exact = divisions.find(
    (division) =>
      (bar * division) / 1920 <= stepLimit &&
      countOffGrid(1920 / division) === 0,
  )
  if (exact === undefined) {
    const best = divisions
      .filter((division) => (bar * division) / 1920 <= stepLimit)
      .map((division) => ({ division, count: countOffGrid(1920 / division) }))
      .sort((a, b) => a.count - b.count)[0]
    return {
      live: true,
      loopBars: blockBars,
      description: best
        ? `Record live with quantization off. Even at 1/${best.division}, ${best.count} events need off-grid timing.`
        : `Record live with quantization off. One bar exceeds the ${stepLimit}-step limit at the available divisions.`,
    }
  }
  const grid = 1920 / exact
  const loopBars = Math.min(blockBars, Math.floor((stepLimit * grid) / bar))
  const steps = Math.ceil((loopBars * bar) / grid)
  return {
    live: false,
    loopBars,
    description:
      `Step sequence in ${loopBars}-bar loops at 1/${exact} (${steps} steps).` +
      (loopBars < blockBars
        ? ' Record each practice block in shorter passes.'
        : ''),
  }
}
