import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AudioLines,
  BookOpen,
  CircleHelp,
  FileMusic,
  Headphones,
  LibraryBig,
  Menu,
  Music2,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { initialSongs, blankSong } from './data/library'
import {
  download,
  readLibrary,
  writeLibrary,
  type LibraryState,
} from './storage/library'
import {
  Library,
  Importer,
  emptyProgress,
  type Duplicate,
} from './features/Library'
import { Studio, type Preferences } from './features/Studio'
import { MidiImport } from './features/MidiImport'
import { Chords } from './features/Chords'
import { Drums } from './features/Drums'
import { Editor } from './features/Editor'
import type { Progress, Song } from './schemas/song'
import { pitchName } from './music/theory'

const navigation = [
  { id: 'library', name: 'Song Library', icon: LibraryBig },
  { id: 'midi', name: 'MIDI Import Studio', icon: FileMusic },
  { id: 'studio', name: 'Song Studio', icon: SlidersHorizontal },
  { id: 'chords', name: 'Chord Explorer', icon: Music2 },
  { id: 'drums', name: 'Drum Machine', icon: AudioLines },
  { id: 'guide', name: 'FM-1 & SLOOP Guide', icon: BookOpen },
  { id: 'settings', name: 'Settings', icon: Settings2 },
] as const
type Page = (typeof navigation)[number]['id']
type Dialog = { type: 'import'; text: string } | { type: 'edit'; song: Song }
const defaultPrefs = { low: 41, high: 67, fingers: true }
const getPrefs = (): Preferences => {
  try {
    const p = JSON.parse(localStorage.getItem('preferences') ?? 'null')
    if (
      p &&
      Number.isInteger(p.low) &&
      Number.isInteger(p.high) &&
      p.low >= 0 &&
      p.high <= 127 &&
      p.high - p.low >= 12 &&
      p.high - p.low <= 60 &&
      typeof p.fingers === 'boolean'
    )
      return p
  } catch {}
  return defaultPrefs
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function App() {
  const [data, setData] = useState<LibraryState>({
    songs: initialSongs,
    progress: {},
  })
  const [loaded, setLoaded] = useState(false)
  const [page, setPage] = useState<Page>('studio')
  const [id, setId] = useState('after-hours')
  const [midiFile, setMidiFile] = useState<File>()
  const [dialog, setDialog] = useState<Dialog>()
  const [prefs, setPrefs] = useState(getPrefs)
  const [toast, setToast] = useState('')
  const [navOpen, setNavOpen] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const dataRef = useRef(data)
  const saveQueue = useRef(Promise.resolve())
  useEffect(() => {
    let live = true
    void readLibrary()
      .then((value) => {
        if (live && value) {
          dataRef.current = value
          setData(value)
        }
      })
      .catch(() => {
        if (live)
          setToast(
            'Browser storage is unavailable. Export a backup to keep your changes.',
          )
      })
      .finally(() => {
        if (live) setLoaded(true)
      })
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4400)
    return () => clearTimeout(timer)
  }, [toast])
  const update = (fn: (current: LibraryState) => LibraryState) => {
    const latest = fn(dataRef.current)
    dataRef.current = latest
    const save = saveQueue.current.then(async () => {
      try {
        await writeLibrary(latest)
        setData(latest)
        return true
      } catch {
        setData(latest)
        setToast(
          'Changes could not be saved. Export a backup before closing this page.',
        )
        return false
      }
    })
    saveQueue.current = save.then(() => undefined)
    return save
  }
  const go = (target: Page) => {
    if (target !== 'midi') setMidiFile(undefined)
    setPage(target)
    setNavOpen(false)
    window.scrollTo(0, 0)
  }
  const open = (songId: string) => {
    setId(songId)
    go('studio')
  }
  const saveSong = (song: Song) =>
    update((old) => ({
      ...old,
      songs: old.songs.some((s) => s.id === song.id)
        ? old.songs.map((s) => (s.id === song.id ? song : s))
        : [...old.songs, song],
    }))
  const importSongs = async (
    source: { songs: Song[]; progress?: Progress },
    mode: Duplicate,
  ) => {
    const saved = await update((old) => {
      const songs = [...old.songs],
        progress = { ...old.progress }
      source.songs.forEach((song) => {
        const index = songs.findIndex((s) => s.id === song.id)
        const result =
          index >= 0 && mode === 'keep'
            ? { ...song, id: crypto.randomUUID() }
            : song
        if (index >= 0 && mode === 'replace') songs[index] = result
        else songs.push(result)
        if (source.progress && Object.hasOwn(source.progress, song.id))
          Object.defineProperty(progress, result.id, {
            value: source.progress[song.id],
            writable: true,
            enumerable: true,
            configurable: true,
          })
      })
      return { songs, progress }
    })
    setDialog(undefined)
    if (saved)
      setToast(
        'Imported ' +
          source.songs.length +
          (source.songs.length === 1 ? ' song.' : ' songs.'),
      )
    go('library')
  }
  const progress = (
    songId: string,
    fn: (p: Progress[string]) => Progress[string],
  ) =>
    update((old) => ({
      ...old,
      progress: {
        ...old.progress,
        [songId]: fn(
          Object.hasOwn(old.progress, songId)
            ? old.progress[songId]
            : emptyProgress,
        ),
      },
    }))
  const song = data.songs.find((s) => s.id === id) ?? data.songs[0]
  const songProgress =
    song && Object.hasOwn(data.progress, song.id)
      ? data.progress[song.id]
      : emptyProgress
  const savePrefs = (value: Preferences) => {
    setPrefs(value)
    localStorage.setItem('preferences', JSON.stringify(value))
  }
  return (
    <div className="shell">
      <aside className={'sidebar ' + (navOpen ? 'nav-open' : '')}>
        <div className="brand">
          <span className="brand-icon">
            <AudioLines size={24} />
          </span>
          <div>
            <strong>FM-1 Studio</strong>
            <small>KEYBOARD WORKSTATION</small>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {navigation.map(({ id: target, name, icon: Icon }) => (
            <button
              key={target}
              aria-current={page === target ? 'page' : undefined}
              className={page === target ? 'active' : ''}
              onClick={() => go(target)}
            >
              <Icon size={18} />
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div>
            <span className="status-dot" /> Local workspace
          </div>
          <small>{online ? 'Browser audio' : 'Offline · browser audio'}</small>
        </div>
      </aside>
      {navOpen && (
        <button
          className="nav-backdrop"
          aria-label="Close navigation"
          onClick={() => setNavOpen(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div>
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setNavOpen(true)}
            >
              <Menu size={21} />
            </button>
            <span>{navigation.find((n) => n.id === page)?.name}</span>
          </div>
          <button className="help-link" onClick={() => go('guide')}>
            <CircleHelp size={16} /> <span>Help</span>
          </button>
        </header>
        <main>
          {!loaded ? (
            <p className="notice">Opening your library…</p>
          ) : page === 'studio' && song ? (
            <Studio
              key={song.id}
              song={song}
              prefs={prefs}
              practiced={songProgress.practiced}
              produced={songProgress.produced ?? []}
              onProduce={(track) =>
                progress(song.id, (p) => {
                  const produced = p.produced ?? []
                  return {
                    ...p,
                    produced: produced.includes(track)
                      ? produced.filter((id) => id !== track)
                      : [...produced, track],
                  }
                })
              }
              onPractice={(section) =>
                progress(song.id, (p) => ({
                  ...p,
                  practiced: p.practiced.includes(section)
                    ? p.practiced
                    : [...p.practiced, section],
                  last: Date.now(),
                }))
              }
              onEdit={() => setDialog({ type: 'edit', song })}
              onExport={() => download(song.id + '.json', song)}
              onLibrary={() => go('library')}
              onSave={saveSong}
            />
          ) : page === 'library' ? (
            <Library
              songs={data.songs}
              progress={data.progress}
              onOpen={open}
              onEdit={(song) => setDialog({ type: 'edit', song })}
              onFavorite={(songId) =>
                progress(songId, (p) => ({ ...p, favorite: !p.favorite }))
              }
              onImport={() => setDialog({ type: 'import', text: '' })}
              onMidi={(file) => {
                setMidiFile(file)
                go('midi')
              }}
              onCreate={() => setDialog({ type: 'edit', song: blankSong() })}
              onExport={() =>
                download('fm-1-library.json', { version: 1, ...data })
              }
              onStatus={setToast}
              onFile={(text) => setDialog({ type: 'import', text })}
            />
          ) : page === 'midi' ? (
            <MidiImport
              prefs={prefs}
              songs={data.songs}
              initialFile={midiFile}
              onSave={async (song) => {
                const saved = await saveSong(song)
                if (saved) setToast('MIDI arrangement saved.')
                open(song.id)
              }}
            />
          ) : page === 'chords' ? (
            <Chords prefs={prefs} />
          ) : page === 'drums' ? (
            <Drums />
          ) : page === 'guide' ? (
            <Guide />
          ) : page === 'settings' ? (
            <PreferencesPage prefs={prefs} save={savePrefs} />
          ) : null}
        </main>
      </div>
      {dialog && (
        <Modal
          title={dialog.type === 'edit' ? 'Song editor' : 'Import songs'}
          onClose={() => setDialog(undefined)}
        >
          {dialog.type === 'edit' ? (
            <Editor
              initial={dialog.song}
              onCancel={() => setDialog(undefined)}
              onSave={async (value) => {
                const editingFromLibrary =
                  page === 'library' &&
                  data.songs.some((song) => song.id === value.id)
                const saved = await saveSong(value)
                setDialog(undefined)
                if (saved) setToast('Song saved.')
                if (!editingFromLibrary) open(value.id)
              }}
            />
          ) : (
            <Importer
              existing={data.songs}
              initial={dialog.text}
              onCancel={() => setDialog(undefined)}
              onImport={importSongs}
            />
          )}
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}

function PreferencesPage({
  prefs,
  save,
}: {
  prefs: Preferences
  save: (p: Preferences) => void
}) {
  const options = Array.from({ length: 128 }, (_, i) => i)
  return (
    <section>
      <div className="page-title">
        <Settings2 />
        <div>
          <h1>Settings</h1>
          <p>Set the range and labels for your practice keyboard.</p>
        </div>
      </div>
      <div className="panel view-content">
        <h2>Keyboard</h2>
        <div className="field-grid settings-fields">
          <label>
            Lowest key
            <select
              value={prefs.low}
              onChange={(e) => save({ ...prefs, low: +e.target.value })}
            >
              {options
                .filter((p) => p >= prefs.high - 60 && p <= prefs.high - 12)
                .map((p) => (
                  <option key={p} value={p}>
                    {pitchName(p)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Highest key
            <select
              value={prefs.high}
              onChange={(e) => save({ ...prefs, high: +e.target.value })}
            >
              {options
                .filter((p) => p >= prefs.low + 12 && p <= prefs.low + 60)
                .map((p) => (
                  <option key={p} value={p}>
                    {pitchName(p)}
                  </option>
                ))}
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={prefs.fingers}
              onChange={(e) => save({ ...prefs, fingers: e.target.checked })}
            />{' '}
            Show suggested finger numbers
          </label>
        </div>
        <button className="button" onClick={() => save(defaultPrefs)}>
          Reset keyboard settings
        </button>
      </div>
    </section>
  )
}

function Guide() {
  return (
    <section>
      <div className="page-title">
        <BookOpen />
        <div>
          <h1>FM-1 &amp; SLOOP Guide</h1>
          <p>Take a practiced part from the browser to your synthesizer.</p>
        </div>
      </div>
      <div className="details-grid guide-grid">
        {[
          [
            'Choose a sound',
            'Use the track’s sound description to find a preset by ear. Start with attack and release, then compare brightness and sustain. Verify any named preset against the patch list for your installed build.',
          ],
          [
            'Record a loop',
            'Rehearse one short phrase with the click. Set the loop length using the instructions for your firmware version, record the phrase and listen through the wrap point. Rehearse at a slower tempo first if the downbeat drifts.',
          ],
          [
            'Play a lead live',
            'Practice with the lead muted in Studio. Count a full bar before the lead enters. Match the written octave or deliberately choose a different voicing for your performance.',
          ],
          [
            'Organize the song',
            'Use the section names and bar counts in Studio as a rehearsal sheet. Check which loop and section operations your SLOOP version supports before setting up the performance.',
          ],
          [
            'Read a piano roll',
            'Each row is a pitch. Each rectangle marks the start and length of a note. Read from left to right and use Step to hear the next group of notes.',
          ],
          [
            'Use browser playback',
            'The workstation uses local synthesized approximations of the parts. Connect headphones to your device if you need to hear the parts clearly while practicing.',
          ],
        ].map(([title, body], i) => (
          <article className="detail-card" key={title}>
            <h2>
              {i === 5 && <Headphones size={17} />} {title}
            </h2>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </section>
  )
}
