# Song format, version 1

Use the [JSON Schema](song-schema.json) for field types and [After Hours](song-template.json) for a complete example. The browser also checks reference integrity and event bounds. Use the import preview to validate a file without saving it.

## Metadata and verification

Every song has a stable ID made with letters, numbers, underscores or hyphens. `verification` is `original`, `verified`, `partial` or `draft`. List source titles and optional URLs and notes under `sources`. Use `uncertainty` for missing information and unverified editing defaults. An editable metadata-only draft can use empty arrays for sections, tracks, patterns and clips. BPM and meter are required editing defaults in that case. Add optional artwork with a local, inline or remote image URL. Remote images may be unavailable offline.

Use optional `genre` and `folder` text fields to organize songs. A folder label groups songs with the same name, for example `Setlist` or `Organ Practice`. Edit labels from a song card or include them in imported JSON. Older version-1 exports can omit these fields. Draft songs are hidden by default and remain available through **Show drafts**. Library backups preserve draft songs and organization labels.

## Timing

A quarter note is 480 ticks. An eighth note is 240 and a sixteenth note is 120. A bar spans the numerator times 1920 divided by the denominator. In 4/4, the second bar starts at tick 1920. All clip starts are relative to the first tick of their section. All note, chord and drum starts are relative to the first tick of their pattern. A pattern can be reused on different clips. Tempo changes affect elapsed seconds and preserve pitch and tick positions.

## Sections, tracks, patterns and clips

- Sections appear in song order and specify a positive bar count.
- Tracks define a role and a hex color. Suggested and alternate preset text, sound, octave, loop length, quantization, recording notes and SLOOP notes are optional.
- A note stores a MIDI pitch from 0 to 127 (60 is C4), start, duration, velocity from 0 to 1 and optional finger from 1 to 5.
- A chord stores its symbol, root pitch class (0 is C), exact pitches, time span and optional inversion, fingering and explanation. If the pattern provides explicit notes, those notes are played and the chord voicings are shown as learning cues. If the pattern has no notes, the chord voicings are used for playback.
- A drum hit stores a voice name, start and velocity. The Studio step grid edits hits aligned to sixteenth notes in 4/4. The song editor can specify arbitrary tick positions and other meters. A pattern can set optional swing from 0 to 100. At 100, the second sixteenth note in each pair is delayed 60 ticks.
- A clip references a section, track and pattern. It must fit in its section. Every event must fit within its pattern. IDs must be unique within each list of sections, tracks and patterns.

## Library backup

A backup has `version: 1`, a `songs` array and an optional `progress` object keyed by song ID. Its entries contain `favorite`, a list of `practiced` section IDs an optional `produced` list of completed track IDs, and an optional `last` timestamp in milliseconds. Import the JSON in Library and select **Replace existing** to restore matching songs and their backed-up progress. Choose **Keep both** to add duplicates with new IDs.
