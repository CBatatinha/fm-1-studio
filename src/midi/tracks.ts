import type { Voice } from '../schemas/song'
import { initialMeter } from './parser'
import {
  channelNames,
  channelRoles,
  type Channel,
  type MidiNote,
  type MidiSource,
  type Plan,
  type SourceTrack,
} from './types'

const drumMap: Partial<Record<number, Voice>> = {
  35: 'Kick',
  36: 'Kick',
  38: 'Snare',
  40: 'Snare',
  39: 'Clap',
  42: 'Closed hat',
  44: 'Closed hat',
  46: 'Open hat',
}
export const drumVoice = (
  pitch: number,
  overrides: Plan['drumOverrides'] = {},
): Voice => overrides[pitch] ?? drumMap[pitch] ?? 'Percussion'

export function trackStats(notes: readonly MidiNote[], ppq: number) {
  if (!notes.length)
    return {
      low: 0,
      high: 0,
      median: 0,
      polyphony: 0,
      meanLength: 0,
      density: 0,
      repetition: 0,
    }
  const pitches = notes.map((n) => n.pitch).sort((a, b) => a - b)
  const edges = notes
    .flatMap((n) => [
      { tick: n.start, delta: 1 },
      { tick: n.end, delta: -1 },
    ])
    .sort((a, b) => a.tick - b.tick || a.delta - b.delta)
  let polyphony = 0,
    active = 0
  for (const { delta } of edges) {
    active += delta
    polyphony = Math.max(polyphony, active)
  }
  const signatures = new Set(
    notes.map(
      (n) =>
        `${n.pitch}:${Math.round((n.start / ppq) * 4) % 16}:${Math.round(((n.end - n.start) / ppq) * 4)}`,
    ),
  )
  const length =
    notes.reduce((end, note) => Math.max(end, note.end), 0) - notes[0].start
  return {
    low: pitches[0],
    high: pitches[pitches.length - 1],
    median: pitches[pitches.length >> 1],
    polyphony,
    meanLength:
      notes.reduce((sum, note) => sum + note.end - note.start, 0) /
      notes.length /
      ppq,
    density: (notes.length * ppq) / Math.max(ppq, length),
    repetition: 1 - signatures.size / notes.length,
  }
}

export function classify(
  track: SourceTrack,
  stats: ReturnType<typeof trackStats>,
): { channel: Channel; confidence: string; reason: string } {
  const name = `${track.name} ${track.instrument}`
  const program = track.programs[0]?.value
  if (track.percussion)
    return { channel: 3, confidence: 'High', reason: 'MIDI percussion channel' }
  if (/\b(drum|kit|percussion)\b/i.test(name) && stats.meanLength < 0.7)
    return {
      channel: 3,
      confidence: 'Medium',
      reason: 'Percussion label and short events',
    }
  if (
    (program !== undefined && program >= 32 && program <= 39) ||
    (/\bbass\b/i.test(name) && stats.median < 61) ||
    (stats.median < 47 && stats.polyphony <= 2)
  ) {
    return {
      channel: 0,
      confidence: stats.median < 55 ? 'High' : 'Medium',
      reason: 'Bass program or low-register line',
    }
  }
  if (
    (program !== undefined &&
      program >= 8 &&
      program <= 15 &&
      stats.meanLength < 1.5) ||
    /\b(marimba|vibraphone|glockenspiel|mallet)\b/i.test(name)
  ) {
    return {
      channel: 4,
      confidence: 'Medium',
      reason: 'Mallet instrument suited to a secondary layer',
    }
  }
  if (
    /\b(vocal|vocals|melody)\b/i.test(name) &&
    stats.median >= 55 &&
    stats.polyphony <= 4
  ) {
    return {
      channel: 1,
      confidence: 'Medium',
      reason: 'Named vocal or melody part in the upper register',
    }
  }
  if (stats.polyphony >= 3 || (stats.polyphony >= 2 && stats.meanLength >= 0.5))
    return {
      channel: 2,
      confidence: stats.polyphony >= 3 ? 'High' : 'Medium',
      reason: 'Overlapping pitches and sustained harmony',
    }
  if (
    /arp|pluck|mallet/i.test(name) ||
    (stats.meanLength < 0.45 &&
      stats.density >= 2.5 &&
      stats.repetition > 0.35 &&
      stats.high - stats.low >= 7)
  ) {
    return {
      channel: 4,
      confidence: 'Medium',
      reason: 'Short repeating or plucked figures',
    }
  }
  return {
    channel: 1,
    confidence: stats.polyphony <= 1 && stats.median >= 60 ? 'Medium' : 'Low',
    reason: 'Mostly independent pitched line',
  }
}

export const defaultChannelSounds: Record<
  Plan['channelRoles'][number],
  string
> = {
  Bass: 'Rounded bass with fast attack and short release',
  Lead: 'Bright lead with light vibrato',
  Chords: 'Warm polyphonic organ with a clean attack',
  Drums: 'Dry electronic kick, snare and hats',
  Arpeggio: 'Short pluck with a gentle filter envelope',
}

export function planFor(source: MidiSource, low: number, high: number): Plan {
  const meter = initialMeter(source)
  const denominator = [2, 4, 8, 16].includes(meter[1])
    ? (meter[1] as Plan['meter'][1])
    : 4
  return {
    title: source.title,
    artist: 'Unknown artist',
    genre: '',
    folder: '',
    key: source.keys.findLast((e) => e.tick === 0)?.value ?? 'Unknown',
    tempo: 'original',
    customBpm: 120,
    preserveSeconds: true,
    meter: [Math.min(16, Math.max(1, meter[0])), denominator],
    acknowledgeMeter: false,
    blockBars: 4,
    structure: 'full',
    mappings: source.tracks
      .filter((t) => t.notes.length)
      .map((track) => {
        const { channel } = classify(
          track,
          trackStats(
            track.notes,
            source.ppq ?? (source.framesPerSecond! * source.ticksPerFrame!) / 2,
          ),
        )
        return {
          id: track.id,
          label: track.name,
          source: track,
          notes: track.notes,
          channel,
          percussion: channel === 3,
          octaves: 0,
        }
      }),
    channelLabels: channelNames,
    channelRoles,
    sounds: channelRoles.map((role) => defaultChannelSounds[role]),
    drumOverrides: {},
    quantize: 0,
    deduplicate: false,
    mode: 'original',
    low,
    high,
    removeOctaves: false,
    removeOrnaments: false,
    chordTolerance: 30,
    voicing: 'original',
    stepLimit: 64,
    division: 16,
    sectionNames: {},
    clipEdits: {},
  }
}
