import { useMemo, useState } from 'react'
import { Cable, GitMerge, Volume2 } from 'lucide-react'
import { arrangement } from '../../music/arrangement'
import { pitchName } from '../../music/theory'
import { roles, voices, type Song, type Voice } from '../../schemas/song'
import { findDuplicateParts, separateVoices } from '../../midi/inference'
import { sourceClock } from '../../midi/timing'
import {
  classify,
  defaultChannelSounds,
  drumVoice,
  trackStats,
} from '../../midi/tracks'
import {
  channelColors,
  channelNames,
  channelRoles,
  type Assignment,
  type Channel,
  type Mapping,
  type MidiSource,
  type Plan,
} from '../../midi/types'
import { sourceEvents, type Preview } from './Preview'

export function Channels({
  source,
  plan,
  update,
  song,
  preview,
  stats,
}: {
  source: MidiSource
  plan: Plan
  update: (fields: Partial<Plan>) => void
  song?: Song
  preview: Preview
  stats: Map<string, ReturnType<typeof trackStats>>
}) {
  const [muted, setMuted] = useState<string[]>([])
  const [solo, setSolo] = useState('')
  const [activePart, setActivePart] = useState('')
  const score = useMemo(() => song && arrangement(song), [song])
  const ppq =
    source.ppq ?? (source.framesPerSecond! * source.ticksPerFrame!) / 2
  const duplicates = useMemo(
    () => findDuplicateParts(plan.mappings, ppq),
    [plan.mappings, ppq],
  )
  const assign = (id: string, channel: Assignment) => change(id, { channel })
  const change = (id: string, fields: Partial<Mapping>) =>
    update({
      mappings: plan.mappings.map((row) =>
        row.id === id ? { ...row, ...fields } : row,
      ),
    })
  const split = (row: Mapping) => {
    const parts = separateVoices(row, ppq)
    if (parts.length > 1)
      update({
        mappings: plan.mappings.flatMap((item) =>
          item.id === row.id ? parts : [item],
        ),
      })
    else setActivePart(row.id)
  }
  const restore = (row: Mapping) => {
    const { source: track } = row
    const role = classify(track, stats.get(track.id)!)
    const original = {
      id: track.id,
      source: track,
      label: track.name,
      notes: track.notes,
      percussion: track.percussion,
      channel: role.channel,
      octaves: 0,
    }
    update({
      mappings: plan.mappings
        .filter((item) => item.source.id !== track.id)
        .concat(original),
    })
  }
  const soloMix = (target: string) => {
    preview.stop()
    setSolo(solo === target ? '' : target)
  }
  const drumPitches = [
    ...new Set(
      plan.mappings
        .filter(
          (row) =>
            row.channel !== 'exclude' &&
            plan.channelRoles[row.channel] === 'Drums',
        )
        .flatMap((row) => row.notes.map((n) => n.pitch)),
    ),
  ].sort((a, b) => a - b)
  return (
    <div className="midi-layout">
      <div className="view-heading">
        <div>
          <h2>FM-1 channel mapping</h2>
          <p>
            Assign different destinations to keep up to five tracks separate.
            Any channel can play pitched notes or drums. Parts on the same
            channel are merged.
          </p>
        </div>
        <button
          className="button accent"
          disabled={!score || !song}
          onClick={() =>
            score &&
            song &&
            preview.play('mixer', score.events, song.bpm, score.length, {
              muted,
              solo: solo || undefined,
            })
          }
        >
          <Volume2 size={15} />{' '}
          {preview.playing === 'mixer'
            ? 'Stop mapped mix'
            : 'Preview mapped mix'}
        </button>
      </div>
      <div className="midi-mixer">
        {channelNames.map((defaultName, index) => {
          const slot = index as Channel
          const id = `fm-${index + 1}`
          const name = plan.channelLabels[slot].trim() || defaultName
          const parts = plan.mappings.filter((row) => row.channel === slot)
          return (
            <article
              key={id}
              className="detail-card"
              style={{ borderTopColor: channelColors[slot] }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/x-fm1-part'))
                  e.preventDefault()
              }}
              onDrop={(e) => {
                e.preventDefault()
                const id = e.dataTransfer.getData('application/x-fm1-part')
                if (id) assign(id, slot)
              }}
            >
              <h3>
                {index + 1} · {name}
              </h3>
              <p>
                {parts.length} assigned {parts.length === 1 ? 'part' : 'parts'}
              </p>
              <div className="button-group">
                <button
                  className="button"
                  aria-pressed={muted.includes(id)}
                  disabled={!parts.length}
                  onClick={() => {
                    preview.stop()
                    setMuted(
                      muted.includes(id)
                        ? muted.filter((m) => m !== id)
                        : [...muted, id],
                    )
                  }}
                >
                  Mute {name}
                </button>
                <button
                  className="button"
                  aria-pressed={solo === id}
                  disabled={!parts.length}
                  onClick={() => soloMix(id)}
                >
                  Solo {name}
                </button>
              </div>
              <label className="midi-field">
                Track name
                <input
                  aria-label={`Track name for channel ${index + 1}`}
                  placeholder={defaultName}
                  value={plan.channelLabels[slot]}
                  onChange={(e) =>
                    update({
                      channelLabels: plan.channelLabels.map((label, i) =>
                        i === slot ? e.target.value : label,
                      ),
                    })
                  }
                />
              </label>
              <label className="midi-field">
                Track role
                <select
                  aria-label={`Track role for channel ${index + 1}`}
                  value={plan.channelRoles[slot]}
                  onChange={(e) => {
                    const role = e.target
                      .value as Song['tracks'][number]['role']
                    const previousRole = plan.channelRoles[slot]
                    const previousDefault =
                      previousRole === channelRoles[slot]
                        ? defaultName
                        : previousRole
                    const newDefault =
                      role === channelRoles[slot] ? defaultName : role
                    update({
                      channelRoles: plan.channelRoles.map((current, i) =>
                        i === slot ? role : current,
                      ),
                      channelLabels: plan.channelLabels.map((label, i) =>
                        i === slot &&
                        (!label.trim() || label === previousDefault)
                          ? newDefault
                          : label,
                      ),
                      sounds: plan.sounds.map((sound, i) =>
                        i === slot &&
                        sound === defaultChannelSounds[previousRole]
                          ? defaultChannelSounds[role]
                          : sound,
                      ),
                    })
                  }}
                >
                  {roles.map((role) => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
              </label>
              <label className="midi-field">
                Sound recommendation
                <input
                  value={plan.sounds[slot]}
                  onChange={(e) =>
                    update({
                      sounds: plan.sounds.map((s, i) =>
                        i === slot ? e.target.value : s,
                      ),
                    })
                  }
                />
              </label>
            </article>
          )
        })}
      </div>
      <div className="midi-table-wrap">
        <table className="midi-table">
          <thead>
            <tr>
              <th>Source part</th>
              <th>Suggested role</th>
              <th>Destination</th>
              <th>Octave shift</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {plan.mappings.map((row) => {
              const role = classify(row.source, stats.get(row.source.id)!)
              return (
                <tr
                  key={row.id}
                  onDragStart={(e) =>
                    e.dataTransfer.setData('application/x-fm1-part', row.id)
                  }
                >
                  <td>
                    <span className="midi-grip" draggable>
                      <Cable size={15} /> {row.label}
                    </span>
                    <small>
                      {row.notes.length} events
                      {row.inferredVoice ? ' · inferred voice' : ''}
                    </small>
                  </td>
                  <td>
                    {channelNames[role.channel]}
                    <small title={role.reason}>
                      {role.confidence} confidence
                    </small>
                  </td>
                  <td>
                    <select
                      aria-label={'Destination for ' + row.label}
                      value={row.channel}
                      onChange={(e) =>
                        assign(
                          row.id,
                          e.target.value === 'exclude'
                            ? 'exclude'
                            : (+e.target.value as Channel),
                        )
                      }
                    >
                      {channelNames.map((name, i) => (
                        <option key={name} value={i}>
                          {i + 1} · {plan.channelLabels[i].trim() || name}
                        </option>
                      ))}
                      <option value="exclude">Exclude</option>
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={'Octave shift for ' + row.label}
                      value={row.octaves}
                      disabled={
                        row.channel === 'exclude' ||
                        plan.channelRoles[row.channel] === 'Drums'
                      }
                      onChange={(e) =>
                        change(row.id, { octaves: +e.target.value })
                      }
                    >
                      {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          {n > 0 ? '+' : ''}
                          {n}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="button-group">
                      <button
                        className="button"
                        onClick={() =>
                          preview.play(
                            row.id,
                            sourceEvents(source, row),
                            120,
                            Math.max(
                              1,
                              Math.round(sourceClock(source)(source.end) * 960),
                            ),
                          )
                        }
                      >
                        {preview.playing === row.id
                          ? 'Stop source'
                          : 'Preview source'}
                      </button>
                      {!row.inferredVoice &&
                        !row.percussion &&
                        stats.get(row.source.id)!.polyphony > 1 && (
                          <button className="button" onClick={() => split(row)}>
                            Split voices
                          </button>
                        )}
                      {row.inferredVoice && (
                        <button className="button" onClick={() => restore(row)}>
                          Restore original part
                        </button>
                      )}
                    </div>
                    {activePart === row.id && (
                      <small>
                        No distinct voices could be separated confidently.
                      </small>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {duplicates.length > 0 && (
        <details open>
          <summary>
            <GitMerge size={15} /> Possible layers ({duplicates.length})
          </summary>
          <ul className="midi-list">
            {duplicates.map((d) => (
              <li key={d.first.id + d.second.id}>
                {d.kind} · {d.first.label} / {d.second.label} (
                {Math.round(d.overlap * 100)}% matching)
                <button
                  className="button"
                  disabled={d.second.channel === 'exclude'}
                  onClick={() => assign(d.second.id, 'exclude')}
                >
                  Exclude {d.second.label}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={plan.deduplicate}
          onChange={(e) => update({ deduplicate: e.target.checked })}
        />{' '}
        Remove duplicate events with matching pitch and timing on the same
        channel
      </label>
      {drumPitches.length > 0 && (
        <details>
          <summary>Drum voice assignments</summary>
          <div className="field-grid midi-spaced">
            {drumPitches.map((pitch) => (
              <label key={pitch}>
                MIDI {pitch} · {pitchName(pitch)}
                <select
                  value={drumVoice(pitch, plan.drumOverrides)}
                  onChange={(e) =>
                    update({
                      drumOverrides: {
                        ...plan.drumOverrides,
                        [pitch]: e.target.value as Voice,
                      },
                    })
                  }
                >
                  {voices.map((voice) => (
                    <option key={voice}>{voice}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </details>
      )}
      {preview.error && (
        <p role="alert" className="notice">
          {preview.error}
        </p>
      )}
    </div>
  )
}
