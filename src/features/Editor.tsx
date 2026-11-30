import { useState, type ReactNode } from 'react'
import { Plus, Save, Trash2 } from 'lucide-react'
import {
  roles,
  songSchema,
  ticksPerBar,
  voices,
  type Song,
  type Pattern,
} from '../schemas/song'
import { pitchClasses, pitchName } from '../music/theory'

const identifier = () => crypto.randomUUID().slice(0, 8)
const colors = ['#ac90ed', '#70c6a0', '#e4bb69', '#ee897b', '#78aadf']
const pitches = Array.from({ length: 128 }, (_, i) => i)
const editable = (s: string) => s || undefined
export const messages = (issues: { path: PropertyKey[]; message: string }[]) =>
  issues.map((i) => (i.path.join(' › ') || 'File') + ' · ' + i.message)
const replace = <T,>(list: T[], i: number, value: T) =>
  list.map((item, index) => (index === i ? value : item))
const remove = <T,>(list: T[], i: number) =>
  list.filter((_, index) => index !== i)
const number = (value: string) => (value.trim() ? Number(value) : 0)
function Field({
  label,
  value,
  onChange,
  min,
  max,
  step,
}: {
  label: string
  value: string | number
  onChange: (text: string) => void
  min?: number
  max?: number
  step?: number
}) {
  return (
    <label>
      {label}
      <input
        type={typeof value === 'number' ? 'number' : 'text'}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string | number
  options: readonly (
    | string
    | number
    | { value: string | number; name: string }
  )[]
  onChange: (value: string) => void
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) =>
          typeof o === 'object' ? (
            <option key={o.value} value={o.value}>
              {o.name}
            </option>
          ) : (
            <option key={o}>{o}</option>
          ),
        )}
      </select>
    </label>
  )
}
function Group({
  title,
  children,
  add,
}: {
  title: string
  children: ReactNode
  add?: () => void
}) {
  return (
    <section className="editor-group">
      <div className="view-heading">
        <h3>{title}</h3>
        {add && (
          <button className="button" onClick={add}>
            <Plus size={14} /> Add
          </button>
        )}
      </div>
      {children}
    </section>
  )
}
function Delete({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      className="button icon-button"
      type="button"
      aria-label={'Remove ' + label}
      title={'Remove ' + label}
      onClick={onClick}
    >
      <Trash2 size={15} />
    </button>
  )
}

export function Editor({
  initial,
  onSave,
  onCancel,
}: {
  initial: Song
  onSave: (song: Song) => void
  onCancel: () => void
}) {
  const [song, setSong] = useState(initial)
  const [tab, setTab] = useState('Song')
  const [errors, setErrors] = useState<string[]>([])
  const change = (fields: Partial<Song>) =>
    setSong((s) => ({ ...s, ...fields }))
  const bar = ticksPerBar(song.timeSignature)
  const selectOptions = (items: { id: string; name: string }[]) =>
    items.map((x) => ({ value: x.id, name: x.name }))
  const save = () => {
    const result = songSchema.safeParse({
      ...song,
      genre: song.genre?.trim() || undefined,
      folder: song.folder?.trim() || undefined,
    })
    if (!result.success) {
      setErrors(messages(result.error.issues))
      return
    }
    onSave(result.data)
  }
  return (
    <div className="editor">
      <div className="workspace-tabs">
        {['Song', 'Sections', 'Tracks', 'Patterns', 'Clips'].map((t) => (
          <button
            className={t === tab ? 'selected' : ''}
            key={t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="dialog-body">
        {tab === 'Song' && (
          <>
            <div className="field-grid">
              <Field
                label="Title"
                value={song.title}
                onChange={(title) => change({ title })}
              />
              <Field
                label="Artist"
                value={song.artist}
                onChange={(artist) => change({ artist })}
              />
              <Field
                label="Genre"
                value={song.genre ?? ''}
                onChange={(genre) => change({ genre: editable(genre) })}
              />
              <Field
                label="Folder"
                value={song.folder ?? ''}
                onChange={(folder) => change({ folder: editable(folder) })}
              />
              <Field
                label="Album"
                value={song.album ?? ''}
                onChange={(album) => change({ album: editable(album) })}
              />
              <Field
                label="Year"
                value={String(song.year ?? '')}
                onChange={(year) =>
                  change({ year: year ? number(year) : undefined })
                }
              />
              <Field
                label="Tempo (BPM)"
                min={30}
                max={300}
                value={song.bpm}
                onChange={(bpm) => change({ bpm: number(bpm) })}
              />
              <Field
                label="Musical key"
                value={song.key}
                onChange={(key) => change({ key })}
              />
              <Field
                label="Beats per bar"
                min={1}
                max={16}
                value={song.timeSignature[0]}
                onChange={(beats) =>
                  change({
                    timeSignature: [number(beats), song.timeSignature[1]],
                  })
                }
              />
              <Pick
                label="Beat note value"
                value={song.timeSignature[1]}
                options={[2, 4, 8, 16]}
                onChange={(v) =>
                  change({
                    timeSignature: [
                      song.timeSignature[0],
                      +v as 2 | 4 | 8 | 16,
                    ],
                  })
                }
              />
              <Pick
                label="Difficulty"
                value={song.difficulty}
                options={['Beginner', 'Intermediate', 'Advanced']}
                onChange={(v) =>
                  change({ difficulty: v as Song['difficulty'] })
                }
              />
              <Pick
                label="Verification"
                value={song.verification}
                options={['draft', 'partial', 'verified', 'original']}
                onChange={(v) =>
                  change({ verification: v as Song['verification'] })
                }
              />
              <Field
                label="Cover artwork (URL)"
                value={song.artwork ?? ''}
                onChange={(artwork) => change({ artwork: editable(artwork) })}
              />
              <Field
                label="Uncertain or incomplete details"
                value={song.uncertainty ?? ''}
                onChange={(uncertainty) =>
                  change({ uncertainty: editable(uncertainty) })
                }
              />
            </div>
            <p className="muted">
              Song ID · <code>{song.id}</code>
            </p>
            <Group
              title="Sources"
              add={() =>
                change({ sources: [...song.sources, { title: 'Source' }] })
              }
            >
              {song.sources.map((source, i) => (
                <div className="fields-row" key={i}>
                  <Field
                    label="Title"
                    value={source.title}
                    onChange={(title) =>
                      change({
                        sources: replace(song.sources, i, { ...source, title }),
                      })
                    }
                  />
                  <Field
                    label="URL"
                    value={source.url ?? ''}
                    onChange={(url) =>
                      change({
                        sources: replace(song.sources, i, {
                          ...source,
                          url: editable(url),
                        }),
                      })
                    }
                  />
                  <Field
                    label="Notes"
                    value={source.notes ?? ''}
                    onChange={(notes) =>
                      change({
                        sources: replace(song.sources, i, {
                          ...source,
                          notes: editable(notes),
                        }),
                      })
                    }
                  />
                  <Delete
                    label="source"
                    onClick={() => change({ sources: remove(song.sources, i) })}
                  />
                </div>
              ))}
            </Group>
          </>
        )}
        {tab === 'Sections' && (
          <Group
            title="Sections"
            add={() =>
              change({
                sections: [
                  ...song.sections,
                  { id: identifier(), name: 'New section', bars: 4 },
                ],
              })
            }
          >
            <p className="muted">Sections play in the order shown here.</p>
            {song.sections.map((s, i) => (
              <div className="fields-row" key={s.id}>
                <Field
                  label="Section name"
                  value={s.name}
                  onChange={(name) =>
                    change({
                      sections: replace(song.sections, i, { ...s, name }),
                    })
                  }
                />
                <Field
                  label="Bars"
                  value={s.bars}
                  min={1}
                  onChange={(v) =>
                    change({
                      sections: replace(song.sections, i, {
                        ...s,
                        bars: number(v),
                      }),
                    })
                  }
                />
                <button
                  className="button"
                  disabled={!i}
                  onClick={() => {
                    const sections = [...song.sections]
                    ;[sections[i - 1], sections[i]] = [
                      sections[i],
                      sections[i - 1],
                    ]
                    change({ sections })
                  }}
                >
                  Move up
                </button>
                <Delete
                  label={s.name}
                  onClick={() =>
                    change({
                      sections: remove(song.sections, i),
                      clips: song.clips.filter((c) => c.sectionId !== s.id),
                    })
                  }
                />
              </div>
            ))}
          </Group>
        )}
        {tab === 'Tracks' && (
          <Group
            title="Tracks"
            add={() =>
              change({
                tracks: [
                  ...song.tracks,
                  {
                    id: identifier(),
                    name: 'New track',
                    role: 'Lead',
                    color: colors[song.tracks.length % colors.length],
                  },
                ],
              })
            }
          >
            {song.tracks.map((t, i) => {
              const field = (fields: Partial<Song['tracks'][number]>) =>
                change({ tracks: replace(song.tracks, i, { ...t, ...fields }) })
              return (
                <details
                  key={t.id}
                  className="editor-card"
                  open={song.tracks.length === 1 || undefined}
                >
                  <summary>
                    {t.name} · {t.role}
                  </summary>
                  <div className="field-grid">
                    <Field
                      label="Name"
                      value={t.name}
                      onChange={(name) => field({ name })}
                    />
                    <Pick
                      label="Role"
                      value={t.role}
                      options={roles}
                      onChange={(v) => field({ role: v as typeof t.role })}
                    />
                    <label>
                      Color
                      <input
                        type="color"
                        value={t.color}
                        onChange={(e) => field({ color: e.target.value })}
                      />
                    </label>
                    <Field
                      label="Octave"
                      value={String(t.octave ?? '')}
                      onChange={(v) =>
                        field({ octave: v ? number(v) : undefined })
                      }
                    />
                    <Field
                      label="Loop bars"
                      value={String(t.loopBars ?? '')}
                      onChange={(v) =>
                        field({ loopBars: v ? number(v) : undefined })
                      }
                    />
                    {(
                      [
                        ['preset', 'Suggested preset'],
                        ['alternatePreset', 'Alternative preset'],
                        ['sound', 'Sound description'],
                        ['quantization', 'Quantization'],
                        ['recording', 'Recording instructions'],
                        ['sloop', 'SLOOP notes'],
                      ] as const
                    ).map(([key, label]) => (
                      <Field
                        key={key}
                        label={label}
                        value={t[key] ?? ''}
                        onChange={(v) => field({ [key]: editable(v) })}
                      />
                    ))}
                  </div>
                  <Delete
                    label={t.name}
                    onClick={() =>
                      change({
                        tracks: remove(song.tracks, i),
                        clips: song.clips.filter((c) => c.trackId !== t.id),
                      })
                    }
                  />
                </details>
              )
            })}
          </Group>
        )}
        {tab === 'Patterns' && (
          <Group
            title="Reusable patterns"
            add={() =>
              change({
                patterns: [
                  ...song.patterns,
                  {
                    id: identifier(),
                    name: 'New pattern',
                    length: bar,
                    notes: [],
                    chords: [],
                    hits: [],
                  },
                ],
              })
            }
          >
            <p className="muted">
              A quarter note equals 480 ticks. A bar in this song is {bar}{' '}
              ticks. Positions start at zero.
            </p>
            {song.patterns.map((pattern, i) => (
              <details
                className="editor-card"
                key={pattern.id}
                open={song.patterns.length === 1 || undefined}
              >
                <summary>
                  {pattern.name} · {pattern.length} ticks
                </summary>
                <PatternEditor
                  pattern={pattern}
                  setPattern={(v) =>
                    change({ patterns: replace(song.patterns, i, v) })
                  }
                />
                <Delete
                  label={pattern.name}
                  onClick={() =>
                    change({
                      patterns: remove(song.patterns, i),
                      clips: song.clips.filter(
                        (c) => c.patternId !== pattern.id,
                      ),
                    })
                  }
                />
              </details>
            ))}
          </Group>
        )}
        {tab === 'Clips' && (
          <Group
            title="Place patterns in the arrangement"
            add={
              song.sections.length && song.tracks.length && song.patterns.length
                ? () =>
                    change({
                      clips: [
                        ...song.clips,
                        {
                          sectionId: song.sections[0].id,
                          trackId: song.tracks[0].id,
                          patternId: song.patterns[0].id,
                          start: 0,
                        },
                      ],
                    })
                : undefined
            }
          >
            <p className="muted">
              Add a section, track and pattern first. A clip places a reusable
              pattern on a track at a position within the chosen section.
            </p>
            {song.clips.map((clip, i) => {
              const edit = (fields: Partial<typeof clip>) =>
                change({
                  clips: replace(song.clips, i, { ...clip, ...fields }),
                })
              return (
                <div key={i} className="fields-row">
                  <Pick
                    label="Section"
                    value={clip.sectionId}
                    options={selectOptions(song.sections)}
                    onChange={(sectionId) => edit({ sectionId })}
                  />
                  <Pick
                    label="Track"
                    value={clip.trackId}
                    options={selectOptions(song.tracks)}
                    onChange={(trackId) => edit({ trackId })}
                  />
                  <Pick
                    label="Pattern"
                    value={clip.patternId}
                    options={selectOptions(song.patterns)}
                    onChange={(patternId) => edit({ patternId })}
                  />
                  <Field
                    label="Start (ticks)"
                    min={0}
                    value={clip.start}
                    onChange={(v) => edit({ start: number(v) })}
                  />
                  <Delete
                    label="clip"
                    onClick={() => change({ clips: remove(song.clips, i) })}
                  />
                </div>
              )
            })}
          </Group>
        )}
        {errors.length > 0 && (
          <ul className="errors" role="alert">
            {errors.map((message, i) => (
              <li key={i}>{message}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="dialog-footer">
        <button className="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="button accent" onClick={save}>
          <Save size={15} /> Save song
        </button>
      </div>
    </div>
  )
}

function PatternEditor({
  pattern,
  setPattern,
}: {
  pattern: Pattern
  setPattern: (pattern: Pattern) => void
}) {
  const change = (fields: Partial<Pattern>) =>
    setPattern({ ...pattern, ...fields })
  const [view, setView] = useState<'Notes' | 'Chords' | 'Drums'>('Notes')
  const pitchOptions = pitches.map((p) => ({ value: p, name: pitchName(p) }))
  const timing = (
    item: { start: number; duration: number },
    update: (fields: { start?: number; duration?: number }) => void,
  ) => (
    <>
      <Field
        label="Start ticks"
        value={item.start}
        onChange={(v) => update({ start: number(v) })}
      />
      <Field
        label="Duration ticks"
        value={item.duration}
        onChange={(v) => update({ duration: number(v) })}
      />
    </>
  )
  return (
    <>
      <div className="fields-row">
        <Field
          label="Name"
          value={pattern.name}
          onChange={(name) => change({ name })}
        />
        <Field
          label="Length in ticks"
          min={1}
          value={pattern.length}
          onChange={(v) => change({ length: number(v) })}
        />
      </div>
      <div className="mode-tabs">
        {(['Notes', 'Chords', 'Drums'] as const).map((t) => (
          <button
            key={t}
            className={t === view ? 'selected' : ''}
            onClick={() => setView(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {view === 'Notes' && (
        <Group
          title="Notes"
          add={() =>
            change({
              notes: [
                ...pattern.notes,
                {
                  pitch: 60,
                  start: 0,
                  duration: Math.min(480, pattern.length),
                  velocity: 0.75,
                },
              ],
            })
          }
        >
          {pattern.notes.map((n, i) => {
            const edit = (fields: Partial<typeof n>) =>
              change({ notes: replace(pattern.notes, i, { ...n, ...fields }) })
            return (
              <div className="fields-row" key={i}>
                <Pick
                  label="Pitch"
                  value={n.pitch}
                  options={pitchOptions}
                  onChange={(v) => edit({ pitch: +v })}
                />
                {timing(n, edit)}
                <Field
                  label="Velocity"
                  min={0}
                  max={1}
                  step={0.05}
                  value={n.velocity}
                  onChange={(v) => edit({ velocity: number(v) })}
                />
                <Pick
                  label="Finger"
                  value={n.finger ?? ''}
                  options={[{ value: '', name: 'Optional' }, 1, 2, 3, 4, 5]}
                  onChange={(v) => edit({ finger: v ? +v : undefined })}
                />
                <Delete
                  label="note"
                  onClick={() => change({ notes: remove(pattern.notes, i) })}
                />
              </div>
            )
          })}
        </Group>
      )}
      {view === 'Chords' && (
        <Group
          title="Chords"
          add={() =>
            change({
              chords: [
                ...pattern.chords,
                {
                  symbol: 'C',
                  root: 0,
                  pitches: [60, 64, 67],
                  start: 0,
                  duration: Math.min(480, pattern.length),
                  inversion: 0,
                },
              ],
            })
          }
        >
          {pattern.chords.map((c, i) => {
            const edit = (fields: Partial<typeof c>) =>
              change({
                chords: replace(pattern.chords, i, { ...c, ...fields }),
              })
            return (
              <div key={i} className="editor-card">
                <div className="fields-row">
                  <Field
                    label="Chord symbol"
                    value={c.symbol}
                    onChange={(symbol) => edit({ symbol })}
                  />
                  <Pick
                    label="Root"
                    value={c.root}
                    options={pitchClasses.map((name, value) => ({
                      name,
                      value,
                    }))}
                    onChange={(v) => edit({ root: +v })}
                  />
                  {timing(c, edit)}
                  <Field
                    label="Inversion"
                    min={0}
                    value={c.inversion ?? 0}
                    onChange={(v) => edit({ inversion: number(v) })}
                  />
                  <Delete
                    label="chord"
                    onClick={() =>
                      change({ chords: remove(pattern.chords, i) })
                    }
                  />
                </div>
                <div className="fields-row">
                  {c.pitches.map((p, j) => (
                    <div className="pitch-field" key={j}>
                      <Pick
                        label={'Pitch ' + (j + 1)}
                        value={p}
                        options={pitchOptions}
                        onChange={(v) =>
                          edit({ pitches: replace(c.pitches, j, +v) })
                        }
                      />
                      {c.pitches.length > 1 && (
                        <Delete
                          label={'pitch ' + (j + 1)}
                          onClick={() =>
                            edit({
                              pitches: remove(c.pitches, j),
                              fingering: c.fingering
                                ? remove(c.fingering, j)
                                : undefined,
                            })
                          }
                        />
                      )}
                    </div>
                  ))}
                  <button
                    className="button"
                    onClick={() =>
                      edit({
                        pitches: [...c.pitches, 72],
                        fingering: c.fingering
                          ? [...c.fingering, 5]
                          : undefined,
                      })
                    }
                  >
                    <Plus size={14} /> Add pitch
                  </button>
                </div>
                <div className="fields-row">
                  <Field
                    label="Fingering (comma-separated)"
                    value={c.fingering?.join(',') ?? ''}
                    onChange={(v) =>
                      edit({
                        fingering: v ? v.split(',').map(number) : undefined,
                      })
                    }
                  />
                  <Field
                    label="Theory explanation"
                    value={c.explanation ?? ''}
                    onChange={(explanation) =>
                      edit({ explanation: editable(explanation) })
                    }
                  />
                </div>
              </div>
            )
          })}
        </Group>
      )}
      {view === 'Drums' && (
        <Group
          title="Drum hits"
          add={() =>
            change({
              hits: [
                ...pattern.hits,
                { voice: 'Kick', start: 0, velocity: 0.8 },
              ],
            })
          }
        >
          <div className="fields-row">
            <Field
              label="Swing (%)"
              value={pattern.swing ?? 0}
              min={0}
              max={100}
              onChange={(v) => change({ swing: number(v) })}
            />
          </div>
          {pattern.hits.map((h, i) => {
            const edit = (fields: Partial<typeof h>) =>
              change({ hits: replace(pattern.hits, i, { ...h, ...fields }) })
            return (
              <div className="fields-row" key={i}>
                <Pick
                  label="Voice"
                  value={h.voice}
                  options={voices}
                  onChange={(v) => edit({ voice: v as typeof h.voice })}
                />
                <Field
                  label="Start ticks"
                  value={h.start}
                  onChange={(v) => edit({ start: number(v) })}
                />
                <Field
                  label="Velocity"
                  min={0}
                  max={1}
                  step={0.05}
                  value={h.velocity}
                  onChange={(v) => edit({ velocity: number(v) })}
                />
                <Delete
                  label="drum hit"
                  onClick={() => change({ hits: remove(pattern.hits, i) })}
                />
              </div>
            )
          })}
        </Group>
      )}
    </>
  )
}
