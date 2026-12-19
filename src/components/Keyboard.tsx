import { audio } from '../audio/engine'
import { isBlack, pitchName } from '../music/theory'

type PlayingTrack = { name: string; color: string }

export function Keyboard({
  low,
  high,
  active = [],
  playingTracks,
  chord = [],
  root,
  fingers = {},
  onSound,
}: {
  low: number
  high: number
  active?: number[]
  playingTracks?: ReadonlyMap<number, readonly PlayingTrack[]>
  chord?: number[]
  root?: number
  fingers?: Record<number, number>
  onSound?: (pitch: number) => void
}) {
  const pitches = Array.from({ length: high - low + 1 }, (_, i) => low + i)
  const whites = pitches.filter((p) => !isBlack(p))
  const blackLeft = (p: number) => {
    const count = whites.filter((w) => w < p).length
    return (count / whites.length) * 100
  }
  const key = (p: number, black: boolean) => {
    const tracks = playingTracks?.get(p) ?? []
    const state = tracks.length
      ? 'track-sounding'
      : active.includes(p)
        ? 'sounding'
        : chord.includes(p)
          ? p % 12 === root
            ? 'root'
            : 'tone'
          : ''
    const background =
      tracks.length > 1
        ? `linear-gradient(90deg, ${tracks.map(({ color }, i) => `${color} ${(i * 100) / tracks.length}% ${((i + 1) * 100) / tracks.length}%`).join(', ')})`
        : tracks[0]?.color
    return (
      <button
        key={p}
        type="button"
        title={
          tracks.length
            ? `${pitchName(p)} · ${tracks.map((track) => track.name).join(', ')}`
            : pitchName(p)
        }
        aria-label={pitchName(p)}
        className={`piano-key ${black ? 'black' : 'white'} ${state}`}
        style={{
          ...(black && {
            left: `clamp(3%, ${blackLeft(p)}%, 97%)`,
            width: `${64 / whites.length}%`,
          }),
          background,
        }}
        onClick={() => {
          void audio.preview([p]).catch(() => {})
          onSound?.(p)
        }}
      >
        {fingers[p] && <b>{fingers[p]}</b>}
        <span>{pitchName(p)}</span>
      </button>
    )
  }
  return (
    <div className="keyboard-scroll">
      <div
        className="keyboard"
        style={{ minWidth: Math.max(320, whites.length * 22) }}
      >
        <div className="white-keys">{whites.map((p) => key(p, false))}</div>
        {pitches.filter(isBlack).map((p) => key(p, true))}
      </div>
    </div>
  )
}
