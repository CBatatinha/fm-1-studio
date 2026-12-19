import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Download,
  Guitar,
  Headphones,
  Keyboard as KeyIcon,
  Layers3,
  ListMusic,
  Timer,
  Minus,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { audio } from '../audio/engine'
import { arrangement, type Event } from '../music/arrangement'
import { fitVoicing, pitchName } from '../music/theory'
import type { Song } from '../schemas/song'
import { Keyboard } from '../components/Keyboard'
import { DrumGrid } from './Drums'

type Mix = Record<string, { muted: boolean; solo: boolean; volume: number }>
type Tab = 'Arrangement' | 'Chords' | 'Piano Roll' | 'Drums' | 'Track Details'
export type Preferences = { low: number; high: number; fingers: boolean }
const tabs = [
  { name: 'Arrangement', icon: Layers3 },
  { name: 'Chords', icon: ListMusic },
  { name: 'Piano Roll', icon: KeyIcon },
  { name: 'Drums', icon: AudioLines },
  { name: 'Track Details', icon: SlidersHorizontal },
] as const
const clipWidth = 68
const defaultMix = { muted: false, solo: false, volume: 0.8 }
const modeIcons = { Learn: BookOpen, Practice: Headphones, Produce: Guitar }
const drumVoice = {
  Kick: 0,
  Snare: 1,
  Clap: 2,
  'Closed hat': 3,
  'Open hat': 4,
  Percussion: 5,
}

export function Studio({
  song,
  prefs,
  practiced,
  produced,
  onPractice,
  onProduce,
  onEdit,
  onExport,
  onLibrary,
  onSave,
}: {
  song: Song
  prefs: Preferences
  practiced: string[]
  produced: string[]
  onPractice: (id: string) => void
  onProduce: (id: string) => void
  onEdit: () => void
  onExport: () => void
  onLibrary: () => void
  onSave: (song: Song) => void
}) {
  const score = useMemo(() => arrangement(song), [song])
  const chordEvents = useMemo<Event[]>(
    () =>
      score.chords.flatMap((chord) =>
        chord.pitches.map((pitch) => ({
          pitch,
          start: chord.start,
          duration: chord.duration,
          velocity: 0.7,
          track: chord.track,
          role: 'Chords',
        })),
      ),
    [score],
  )
  const [mode, setMode] = useState<keyof typeof modeIcons>('Learn')
  const [tab, setTab] = useState<Tab>('Arrangement')
  const [mix, setMix] = useState<Mix>({})
  const [section, setSection] = useState(0)
  const [playing, setPlaying] = useState(false)
  const chordPlayback = useRef(false)
  const [tick, setTick] = useState(0)
  const tickRef = useRef(0)
  const [tempo, setTempo] = useState(100)
  const [metronome, setMetronome] = useState(false)
  const [count, setCount] = useState(false)
  const [loop, setLoop] = useState(false)
  const [barLoop, setBarLoop] = useState<number>()
  const [selected, setSelected] = useState(song.tracks[0]?.id ?? '')
  const [zoom, setZoom] = useState(1)
  const [octave, setOctave] = useState(0)
  const [showFullRange, setShowFullRange] = useState(false)
  const pitchRange = useMemo(
    () =>
      score.events.reduce(
        ([min, max], event) =>
          event.pitch === undefined
            ? [min, max]
            : [Math.min(min, event.pitch), Math.max(max, event.pitch)],
        [127, 0],
      ),
    [score],
  )
  const [alternate, setAlternate] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => audio.stop(), [])
  useEffect(() => {
    audio.setMix(mix)
  }, [mix])
  const currentSection = score.sections[section]
  const displayTick = tick < 0 ? (currentSection?.start ?? 0) : tick
  const liveSection = score.sections.find(
    (s) => displayTick >= s.start && displayTick < s.end,
  )
  const visibleSection = playing && liveSection ? liveSection : currentSection
  const visibleIndex = score.sections.findIndex(
    (s) => s.id === visibleSection?.id,
  )
  const chordIndex = score.chords.findIndex(
    (c) => displayTick >= c.start && displayTick < c.start + c.duration,
  )
  const chord = score.chords[chordIndex]
  const low = showFullRange
    ? Math.min(prefs.low, pitchRange[0])
    : prefs.low + octave * 12
  const high = showFullRange
    ? Math.max(prefs.high, pitchRange[1])
    : prefs.high + octave * 12
  const alternative = chord && fitVoicing(chord.pitches, low, high, chord.root)
  const chordPitches =
    alternate && alternative ? alternative : (chord?.pitches ?? [])
  const fingerPairs = (alternate ? [] : chordPitches).map(
    (p, i) => [p, chord?.fingering?.[i]] as const,
  )
  const fingers = prefs.fingers
    ? Object.fromEntries(
        [
          ...fingerPairs,
          ...score.events
            .filter(
              (e) =>
                'finger' in e &&
                e.pitch !== undefined &&
                e.track === selected &&
                e.start <= displayTick &&
                e.start + e.duration > displayTick,
            )
            .map((e) => [e.pitch!, e.finger] as const),
        ].filter(
          (p): p is readonly [number, number] => typeof p[1] === 'number',
        ),
      )
    : {}
  const outOfRange = chord?.pitches.filter((p) => p < low || p > high) ?? []
  const hasSolo = Object.values(mix).some((track) => track.solo)
  const audible = (id: string) => {
    const state = mix[id] ?? defaultMix
    return !state.muted && state.volume > 0 && (!hasSolo || state.solo)
  }
  const soundingByTrack = new Map<string, Set<string>>()
  const playingTracks = new Map<number, Song['tracks']>()
  if (playing && tick >= 0) {
    const pitchesByTrack = new Map<string, Set<number>>()
    for (const event of chordPlayback.current ? chordEvents : score.events) {
      if (event.start > tick) break
      if (
        event.velocity === 0 ||
        event.start + event.duration <= tick ||
        !audible(event.track)
      )
        continue
      const names = soundingByTrack.get(event.track) ?? new Set<string>()
      names.add(
        event.pitch !== undefined
          ? pitchName(event.pitch)
          : (event.voice ?? ''),
      )
      soundingByTrack.set(event.track, names)
      if (event.pitch === undefined) continue
      const pitches = pitchesByTrack.get(event.track) ?? new Set<number>()
      pitches.add(event.pitch)
      pitchesByTrack.set(event.track, pitches)
    }
    for (const track of song.tracks) {
      for (const pitch of pitchesByTrack.get(track.id) ?? []) {
        const tracks = playingTracks.get(pitch) ?? []
        tracks.push(track)
        playingTracks.set(pitch, tracks)
      }
    }
  }
  const selectedEvents = score.events.filter(
    (e) => e.track === selected && e.pitch !== undefined,
  )
  const bpm = (song.bpm * tempo) / 100
  const beatTicks = 1920 / song.timeSignature[1]
  const bar = Math.floor(displayTick / score.bar)
  const beat = Math.floor((displayTick % score.bar) / beatTicks)
  const updateTick = (value: number) => {
    tickRef.current = value
    setTick(value)
  }
  const start = (
    position = displayTick,
    speed = tempo,
    loopOn = loop,
    targetSection = section,
    targetBar: number | null = barLoop ?? null,
    countIn = count,
    chordsOnly = chordPlayback.current,
  ) => {
    const range = score.sections[targetSection]
    if (!range) return
    const begin =
      targetBar !== null ? targetBar * score.bar : loopOn ? range.start : 0
    const end =
      targetBar !== null ? begin + score.bar : loopOn ? range.end : score.length
    const from = position >= begin && position < end ? position : begin
    // A running loop always repeats the whole selected range.
    const playFrom = from
    chordPlayback.current = chordsOnly
    setError('')
    setPlaying(true)
    updateTick(playFrom)
    void audio
      .play({
        events: chordsOnly ? chordEvents : score.events,
        bpm: (song.bpm * speed) / 100,
        start: begin,
        position: playFrom,
        end,
        loop: loopOn || targetBar !== null,
        metronome,
        countIn: countIn ? song.timeSignature[0] : 0,
        beatTicks,
        beatsPerBar: song.timeSignature[0],
        onTick: updateTick,
        onEnd: () => {
          setPlaying(false)
          updateTick(begin)
          setSection(targetSection)
        },
      })
      .catch((cause: unknown) => {
        console.error(cause)
        setPlaying(false)
        setError(
          'Audio could not start. Check your browser audio settings and try again.',
        )
      })
  }
  const stop = (reset = false) => {
    audio.stop()
    setPlaying(false)
    if (reset)
      updateTick(
        barLoop !== undefined
          ? barLoop * score.bar
          : (currentSection?.start ?? 0),
      )
    else if (tickRef.current < 0) updateTick(currentSection?.start ?? 0)
  }
  const seek = (i: number, position = score.sections[i]?.start ?? 0) => {
    if (!score.sections[i]) return
    setSection(i)
    setBarLoop(undefined)
    setAlternate(false)
    if (playing) start(position, tempo, loop, i, null, false)
    else updateTick(position)
  }
  const toggleLoop = () => {
    const next = !loop && barLoop === undefined
    setLoop(next)
    setBarLoop(undefined)
    if (playing) {
      const target = Math.max(
        0,
        score.sections.findIndex(
          (s) => displayTick >= s.start && displayTick < s.end,
        ),
      )
      setSection(target)
      start(Math.max(0, tickRef.current), tempo, next, target, null, false)
    }
  }
  const chooseBar = (i: number) => {
    const next = barLoop === i ? undefined : i
    const target = score.sections.findIndex(
      (s) => i * score.bar >= s.start && i * score.bar < s.end,
    )
    setBarLoop(next)
    setSection(target)
    setLoop(false)
    if (playing) {
      if (next === undefined) {
        start(Math.max(0, tickRef.current), tempo, false, target, null, false)
        return
      }
      start(i * score.bar, tempo, false, target, next, false)
    } else updateTick(i * score.bar)
  }
  const channel = (id: string, update: Partial<typeof defaultMix>) =>
    setMix((old) => ({
      ...old,
      [id]: { ...(old[id] ?? defaultMix), ...update },
    }))
  const practiceEvent = (direction: number) => {
    const starts = [
      ...new Set(
        (tab === 'Chords' ? score.chords : selectedEvents).map((e) => e.start),
      ),
    ]
    const target =
      direction > 0
        ? (starts.find((t) => t > displayTick) ?? starts[0])
        : (starts.findLast((t) => t < displayTick) ?? starts.at(-1))
    if (target === undefined) return
    stop()
    setAlternate(false)
    updateTick(target)
    setSection(
      score.sections.findIndex((s) => target >= s.start && target < s.end),
    )
    const notes =
      tab === 'Chords'
        ? score.chords
            .filter((c) => c.start === target)
            .flatMap((c) => c.pitches)
        : selectedEvents.filter((e) => e.start === target).map((e) => e.pitch!)
    void audio.preview([...new Set(notes)]).catch(() => {})
  }
  const details = (
    <div className="details-grid">
      {song.tracks.map((track) => (
        <article
          className="detail-card"
          key={track.id}
          style={{ borderTopColor: track.color }}
        >
          <h3>{track.name}</h3>
          <p>
            {track.role}{' '}
            {track.octave !== undefined && '· Octave ' + track.octave}
          </p>
          <dl>
            {[
              ['Suggested preset', track.preset],
              ['Alternative preset', track.alternatePreset],
              ['Sound', track.sound],
              ['Loop length', track.loopBars && track.loopBars + ' bars'],
              ['Quantization', track.quantization],
              ['Recording', track.recording],
              ['SLOOP', track.sloop],
            ]
              .filter(([, value]) => value)
              .map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          {mode === 'Produce' && (
            <label className="check">
              <input
                type="checkbox"
                checked={produced.includes(track.id)}
                onChange={() => onProduce(track.id)}
              />{' '}
              Track configured and practiced
            </label>
          )}
        </article>
      ))}
    </div>
  )

  return (
    <div className="studio">
      <div className="breadcrumb">
        <button onClick={onLibrary}>Song Library</button>
        <ChevronRight size={13} />
        <span>{song.title}</span>
      </div>
      <header className="song-header">
        <div className="song-art" aria-hidden="true">
          {song.artwork ? (
            <img
              alt=""
              src={song.artwork}
              onError={(e) => (e.currentTarget.hidden = true)}
            />
          ) : (
            <svg viewBox="0 0 80 80">
              <defs>
                <pattern
                  id="art-lines"
                  width="4"
                  height="4"
                  patternUnits="userSpaceOnUse"
                >
                  <path d="M0 0H4" stroke="#311d26" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="80" height="80" fill="#35252c" />
              <circle cx="42" cy="35" r="24" fill="#dd865b" />
              <path d="M0 56L16 40 29 51 46 28 80 61V80H0Z" fill="#241d25" />
              <path
                d="M0 65L17 54 27 58 44 47 56 60 80 50V80H0Z"
                fill="#624347"
              />
              <rect
                width="80"
                height="80"
                fill="url(#art-lines)"
                opacity=".38"
              />
            </svg>
          )}
        </div>
        <div className="song-title">
          <div className="title-line">
            <h1>{song.title}</h1>
            <span className={'badge ' + song.verification}>
              {song.verification === 'original'
                ? 'Original demo'
                : song.verification}
            </span>
          </div>
          <p>
            {song.artist}
            {song.album && <span> · {song.album}</span>}
          </p>
        </div>
        <div className="song-actions">
          <button className="button" aria-label="Edit song" onClick={onEdit}>
            <Pencil size={15} /> <span>Edit song</span>
          </button>
          <button
            className="icon-button button"
            title="Export song"
            aria-label="Export song"
            onClick={onExport}
          >
            <Download size={16} />
          </button>
        </div>
      </header>
      <div className="song-meta">
        <span>
          <Clock3 size={14} />{' '}
          {song.sections.length ? song.bpm + ' BPM' : 'BPM pending'}
        </span>
        <span>
          <Music2 size={14} /> {song.key || 'Key pending'}
        </span>
        <span>{song.timeSignature.join('/')}</span>
        <span>
          <Layers3 size={14} /> {song.tracks.length} tracks
        </span>
        <span className="difficulty">
          <i /> {song.difficulty}
        </span>
      </div>
      {song.uncertainty && (
        <details className="notice">
          <summary>Arrangement notes</summary>
          <p style={{ whiteSpace: 'pre-line' }}>{song.uncertainty}</p>
        </details>
      )}
      {!score.sections.length ? (
        <div className="empty">
          <Music2 size={32} />
          <h2>Ready for an arrangement</h2>
          <p>
            Add sections and notes in the editor, or replace this draft by
            importing an arrangement with the same song ID.
          </p>
          <button className="button accent" onClick={onEdit}>
            <Pencil size={15} /> Edit arrangement
          </button>
        </div>
      ) : (
        <>
          <div className="workstation panel">
            <div className="modebar">
              <div className="mode-tabs" aria-label="Learning mode">
                {Object.entries(modeIcons).map(([name, Icon]) => (
                  <button
                    key={name}
                    className={mode === name ? 'selected' : ''}
                    onClick={() => setMode(name as keyof typeof modeIcons)}
                  >
                    <Icon size={15} />
                    {name}
                  </button>
                ))}
              </div>
              <span className="practice-progress">
                {
                  practiced.filter((id) =>
                    score.sections.some((s) => s.id === id),
                  ).length
                }
                /{score.sections.length} sections practiced
              </span>
            </div>
            <div className="transport" aria-label="Transport">
              <div className="transport-buttons">
                <button
                  className="icon-button"
                  title="Previous section"
                  aria-label="Previous section"
                  disabled={visibleIndex <= 0}
                  onClick={() => seek(visibleIndex - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  className="icon-button play"
                  title={playing ? 'Pause' : 'Play'}
                  aria-label={playing ? 'Pause' : 'Play'}
                  onClick={() =>
                    playing
                      ? stop()
                      : start(
                          displayTick,
                          tempo,
                          loop,
                          section,
                          barLoop ?? null,
                          count,
                          false,
                        )
                  }
                >
                  {playing ? (
                    <Pause size={18} fill="currentColor" />
                  ) : (
                    <Play size={18} fill="currentColor" />
                  )}
                </button>
                <button
                  className="icon-button"
                  title="Stop"
                  aria-label="Stop"
                  onClick={() => stop(true)}
                >
                  <Square size={15} fill="currentColor" />
                </button>
                <button
                  className="icon-button"
                  title="Next section"
                  aria-label="Next section"
                  disabled={visibleIndex === score.sections.length - 1}
                  onClick={() => seek(visibleIndex + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="time-readout">
                <b>
                  {tick < 0
                    ? '– ' + Math.ceil(-tick / beatTicks)
                    : String(bar + 1).padStart(2, '0') +
                      ' : ' +
                      String(beat + 1).padStart(2, '0')}
                </b>
                <small>BAR / BEAT</small>
              </div>
              <label className="tempo-control">
                <span>
                  <b>{Number(bpm.toFixed(1))} BPM</b>
                  <small>{tempo}%</small>
                </span>
                <input
                  aria-label="Practice tempo"
                  type="range"
                  min="25"
                  max="150"
                  value={tempo}
                  onChange={(e) => {
                    const v = +e.target.value
                    setTempo(v)
                    if (playing)
                      start(
                        Math.max(0, tickRef.current),
                        v,
                        loop,
                        section,
                        barLoop ?? null,
                        false,
                      )
                  }}
                />
              </label>
              <div className="transport-tools">
                <button
                  className={'button ' + (metronome ? 'enabled' : '')}
                  title="Metronome"
                  aria-label="Metronome"
                  aria-pressed={metronome}
                  onClick={() => {
                    setMetronome(!metronome)
                    audio.configure({ metronome: !metronome })
                  }}
                >
                  <Timer size={16} />
                  <span>Click</span>
                </button>
                <button
                  className={'button ' + (count ? 'enabled' : '')}
                  aria-pressed={count}
                  onClick={() => setCount(!count)}
                >
                  <span className="count-icon">1·2</span>
                  <span>Count-in</span>
                </button>
                <button
                  className={
                    'button ' + (loop || barLoop !== undefined ? 'enabled' : '')
                  }
                  aria-pressed={loop || barLoop !== undefined}
                  onClick={toggleLoop}
                >
                  <Repeat2 size={16} />
                  <span>Loop</span>
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="notice">
                {error}
              </p>
            )}
            <div className="workspace-tabs" aria-label="Studio view">
              {tabs.map(({ name, icon: Icon }) => (
                <button
                  className={tab === name ? 'selected' : ''}
                  key={name}
                  onClick={() => setTab(name)}
                >
                  <Icon size={15} />
                  {name}
                </button>
              ))}
            </div>
            {tab === 'Arrangement' && (
              <div className="timeline-scroll">
                <div
                  className="timeline-grid"
                  style={{
                    gridTemplateColumns: `180px minmax(${(score.length / score.bar) * clipWidth}px, 1fr)`,
                  }}
                >
                  <div className="track-label section-caption">
                    TRACKS <span>M / S</span>
                  </div>
                  <div className="sections">
                    {score.sections.map((s, i) => (
                      <button
                        key={s.id}
                        className={i === visibleIndex ? 'current' : ''}
                        style={{ flex: s.bars }}
                        onClick={() => seek(i)}
                      >
                        {s.name}
                        <span>{s.bars} bars</span>
                      </button>
                    ))}
                  </div>
                  <div className="track-label ruler-label">BARS</div>
                  <div
                    className="ruler"
                    style={{
                      gridTemplateColumns: `repeat(${score.length / score.bar},1fr)`,
                    }}
                  >
                    {Array.from(
                      { length: score.length / score.bar },
                      (_, i) => (
                        <button
                          key={i}
                          aria-label={'Loop bar ' + (i + 1)}
                          aria-current={i === bar ? 'true' : undefined}
                          className={barLoop === i ? 'enabled' : ''}
                          onClick={() => chooseBar(i)}
                        >
                          {i + 1}
                        </button>
                      ),
                    )}
                  </div>
                  {song.tracks.map((track) => {
                    const m = mix[track.id] ?? defaultMix
                    return (
                      <div className="track-row" key={track.id}>
                        <div
                          className={
                            'track-label track-info ' +
                            (selected === track.id ? 'selected-track' : '') +
                            (soundingByTrack.has(track.id)
                              ? ' track-sounding'
                              : '')
                          }
                          style={
                            { '--track': track.color } as React.CSSProperties
                          }
                        >
                          <button
                            title={'Select ' + track.name}
                            className="track-name"
                            onClick={() => setSelected(track.id)}
                          >
                            <i />
                            <span>{track.name}</span>
                          </button>
                          <button
                            className={'tiny ' + (m.muted ? 'enabled' : '')}
                            aria-label={'Mute ' + track.name}
                            aria-pressed={m.muted}
                            onClick={() =>
                              channel(track.id, { muted: !m.muted })
                            }
                          >
                            M
                          </button>
                          <button
                            className={'tiny ' + (m.solo ? 'enabled' : '')}
                            aria-label={'Solo ' + track.name}
                            aria-pressed={m.solo}
                            onClick={() => channel(track.id, { solo: !m.solo })}
                          >
                            S
                          </button>
                          <label
                            className="track-volume"
                            title={'Volume ' + track.name}
                          >
                            {m.muted ? (
                              <VolumeX size={12} />
                            ) : (
                              <Volume2 size={12} />
                            )}
                            <input
                              aria-label={'Volume ' + track.name}
                              type="range"
                              min="0"
                              max="1"
                              step=".05"
                              value={m.volume}
                              onChange={(e) =>
                                channel(track.id, { volume: +e.target.value })
                              }
                            />
                          </label>
                        </div>
                        <div
                          className={
                            'track-lane ' + (!audible(track.id) ? 'dimmed' : '')
                          }
                          style={{
                            backgroundSize: `${(100 * score.bar) / score.length}% 100%`,
                          }}
                        >
                          {score.clips
                            .filter((c) => c.trackId === track.id)
                            .map((c, i) => (
                              <button
                                key={i}
                                className="clip"
                                style={
                                  {
                                    left: `${(100 * c.start) / score.length}%`,
                                    width: `calc(${(100 * c.pattern.length) / score.length}% - 4px)`,
                                    '--track': track.color,
                                  } as React.CSSProperties
                                }
                                onClick={() => {
                                  setSelected(track.id)
                                  seek(
                                    score.sections.findIndex(
                                      (s) => s.id === c.sectionId,
                                    ),
                                    c.start,
                                  )
                                }}
                              >
                                <span>{c.pattern.name}</span>
                                <svg
                                  viewBox="0 0 200 25"
                                  preserveAspectRatio="none"
                                  aria-hidden="true"
                                >
                                  {c.pattern.notes.map((n, j) => (
                                    <rect
                                      key={j}
                                      x={(n.start / c.pattern.length) * 200}
                                      y={19 - (n.pitch % 16)}
                                      width={Math.max(
                                        1,
                                        (n.duration / c.pattern.length) * 200,
                                      )}
                                      height="2"
                                    />
                                  ))}
                                  {c.pattern.chords.flatMap((n, j) =>
                                    n.pitches.map((p, k) => (
                                      <rect
                                        key={j + '-' + k}
                                        x={(n.start / c.pattern.length) * 200}
                                        y={20 - (p % 19)}
                                        width={Math.max(
                                          1,
                                          (n.duration / c.pattern.length) *
                                            200 -
                                            4,
                                        )}
                                        height="2"
                                      />
                                    )),
                                  )}
                                  {c.pattern.hits.map((n, j) => (
                                    <rect
                                      key={j}
                                      x={(n.start / c.pattern.length) * 200}
                                      y={drumVoice[n.voice] * 3 + 2}
                                      width="2"
                                      height="2"
                                    />
                                  ))}
                                </svg>
                              </button>
                            ))}
                          <i
                            className="playhead"
                            style={{
                              left: `${(displayTick / score.length) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            {tab === 'Chords' && (
              <div className="view-content">
                <div className="view-heading">
                  <h2>Chord progression</h2>
                  <div className="button-group">
                    <button
                      className="button"
                      onClick={() => practiceEvent(-1)}
                    >
                      Previous chord
                    </button>
                    <button className="button" onClick={() => practiceEvent(1)}>
                      Next chord
                    </button>
                    <button
                      className="button"
                      onClick={() =>
                        playing
                          ? stop()
                          : start(
                              displayTick,
                              tempo,
                              loop,
                              section,
                              barLoop ?? null,
                              count,
                              true,
                            )
                      }
                    >
                      {' '}
                      {playing ? 'Pause progression' : 'Play progression'}
                    </button>
                  </div>
                </div>
                <div className="chord-list">
                  {score.chords.map((c, i) => (
                    <button
                      key={i}
                      className={
                        'chord-card ' + (i === chordIndex ? 'selected' : '')
                      }
                      onClick={() => {
                        stop()
                        setAlternate(false)
                        updateTick(c.start)
                        setSection(
                          score.sections.findIndex(
                            (s) => c.start >= s.start && c.start < s.end,
                          ),
                        )
                        void audio.preview(c.pitches).catch(() => {})
                      }}
                    >
                      <strong>{c.symbol}</strong>
                      <span>
                        {c.pitches.map((p) => (
                          <b
                            className={
                              i > 0 && !score.chords[i - 1].pitches.includes(p)
                                ? 'changed'
                                : ''
                            }
                            key={p}
                          >
                            {pitchName(p)}{' '}
                          </b>
                        ))}
                      </span>
                      <small>
                        {c.duration / beatTicks} beats ·{' '}
                        {c.inversion
                          ? 'Inversion ' + c.inversion
                          : 'Root position'}
                      </small>
                      {c.fingering && (
                        <small>Fingers {c.fingering.join(' · ')}</small>
                      )}
                    </button>
                  ))}
                </div>
                {!score.chords.length && (
                  <p>No chord voicings in this arrangement.</p>
                )}
                {chord?.explanation && (
                  <p className="theory">{chord.explanation}</p>
                )}
              </div>
            )}
            {tab === 'Piano Roll' && (
              <div className="view-content">
                <div className="view-heading">
                  <h2>Piano roll</h2>
                  <div className="button-group">
                    <select
                      aria-label="Piano roll track"
                      value={selected}
                      onChange={(e) => setSelected(e.target.value)}
                    >
                      {song.tracks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className="icon-button button"
                      aria-label="Zoom out"
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                    >
                      <Minus size={14} />
                    </button>
                    <button
                      className="icon-button button"
                      aria-label="Zoom in"
                      onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      className="button"
                      onClick={() => practiceEvent(-1)}
                    >
                      Previous
                    </button>
                    <button className="button" onClick={() => practiceEvent(1)}>
                      Step
                    </button>
                  </div>
                </div>
                <PianoRoll
                  events={selectedEvents}
                  barTicks={score.bar}
                  beatTicks={beatTicks}
                  length={score.length}
                  tick={displayTick}
                  zoom={zoom}
                  barLoop={barLoop}
                  chooseBar={chooseBar}
                  color={
                    song.tracks.find((t) => t.id === selected)?.color ??
                    '#ef9866'
                  }
                />
              </div>
            )}
            {tab === 'Drums' && (
              <div className="view-content">
                <StudioDrums
                  key={visibleSection?.id}
                  song={song}
                  score={score}
                  section={visibleSection?.id}
                  liveSection={liveSection?.id}
                  tick={displayTick}
                  playing={playing}
                  onSave={(value) => {
                    stop()
                    onSave(value)
                  }}
                />
              </div>
            )}
            {tab === 'Track Details' && (
              <div className="view-content">
                <p className="theory">
                  Browser playback uses synthesized approximations. Choose
                  sounds on your FM-1 by ear and use verified presets when
                  available.
                </p>
                {details}
              </div>
            )}
            <div className="studio-status">
              <span>
                <i />{' '}
                {playing ? (tick < 0 ? 'Counting in' : 'Playing') : 'Ready'}{' '}
                <span className="muted">
                  · {liveSection?.name ?? currentSection?.name}
                </span>
              </span>
              <button
                onClick={() => visibleSection && onPractice(visibleSection.id)}
              >
                {practiced.includes(visibleSection?.id ?? '')
                  ? '✓ Section practiced'
                  : 'Mark section practiced'}
              </button>
            </div>
          </div>
          {mode === 'Produce' ? (
            <section className="panel teaching">
              <h2>Recreate the arrangement</h2>
              <ol>
                <li>
                  <b>Record loops.</b> Set the tempo, practice the shortest
                  repeating part, and record a clean pass. Listen through the
                  loop boundary.
                </li>
                <li>
                  <b>Play live.</b> Isolate the lead and rehearse its entry with
                  the metronome before playing against the loops.
                </li>
                <li>
                  <b>Organize in SLOOP.</b> Group loops by song section using
                  the workflow for your installed version. Rehearse how you move
                  from one section to the next.
                </li>
              </ol>
              {details}
            </section>
          ) : (
            <section className="panel key-panel">
              <div className="view-heading">
                <div className="keyboard-heading">
                  <KeyIcon size={18} />
                  <div>
                    <h2>Keyboard</h2>
                    <p>
                      {pitchName(low)} – {pitchName(high)} · Tap any key to hear
                      it
                    </p>
                  </div>
                </div>
                <div className="button-group">
                  <button
                    className="button"
                    aria-pressed={showFullRange}
                    onClick={() => setShowFullRange((shown) => !shown)}
                  >
                    Full song range
                  </button>
                  <button
                    className="icon-button button"
                    aria-label="Shift keyboard down an octave"
                    disabled={showFullRange || low < 12}
                    onClick={() => setOctave((o) => o - 1)}
                  >
                    <Minus size={14} />
                  </button>
                  <span className="octave-label">
                    OCT {octave > 0 ? '+' : ''}
                    {octave}
                  </span>
                  <button
                    className="icon-button button"
                    aria-label="Shift keyboard up an octave"
                    disabled={showFullRange || high > 115}
                    onClick={() => setOctave((o) => o + 1)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              {chord && (
                <div className="keyboard-chord">
                  <strong>{chord.symbol}</strong>
                  <span>{chordPitches.map(pitchName).join(' · ')}</span>
                  <button
                    className="button"
                    onClick={() =>
                      void audio.preview(chordPitches).catch(() => {})
                    }
                  >
                    <Play size={13} /> Hear chord
                  </button>
                  {alternative && (outOfRange.length > 0 || alternate) && (
                    <button
                      className="button"
                      onClick={() => setAlternate((a) => !a)}
                    >
                      {alternate ? 'Original voicing' : 'Fit voicing to range'}
                    </button>
                  )}
                </div>
              )}
              {!alternate && outOfRange.length > 0 && (
                <p className="range-notice">
                  Outside the displayed range ·{' '}
                  {outOfRange.map(pitchName).join(', ')}. Shift the keyboard or
                  try a fitted voicing.
                </p>
              )}
              <Keyboard
                low={low}
                high={high}
                playingTracks={playingTracks}
                chord={playing ? [] : chordPitches}
                root={chord?.root}
                fingers={
                  playing
                    ? Object.fromEntries(
                        Object.entries(fingers).filter(([pitch]) =>
                          playingTracks.has(+pitch),
                        ),
                      )
                    : fingers
                }
              />
              <div className="live-tracks">
                <strong>
                  {tick < 0 ? 'Count-in' : `Bar ${bar + 1} · Beat ${beat + 1}`}
                </strong>
                <ul aria-label="Keyboard track colors">
                  {song.tracks.map((track) => {
                    const notes = soundingByTrack.get(track.id)
                    return (
                      <li
                        key={track.id}
                        data-sounding={!!notes}
                        style={
                          { '--track': track.color } as React.CSSProperties
                        }
                      >
                        <i aria-hidden="true" />
                        <span>{track.name}</span>
                        {notes && <small>{[...notes].join(' · ')}</small>}
                      </li>
                    )
                  })}
                </ul>
              </div>
            </section>
          )}
          {mode === 'Learn' && (
            <section className="panel teaching">
              <h2>
                <CircleHelp size={17} /> Listening guide
              </h2>
              <p>
                {chord?.explanation ??
                  'Start with the chord shapes. Play the notes together, then try the bass and melody separately.'}
              </p>
              <p>
                Finger numbers start at the thumb (1) and end at the little
                finger (5). Count each beat evenly, then split it into four
                parts with “1 e & a”.
              </p>
            </section>
          )}
          {mode === 'Practice' && (
            <section className="panel teaching">
              <h2>
                <Headphones size={17} /> Practice a section
              </h2>
              <p>
                Choose a section, turn on Loop, and lower the tempo. Use the
                track M and S controls to mute or solo parts.
              </p>
              <div className="button-group">
                <button className="button" onClick={() => practiceEvent(-1)}>
                  Previous event
                </button>
                <button className="button" onClick={() => practiceEvent(1)}>
                  Next event
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

export function PianoRoll({
  events,
  barTicks,
  beatTicks,
  length,
  tick,
  zoom,
  barLoop,
  chooseBar,
  color,
}: {
  events: ReturnType<typeof arrangement>['events']
  barTicks: number
  beatTicks: number
  length: number
  tick: number
  zoom: number
  barLoop?: number
  chooseBar: (i: number) => void
  color: string
}) {
  if (!events.length) return <p>No pitched notes for this track.</p>
  const lower = events.reduce((low, e) => Math.min(low, e.pitch!), 127)
  const upper = events.reduce((high, e) => Math.max(high, e.pitch!), 0)
  const pitches = Array.from({ length: upper - lower + 1 }, (_, i) => upper - i)
  const pxPerTick = (88 * zoom) / barTicks
  const width = length * pxPerTick
  const height = pitches.length * 19
  return (
    <div className="roll-scroll">
      <div style={{ width: width + 48 }}>
        <div className="roll-ruler">
          {Array.from({ length: Math.ceil(length / barTicks) }, (_, i) => (
            <button
              className={i === barLoop ? 'enabled' : ''}
              key={i}
              style={{ width: barTicks * pxPerTick }}
              onClick={() => chooseBar(i)}
            >
              Bar {i + 1}
            </button>
          ))}
        </div>
        <svg
          className="roll-svg"
          width={width + 48}
          height={height}
          aria-label="Note pitches and durations"
        >
          <defs>
            <pattern
              id="beat-grid"
              x={48}
              width={beatTicks * pxPerTick}
              height="19"
              patternUnits="userSpaceOnUse"
            >
              <path d="M0 0V19M0 0H80" stroke="#353337" strokeWidth="1" />
              <path
                d={`M${(beatTicks * pxPerTick) / 2} 0V19`}
                stroke="#29282b"
              />
            </pattern>
          </defs>
          <rect x="48" width={width} height={height} fill="url(#beat-grid)" />
          {pitches.map((p, i) => (
            <text key={p} x="7" y={i * 19 + 13}>
              {pitchName(p)}
            </text>
          ))}
          {events.map((e, i) => (
            <rect
              key={i}
              x={48 + e.start * pxPerTick}
              y={(upper - e.pitch!) * 19 + 2}
              width={Math.max(1, e.duration * pxPerTick - 1)}
              height="15"
              fill={color}
              rx="2"
            >
              <title>{pitchName(e.pitch!)}</title>
            </rect>
          ))}
          <line
            x1={48 + tick * pxPerTick}
            x2={48 + tick * pxPerTick}
            y1={0}
            y2={height}
            stroke="#ffad79"
            strokeWidth={2}
          />
        </svg>
      </div>
    </div>
  )
}

function StudioDrums({
  song,
  score,
  section,
  liveSection,
  tick,
  playing,
  onSave,
}: {
  song: Song
  score: ReturnType<typeof arrangement>
  section?: string
  liveSection?: string
  tick: number
  playing: boolean
  onSave: (song: Song) => void
}) {
  const drumClips = score.clips.filter(
    (c) => c.sectionId === section && c.track.role === 'Drums',
  )
  const [choice, setChoice] = useState(0)
  const clip = drumClips[choice]
  if (!clip) return <p>This section has no drum clips.</p>
  const update = (fields: Partial<typeof clip.pattern>) =>
    onSave({
      ...song,
      patterns: song.patterns.map((p) =>
        p.id === clip.pattern.id ? { ...p, ...fields } : p,
      ),
    })
  return (
    <>
      <label className="inline-field">
        Pattern{' '}
        <select value={choice} onChange={(e) => setChoice(+e.target.value)}>
          {drumClips.map((c, i) => (
            <option key={i} value={i}>
              {c.pattern.name}
            </option>
          ))}
        </select>
      </label>
      <label className="inline-field drum-swing">
        Swing{' '}
        <input
          aria-label="Pattern swing"
          type="range"
          min="0"
          max="100"
          value={clip.pattern.swing ?? 0}
          onChange={(e) => update({ swing: +e.target.value })}
        />
        {clip.pattern.swing ?? 0}%
      </label>
      <DrumGrid
        key={clip.pattern.id}
        hits={clip.pattern.hits}
        timeSignature={song.timeSignature}
        length={clip.pattern.length}
        tick={playing && liveSection === section ? tick - clip.start : -1}
        onChange={(hits) => update({ hits })}
      />
    </>
  )
}
