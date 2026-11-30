import { parseSource } from './parser'

self.onmessage = (
  event: MessageEvent<{
    bytes: ArrayBuffer
    filename: string
    sequence?: number
  }>,
) => {
  try {
    const { bytes, filename, sequence } = event.data
    self.postMessage({
      source: parseSource(new Uint8Array(bytes), filename, sequence),
    })
  } catch (error) {
    self.postMessage({
      error:
        error instanceof Error
          ? error.message
          : 'Could not read this MIDI file.',
    })
  }
}
