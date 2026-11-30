# MIDI Import Studio

Open **Song Library → Import MIDI** or use the **MIDI Import Studio** navigation item. You can also drop a `.mid` or `.midi` file on the Song Library. Standard MIDI files are read locally and uploaded files are kept in memory for the current workspace. The converted songs are saved in the usual browser library and included in its backups.

1. **Analyze** lists source parts, timing, program changes, markers, and notes. Select a track name to see its events and audition it with Studio sounds. For a format-2 file, choose which independent sequence to convert.
2. **Channels** suggests roles and lets you move, layer, exclude, transpose, or separate parts. Duplicate suggestions are advisory. Exclusions and removal of same-channel duplicate events are opt-in.
3. **Patterns** sets tempo interpretation, meter, practice-block size, quantization and optional keyboard or voicing adaptations. Quantization is off initially. Use **Preserve elapsed time** for a half-time or double-time grid that plays at the same speed. Use **Preserve beat positions** for a playback-speed change. Version 1 stores one tempo, meter, and key, so review the warnings when those change in the source.
4. **Arrangement** shows reusable patterns in order. Use the original markers or try Learning arrangement for recurring practice blocks. Drag clips or use the section and start-bar selectors. Review the suggested recording order and set the step limit and division supported by your firmware.
5. **Practice** lets you audition individual patterns with a metronome, loop and reduced speed. Compare with the unadapted pitches and timing of your selected parts. For independent source-track playback, return to **Analyze**.
6. **Export** separates blocking validation errors from notices and shows the conversion report. Fill in the song metadata, download the version-1 JSON or add it directly to the library. A matching song can be replaced under its existing ID or saved as an alternative.

The parser reads PPQ and SMPTE files and retains source note timings and velocities. Where possible, pedal sustain is represented by note lengths. Open notes can be closed at track end, and notes that cross a pattern boundary are split into a continuation that the current player retriggers. Some switches, sound programs, pitch bends, and other MIDI controls have no direct version-1 equivalent. Browser preview uses Studio instruments. Chord labels, hand positions, and sound recommendations are inferred and intended for review.

For an [Online Sequencer](https://onlinesequencer.net/wiki/Toolbar) arrangement, use **Export MIDI** or **Download .mid** there and open the downloaded file in Studio.
