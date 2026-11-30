# FM-1 Studio

FM-1 Studio is a keyboard practice workstation for the M-VAVE FM-1 and SLOOP. It opens on **After Hours**, an original four-section arrangement with chords, bass, arpeggio, lead and drums. The other nine songs are editable catalog drafts.

## Run locally

Use Node.js 22.16 or later and npm.

```sh
npm ci
npm run dev
```

Open the Local URL printed by Vite. Press Play or tap a key to unlock audio. Use the Library to create a song, drop a JSON file, paste JSON or import a library backup. Import preview lists matching song IDs and lets you replace the existing entries, keep both, or cancel. Export Library includes songs, favorites and section practice records. Store a copy outside the browser to protect against lost site data.

## Import a MIDI arrangement

Open **Song Library → Import MIDI** to analyze a MIDI file, map parts to five FM-1 channels, audition patterns, and save the conversion directly to your library. See the [MIDI Import Studio guide](docs/midi-import.md) for timing strategies and practice options.

## Build and test

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

The Playwright suite uses a built copy on port 4173. Set `CHROME_PATH` to use a locally installed Chromium-based browser. Use `npm run preview` to try the build and service worker manually. After the first successful load, the app shell and example data are cached locally. An install option appears in browsers that support PWA installation.

## Add songs and deploy

- [Song format](docs/song-format.md)
- [JSON schema](docs/song-schema.json)
- [Example arrangement](docs/song-template.json)
- [ChatGPT generation instructions](docs/chatgpt-song-prompt.md)
- [GitHub Pages deployment](docs/deployment.md)

The browser uses Tone.js synthesizers and synthesized drums. FM-1 hardware sounds and firmware controls vary by patch and firmware version. Course notes refer to the firmware documentation for device-specific steps.
