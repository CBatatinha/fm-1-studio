import { useEffect, useState } from 'react'
import { Dice5, ListMusic, Play, Square } from 'lucide-react'
import { audio } from '../audio/engine'
import { Keyboard } from '../components/Keyboard'
import {
  pitchClasses,
  pitchName,
  qualities,
  voicing,
  type Quality,
} from '../music/theory'
import type { Preferences } from './Studio'

const names = Object.keys(qualities) as Quality[]
const exercises = [
  {
    name: 'I–V–vi–IV in C major',
    chords: [
      [0, 'Major'],
      [7, 'Major'],
      [9, 'Minor'],
      [5, 'Major'],
    ],
  },
  {
    name: 'ii–V–I in C major',
    chords: [
      [2, 'Minor seventh'],
      [7, 'Dominant seventh'],
      [0, 'Major seventh'],
    ],
  },
  {
    name: 'i–VI–III–VII in A minor',
    chords: [
      [9, 'Minor'],
      [5, 'Major'],
      [0, 'Major'],
      [7, 'Major'],
    ],
  },
] as const

export function Chords({ prefs }: { prefs: Preferences }) {
  const [root, setRoot] = useState(0)
  const [quality, setQuality] = useState<Quality>('Major')
  const [octave, setOctave] = useState(3)
  const [inversion, setInversion] = useState(0)
  const [exercise, setExercise] = useState(0)
  const [active, setActive] = useState(-1)
  const [running, setRunning] = useState(false)
  const pitches = voicing(root, quality, octave, inversion)
  const fingers = Object.fromEntries(
    pitches.map((p, i) => [
      p,
      (pitches.length === 3 ? [1, 3, 5] : [1, 2, 3, 5])[i],
    ]),
  )
  useEffect(() => () => audio.stop(), [])
  const show = (r: number, q: Quality) => {
    setRoot(r)
    setQuality(q)
    setInversion(0)
  }
  const choose = (i: number) => {
    audio.stop()
    setRunning(false)
    setActive(i)
    const [r, q] = exercises[exercise].chords[i]
    show(r, q)
    void audio.preview(voicing(r, q, octave, 0)).catch(() => {})
  }
  const playExercise = () => {
    if (running) {
      audio.stop()
      setRunning(false)
      setActive(-1)
      return
    }
    const progression = exercises[exercise].chords
    audio.setMix({})
    setRunning(true)
    void audio
      .play({
        events: progression.flatMap(([r, q], i) =>
          voicing(r, q, octave, 0).map((pitch) => ({
            pitch,
            start: i * 1920,
            duration: 1740,
            velocity: 0.7,
            track: 'exercise',
            role: 'Chords',
          })),
        ),
        bpm: 85,
        start: 0,
        end: progression.length * 1920,
        loop: false,
        metronome: false,
        countIn: 0,
        beatTicks: 480,
        onTick: (tick) => {
          const i = Math.floor(tick / 1920)
          const c = progression[i]
          if (c) {
            setActive(i)
            show(c[0], c[1])
          }
        },
        onEnd: () => {
          setRunning(false)
          setActive(-1)
        },
      })
      .catch(() => setRunning(false))
  }
  return (
    <section>
      <div className="page-title">
        <ListMusic />
        <div>
          <h1>Chord Explorer</h1>
          <p>
            Build a chord, see its fingering and hear how its shape changes.
          </p>
        </div>
      </div>
      <div className="panel view-content explorer">
        <div className="field-grid">
          <label>
            Root
            <select value={root} onChange={(e) => setRoot(+e.target.value)}>
              {pitchClasses.map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Quality
            <select
              value={quality}
              onChange={(e) => show(root, e.target.value as Quality)}
            >
              {names.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Inversion
            <select
              value={inversion}
              onChange={(e) => setInversion(+e.target.value)}
            >
              {qualities[quality].intervals.map((_, i) => (
                <option key={i} value={i}>
                  {i ? 'Inversion ' + i : 'Root position'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Octave
            <select value={octave} onChange={(e) => setOctave(+e.target.value)}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="view-heading explorer-result">
          <div>
            <h2>
              {pitchClasses[root]} {quality.toLowerCase()}
            </h2>
            <p>
              {qualities[quality].formula} · {pitches.map(pitchName).join(', ')}
            </p>
          </div>
          <div className="button-group">
            <button
              className="button"
              onClick={() => {
                show(
                  Math.floor(Math.random() * 12),
                  names[Math.floor(Math.random() * names.length)],
                )
                setActive(-1)
              }}
            >
              <Dice5 size={16} /> Random chord
            </button>
            <button
              className="button accent"
              onClick={() => void audio.preview(pitches).catch(() => {})}
            >
              <Play size={16} /> Hear chord
            </button>
          </div>
        </div>
        <Keyboard
          low={Math.min(prefs.low, ...pitches)}
          high={Math.max(prefs.high, ...pitches)}
          chord={pitches}
          root={root}
          fingers={prefs.fingers ? fingers : undefined}
        />
        <p className="muted">
          Suggested right-hand fingering · {Object.values(fingers).join(' / ')}.
          The lowest note changes with each inversion.
        </p>
      </div>
      <div className="panel view-content explorer">
        <div className="view-heading">
          <h2>Progression exercises</h2>
          <div className="button-group">
            <select
              aria-label="Progression exercise"
              value={exercise}
              onChange={(e) => {
                audio.stop()
                setRunning(false)
                setActive(-1)
                setExercise(+e.target.value)
              }}
            >
              {exercises.map((x, i) => (
                <option value={i} key={x.name}>
                  {x.name}
                </option>
              ))}
            </select>
            <button className="button" onClick={playExercise}>
              {running ? <Square size={15} /> : <Play size={15} />}{' '}
              {running ? 'Stop' : 'Play progression'}
            </button>
          </div>
        </div>
        <div className="chord-list">
          {exercises[exercise].chords.map(([r, q], i) => (
            <button
              key={i}
              className={'chord-card ' + (active === i ? 'selected' : '')}
              onClick={() => choose(i)}
            >
              {pitchClasses[r]} {q.toLowerCase()}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
