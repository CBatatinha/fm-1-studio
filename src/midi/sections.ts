import type { Song } from '../schemas/song'

export function learningSections(
  sections: Song['sections'],
  clips: Song['clips'],
  patterns: Song['patterns'],
  names: Readonly<Record<string, string>>,
  bar: number,
) {
  const byPattern = new Map(
    patterns.map((pattern) => [
      pattern.id,
      {
        signature: JSON.stringify([
          pattern.length,
          pattern.notes.map(({ pitch, start, duration }) => [
            pitch,
            start,
            duration,
          ]),
          pattern.hits.map(({ voice, start }) => [voice, start]),
        ]),
        events: pattern.notes.length + pattern.hits.length,
      },
    ]),
  )
  const shapeIds = new Map<string, number>()
  const bySection = new Map<string, Song['clips']>()
  for (const clip of clips) {
    const group = bySection.get(clip.sectionId) ?? []
    group.push(clip)
    bySection.set(clip.sectionId, group)
  }
  const analysis = sections.map((section) => {
    const items = bySection.get(section.id) ?? []
    let events = 0
    const shape = items.map((clip) => {
      const pattern = byPattern.get(clip.patternId)!
      const shapeId = shapeIds.get(pattern.signature) ?? shapeIds.size
      shapeIds.set(pattern.signature, shapeId)
      events += pattern.events
      return [clip.trackId, clip.start, shapeId]
    })
    return {
      section,
      items,
      signature: JSON.stringify([section.bars, shape]),
      density: events / section.bars,
      channels: new Set(items.map((clip) => clip.trackId)).size,
    }
  })
  const occurrences = new Map<string, number>()
  for (const item of analysis)
    occurrences.set(item.signature, (occurrences.get(item.signature) ?? 0) + 1)
  const labels = new Map<string, string>()
  const result: Song['sections'] = []
  let previousSignature = ''
  analysis.forEach(
    ({ section, items, signature, density, channels }, index) => {
      const unique = occurrences.get(signature) === 1
      const neighbor = analysis[index === 0 ? 1 : index - 1]
      const close = analysis[index + 1]
      const lessActivity = (adjacent: typeof neighbor | undefined) =>
        density > 0 &&
        !!adjacent &&
        density < adjacent.density * 0.5 &&
        channels < adjacent.channels
      let name =
        labels.get(signature) ??
        `Pattern ${labels.size < 26 ? String.fromCharCode(65 + labels.size) : labels.size + 1}`
      if (unique && analysis.length > 2 && lessActivity(neighbor)) {
        if (index === 0) name = 'Possible intro'
        else if (index === analysis.length - 1) name = 'Possible outro'
        else if (lessActivity(close)) name = 'Possible breakdown'
      }
      labels.set(signature, name)
      const previous = result.at(-1)
      if (
        previous &&
        previousSignature === signature &&
        previous.bars + section.bars <= 128 &&
        !names[section.id]?.trim()
      ) {
        for (const clip of items) {
          clip.sectionId = previous.id
          clip.start += previous.bars * bar
        }
        previous.bars += section.bars
      } else
        result.push({ ...section, name: names[section.id]?.trim() || name })
      previousSignature = signature
    },
  )
  return result
}
