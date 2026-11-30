import { useState } from 'react'
import {
  ArrowDownToLine,
  Clock3,
  Code2,
  FileJson,
  FileMusic,
  FolderUp,
  Heart,
  Music2,
  Pencil,
  Plus,
  Search,
  Upload,
} from 'lucide-react'
import {
  archiveSchema,
  songSchema,
  type Progress,
  type Song,
} from '../schemas/song'
import { messages } from './Editor'
import prompt from '../../docs/chatgpt-song-prompt.md?raw'
import sample from '../../public/songs/after-hours.json'
import { z } from 'zod'
import { songShape } from '../schemas/song'

export const emptyProgress: Progress[string] = {
  favorite: false,
  practiced: [] as string[],
}
type ImportData = { songs: Song[]; progress?: Progress }
export type Duplicate = 'replace' | 'keep'
const base = import.meta.env.BASE_URL

export function Library({
  songs,
  progress,
  onOpen,
  onEdit,
  onFavorite,
  onImport,
  onMidi,
  onCreate,
  onExport,
  onFile,
  onStatus,
}: {
  songs: Song[]
  progress: Progress
  onOpen: (id: string) => void
  onEdit: (song: Song) => void
  onFavorite: (id: string) => void
  onImport: () => void
  onMidi: (file?: File) => void
  onCreate: () => void
  onExport: () => void
  onFile: (text: string) => void
  onStatus: (message: string) => void
}) {
  const [query, setQuery] = useState('')
  const [artist, setArtist] = useState('')
  const [genre, setGenre] = useState('')
  const [folder, setFolder] = useState('')
  const [showDrafts, setShowDrafts] = useState(false)
  const [difficulty, setDifficulty] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [bpm, setBpm] = useState('')
  const [recent, setRecent] = useState(false)
  const [drop, setDrop] = useState(false)
  const visibleSongs = songs.filter(
    (song) => showDrafts || song.verification !== 'draft',
  )
  const options = (field: 'artist' | 'genre' | 'folder'): [string, string][] =>
    [
      ...new Set(
        visibleSongs
          .map((song) => song[field])
          .filter((value): value is string => Boolean(value)),
      ),
    ]
      .sort((a, b) => a.localeCompare(b))
      .map((value) => [value, value])
  const currentFacet = (field: 'artist' | 'genre' | 'folder', value: string) =>
    visibleSongs.some((song) => song[field] === value) ? value : ''
  const selectedArtist = currentFacet('artist', artist)
  const selectedGenre = currentFacet('genre', genre)
  const selectedFolder = currentFacet('folder', folder)
  const result = visibleSongs
    .filter((s) => {
      const data = Object.hasOwn(progress, s.id)
        ? progress[s.id]
        : emptyProgress
      const practiced = s.sections.filter((section) =>
        data.practiced.includes(section.id),
      ).length
      return (
        [s.title, s.artist, s.album, s.genre, s.folder]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()) &&
        (!selectedArtist || s.artist === selectedArtist) &&
        (!selectedGenre || s.genre === selectedGenre) &&
        (!selectedFolder || s.folder === selectedFolder) &&
        (!difficulty || s.difficulty === difficulty) &&
        (!role || s.tracks.some((t) => t.role === role)) &&
        (!recent || data.last) &&
        (!bpm ||
          (s.sections.length &&
            (bpm === 'slow'
              ? s.bpm < 90
              : bpm === 'medium'
                ? s.bpm >= 90 && s.bpm <= 120
                : s.bpm > 120))) &&
        (!status ||
          (status === 'favorites'
            ? data.favorite
            : status === 'unstarted'
              ? !practiced
              : status === 'started'
                ? practiced > 0 && practiced < s.sections.length
                : practiced > 0 && practiced === s.sections.length))
      )
    })
    .sort((a, b) =>
      recent ? (progress[b.id]?.last ?? 0) - (progress[a.id]?.last ?? 0) : 0,
    )
  const copy = async () => {
    const text =
      prompt +
      '\n\nJSON SCHEMA\n' +
      JSON.stringify(z.toJSONSchema(songShape), null, 2) +
      '\n\nEXAMPLE SONG\n' +
      JSON.stringify(sample, null, 2)
    try {
      await navigator.clipboard.writeText(text)
      onStatus('Song-generation prompt copied.')
    } catch {
      const href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
      const a = Object.assign(document.createElement('a'), {
        href,
        download: 'chatgpt-song-prompt.txt',
      })
      a.click()
      setTimeout(() => URL.revokeObjectURL(href), 1000)
      onStatus('Prompt downloaded.')
    }
  }
  const filter = (
    label: string,
    value: string,
    update: (s: string) => void,
    choices: [string, string][],
  ) => (
    <label>
      {label}
      <select value={value} onChange={(e) => update(e.target.value)}>
        <option value="">All</option>
        {choices.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <section
      onDragOver={(e) => {
        e.preventDefault()
        setDrop(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrop(false)
        const file = e.dataTransfer.files[0]
        if (file && /\.midi?$/i.test(file.name)) onMidi(file)
        else if (file)
          void file
            .text()
            .then(onFile)
            .catch(() => onStatus('The file could not be read.'))
      }}
    >
      <div className="page-title">
        <Music2 />
        <div>
          <h1>Song Library</h1>
          <p>Find a song, pick up a practice session, or add an arrangement.</p>
        </div>
      </div>
      <div className={'panel view-content ' + (drop ? 'drop-active' : '')}>
        <div className="view-heading">
          <div className="button-group">
            <button className="button accent" onClick={onImport}>
              <FolderUp size={16} /> Import songs
            </button>
            <button className="button" onClick={() => onMidi()}>
              <FileMusic size={16} /> Import MIDI
            </button>
            <button className="button" onClick={onCreate}>
              <Plus size={16} /> Create song
            </button>
            <button className="button" onClick={onExport}>
              <ArrowDownToLine size={16} /> Export library
            </button>
          </div>
          <button
            aria-pressed={recent}
            className={'button ' + (recent ? 'enabled' : '')}
            onClick={() => setRecent(!recent)}
          >
            <Clock3 size={15} /> Recently practiced
          </button>
        </div>
        <div className="filters">
          <label className="search">
            Search{' '}
            <span>
              <Search size={16} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Song, artist, or album"
              />
            </span>
          </label>
          {filter('Artist', selectedArtist, setArtist, options('artist'))}
          {filter('Genre', selectedGenre, setGenre, options('genre'))}
          {filter('Folder', selectedFolder, setFolder, options('folder'))}
        </div>
        <div className="filters">
          {filter(
            'Difficulty',
            difficulty,
            setDifficulty,
            ['Beginner', 'Intermediate', 'Advanced'].map((x) => [x, x]),
          )}
          {filter(
            'Instrument',
            role,
            setRole,
            ['Chords', 'Bass', 'Arpeggio', 'Lead', 'Drums'].map((x) => [x, x]),
          )}
          {filter('BPM', bpm, setBpm, [
            ['slow', 'Below 90'],
            ['medium', '90–120'],
            ['fast', 'Above 120'],
          ])}
          {filter('Learning status', status, setStatus, [
            ['favorites', 'Favorites'],
            ['unstarted', 'Unstarted'],
            ['started', 'In progress'],
            ['complete', 'Complete'],
          ])}
          {songs.some((song) => song.verification === 'draft') && (
            <label className="check">
              <input
                type="checkbox"
                checked={showDrafts}
                onChange={(e) => {
                  setShowDrafts(e.target.checked)
                  setArtist('')
                  setGenre('')
                  setFolder('')
                }}
              />
              Show drafts
            </label>
          )}
        </div>
        <div className="library-grid">
          {result.map((s) => {
            const data = Object.hasOwn(progress, s.id)
              ? progress[s.id]
              : emptyProgress
            const complete = s.sections.filter((section) =>
              data.practiced.includes(section.id),
            ).length
            return (
              <article key={s.id} className="library-card">
                <div className="view-heading">
                  <span className={'badge ' + s.verification}>
                    {s.verification === 'original'
                      ? 'Original demo'
                      : s.verification}
                  </span>
                  <div className="button-group">
                    <button
                      className="icon-button"
                      aria-label={'Edit ' + s.title}
                      onClick={() => onEdit(s)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className={
                        'icon-button ' + (data.favorite ? 'favorite' : '')
                      }
                      aria-pressed={data.favorite}
                      aria-label={'Favorite ' + s.title}
                      onClick={() => onFavorite(s.id)}
                    >
                      <Heart
                        size={18}
                        fill={data.favorite ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>
                </div>
                {s.artwork && (
                  <img
                    className="cover"
                    src={s.artwork}
                    alt=""
                    loading="lazy"
                    onError={(e) => (e.currentTarget.hidden = true)}
                  />
                )}
                <button className="library-name" onClick={() => onOpen(s.id)}>
                  {s.title}
                </button>
                <p>{s.artist}</p>
                <small>{[s.album, s.year].filter(Boolean).join(' · ')}</small>
                {(s.genre || s.folder) && (
                  <div className="library-tags">
                    {s.genre && <span>{s.genre}</span>}
                    {s.folder && <span>Folder · {s.folder}</span>}
                  </div>
                )}
                <div className="library-meta">
                  {s.sections.length
                    ? [s.bpm + ' BPM', s.key, s.difficulty]
                        .filter(Boolean)
                        .join(' · ')
                    : 'Tempo and key pending · ' + s.difficulty}
                </div>
                <div className="role-list">
                  {s.tracks.length ? (
                    s.tracks.map((t) => (
                      <span key={t.id} style={{ borderColor: t.color }}>
                        {t.role}
                      </span>
                    ))
                  ) : (
                    <small>Arrangement pending</small>
                  )}
                </div>
                {s.sections.length > 0 && (
                  <label className="progress-label">
                    {complete}/{s.sections.length} sections practiced
                    <progress value={complete} max={s.sections.length} />
                  </label>
                )}
              </article>
            )
          })}
        </div>
        {!result.length && (
          <div className="empty">
            <Search size={25} />
            <h2>No matching songs</h2>
            <p>Try another search or change a filter.</p>
          </div>
        )}
      </div>
      <div className="panel view-content library-tools">
        <div>
          <h2>Song format</h2>
          <p>Download an example, or copy a complete song-generation prompt.</p>
        </div>
        <div className="button-group">
          <a className="button" download href={base + 'songs/song-schema.json'}>
            <FileJson size={16} /> JSON schema
          </a>
          <a className="button" download href={base + 'songs/after-hours.json'}>
            <FileJson size={16} /> Example song
          </a>
          <button className="button" onClick={() => void copy()}>
            <Code2 size={16} /> Generate ChatGPT Prompt
          </button>
        </div>
      </div>
    </section>
  )
}

export function Importer({
  existing,
  initial,
  onImport,
  onCancel,
}: {
  existing: Song[]
  initial: string
  onImport: (data: ImportData, mode: Duplicate) => void
  onCancel: () => void
}) {
  const [raw, setRaw] = useState(initial)
  const [data, setData] = useState<ImportData>()
  const [errors, setErrors] = useState<string[]>([])
  const [duplicate, setDuplicate] = useState<Duplicate>('keep')
  const parse = (source: string) => {
    setData(undefined)
    setErrors([])
    try {
      const input: unknown = JSON.parse(source)
      if (input && typeof input === 'object' && 'songs' in input) {
        const result = archiveSchema.safeParse(input)
        if (result.success) setData(result.data)
        else setErrors(messages(result.error.issues))
      } else {
        const result = songSchema.safeParse(input)
        if (result.success) setData({ songs: [result.data] })
        else setErrors(messages(result.error.issues))
      }
    } catch {
      setErrors([
        'The text is not valid JSON. Check for missing quotes, commas, or brackets.',
      ])
    }
  }
  const load = async (file?: File) => {
    if (!file) return
    try {
      const value = await file.text()
      setRaw(value)
      parse(value)
    } catch {
      setErrors(['The file could not be read.'])
    }
  }
  const duplicates =
    data?.songs.filter((s) => existing.some((e) => e.id === s.id)) ?? []
  return (
    <>
      <div className="dialog-body">
        <label
          className="drop-zone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void load(e.dataTransfer.files[0])
          }}
        >
          <Upload size={22} /> Drop a song or library JSON file here{' '}
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => void load(e.target.files?.[0])}
          />
        </label>
        <label className="full-field">
          Or paste JSON
          <textarea
            value={raw}
            rows={9}
            spellCheck={false}
            placeholder='{"version": 1, …}'
            onChange={(e) => {
              setRaw(e.target.value)
              setData(undefined)
              setErrors([])
            }}
          />
        </label>
        <button
          className="button"
          disabled={!raw.trim()}
          onClick={() => parse(raw)}
        >
          Preview import
        </button>
        {errors.length > 0 && (
          <ul className="errors" role="alert">
            {errors.map((error, i) => (
              <li key={i}>{error}</li>
            ))}
          </ul>
        )}
        {data && (
          <div className="import-preview">
            <h3>
              Import preview · {data.songs.length}{' '}
              {data.songs.length === 1 ? 'song' : 'songs'}
            </h3>
            <ul>
              {data.songs.map((s) => (
                <li key={s.id}>
                  <strong>{s.title}</strong> · {s.artist} · {s.sections.length}{' '}
                  sections
                  {duplicates.some((d) => d.id === s.id) && ' · matching ID'}
                </li>
              ))}
            </ul>
            {duplicates.length > 0 && (
              <label className="inline-field">
                Matching songs{' '}
                <select
                  value={duplicate}
                  onChange={(e) => setDuplicate(e.target.value as Duplicate)}
                >
                  <option value="keep">Keep both</option>
                  <option value="replace">Replace existing</option>
                </select>
              </label>
            )}
          </div>
        )}
      </div>
      <div className="dialog-footer">
        <button className="button" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="button accent"
          disabled={!data}
          onClick={() => data && onImport(data, duplicate)}
        >
          Import {data?.songs.length ?? ''}{' '}
          {data?.songs.length === 1 ? 'song' : 'songs'}
        </button>
      </div>
    </>
  )
}
