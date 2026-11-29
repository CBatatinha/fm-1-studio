import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const instrument = vi.hoisted(() => ({
  clock: 0,
  unlock: vi.fn(),
  attacks: [] as {
    pitch: number
    duration: number
    when: number
    level: number
  }[],
  disposed: vi.fn(),
}))
vi.mock('tone', () => {
  class Gain {
    level: number
    gain = {
      setValueAtTime: (value: number) => {
        this.level = value
        return this.gain
      },
      cancelScheduledValues: () => this.gain,
    }
    constructor(level: number) {
      this.level = level
    }
    connect() {
      return this
    }
    dispose() {}
  }
  class Limiter {
    toDestination() {
      return this
    }
  }
  class Synth {
    output?: Gain
    connect(gain: Gain) {
      this.output = gain
      return this
    }
    triggerAttackRelease(pitch: number, duration: number, when: number) {
      instrument.attacks.push({
        pitch,
        duration,
        when,
        level: this.output?.level ?? 1,
      })
    }
    dispose() {
      instrument.disposed()
    }
  }
  class NoiseSynth extends Synth {}
  return {
    Gain,
    Limiter,
    Synth,
    NoiseSynth,
    MembraneSynth: Synth,
    start: instrument.unlock,
    immediate: () => instrument.clock,
    Frequency: (pitch: number) => ({
      toFrequency: () => 440 * 2 ** ((pitch - 69) / 12),
    }),
  }
})
import { AudioEngine } from '../src/audio/engine'

const events = [
  {
    pitch: 69,
    start: 0,
    duration: 240,
    track: 'lead',
    role: 'Lead',
    velocity: 0.8,
  },
]
const options = {
  events,
  bpm: 120,
  start: 0,
  end: 480,
  loop: false,
  metronome: false,
  countIn: 0,
  beatTicks: 480,
  onTick: vi.fn(),
  onEnd: vi.fn(),
}

describe('audio engine', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) =>
      setTimeout(fn, 16),
    )
    vi.stubGlobal('cancelAnimationFrame', clearTimeout)
    instrument.clock = 0
    instrument.attacks.length = 0
    instrument.unlock.mockClear()
    instrument.disposed.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('unlocks on playback and preserves frequency as practice tempo changes', async () => {
    const audio = new AudioEngine()
    expect(instrument.unlock).not.toHaveBeenCalled()
    await audio.play(options)
    await audio.play({ ...options, bpm: 60 })
    expect(instrument.unlock).toHaveBeenCalledTimes(2)
    expect(instrument.attacks.map((a) => [a.pitch, a.duration])).toEqual([
      [440, 0.25],
      [440, 0.5],
    ])
    audio.stop()
    vi.advanceTimersByTime(151)
    expect(instrument.disposed).toHaveBeenCalledTimes(2)
  })

  it('routes muted voices to a silent gain and uses the same clock for loop scheduling and display', async () => {
    const audio = new AudioEngine()
    const onTick = vi.fn()
    audio.setMix({ lead: { muted: true, solo: false, volume: 0.8 } })
    await audio.play({ ...options, onTick, loop: true })
    expect(instrument.attacks[0].level).toBe(0)
    instrument.clock = 0.54
    vi.advanceTimersByTime(32)
    expect(instrument.attacks[1].when).toBeCloseTo(0.565)
    instrument.clock = 0.57
    vi.advanceTimersByTime(16)
    expect(onTick.mock.lastCall?.[0]).toBeCloseTo(4.8)
    audio.stop()
  })
})
