import { writeFileSync } from 'node:fs'
import { z } from 'zod'
import { songShape } from '../src/schemas/song'
const schema = JSON.stringify(z.toJSONSchema(songShape), null, 2) + '\n'
for (const path of ['docs/song-schema.json', 'public/songs/song-schema.json'])
  writeFileSync(path, schema)
