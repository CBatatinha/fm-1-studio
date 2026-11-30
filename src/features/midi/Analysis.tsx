import { useState } from 'react'
import { pitchName } from '../../music/theory'
import { initialMeter, initialTempo, programName } from '../../midi/parser'
import { sourceBars, sourceClock } from '../../midi/timing'
import { classify, trackStats } from '../../midi/tracks'
import {
  channelNames,
  type MidiSource,
  type SourceTrack,
} from '../../midi/types'
import { sourceEvents, type Preview } from './Preview'

export function Analysis({
  source,
  preview,
  stats,
}: {
  source: MidiSource
  preview: Preview
  stats: Map<string, ReturnType<typeof trackStats>>
}) {
  const [inspect, setInspect] = useState(source.tracks[0].id)
  const [page, setPage] = useState(0)
  const track = source.tracks.find((t) => t.id === inspect) ?? source.tracks[0]
  const clock = sourceClock(source)
  return (
    <div className="midi-layout">
      <div className="midi-summary">
        <span>
          <b>{source.format}</b> MIDI format
        </span>
        <span>
          <b>{source.ppq ?? 'SMPTE'}</b> {source.ppq ? 'Source PPQ' : 'Timing'}
        </span>
        <span>
          <b>{initialTempo(source).toFixed(2).replace(/\.00$/, '')}</b> Opening
          BPM
        </span>
        <span>
          <b>{initialMeter(source).join('/')}</b> Opening meter
        </span>
        <span>
          <b>{sourceBars(source)}</b> Source bars
        </span>
        <span>
          <b>{clock(source.end).toFixed(1)} s</b> Duration
        </span>
      </div>
      <div className="midi-table-wrap">
        <table className="midi-table">
          <thead>
            <tr>
              <th>Track</th>
              <th>Instrument</th>
              <th>Notes</th>
              <th>Pitch range</th>
              <th>Polyphony</th>
              <th>Suggested role</th>
              <th>Activity</th>
            </tr>
          </thead>
          <tbody>
            {source.tracks.map((row) => {
              const info = stats.get(row.id)!
              const role = classify(row, info)
              return (
                <tr key={row.id}>
                  <td>
                    <button
                      className="midi-track-link"
                      aria-pressed={row.id === track.id}
                      onClick={() => {
                        setInspect(row.id)
                        setPage(0)
                      }}
                    >
                      {row.name}
                    </button>
                    <small>MIDI channel {row.channel + 1}</small>
                  </td>
                  <td>{row.instrument}</td>
                  <td>{row.notes.length}</td>
                  <td>
                    {row.notes.length
                      ? `${pitchName(info.low)} – ${pitchName(info.high)}`
                      : '—'}
                  </td>
                  <td>{info.polyphony}</td>
                  <td>
                    {row.notes.length ? (
                      <>
                        {channelNames[role.channel]}
                        <small title={role.reason}>
                          {role.confidence} confidence
                        </small>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <Activity track={row} end={source.end} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="midi-control-row">
        <h3>{track.name}</h3>
        <button
          className="button"
          disabled={!track.notes.length}
          onClick={() => {
            const role = classify(track, stats.get(track.id)!)
            const events = sourceEvents(source, {
              id: track.id,
              source: track,
              label: track.name,
              channel: role.channel,
              notes: track.notes,
              octaves: 0,
              percussion: role.channel === 3,
            })
            preview.play(
              track.id,
              events,
              120,
              Math.max(1, Math.round(clock(source.end) * 960)),
            )
          }}
        >
          {preview.playing === track.id
            ? 'Stop original track'
            : 'Preview original track'}
        </button>
      </div>
      {track.programs.length > 0 && (
        <details>
          <summary>Program changes ({track.programs.length})</summary>
          <ul className="midi-list">
            {track.programs.map((e, i) => (
              <li key={i}>
                Tick {e.tick} · GM {e.value + 1} · {programName(e.value)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="midi-table-wrap">
        <table className="midi-table">
          <thead>
            <tr>
              <th>Pitch</th>
              <th>Source tick</th>
              <th>Length in source ticks</th>
              <th>Velocity</th>
            </tr>
          </thead>
          <tbody>
            {track.notes.slice(page * 20, page * 20 + 20).map((n, i) => (
              <tr key={i}>
                <td>
                  {pitchName(n.pitch)} ({n.pitch})
                </td>
                <td>{n.start}</td>
                <td>
                  {n.end - n.start}
                  {n.release !== undefined && (
                    <small>Key released at tick {n.release}</small>
                  )}
                </td>
                <td>{Math.round(n.velocity * 127)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {track.notes.length > 20 && (
        <div className="midi-control-row">
          <button
            className="button"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            Previous notes
          </button>
          <span>
            Page {page + 1} / {Math.ceil(track.notes.length / 20)}
          </span>
          <button
            className="button"
            disabled={(page + 1) * 20 >= track.notes.length}
            onClick={() => setPage(page + 1)}
          >
            Next notes
          </button>
        </div>
      )}
      <details open>
        <summary>Source tempo, meter, key and markers</summary>
        <ul className="midi-list">
          {[
            ...source.tempos.map((e) => ({
              ...e,
              value: `${e.value.toFixed(2)} BPM`,
            })),
            ...source.meters.map((e) => ({ ...e, value: e.value.join('/') })),
            ...source.keys,
            ...source.markers,
          ]
            .sort((a, b) => a.tick - b.tick)
            .map((e, i) => (
              <li key={i}>
                {clock(e.tick).toFixed(2)} s · tick {e.tick} · {e.value}
              </li>
            ))}
          {!source.tempos.length &&
            !source.meters.length &&
            !source.keys.length &&
            !source.markers.length && (
              <li>
                No tempo, meter, key or section marker events are present.
              </li>
            )}
        </ul>
      </details>
      {source.warnings.length > 0 && (
        <ul className="notice midi-list">
          {source.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {preview.error && (
        <p role="alert" className="notice">
          {preview.error}
        </p>
      )}
    </div>
  )
}
function Activity({ track, end }: { track: SourceTrack; end: number }) {
  const bins = new Uint32Array(48)
  for (const note of track.notes)
    bins[Math.min(47, Math.floor((note.start / Math.max(1, end)) * 48))]++
  const peak = Math.max(1, ...bins)
  return (
    <svg
      width="102"
      height="20"
      viewBox="0 0 96 20"
      role="img"
      aria-label="Relative note activity from start to end"
    >
      {[...bins].map((count, i) => (
        <rect
          key={i}
          x={i * 2}
          y={20 - (count / peak) * 18}
          width="1.5"
          height={Math.max(1, (count / peak) * 18)}
          fill="currentColor"
        />
      ))}
    </svg>
  )
}
