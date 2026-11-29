# Generate an FM-1 Studio song

Return one valid version-1 song JSON object that conforms to the schema and example supplied below. Ask for the title, artist and desired sections if missing. Use 480 integer ticks per quarter note. Note, chord and drum starts are pattern-relative. Clip starts are section-relative. Every clip must reference existing IDs and fit inside its section. Every note, chord and drum hit must fit inside its pattern. Use MIDI note integers internally and specify exact octave and voicing.

Create an original exercise if asked. For an existing song, use source references and any transcription supplied by the user. If details cannot be verified, provide a draft or partial arrangement and describe the missing or uncertain material in uncertainty. Do not fabricate data or call an arrangement verified without evidence. For a metadata-only draft, leave tracks, sections, patterns and clips empty. BPM and time signature are required editing defaults, so explain any unverified values in uncertainty.

Suggest sounds and practice or recording instructions. Include FM-1 preset names or firmware functions only when supported by a verifiable source for that version. Omit both preset fields when unknown. Return JSON without Markdown fences or additional commentary.
