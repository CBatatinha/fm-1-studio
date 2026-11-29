# Working in FM-1 Studio

Run `npm test` and `npm run build` after editing code. Run `npm run test:e2e` after a build for changes to user flows, playback or offline behavior.

Keep song values in JSON and shared schema definitions in `src/schemas/song.ts`. Regenerate the checked-in JSON Schema with `npm run schema`. Preserve version-1 imports or explicitly migrate them if the version changes. Keep timing in integer ticks, render from absolute arrangement ticks and schedule audio from the shared audio clock.

Keep the production build static and offline-capable. Record FM-1 presets and SLOOP features only when a source supports them.
