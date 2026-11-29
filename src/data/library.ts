import demo from '../../public/songs/after-hours.json'
import catalog from './catalog.json'
import { songSchema, type Song } from '../schemas/song'

export const blankSong = (): Song => ({
  version: 1,
  id: crypto.randomUUID(),
  title: 'Untitled song',
  artist: 'Unknown artist',
  bpm: 100,
  timeSignature: [4, 4],
  key: '',
  difficulty: 'Beginner',
  verification: 'draft',
  sources: [],
  sections: [],
  tracks: [],
  patterns: [],
  clips: [],
})
export const initialSongs = [
  songSchema.parse(demo),
  ...catalog.map(
    (entry, i): Song => ({
      ...blankSong(),
      ...entry,
      id: 'draft-' + (i + 1),
      uncertainty:
        'Arrangement, tempo, meter and key have not been transcribed. The tempo and meter are editing defaults.',
    }),
  ),
]
