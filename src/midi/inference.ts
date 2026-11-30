import type { Mapping, MidiNote } from './types'

export type DuplicatePair = {
  first: Mapping
  second: Mapping
  kind: 'Exact layer' | 'Octave double' | 'Near layer'
  overlap: number
}

function pitchIndex(notes: readonly MidiNote[]) {
  const index = new Map<number, MidiNote[]>()
  for (const note of notes) {
    const group = index.get(note.pitch) ?? []
    group.push(note)
    index.set(note.pitch, group)
  }
  return index
}

function overlap(
  first: Map<number, MidiNote[]>,
  second: Map<number, MidiNote[]>,
  shift: number,
  tolerance: number,
) {
  let matched = 0
  for (const [pitch, notes] of second) {
    const candidates = first.get(pitch + shift)
    if (!candidates) continue
    let start = 0
    const used = new Set<number>()
    for (const note of notes) {
      while (
        start < candidates.length &&
        candidates[start].start < note.start - tolerance
      )
        start++
      for (
        let i = start;
        i < candidates.length && candidates[i].start <= note.start + tolerance;
        i++
      ) {
        if (
          !used.has(i) &&
          Math.abs(candidates[i].end - note.end) <= tolerance
        ) {
          used.add(i)
          matched++
          break
        }
      }
    }
  }
  return matched
}

export function findDuplicateParts(mappings: readonly Mapping[], ppq = 480) {
  const patterns = mappings
    .filter((mapping) => mapping.notes.length && !mapping.inferredVoice)
    .map((mapping) => ({ mapping, index: pitchIndex(mapping.notes) }))
  const pairs: DuplicatePair[] = []
  const tolerance = Math.max(1, Math.round(ppq / 48))
  for (let i = 0; i < patterns.length; i++)
    for (let j = i + 1; j < patterns.length; j++) {
      const a = patterns[i],
        b = patterns[j]
      const size = Math.max(a.mapping.notes.length, b.mapping.notes.length)
      if (
        a.mapping.percussion !== b.mapping.percussion ||
        Math.min(a.mapping.notes.length, b.mapping.notes.length) / size < 0.82
      )
        continue
      const exact = overlap(a.index, b.index, 0, 0) / size
      const add = (kind: DuplicatePair['kind'], ratio: number) =>
        pairs.push({
          first: a.mapping,
          second: b.mapping,
          kind,
          overlap: ratio,
        })
      if (exact === 1) {
        add('Exact layer', 1)
        continue
      }
      const near = overlap(a.index, b.index, 0, tolerance) / size
      if (near >= 0.82) {
        add('Near layer', near)
        continue
      }
      if (a.mapping.percussion) continue
      const octave =
        Math.max(
          ...[-24, -12, 12, 24].map((shift) =>
            overlap(a.index, b.index, shift, tolerance),
          ),
        ) / size
      if (octave >= 0.95) add('Octave double', octave)
    }
  return pairs
}

export function separateVoices(mapping: Mapping, ppq: number): Mapping[] {
  const groups: MidiNote[][] = []
  for (const note of mapping.notes) {
    const last = groups.at(-1)
    if (last && note.start - last[0].start <= ppq / 48) last.push(note)
    else groups.push([note])
  }
  const durations = mapping.notes
    .map((n) => n.end - n.start)
    .sort((a, b) => a - b)
  const durationsByPitch = new Map<number, number>()
  for (const note of mapping.notes)
    durationsByPitch.set(
      note.pitch,
      (durationsByPitch.get(note.pitch) ?? 0) + 1,
    )
  const harmony: MidiNote[] = [],
    melody: MidiNote[] = [],
    support: MidiNote[] = [],
    arp: MidiNote[] = []
  let previous: MidiNote | undefined, lower: MidiNote | undefined
  const median = durations[durations.length >> 1] ?? ppq
  const pitches = mapping.notes.map((n) => n.pitch).sort((a, b) => a - b)
  const middlePitch = pitches[pitches.length >> 1] ?? 60
  for (const group of groups) {
    const simultaneous = group.filter((n) => n.end > group[0].start)
    const canLead = (n: MidiNote) =>
      !previous || n.start >= previous.end - ppq / 16
    const candidates = simultaneous.filter(canLead)
    const score = (n: MidiNote) => {
      const length = n.end - n.start
      const matched = group.filter(
        (o) => o !== n && Math.abs(o.end - n.end) < ppq / 8,
      ).length
      return (
        (previous
          ? Math.max(-12, 10 - Math.abs(n.pitch - previous.pitch) * 1.15)
          : 3 - Math.abs(n.pitch - (middlePitch + 5)) * 0.35) +
        Math.min(4, (length / ppq) * 3) -
        matched * 2.8 +
        (n.pitch >= middlePitch ? 2 : -2)
      )
    }
    const best = candidates.sort((a, b) => score(b) - score(a))[0]
    // Dense blocks with matching releases usually function as a chord.
    const lead =
      best && (group.length === 1 || score(best) > 4.5) ? best : undefined
    for (const note of group) {
      if (note === lead) {
        const recurring = (durationsByPitch.get(note.pitch) ?? 0) >= 3
        if (
          note.end - note.start <= Math.min(median, ppq / 3) &&
          recurring &&
          previous &&
          note.start - previous.start <= ppq / 2
        )
          arp.push(note)
        else {
          melody.push(note)
          previous = note
        }
      } else if (
        note.pitch <= middlePitch - 7 &&
        (note.end - note.start >= median ||
          (lower && Math.abs(lower.pitch - note.pitch) <= 5))
      ) {
        support.push(note)
        lower = note
      } else harmony.push(note)
    }
  }
  return (
    [
      ['Melody', melody, 1],
      ['Harmony', harmony, 2],
      ['Lower voice', support, 0],
      ['Arpeggio', arp, 4],
    ] as const
  ).flatMap(([label, notes, channel]) =>
    notes.length
      ? [
          {
            ...mapping,
            id: `${mapping.id}-${channel}`,
            label: `${mapping.label} · ${label}`,
            notes,
            channel,
            inferredVoice: true,
          },
        ]
      : [],
  )
}
