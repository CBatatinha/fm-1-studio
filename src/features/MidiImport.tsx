import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Download, FileMusic, FolderUp, Save } from 'lucide-react'
import { pitchName } from '../music/theory'
import {
  buildArrangement,
  songId,
  type Conversion,
} from '../midi/arrangementBuilder'
import { initialTempo } from '../midi/parser'
import { timing } from '../midi/timing'
import { planFor, trackStats } from '../midi/tracks'
import type { MidiSource, Plan } from '../midi/types'
import type { Song } from '../schemas/song'
import { download } from '../storage/library'
import type { Preferences } from './Studio'
import { Analysis } from './midi/Analysis'
import { Channels } from './midi/Channels'
import { ArrangementView } from './midi/Arrangement'
import { PatternPreview, usePreview } from './midi/Preview'

const stages = [
  'Analyze',
  'Channels',
  'Patterns',
  'Arrangement',
  'Practice',
  'Export',
] as const
type Stage = (typeof stages)[number]
const titleFields = [
  ['title', 'Song title'],
  ['artist', 'Artist'],
  ['key', 'Key'],
  ['genre', 'Genre'],
  ['folder', 'Folder'],
] as const

export function MidiImport({
  prefs,
  songs,
  initialFile,
  onSave,
}: {
  prefs: Preferences
  songs: Song[]
  initialFile?: File
  onSave: (song: Song) => void
}) {
  const [source, setSource] = useState<MidiSource>()
  const [file, setFile] = useState<File>()
  const [plan, setPlan] = useState<Plan>()
  const [stage, setStage] = useState<Stage>('Analyze')
  const [parsing, setParsing] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [patternId, setPatternId] = useState('')
  const [compare, setCompare] = useState(false)
  const worker = useRef<Worker | undefined>(undefined)
  const uploadId = useRef(0)
  const preview = usePreview()
  const load = async (next: File, sequence?: number) => {
    preview.stop()
    const task = ++uploadId.current
    worker.current?.terminate()
    setParsing(true)
    setUploadError('')
    try {
      const bytes = await next.arrayBuffer()
      if (task !== uploadId.current) return
      const reader = new Worker(
        new URL('../midi/parser.worker.ts', import.meta.url),
        { type: 'module' },
      )
      worker.current = reader
      const fail = (message: string) => {
        reader.terminate()
        if (task === uploadId.current) {
          setParsing(false)
          setUploadError(message)
        }
      }
      reader.onerror = () =>
        fail('The MIDI reader could not run. Reload the app and try again.')
      reader.onmessage = (
        e: MessageEvent<{ source?: MidiSource; error?: string }>,
      ) => {
        const parsed = e.data.source
        if (!parsed) {
          fail(e.data.error ?? 'Could not open this MIDI.')
          return
        }
        reader.terminate()
        if (task !== uploadId.current) return
        setSource(parsed)
        setFile(next)
        setPlan(planFor(parsed, prefs.low, prefs.high))
        setCompare(false)
        setPatternId('')
        setStage('Analyze')
        setParsing(false)
      }
      reader.postMessage({ bytes, filename: next.name, sequence }, [bytes])
    } catch {
      if (task === uploadId.current) {
        setParsing(false)
        setUploadError('The file could not be opened. Try choosing it again.')
      }
    }
  }
  useEffect(() => {
    if (initialFile) void load(initialFile)
    return () => {
      uploadId.current++
      worker.current?.terminate()
    }
  }, [])
  const stats = useMemo(
    () =>
      new Map(
        source?.tracks.map((track) => [
          track.id,
          trackStats(
            track.notes,
            source.ppq ?? (source.framesPerSecond! * source.ticksPerFrame!) / 2,
          ),
        ]),
      ),
    [source],
  )
  const conversion = useMemo(
    () => (source && plan ? buildArrangement(source, plan) : undefined),
    [source, plan],
  )
  const original = useMemo(
    () =>
      compare && source && plan
        ? buildArrangement(source, {
            ...plan,
            mode: 'original',
            voicing: 'original',
            quantize: 0,
            deduplicate: false,
            mappings: plan.mappings.map((m) => ({ ...m, octaves: 0 })),
            clipEdits: {},
          }).song
        : undefined,
    [compare, source, plan],
  )
  const update = (fields: Partial<Plan>) => {
    preview.stop()
    setPlan((previous) => {
      if (!previous) return previous
      const changesLayout = Object.keys(fields).some(
        (key) =>
          ![
            'title',
            'artist',
            'genre',
            'folder',
            'key',
            'sounds',
            'channelLabels',
            'sectionNames',
            'clipEdits',
            'stepLimit',
            'division',
          ].includes(key),
      )
      return {
        ...previous,
        ...fields,
        ...(changesLayout ? { clipEdits: {} } : {}),
      }
    })
  }
  const switchStage = (value: Stage) => {
    preview.stop()
    setStage(value)
  }
  const song = conversion?.song
  const reviewSong = compare ? original : song
  const pattern =
    reviewSong?.patterns.find((p) => p.id === patternId) ??
    reviewSong?.patterns[0]

  return (
    <section className="midi-workspace">
      <div className="page-title">
        <FileMusic />
        <div>
          <h1>MIDI Import Studio</h1>
          <p>
            Turn a MIDI file into a playable arrangement for up to five FM-1
            channels.
          </p>
        </div>
      </div>
      <div
        className={'panel midi-upload ' + (dragging ? 'drop-active' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node))
            setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (e.dataTransfer.files[0]) void load(e.dataTransfer.files[0])
        }}
      >
        <div className="midi-upload-copy">
          <FolderUp size={23} />
          <div>
            <strong>{file?.name ?? 'Drop a .mid or .midi file here'}</strong>
            <small>
              {parsing
                ? 'Reading MIDI…'
                : source
                  ? 'Source file loaded. Review its tracks below.'
                  : 'Files are converted locally in this browser.'}
            </small>
          </div>
        </div>
        <label className="midi-file-label">
          MIDI file{' '}
          <input
            aria-label="MIDI file"
            type="file"
            accept=".mid,.midi,audio/midi,audio/x-midi"
            onChange={(e) => {
              const next = e.target.files?.[0]
              if (next) void load(next)
              e.target.value = ''
            }}
          />
        </label>
        {source?.format === 2 && file && (
          <label className="midi-control-row">
            Source sequence{' '}
            <select
              value={source.sequence}
              disabled={parsing}
              onChange={(e) => void load(file, +e.target.value)}
            >
              {Array.from({ length: source.trackCount }, (_, i) => (
                <option key={i} value={i}>
                  Sequence {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {uploadError && (
        <p className="notice" role="alert">
          {uploadError}
        </p>
      )}
      {!source && (
        <p className="muted">
          For an Online Sequencer project, use its Export MIDI option and open
          the downloaded file here.
        </p>
      )}
      {source && plan && conversion && (
        <div className="panel midi-panel">
          <nav className="workspace-tabs" aria-label="MIDI workspace">
            {stages.map((value) => (
              <button
                key={value}
                aria-current={stage === value ? 'page' : undefined}
                className={stage === value ? 'selected' : ''}
                onClick={() => switchStage(value)}
              >
                {value}
              </button>
            ))}
          </nav>
          <div className="view-content">
            {stage === 'Analyze' && (
              <Analysis
                key={source.filename + ':' + source.sequence}
                source={source}
                preview={preview}
                stats={stats}
              />
            )}
            {stage === 'Channels' && (
              <Channels
                source={source}
                plan={plan}
                update={update}
                song={song}
                preview={preview}
                stats={stats}
              />
            )}
            {stage === 'Patterns' && (
              <TimingControls source={source} plan={plan} update={update} />
            )}
            {(stage === 'Patterns' || stage === 'Practice') && (
              <>
                <div className="view-heading midi-spaced">
                  <h2>
                    {stage === 'Patterns'
                      ? 'Reusable patterns'
                      : 'Practice a part'}
                  </h2>
                  <AdaptationControls plan={plan} update={update} />
                </div>
                {(!song || !reviewSong) && (
                  <Errors
                    errors={conversion.errors}
                    goToSettings={
                      stage === 'Practice'
                        ? () => switchStage('Patterns')
                        : undefined
                    }
                  />
                )}
                {reviewSong && pattern && (
                  <div className="midi-layout">
                    <div className="midi-control-row">
                      <label>
                        Pattern{' '}
                        <select
                          value={pattern.id}
                          onChange={(e) => {
                            preview.stop()
                            setPatternId(e.target.value)
                          }}
                        >
                          {reviewSong.patterns.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={compare}
                          onChange={(e) => {
                            preview.stop()
                            setCompare(e.target.checked)
                          }}
                        />{' '}
                        Compare without pitch or practice edits
                      </label>
                    </div>
                    <PatternPreview
                      key={pattern.id + compare + stage + plan.mode}
                      song={reviewSong}
                      pattern={pattern}
                      plan={plan}
                      practice={stage === 'Practice'}
                      preview={preview}
                    />
                  </div>
                )}
              </>
            )}
            {stage === 'Arrangement' &&
              (song ? (
                <ArrangementView
                  song={song}
                  plan={plan}
                  update={update}
                  clipKeys={conversion.clipKeys}
                  preview={preview}
                  openPattern={(id) => {
                    setCompare(false)
                    setPatternId(id)
                    switchStage('Patterns')
                  }}
                />
              ) : (
                <Errors
                  errors={conversion.errors}
                  goToSettings={() => switchStage('Patterns')}
                />
              ))}
            {stage === 'Export' && (
              <ExportView
                plan={plan}
                update={update}
                conversion={conversion}
                songs={songs}
                onSave={onSave}
                goToSettings={() => switchStage('Patterns')}
              />
            )}
          </div>
          {stage !== 'Export' && (
            <div className="midi-next">
              <button
                className="button accent"
                onClick={() => switchStage(stages[stages.indexOf(stage) + 1])}
              >
                Continue to {stages[stages.indexOf(stage) + 1]}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function TimingControls({
  source,
  plan,
  update,
}: {
  source: MidiSource
  plan: Plan
  update: (fields: Partial<Plan>) => void
}) {
  const clock = timing(source, plan)
  const bpm = initialTempo(source)
  return (
    <div className="midi-layout">
      <h2>Timing and patterns</h2>
      <div className="field-grid">
        <label>
          Tempo interpretation
          <select
            value={plan.tempo}
            onChange={(e) => update({ tempo: e.target.value as Plan['tempo'] })}
          >
            <option value="original">Original · {+bpm.toFixed(2)} BPM</option>
            <option value="half">
              Half-time · {+(bpm / 2).toFixed(2)} BPM
            </option>
            <option value="double">
              Double-time · {+(bpm * 2).toFixed(2)} BPM
            </option>
            <option value="custom">Custom tempo</option>
          </select>
        </label>
        {plan.tempo === 'custom' && (
          <label>
            Custom BPM
            <input
              type="number"
              min={30}
              max={300}
              step=".01"
              value={plan.customBpm || ''}
              onChange={(e) => update({ customBpm: +e.target.value })}
            />
          </label>
        )}
        <label>
          Timing strategy
          <select
            value={plan.preserveSeconds ? 'time' : 'beats'}
            disabled={!source.ppq}
            onChange={(e) =>
              update({ preserveSeconds: e.target.value === 'time' })
            }
          >
            <option value="time">Preserve elapsed time</option>
            <option value="beats">Preserve beat positions</option>
          </select>
        </label>
        <label>
          Beats per bar
          <input
            type="number"
            min={1}
            max={16}
            value={plan.meter[0] || ''}
            onChange={(e) =>
              update({
                meter: [+e.target.value, plan.meter[1]],
                acknowledgeMeter: false,
              })
            }
          />
        </label>
        <label>
          Beat denominator
          <select
            value={plan.meter[1]}
            onChange={(e) =>
              update({
                meter: [plan.meter[0], +e.target.value as Plan['meter'][1]],
                acknowledgeMeter: false,
              })
            }
          >
            {[2, 4, 8, 16].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Arrangement mode
          <select
            value={plan.structure}
            onChange={(e) =>
              update({ structure: e.target.value as Plan['structure'] })
            }
          >
            <option value="full">Full arrangement</option>
            <option value="learning">Learning arrangement</option>
          </select>
        </label>
        <label>
          Practice block
          <select
            value={plan.blockBars}
            onChange={(e) => update({ blockBars: +e.target.value })}
          >
            {[1, 2, 4, 8].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'bar' : 'bars'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Quantization
          <select
            value={plan.quantize}
            onChange={(e) => update({ quantize: +e.target.value })}
          >
            <option value={0}>Off · original positions</option>
            <option value={240}>1/8 note</option>
            <option value={120}>1/16 note</option>
            <option value={60}>1/32 note</option>
          </select>
        </label>
        <label>
          Chord onset tolerance (ticks)
          <input
            type="number"
            min={0}
            max={120}
            value={plan.chordTolerance}
            onChange={(e) =>
              update({
                chordTolerance: Math.max(0, Math.min(120, +e.target.value)),
              })
            }
          />
        </label>
      </div>
      {clock.meterChanged && (
        <label className="check">
          <input
            type="checkbox"
            checked={plan.acknowledgeMeter}
            onChange={(e) => update({ acknowledgeMeter: e.target.checked })}
          />{' '}
          Use this fixed meter throughout the arrangement
        </label>
      )}
      {clock.warnings.length > 0 && (
        <ul className="notice midi-list">
          {clock.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <details>
        <summary>Recording loop settings</summary>
        <div className="field-grid midi-spaced">
          <label>
            Sequencer step limit
            <input
              type="number"
              min={1}
              max={1024}
              value={plan.stepLimit}
              onChange={(e) =>
                update({
                  stepLimit: Math.max(1, Math.min(1024, +e.target.value)),
                })
              }
            />
          </label>
          <label>
            Suggested division
            <select
              value={plan.division}
              onChange={(e) =>
                update({ division: +e.target.value as Plan['division'] })
              }
            >
              {[8, 16, 32].map((n) => (
                <option key={n} value={n}>
                  1/{n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted">
          Use the limits supported by your installed SLOOP firmware. These
          settings affect the recording guidance.
        </p>
      </details>
    </div>
  )
}

function AdaptationControls({
  plan,
  update,
}: {
  plan: Plan
  update: (fields: Partial<Plan>) => void
}) {
  return (
    <div className="midi-control-row">
      <label>
        Practice mode{' '}
        <select
          value={plan.mode}
          onChange={(e) => {
            const mode = e.target.value as Plan['mode']
            update({
              mode,
              ...(mode === 'beginner'
                ? { voicing: 'beginner' as const }
                : mode === 'original'
                  ? { voicing: 'original' as const }
                  : {}),
            })
          }}
        >
          <option value="original">Original pitches</option>
          <option value="fit">Keyboard fit</option>
          <option value="beginner">Beginner</option>
        </select>
      </label>
      <label>
        Chord voicing{' '}
        <select
          value={plan.voicing}
          onChange={(e) =>
            update({ voicing: e.target.value as Plan['voicing'] })
          }
        >
          <option value="original">Original MIDI voicing</option>
          <option value="simplified">Remove chord doubling</option>
          <option value="root">Root position</option>
          <option value="closest">Closest inversion</option>
          <option value="beginner">Beginner-friendly span</option>
        </select>
      </label>
      <details>
        <summary>Keyboard range</summary>
        <div className="midi-control-row midi-spaced">
          <label>
            Lowest key{' '}
            <select
              value={plan.low}
              onChange={(e) => update({ low: +e.target.value })}
            >
              {Array.from(
                { length: Math.min(127, plan.high - 1) + 1 },
                (_, i) => (
                  <option key={i} value={i}>
                    {pitchName(i)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label>
            Highest key{' '}
            <select
              value={plan.high}
              onChange={(e) => update({ high: +e.target.value })}
            >
              {Array.from(
                { length: 127 - plan.low },
                (_, i) => i + plan.low + 1,
              ).map((i) => (
                <option key={i} value={i}>
                  {pitchName(i)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
      {plan.mode === 'beginner' && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={plan.removeOctaves}
              onChange={(e) => update({ removeOctaves: e.target.checked })}
            />{' '}
            Remove doubled notes
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={plan.removeOrnaments}
              onChange={(e) => update({ removeOrnaments: e.target.checked })}
            />{' '}
            Remove short passing ornaments
          </label>
        </>
      )}
    </div>
  )
}

function Errors({
  errors,
  goToSettings,
}: {
  errors: string[]
  goToSettings?: () => void
}) {
  if (!errors.length) return null
  return (
    <div className="notice" role="alert">
      <strong>Resolve before exporting</strong>
      <ul className="midi-list">
        {errors.map((error, i) => (
          <li key={i}>{error}</li>
        ))}
      </ul>
      {goToSettings && (
        <button className="button" onClick={goToSettings}>
          Review timing and patterns
        </button>
      )}
    </div>
  )
}
function ExportView({
  plan,
  update,
  conversion,
  songs,
  onSave,
  goToSettings,
}: {
  plan: Plan
  update: (fields: Partial<Plan>) => void
  conversion: Conversion
  songs: Song[]
  onSave: (song: Song) => void
  goToSettings: () => void
}) {
  const [destination, setDestination] = useState('')
  const [showJson, setShowJson] = useState(false)
  const { song, errors, warnings, changes, report } = conversion
  const id = song?.id
  const matches = songs.filter(
    (s) => s.id === id || songId(s.artist, s.title) === id,
  )
  const existing = matches.find((s) => s.id === destination)
  let alternativeId = id
  if (id && matches.length) {
    let i = 2
    alternativeId = `${id}-alt-${i}`
    while (songs.some((s) => s.id === alternativeId))
      alternativeId = `${id}-alt-${++i}`
  }
  const choice = matches.length
    ? (existing?.id ??
      (destination === 'mode:alternative' ? 'mode:alternative' : ''))
    : 'new'
  const result =
    song && choice ? { ...song, id: existing?.id ?? alternativeId! } : undefined
  const columns: [number, string][] = [
    [report.sourceTracks, 'MIDI tracks'],
    [song?.tracks.length ?? 0, 'FM-1 channels'],
    [report.originalNotes, 'Source events'],
    [report.retainedNotes, 'Retained events'],
    [report.drumHits, 'Drum hits'],
    [report.excludedNotes, 'Excluded events'],
    [report.duplicateNotes, 'Duplicate events removed'],
    [report.simplifiedNotes, 'Simplified events removed'],
    [report.chordGroups, 'Inferred chord groups'],
    [report.uniquePatterns, 'Unique patterns'],
    [report.repeatInstances, 'Reused clips'],
    [report.outsideRange, 'Outside keyboard range'],
  ]
  let preview: ReactNode
  if (showJson && result)
    preview = <pre className="midi-json">{JSON.stringify(result, null, 2)}</pre>
  return (
    <div className="midi-layout">
      <h2>Song details and validation</h2>
      <div className="field-grid">
        {titleFields.map(([field, label]) => (
          <label key={field}>
            {label}
            <input
              value={plan[field]}
              maxLength={
                field === 'genre' || field === 'folder' ? 80 : undefined
              }
              onChange={(e) => update({ [field]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="midi-summary">
        {columns.map(([count, label]) => (
          <span key={label}>
            <b>{count}</b> {label}
          </span>
        ))}
      </div>
      <Errors errors={errors} goToSettings={goToSettings} />
      {song && (
        <p className="muted">
          Version 1 validation passed. Imported transcriptions are marked
          partial.
        </p>
      )}
      {warnings.length > 0 && (
        <details open>
          <summary>Warnings ({warnings.length})</summary>
          <ul className="notice midi-list">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      {changes.length > 0 && (
        <details open>
          <summary>Conversion changes ({changes.length})</summary>
          <ul className="midi-list">
            {changes.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      {matches.length > 0 && (
        <div className="midi-control-row">
          <label>
            Existing song{' '}
            <select
              value={choice}
              onChange={(e) => setDestination(e.target.value)}
            >
              <option value="">Choose what to do</option>
              {matches.map((s) => (
                <option key={s.id} value={s.id}>
                  Replace {s.title} ({s.id})
                </option>
              ))}
              <option value="mode:alternative">
                Save as alternative arrangement
              </option>
            </select>
          </label>
          <button
            className="button"
            onClick={() => {
              setShowJson(false)
              setDestination('')
            }}
          >
            Cancel replacement
          </button>
        </div>
      )}
      {result && <small>Song ID · {result.id}</small>}
      <div className="button-group">
        <button
          className="button"
          disabled={!result}
          aria-expanded={showJson}
          onClick={() => setShowJson(!showJson)}
        >
          {showJson ? 'Hide JSON' : 'Preview JSON'}
        </button>
        <button
          className="button"
          disabled={!result}
          onClick={() => result && download(result.id + '.json', result)}
        >
          <Download size={16} /> Download JSON
        </button>
        <button
          className="button accent"
          disabled={!result}
          onClick={() => result && onSave(result)}
        >
          <Save size={16} />{' '}
          {existing ? 'Replace library song' : 'Add to library'}
        </button>
      </div>
      {preview}
    </div>
  )
}
