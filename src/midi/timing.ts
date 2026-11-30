import { ticksPerBar } from '../schemas/song'
import { initialMeter, initialTempo } from './parser'
import type { MidiSource, Plan } from './types'

export function sourceClock(source: MidiSource) {
  if (!source.ppq) {
    const fps =
      source.framesPerSecond === 29 ? 30_000 / 1001 : source.framesPerSecond!
    return (tick: number) => tick / (fps * source.ticksPerFrame!)
  }
  const ppq = source.ppq
  const segments = [{ tick: 0, bpm: 120, seconds: 0 }]
  for (const event of source.tempos) {
    const prev = segments[segments.length - 1]
    const seconds =
      prev.seconds + ((event.tick - prev.tick) * 60) / (ppq * prev.bpm)
    if (event.tick === prev.tick) prev.bpm = event.value
    else segments.push({ tick: event.tick, bpm: event.value, seconds })
  }
  return (tick: number) => {
    let low = 0
    let high = segments.length
    while (high - low > 1) {
      const middle = (low + high) >> 1
      if (segments[middle].tick <= tick) low = middle
      else high = middle
    }
    const { tick: start, bpm, seconds } = segments[low]
    return seconds + ((tick - start) * 60) / (ppq * bpm)
  }
}
export function sourceBars(source: MidiSource) {
  const initial = initialMeter(source)
  const meters = [
    { tick: 0, value: initial },
    ...source.meters.filter((e) => e.tick > 0),
  ]
  const seconds = sourceClock(source)
  const quarters = (start: number, end: number) =>
    source.ppq
      ? (end - start) / source.ppq
      : ((seconds(end) - seconds(start)) * initialTempo(source)) / 60
  let bars = 0
  for (let i = 0; i < meters.length; i++) {
    const current = meters[i]
    const end = meters[i + 1]?.tick ?? source.end
    if (end > current.tick && current.value[0] > 0 && current.value[1] > 0)
      bars += Math.ceil(
        (quarters(current.tick, end) * 480) / ticksPerBar(current.value) -
          1e-10,
      )
  }
  return bars
}
export function timing(source: MidiSource, plan: Plan) {
  const original = initialTempo(source)
  const bpm =
    plan.tempo === 'half'
      ? original / 2
      : plan.tempo === 'double'
        ? original * 2
        : plan.tempo === 'custom'
          ? plan.customBpm
          : original
  const seconds = sourceClock(source)
  const tempoChanged = source.tempos.some((e) => e.value !== original)
  const tick = (position: number) => {
    if (!source.ppq || (tempoChanged && plan.preserveSeconds)) {
      return Math.round(seconds(position) * bpm * 8)
    }
    const normalized = (position * 480) / source.ppq
    return Math.round(
      plan.preserveSeconds ? normalized * (bpm / original) : normalized,
    )
  }
  const warnings: string[] = []
  const errors: string[] = []
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300)
    errors.push('Choose a target tempo between 30 and 300 BPM.')
  const [beats, unit] = plan.meter
  if (
    !Number.isInteger(beats) ||
    beats < 1 ||
    beats > 16 ||
    ![2, 4, 8, 16].includes(unit)
  )
    errors.push('Choose a supported time signature.')
  const initial = initialMeter(source)
  const meterChanged =
    source.meters.some((e) => e.value[0] !== beats || e.value[1] !== unit) ||
    initial[0] !== beats ||
    initial[1] !== unit
  if (meterChanged) {
    if (!plan.acknowledgeMeter)
      errors.push('Confirm the fixed time signature used in the export.')
    warnings.push(
      `Export uses ${beats}/${unit} throughout. Source meter changes and bar accents can differ.`,
    )
  }
  if (tempoChanged)
    warnings.push(
      plan.preserveSeconds
        ? 'Tempo changes were mapped to one BPM using elapsed time. Playback timing is preserved to the nearest tick, while beat positions can move.'
        : 'Tempo changes were flattened to one BPM. Beat positions are preserved, while playback timing can change.',
    )
  else if (plan.tempo !== 'original')
    warnings.push(
      plan.preserveSeconds || !source.ppq
        ? `Reinterpreted the grid at ${+bpm.toFixed(2)} BPM while preserving elapsed time.`
        : `Set playback to ${+bpm.toFixed(2)} BPM while preserving original beat positions.`,
    )
  if (source.keys.some((e) => e.tick > 0))
    warnings.push(
      'Key changes are visible in Analyze. Export stores a single editable key label.',
    )
  return {
    bpm,
    tick,
    bar: ticksPerBar(plan.meter),
    warnings,
    errors,
    meterChanged,
  }
}
