import { useEffect, useState } from 'react'
import { AudioLines, Play, Square, Volume2 } from 'lucide-react'
import { audio } from '../audio/engine'
import { swungTick } from '../music/arrangement'
import { voices, type Pattern, type Voice } from '../schemas/song'

type Hit = Pattern['hits'][number]
const stepTicks = 120
const beatLabels = ['', 'e', '&', 'a']
const preset: Hit[] = voices.flatMap((voice, i) =>
  [[0, 8], [4, 12], [], [0, 2, 4, 6, 8, 10, 12, 14], [], []][i].map((step) => ({
    voice,
    start: step * stepTicks,
    velocity: i < 2 ? 0.85 : 0.6,
  })),
)
const colors = [
  '#f48d72',
  '#b897ef',
  '#e5bc6d',
  '#6fd1ac',
  '#78b5e4',
  '#da92bb',
]

export function DrumGrid({
  hits,
  length,
  tick,
  onChange,
  bars,
  onBars,
  timeSignature = [4, 4],
}: {
  hits: Hit[]
  length: number
  tick: number
  onChange?: (hits: Hit[]) => void
  bars?: number
  onBars?: (bars: number) => void
  timeSignature?: readonly [number, number]
}) {
  const [steps, setSteps] = useState(16)
  const [page, setPage] = useState(0)
  const [velocity, setVelocity] = useState(0.8)
  const [editing, setEditing] = useState(false)
  const count = Math.ceil(length / stepTicks)
  const pages = Math.ceil(count / steps)
  const selectedPage = Math.min(page, pages - 1)
  const stepsPerBeat = 16 / timeSignature[1]
  const active = tick < 0 || tick >= length ? -1 : Math.floor(tick / stepTicks)
  const start = selectedPage * steps
  const columns = Math.min(count - start, steps)
  const stepHits = new Map<string, Hit>()
  for (const hit of hits) {
    const step = Math.floor(hit.start / stepTicks)
    if (step < start || step >= start + columns) continue
    const key = `${hit.voice}:${step}`
    if (!stepHits.has(key) || hit.start === step * stepTicks)
      stepHits.set(key, hit)
  }
  const toggle = (voice: Voice, step: number, old?: Hit) => {
    const position = old?.start ?? step * stepTicks
    let next = old ? hits.filter((hit) => hit !== old) : hits
    if (!old || editing) {
      next = [...next, { voice, start: position, velocity }].sort(
        (a, b) => a.start - b.start,
      )
      void audio.preview([], voice, velocity).catch(() => {})
    }
    onChange?.(next)
  }
  return (
    <div className="drum-editor">
      <div className="drum-options">
        <label>
          Grid{' '}
          <select
            value={steps}
            onChange={(e) => {
              setSteps(+e.target.value)
              setPage(0)
            }}
          >
            <option value="16">16 steps</option>
            <option value="32">32 steps</option>
          </select>
        </label>
        {onBars && (
          <label>
            Bars{' '}
            <select value={bars} onChange={(e) => onBars(+e.target.value)}>
              {[1, 2, 3, 4, 8].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Page{' '}
          <select
            value={selectedPage}
            onChange={(e) => setPage(+e.target.value)}
          >
            {Array.from({ length: pages }, (_, i) => (
              <option key={i} value={i}>
                {i + 1} / {pages}
              </option>
            ))}
          </select>
        </label>
        {onChange && (
          <>
            <label>
              Velocity{' '}
              <input
                aria-label="Step velocity"
                type="range"
                min=".05"
                max="1"
                step=".05"
                value={velocity}
                onChange={(e) => setVelocity(+e.target.value)}
              />{' '}
              <span>{Math.round(100 * velocity)}%</span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={editing}
                onChange={(e) => setEditing(e.target.checked)}
              />{' '}
              Paint velocity
            </label>
          </>
        )}
        {active >= 0 && Math.floor(active / steps) !== selectedPage && (
          <button
            className="button"
            onClick={() => setPage(Math.floor(active / steps))}
          >
            Show playing page
          </button>
        )}
      </div>
      <div className="step-scroll">
        <div
          className="step-grid"
          style={{
            gridTemplateColumns: `118px repeat(${columns}, minmax(27px,1fr))`,
            minWidth: 118 + columns * 32,
          }}
        >
          <span className="step-heading">VOICE</span>
          {Array.from({ length: columns }, (_, i) => (
            <span
              key={i}
              className={
                'step-heading ' +
                ((start + i) % stepsPerBeat === 0 ? 'beat' : '')
              }
            >
              {(start + i) % stepsPerBeat === 0
                ? (((start + i) / stepsPerBeat) % timeSignature[0]) + 1
                : stepsPerBeat === 4
                  ? beatLabels[(start + i) % 4]
                  : '·'}
            </span>
          ))}
          {voices.map((voice, row) => (
            <div
              className="step-row"
              key={voice}
              style={{ '--track': colors[row] } as React.CSSProperties}
            >
              <button
                className="drum-voice"
                title={'Preview ' + voice}
                onClick={() =>
                  void audio.preview([], voice, velocity).catch(() => {})
                }
              >
                <Volume2 size={14} />
                {voice}
              </button>
              {Array.from({ length: columns }, (_, i) => {
                const step = start + i
                const hit = stepHits.get(`${voice}:${step}`)
                return (
                  <button
                    key={step}
                    className={`step ${hit ? 'on' : ''} ${(start + i) % stepsPerBeat === 0 ? 'downbeat' : ''} ${step === active ? 'playing-step' : ''}`}
                    aria-pressed={!!hit}
                    aria-label={voice + ' step ' + (step + 1)}
                    title={
                      hit
                        ? `Tick ${hit.start} · velocity ${Math.round(hit.velocity * 100)}%`
                        : undefined
                    }
                    style={
                      hit
                        ? ({
                            '--velocity': 0.36 + hit.velocity * 0.58,
                          } as React.CSSProperties)
                        : undefined
                    }
                    onClick={() => {
                      if (onChange) toggle(voice, step, hit)
                      else if (hit)
                        void audio
                          .preview([], voice, hit.velocity)
                          .catch(() => {})
                    }}
                    disabled={!onChange && !hit}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="muted">
        {onChange && timeSignature[1] === 4
          ? 'Count “1 e & a” across each group of four steps.'
          : 'One cell per sixteenth note. Hover a hit to see its exact tick and velocity.'}
      </p>
    </div>
  )
}

export function Drums() {
  const [hits, setHits] = useState<Hit[]>(() => {
    try {
      const saved = localStorage.getItem('drum-hits')
      return saved ? JSON.parse(saved) : preset
    } catch {
      return preset
    }
  })
  const [bars, setBars] = useState(
    () => Number(localStorage.getItem('drum-bars')) || 1,
  )
  const [bpm, setBpm] = useState(96)
  const [swing, setSwing] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [tick, setTick] = useState(-1)
  const [error, setError] = useState('')
  const length = bars * 1920
  useEffect(() => () => audio.stop(), [])
  useEffect(() => {
    localStorage.setItem('drum-hits', JSON.stringify(hits))
    localStorage.setItem('drum-bars', String(bars))
  }, [hits, bars])
  useEffect(() => {
    if (!playing) return
    audio.setMix({})
    void audio
      .play({
        events: hits
          .filter((h) => h.start < length)
          .map((h) => ({
            ...h,
            start: swungTick(h.start, swing, length),
            duration: 120,
            track: h.voice,
            role: 'Drums',
          })),
        bpm,
        start: 0,
        end: length,
        loop: true,
        metronome: false,
        countIn: 0,
        beatTicks: 480,
        onTick: setTick,
        onEnd: () => setPlaying(false),
      })
      .catch(() => {
        setPlaying(false)
        setError('Audio playback could not start.')
      })
    return () => audio.stop()
  }, [hits, bpm, swing, length, playing])
  return (
    <section>
      <div className="page-title">
        <AudioLines />
        <div>
          <h1>Drum Machine</h1>
          <p>Build a groove with six synthesized voices.</p>
        </div>
      </div>
      <div className="panel view-content">
        <div className="view-heading">
          <div className="button-group">
            <button
              className="button accent"
              onClick={() => {
                setError('')
                setPlaying(!playing)
                if (playing) setTick(-1)
              }}
            >
              {playing ? <Square size={15} /> : <Play size={15} />}{' '}
              {playing ? 'Stop pattern' : 'Play pattern'}
            </button>
            <button className="button" onClick={() => setHits([])}>
              Clear pattern
            </button>
            <button
              className="button"
              onClick={() => {
                setBars(1)
                setHits(preset)
              }}
            >
              Load example
            </button>
          </div>
          <div className="button-group">
            <label className="inline-field">
              BPM{' '}
              <input
                aria-label="Drum tempo"
                className="small-input"
                type="number"
                min="30"
                max="300"
                value={bpm}
                onChange={(e) =>
                  setBpm(Math.max(30, Math.min(300, +e.target.value)))
                }
              />
            </label>
            <label className="inline-field">
              Swing{' '}
              <input
                aria-label="Swing"
                type="range"
                min="0"
                max="100"
                value={swing}
                onChange={(e) => setSwing(+e.target.value)}
              />
              {swing}%
            </label>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <DrumGrid
          hits={hits}
          length={length}
          tick={tick}
          onChange={setHits}
          bars={bars}
          onBars={(n) => {
            setBars(n)
            setHits((h) => h.filter((x) => x.start < n * 1920))
          }}
        />
      </div>
    </section>
  )
}
