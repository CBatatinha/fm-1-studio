import { useEffect, useMemo, useState } from 'react'
import { audio } from '../../audio/engine'
import { Keyboard } from '../../components/Keyboard'
import type { Event } from '../../music/arrangement'
import { pitchName } from '../../music/theory'
import { ticksPerBar, type Pattern, type Song } from '../../schemas/song'
import { DrumGrid } from '../Drums'
import { PianoRoll } from '../Studio'
import { sourceClock } from '../../midi/timing'
import { drumVoice } from '../../midi/tracks'
import type { Mapping, MidiSource, Plan } from '../../midi/types'

export function usePreview() {
  const [playing, setPlaying] = useState('')
  const [tick, setTick] = useState(-1)
  const [error, setError] = useState('')
  useEffect(() => () => audio.stop(), [])
  const stop = () => {
    audio.stop()
    setPlaying('')
    setTick(-1)
  }
  const play = (
    id: string,
    events: Event[],
    bpm: number,
    end: number,
    options: {
      start?: number
      loop?: boolean
      click?: boolean
      beatTicks?: number
      beatsPerBar?: number
      muted?: string[]
      solo?: string
    } = {},
  ) => {
    if (playing === id) {
      stop()
      return
    }
    setError('')
    setPlaying(id)
    setTick(-1)
    audio.setMix(
      Object.fromEntries(
        [...new Set(events.map((e) => e.track))].map((track) => [
          track,
          {
            muted: options.muted?.includes(track) ?? false,
            solo: options.solo === track,
            volume: 0.8,
          },
        ]),
      ),
    )
    void audio
      .play({
        events,
        bpm,
        start: options.start ?? 0,
        end,
        loop: options.loop ?? false,
        metronome: options.click ?? false,
        countIn: 0,
        beatTicks: options.beatTicks ?? 480,
        beatsPerBar: options.beatsPerBar,
        onTick: setTick,
        onEnd: stop,
      })
      .catch(() => {
        stop()
        setError('Audio preview could not start.')
      })
  }
  return { playing, tick, play, stop, error }
}
export type Preview = ReturnType<typeof usePreview>

export function sourceEvents(source: MidiSource, row: Mapping) {
  const seconds = sourceClock(source)
  const toTick = (tick: number) => Math.round(seconds(tick) * 960)
  return row.notes.map(
    (n): Event => ({
      start: toTick(n.start),
      duration: Math.max(1, toTick(n.end) - toTick(n.start)),
      velocity: n.velocity,
      track: row.id,
      role: row.percussion ? 'Drums' : row.channel === 0 ? 'Bass' : 'Lead',
      ...(row.percussion ? { voice: drumVoice(n.pitch) } : { pitch: n.pitch }),
    }),
  )
}
export function patternEvents(song: Song, pattern: Pattern) {
  const track = song.tracks.find(
    (t) => t.id === song.clips.find((c) => c.patternId === pattern.id)?.trackId,
  )
  if (!track) return []
  return [
    ...pattern.notes,
    ...pattern.hits.map((hit) => ({ ...hit, duration: 120 })),
  ].map((event) => ({ ...event, track: track.id, role: track.role }))
}

export function PatternPreview({
  song,
  pattern,
  plan,
  practice,
  preview,
}: {
  song: Song
  pattern: Pattern
  plan: Plan
  practice: boolean
  preview: Preview
}) {
  const [speed, setSpeed] = useState(75)
  const [repeat, setRepeat] = useState(true)
  const [click, setClick] = useState(false)
  const [start, setStart] = useState(0)
  const [singleBar, setSingleBar] = useState(false)
  const [octave, setOctave] = useState(0)
  const events = useMemo(() => patternEvents(song, pattern), [song, pattern])
  const bar = ticksPerBar(song.timeSignature)
  const beat = 1920 / song.timeSignature[1]
  const activeTick = preview.playing === pattern.id ? preview.tick : -1
  const chord = pattern.chords.find(
    (c) =>
      c.start <= Math.max(start, activeTick) &&
      c.start + c.duration > Math.max(start, activeTick),
  )
  const active = events
    .filter(
      (event) =>
        'pitch' in event &&
        event.start <= activeTick &&
        event.start + event.duration > activeTick,
    )
    .map((e) => (e as Event).pitch!)
  const shift =
    Math.max(
      -Math.floor(plan.low / 12),
      Math.min(Math.floor((127 - plan.high) / 12), octave),
    ) * 12
  const outOfRange = pattern.notes.filter(
    (n) => n.pitch < plan.low + shift || n.pitch > plan.high + shift,
  )
  const fingers = Object.fromEntries([
    ...(chord?.fingering?.map((finger, i) => [chord.pitches[i], finger]) ?? []),
    ...pattern.notes
      .filter(
        (n) =>
          n.finger !== undefined &&
          n.start <= activeTick &&
          n.start + n.duration > activeTick,
      )
      .map((n) => [n.pitch, n.finger!]),
  ])
  const seek = (barIndex: number) => {
    preview.stop()
    setStart(barIndex * bar)
    setSingleBar(true)
  }
  return (
    <>
      <div className="midi-control-row">
        <button
          className="button accent"
          onClick={() =>
            preview.play(
              pattern.id,
              events,
              song.bpm * (practice ? speed / 100 : 1),
              singleBar
                ? Math.min(start + bar, pattern.length)
                : pattern.length,
              {
                start,
                loop: practice && repeat,
                click: practice && click,
                beatTicks: beat,
                beatsPerBar: song.timeSignature[0],
              },
            )
          }
        >
          {preview.playing === pattern.id ? 'Stop pattern' : 'Play pattern'}
        </button>
        <span>
          {pattern.length / bar} bar(s) · {pattern.notes.length} notes ·{' '}
          {pattern.hits.length} drum hits
        </span>
        {practice && (
          <label>
            Practice speed{' '}
            <select
              value={speed}
              onChange={(e) => {
                preview.stop()
                setSpeed(+e.target.value)
              }}
            >
              {[25, 50, 75, 100].map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
            </select>
          </label>
        )}
        {practice && (
          <label className="check">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => {
                preview.stop()
                setRepeat(e.target.checked)
              }}
            />{' '}
            Loop
          </label>
        )}
        {practice && (
          <label className="check">
            <input
              type="checkbox"
              checked={click}
              onChange={(e) => {
                preview.stop()
                setClick(e.target.checked)
              }}
            />{' '}
            Metronome
          </label>
        )}
        {singleBar && (
          <button
            className="button"
            onClick={() => {
              preview.stop()
              setStart(0)
              setSingleBar(false)
            }}
          >
            Play whole pattern
          </button>
        )}
      </div>
      {practice && pattern.notes.length > 0 && (
        <div className="midi-keyboard">
          <label className="midi-control-row">
            Keyboard octave{' '}
            <select value={octave} onChange={(e) => setOctave(+e.target.value)}>
              {[-3, -2, -1, 0, 1, 2, 3]
                .filter(
                  (n) => plan.low + n * 12 >= 0 && plan.high + n * 12 <= 127,
                )
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </select>
          </label>
          <Keyboard
            low={plan.low + shift}
            high={plan.high + shift}
            active={active}
            chord={chord?.pitches}
            root={chord?.root}
            fingers={fingers}
          />
          {outOfRange.length > 0 && (
            <p className="notice">
              {outOfRange.length} notes outside this view. Shift the keyboard
              octave or compare Keyboard fit.
            </p>
          )}
        </div>
      )}
      <p className="muted">
        Recording guide · {Number(song.bpm.toFixed(2))} BPM ·{' '}
        {Math.ceil(pattern.length / (1920 / plan.division))} steps at 1/
        {plan.division}.
        {Math.ceil(pattern.length / (1920 / plan.division)) > plan.stepLimit &&
          ' Try shorter loops to fit your step limit.'}
        {events.some((event) => event.start % (1920 / plan.division)) &&
          ' Some onsets fall between steps. Use a finer grid or record live to keep their timing.'}
      </p>
      {pattern.notes.length > 0 && (
        <PianoRoll
          events={(events as Event[])
            .filter((e) => e.pitch !== undefined)
            .slice(0, 6000)}
          barTicks={bar}
          beatTicks={beat}
          length={pattern.length}
          tick={Math.max(start, activeTick)}
          zoom={1.5}
          barLoop={singleBar ? start / bar : undefined}
          chooseBar={seek}
          color="#ac90ed"
        />
      )}
      {pattern.notes.length > 6000 && (
        <p className="muted">
          The visualization shows the first 6,000 notes. Playback keeps every
          event.
        </p>
      )}
      {pattern.hits.length > 0 && (
        <DrumGrid
          key={pattern.id}
          hits={pattern.hits}
          timeSignature={song.timeSignature}
          length={pattern.length}
          tick={activeTick}
        />
      )}
      {pattern.chords.length > 0 && (
        <div className="chord-list midi-chords">
          {pattern.chords.map((c, i) => (
            <button
              className={'chord-card ' + (c === chord ? 'selected' : '')}
              key={i}
              onClick={() => void audio.preview(c.pitches).catch(() => {})}
            >
              <strong>{c.symbol}</strong>
              <span>{c.pitches.map(pitchName).join(' · ')}</span>
              <small>
                {c.fingering ? c.fingering.join(' · ') : 'Try two hands'}
              </small>
            </button>
          ))}
        </div>
      )}
      {preview.error && (
        <p role="alert" className="notice">
          {preview.error}
        </p>
      )}
    </>
  )
}
