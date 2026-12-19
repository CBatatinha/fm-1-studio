import type { Song, Voice } from '../schemas/song'

export type MidiNote = Readonly<{
  pitch: number
  start: number
  end: number
  velocity: number
  release?: number
}>
export type Timed<T> = Readonly<{ tick: number; value: T }>
export type Meter = Song['timeSignature']
export type SourceTrack = Readonly<{
  id: string
  name: string
  instrument: string
  channel: number
  percussion: boolean
  programs: readonly Timed<number>[]
  notes: readonly MidiNote[]
}>
export type MidiSource = Readonly<{
  filename: string
  title: string
  format: number
  trackCount: number
  sequence: number
  ppq?: number
  framesPerSecond?: number
  ticksPerFrame?: number
  end: number
  tempos: readonly Timed<number>[]
  meters: readonly Timed<readonly [number, number]>[]
  keys: readonly Timed<string>[]
  markers: readonly Timed<string>[]
  tracks: readonly SourceTrack[]
  warnings: readonly string[]
}>
export const channelRoles = [
  'Bass',
  'Lead',
  'Chords',
  'Drums',
  'Arpeggio',
] as const
export const channelNames = [
  'Bass',
  'Lead',
  'Chords',
  'Drums',
  'Extra',
] as const
export const channelColors = [
  '#70c6a0',
  '#ee897b',
  '#ac90ed',
  '#78aadf',
  '#e4bb69',
] as const
export type Channel = 0 | 1 | 2 | 3 | 4
export type Assignment = Channel | 'exclude'
export type Mapping = Readonly<{
  id: string
  label: string
  source: SourceTrack
  notes: readonly MidiNote[]
  channel: Assignment
  percussion: boolean
  octaves: number
  inferredVoice?: boolean
}>
export type TempoInterpretation = 'original' | 'half' | 'double' | 'custom'
export type Plan = {
  title: string
  artist: string
  genre: string
  folder: string
  key: string
  tempo: TempoInterpretation
  customBpm: number
  preserveSeconds: boolean
  meter: Meter
  acknowledgeMeter: boolean
  blockBars: number
  structure: 'full' | 'learning'
  mappings: readonly Mapping[]
  channelRoles: readonly Song['tracks'][number]['role'][]
  channelLabels: readonly string[]
  sounds: readonly string[]
  drumOverrides: Readonly<Partial<Record<number, Voice>>>
  quantize: number
  deduplicate: boolean
  mode: 'original' | 'fit' | 'beginner'
  low: number
  high: number
  removeOctaves: boolean
  removeOrnaments: boolean
  chordTolerance: number
  voicing: 'original' | 'simplified' | 'root' | 'closest' | 'beginner'
  stepLimit: number
  division: 8 | 16 | 32
  sectionNames: Readonly<Record<string, string>>
  clipEdits: Readonly<Record<string, { sectionId: string; start: number }>>
}
