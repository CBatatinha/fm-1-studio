import type { DragEvent } from 'react'
import { ticksPerBar, type Song } from '../../schemas/song'
import type { Plan } from '../../midi/types'
import type { Preview } from './Preview'
import { arrangement as scoreFor } from '../../music/arrangement'

export function ArrangementView({
  song,
  plan,
  update,
  clipKeys,
  preview,
  openPattern,
}: {
  song: Song
  plan: Plan
  update: (fields: Partial<Plan>) => void
  clipKeys: string[]
  preview: Preview
  openPattern: (id: string) => void
}) {
  const bar = ticksPerBar(song.timeSignature)
  const patternIndex = new Map(song.patterns.map((p) => [p.id, p]))
  const drop = (
    event: DragEvent<HTMLElement>,
    section: Song['sections'][number],
  ) => {
    const key = event.dataTransfer.getData('application/x-fm1-clip')
    const index = clipKeys.indexOf(key)
    if (index < 0) return
    event.preventDefault()
    const pattern = patternIndex.get(song.clips[index].patternId)!
    if (pattern.length > section.bars * bar) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const offset =
      Math.floor(
        ((event.clientX - bounds.left) / bounds.width) * section.bars,
      ) * bar
    move(
      key,
      section.id,
      Math.max(0, Math.min(section.bars * bar - pattern.length, offset)),
    )
  }
  const move = (key: string, sectionId: string, start: number) =>
    update({ clipEdits: { ...plan.clipEdits, [key]: { sectionId, start } } })
  const score = () => scoreFor(song)
  const groups = new Map(
    song.sections.map((s) => [
      s.id,
      [] as { clip: Song['clips'][number]; key: string }[],
    ]),
  )
  song.clips.forEach((clip, i) =>
    groups.get(clip.sectionId)!.push({ clip, key: clipKeys[i] }),
  )
  return (
    <div className="midi-layout">
      <div className="view-heading">
        <div>
          <h2>Song timeline</h2>
          <p>
            Drag clips within a section or onto another section. Open a clip to
            inspect its pattern.
          </p>
        </div>
        <div className="button-group">
          <button
            className="button accent"
            onClick={() => {
              const output = score()
              preview.play('timeline', output.events, song.bpm, output.length)
            }}
          >
            {preview.playing === 'timeline'
              ? 'Stop arrangement'
              : 'Play arrangement'}
          </button>
          {Object.keys(plan.clipEdits).length > 0 && (
            <button
              className="button"
              onClick={() => update({ clipEdits: {} })}
            >
              Reset clip positions
            </button>
          )}
        </div>
      </div>
      {song.sections.map((section) => (
        <article key={section.id} className="detail-card midi-section">
          <div className="midi-control-row">
            <label>
              Section name{' '}
              <input
                aria-label={`Name for ${section.name}`}
                value={plan.sectionNames[section.id] ?? section.name}
                onChange={(e) =>
                  update({
                    sectionNames: {
                      ...plan.sectionNames,
                      [section.id]: e.target.value,
                    },
                  })
                }
              />
            </label>
            <span>
              {section.bars} {section.bars === 1 ? 'bar' : 'bars'}
            </span>
          </div>
          <div
            className="midi-lanes"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('application/x-fm1-clip'))
                e.preventDefault()
            }}
            onDrop={(e) => drop(e, section)}
            style={{ backgroundSize: `${100 / section.bars}% 100%` }}
          >
            {song.tracks.map((track) => (
              <div key={track.id} className="midi-lane">
                {groups
                  .get(section.id)!
                  .filter((row) => row.clip.trackId === track.id)
                  .map(({ clip, key }) => {
                    const pattern = patternIndex.get(clip.patternId)!
                    return (
                      <button
                        key={key}
                        draggable
                        className="midi-clip"
                        title={`${pattern.name} · tick ${clip.start}`}
                        style={{
                          left: `${(clip.start / (section.bars * bar)) * 100}%`,
                          width: `${(pattern.length / (section.bars * bar)) * 100}%`,
                          borderColor: track.color,
                        }}
                        onDragStart={(event) =>
                          event.dataTransfer.setData(
                            'application/x-fm1-clip',
                            key,
                          )
                        }
                        onClick={() => openPattern(pattern.id)}
                      >
                        {pattern.name}
                      </button>
                    )
                  })}
              </div>
            ))}
          </div>
          <details>
            <summary>Move clips with keyboard or touch</summary>
            <div className="midi-layout midi-spaced">
              {groups.get(section.id)!.map(({ clip, key }, i) => {
                const pattern = patternIndex.get(clip.patternId)!
                return (
                  <div className="midi-control-row" key={key}>
                    <span>
                      {pattern.name} · tick {clip.start}
                    </span>
                    <label>
                      Destination{' '}
                      <select
                        aria-label={`Destination section for clip ${i + 1} in ${section.name}`}
                        value={section.id}
                        onChange={(e) => move(key, e.target.value, 0)}
                      >
                        {song.sections
                          .filter((s) => s.bars * bar >= pattern.length)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      Start bar{' '}
                      <select
                        aria-label={`Start bar for clip ${i + 1} in ${section.name}`}
                        value={clip.start / bar}
                        onChange={(e) =>
                          move(key, section.id, +e.target.value * bar)
                        }
                      >
                        {Array.from(
                          {
                            length:
                              Math.floor(
                                (section.bars * bar - pattern.length) / bar,
                              ) + 1,
                          },
                          (_, n) => (
                            <option key={n} value={n}>
                              {n + 1}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  </div>
                )
              })}
            </div>
          </details>
        </article>
      ))}
      <details>
        <summary>Suggested Song Mode recording order</summary>
        <ol className="midi-list">
          {(['Drums', 'Bass', 'Chords', 'Lead', 'Arpeggio'] as const)
            .flatMap((role) =>
              song.tracks.filter((track) => track.role === role),
            )
            .map((track) => (
              <li key={track.id}>
                <strong>{track.name}</strong> · {track.sloop} {track.recording}
              </li>
            ))}
        </ol>
      </details>
      {preview.error && (
        <p role="alert" className="notice">
          {preview.error}
        </p>
      )}
    </div>
  )
}
