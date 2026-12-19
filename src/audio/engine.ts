import * as Tone from 'tone'
import { wrapTick, type Event } from '../music/arrangement'
import type { Voice } from '../schemas/song'

type Mix = Record<string, { muted: boolean; solo: boolean; volume: number }>
type Playback = {
  events: Event[]
  bpm: number
  start: number
  end: number
  loop: boolean
  metronome: boolean
  countIn: number
  beatTicks: number
  position?: number
  beatsPerBar?: number
  onTick: (tick: number) => void
  onEnd: () => void
}

export class AudioEngine {
  private timer?: ReturnType<typeof setInterval>
  private frame?: number
  private generation = 0
  private playbackBus?: Tone.Gain
  private limiter?: Tone.Limiter
  private active = new Map<
    Tone.ToneAudioNode,
    { output: Tone.ToneAudioNode; timer: ReturnType<typeof setTimeout> }
  >()
  private mix: Mix = {}
  private playback?: Playback
  private channels = new Map<string, Tone.Gain>()

  async unlock() {
    await Tone.start()
    this.limiter ??= new Tone.Limiter(-2).toDestination()
  }

  setMix(mix: Mix) {
    this.mix = mix
    const solo = Object.values(mix).some((track) => track.solo)
    for (const [id, gain] of this.channels) {
      const track = mix[id]
      const level =
        track?.muted || (solo && !track?.solo) ? 0 : (track?.volume ?? 0.8)
      gain.gain.setValueAtTime(level, Tone.immediate())
    }
  }
  configure(options: Partial<Pick<Playback, 'metronome' | 'loop'>>) {
    Object.assign(this.playback ?? {}, options)
  }

  private playSound(
    event: Event,
    when: number,
    seconds: number,
    level: number,
    output: Tone.ToneAudioNode,
  ) {
    if (level <= 0) return
    const amplitude = Math.min(1, level * event.velocity)
    const noise = event.voice && !['Kick', 'Percussion'].includes(event.voice)
    const hat = event.voice?.includes('hat')
    const decay =
      event.voice === 'Open hat'
        ? 0.21
        : event.voice === 'Clap'
          ? 0.13
          : hat
            ? 0.045
            : 0.1
    const synth = noise
      ? new Tone.NoiseSynth({
          noise: { type: hat ? 'white' : 'pink' },
          envelope: { attack: 0.002, decay, sustain: 0, release: 0.03 },
          volume: hat ? -18 : -12,
        })
      : event.voice === 'Kick'
        ? new Tone.MembraneSynth({
            pitchDecay: 0.045,
            octaves: 6,
            envelope: { attack: 0.002, decay: 0.21, sustain: 0, release: 0.05 },
            volume: -9,
          })
        : new Tone.Synth({
            oscillator: {
              type:
                event.role === 'Chords'
                  ? 'triangle'
                  : event.role === 'Lead'
                    ? 'sine4'
                    : event.role === 'Arpeggio'
                      ? 'fatsine'
                      : 'triangle',
            },
            envelope: {
              attack: 0.009,
              decay: 0.14,
              sustain: event.voice ? 0 : 0.53,
              release: 0.12,
            },
            volume: event.role === 'Chords' ? -21 : -13,
          })
    synth.connect(output)
    if (synth instanceof Tone.NoiseSynth)
      synth.triggerAttackRelease(
        event.drumGate ? Math.min(seconds, decay) : decay,
        when,
        amplitude,
      )
    else
      synth.triggerAttackRelease(
        event.pitch === undefined
          ? event.voice === 'Kick'
            ? 48
            : 340
          : Tone.Frequency(event.pitch, 'midi').toFrequency(),
        seconds,
        when,
        amplitude,
      )
    const timer = setTimeout(
      () => this.disposeVoice(synth),
      Math.max(0, (when - Tone.immediate() + seconds + 0.42) * 1000),
    )
    this.active.set(synth, { output, timer })
  }

  private disposeVoice(synth: Tone.ToneAudioNode) {
    const voice = this.active.get(synth)
    if (!voice) return
    clearTimeout(voice.timer)
    this.active.delete(synth)
    synth.dispose()
  }

  async preview(pitches: number[], voice?: Voice, velocity = 0.8) {
    await this.unlock()
    const start = Tone.immediate() + 0.015
    if (voice)
      this.playSound(
        { start: 0, duration: 120, role: 'Drums', track: '', velocity, voice },
        start,
        0.16,
        1,
        this.limiter!,
      )
    for (const pitch of pitches)
      this.playSound(
        { start: 0, duration: 240, role: 'Keys', track: '', velocity, pitch },
        start,
        0.36,
        1,
        this.limiter!,
      )
  }

  stop() {
    this.generation++
    clearInterval(this.timer)
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    const bus = this.playbackBus
    if (bus) {
      bus.gain
        .cancelScheduledValues(Tone.immediate())
        .setValueAtTime(0, Tone.immediate())
      const channels = new Set<Tone.ToneAudioNode>([
        bus,
        ...this.channels.values(),
      ])
      setTimeout(() => {
        for (const [synth, voice] of this.active) {
          if (channels.has(voice.output)) this.disposeVoice(synth)
        }
        channels.forEach((channel) => channel.dispose())
      }, 150)
    }
    this.channels.clear()
    this.playbackBus = undefined
    this.playback = undefined
  }

  async play(options: Playback) {
    this.stop()
    const generation = this.generation
    await this.unlock()
    if (generation !== this.generation || options.end <= options.start) return
    this.playback = options
    const bus = new Tone.Gain(0.78).connect(this.limiter!)
    this.playbackBus = bus
    for (const id of new Set(options.events.map((event) => event.track)))
      this.channels.set(id, new Tone.Gain(0.8).connect(bus))
    this.setMix(this.mix)
    const secondsPerTick = 60 / options.bpm / 480
    const anchor = Tone.immediate() + 0.065
    const countTicks = options.countIn * options.beatTicks
    const musicTime = anchor + countTicks * secondsPerTick
    const length = options.end - options.start
    const firstTick = options.position ?? options.start
    const initialOffset = firstTick - options.start
    let nextCount = 0
    let cycle = 0
    let index = 0
    const events = options.events
      .filter((e) => {
        if (e.start >= options.end) return false
        return (
          e.start >= options.start ||
          (e.pitch !== undefined && e.start + e.duration > options.start)
        )
      })
      .map((e) =>
        e.start < options.start
          ? {
              ...e,
              duration: e.duration + e.start - options.start,
              start: options.start,
            }
          : e,
      )
    const queue: (Event & { click?: boolean })[] = [...events]
    for (
      let tick =
        Math.ceil(options.start / options.beatTicks) * options.beatTicks;
      tick < options.end;
      tick += options.beatTicks
    ) {
      queue.push({
        start: tick,
        duration: 34,
        track: '',
        role: 'Click',
        pitch:
          tick % (options.beatTicks * (options.beatsPerBar ?? 4)) ? 84 : 96,
        velocity: 0.45,
        click: true,
      })
    }
    queue.sort((a, b) => a.start - b.start)
    const click = (when: number, accent: boolean) =>
      this.playSound(
        {
          start: 0,
          duration: 24,
          track: '',
          role: 'Click',
          pitch: accent ? 96 : 84,
          velocity: 0.5,
        },
        when,
        0.045,
        1,
        bus,
      )
    const schedule = () => {
      const horizon = Tone.immediate() + 0.095
      while (
        nextCount < options.countIn &&
        anchor + nextCount * options.beatTicks * secondsPerTick < horizon
      ) {
        click(
          anchor + nextCount * options.beatTicks * secondsPerTick,
          nextCount === 0,
        )
        nextCount++
      }
      while (queue.length && (cycle === 0 || options.loop)) {
        const queued = queue[index]
        const elapsed = cycle === 0 ? Math.max(0, firstTick - queued.start) : 0
        const skip =
          elapsed > 0 &&
          (queued.click || queued.voice || elapsed >= queued.duration)
        const event = elapsed
          ? { ...queued, start: firstTick, duration: queued.duration - elapsed }
          : queued
        const when =
          musicTime +
          (cycle * length + event.start - firstTick) * secondsPerTick
        if (when >= horizon) break
        if (!skip) {
          if (event.click) {
            if (options.metronome) click(when, event.pitch === 96)
          } else {
            const output = this.channels.get(event.track)
            if (output)
              this.playSound(
                event,
                Math.max(when, Tone.immediate()),
                Math.min(event.duration, options.end - event.start) *
                  secondsPerTick,
                1,
                output,
              )
          }
        }
        index++
        if (index === queue.length) {
          index = 0
          cycle++
        }
      }
    }
    const visual = () => {
      const elapsed = (Tone.immediate() - musicTime) / secondsPerTick
      if (elapsed + initialOffset >= length && !options.loop) {
        this.stop()
        options.onEnd()
        return
      }
      options.onTick(
        elapsed < 0 && countTicks
          ? elapsed
          : wrapTick(
              firstTick + Math.max(0, elapsed),
              options.start,
              options.end,
            ),
      )
      this.frame = requestAnimationFrame(visual)
    }
    schedule()
    this.timer = setInterval(schedule, 24)
    this.frame = requestAnimationFrame(visual)
  }
}
export const audio = new AudioEngine()
