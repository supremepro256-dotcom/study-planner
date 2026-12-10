import type { PomodoroSoundId } from '../types'

export interface PomodoroSoundOption {
  id: PomodoroSoundId
  emoji: string
  labelTh: string
  labelEn: string
  descTh: string
  descEn: string
}

export const DEFAULT_POMODORO_SOUND: PomodoroSoundId = 'soft-chime'

export const POMODORO_SOUND_OPTIONS: PomodoroSoundOption[] = [
  {
    id: 'soft-chime',
    emoji: '🎐',
    labelTh: 'เสียงระฆังนุ่มนวล',
    labelEn: 'Soft Chime',
    descTh: 'เสียงระฆังฮาร์มอนิกกังวานอุ่น นุ่มสบายหู',
    descEn: 'Warm resonant harmonic wind chimes',
  },
  {
    id: 'digital-bell',
    emoji: '🔔',
    labelTh: 'เสียงกระดิ่งดิจิทัล',
    labelEn: 'Digital Bell',
    descTh: 'เสียงกระดิ่งใสคมชัดแบบเครื่องจับเวลาสมัยใหม่',
    descEn: 'Crisp modern electronic study bell',
  },
  {
    id: 'calm-piano',
    emoji: '🎹',
    labelTh: 'เสียงเปียโนใสๆ',
    labelEn: 'Calm Piano',
    descTh: 'เมโลดี้เปียโนนุ่มนวลผ่อนคลายเมื่อจบการอ่าน',
    descEn: 'Gentle crystalline acoustic piano motif',
  },
  {
    id: 'bright-alert',
    emoji: '✨',
    labelTh: 'เสียงแจ้งเตือนสดใส',
    labelEn: 'Bright Alert',
    descTh: 'โน้ตสดใสมีพลัง แจ้งเตือนชัดเจน',
    descEn: 'Cheerful uplifting major-chord chime',
  },
  {
    id: 'classic-alarm',
    emoji: '⏰',
    labelTh: 'เสียงนาฬิกาปลุกคลาสสิก',
    labelEn: 'Classic Alarm',
    descTh: 'เสียงปลุกจังหวะคลาสสิก ดังชัดไม่พลาดแน่นอน',
    descEn: 'Classic rhythmic digital alarm beeps',
  },
]

export function isValidPomodoroSoundId(value: unknown): value is PomodoroSoundId {
  return (
    typeof value === 'string' &&
    POMODORO_SOUND_OPTIONS.some((opt) => opt.id === value)
  )
}

let sharedPomodoroAudioCtx: AudioContext | null = null
let activePlaybackNodes: AudioNode[] = []

function getPomodoroAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!Ctx) return null
  if (!sharedPomodoroAudioCtx) {
    sharedPomodoroAudioCtx = new Ctx()
  }
  return sharedPomodoroAudioCtx
}

export function unlockPomodoroAudio(): void {
  try {
    const ctx = getPomodoroAudioContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume()
    }
  } catch {
    // Ignore autoplay errors silently
  }
}

export function stopActivePomodoroSound(): void {
  for (const node of activePlaybackNodes) {
    try {
      if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
        ;(node as OscillatorNode).stop()
      }
      node.disconnect()
    } catch {
      // Node may already be stopped/disconnected
    }
  }
  activePlaybackNodes = []
}

function createMasterBus(ctx: AudioContext): GainNode {
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.setValueAtTime(-12, ctx.currentTime)
  compressor.knee.setValueAtTime(18, ctx.currentTime)
  compressor.ratio.setValueAtTime(4, ctx.currentTime)
  compressor.attack.setValueAtTime(0.003, ctx.currentTime)
  compressor.release.setValueAtTime(0.18, ctx.currentTime)

  const master = ctx.createGain()
  master.gain.setValueAtTime(0.9, ctx.currentTime)
  master.connect(compressor)
  compressor.connect(ctx.destination)
  activePlaybackNodes.push(master, compressor)
  return master
}

function playBellTone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startAt: number,
  duration: number,
  peakGain: number,
): void {
  // Fundamental + shimmer partials for resonant wind/bell chime
  const partials = [
    { ratio: 1, gainScale: 1, type: 'sine' as OscillatorType, decayScale: 1 },
    { ratio: 2, gainScale: 0.34, type: 'sine' as OscillatorType, decayScale: 0.72 },
    { ratio: 2.76, gainScale: 0.14, type: 'sine' as OscillatorType, decayScale: 0.45 },
  ]

  for (const p of partials) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = p.type
    osc.frequency.setValueAtTime(freq * p.ratio, startAt)

    const pDur = duration * p.decayScale
    const pPeak = Math.max(0.0002, peakGain * p.gainScale)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.linearRampToValueAtTime(pPeak, startAt + 0.014)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + pDur)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(startAt)
    osc.stop(startAt + pDur + 0.03)
    activePlaybackNodes.push(osc, gain)
  }
}

function playPianoNote(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startAt: number,
  duration: number,
  peakGain: number,
): void {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(Math.min(5200, freq * 7), startAt)
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(900, freq * 2.2),
    startAt + duration * 0.75,
  )
  filter.connect(dest)
  activePlaybackNodes.push(filter)

  const partials = [
    { ratio: 1, amp: 1, type: 'triangle' as OscillatorType },
    { ratio: 2, amp: 0.42, type: 'sine' as OscillatorType },
    { ratio: 3, amp: 0.16, type: 'sine' as OscillatorType },
  ]

  for (const p of partials) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = p.type
    osc.frequency.setValueAtTime(freq * p.ratio, startAt)

    const pPeak = Math.max(0.0002, peakGain * p.amp)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.linearRampToValueAtTime(pPeak, startAt + 0.008)
    gain.gain.exponentialRampToValueAtTime(pPeak * 0.35, startAt + 0.14)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)

    osc.connect(gain)
    gain.connect(filter)
    osc.start(startAt)
    osc.stop(startAt + duration + 0.03)
    activePlaybackNodes.push(osc, gain)
  }
}

function scheduleSound(ctx: AudioContext, soundId: PomodoroSoundId): void {
  stopActivePomodoroSound()
  const dest = createMasterBus(ctx)
  const now = ctx.currentTime + 0.02

  switch (soundId) {
    case 'soft-chime': {
      // 1. Soft Chime: serene Cmaj9 resonant chime sequence
      const notes = [
        { freq: 523.25, offset: 0.0, dur: 1.35, vol: 0.34 }, // C5
        { freq: 659.25, offset: 0.22, dur: 1.35, vol: 0.32 }, // E5
        { freq: 783.99, offset: 0.44, dur: 1.45, vol: 0.32 }, // G5
        { freq: 1046.5, offset: 0.68, dur: 1.7, vol: 0.3 }, // C6
      ]
      for (const n of notes) {
        playBellTone(ctx, dest, n.freq, now + n.offset, n.dur, n.vol)
      }
      break
    }

    case 'digital-bell': {
      // 2. Digital Bell: crisp two-tone electronic bell repeated twice
      const strikes = [
        { freq: 880.0, offset: 0.0, dur: 0.42 }, // A5
        { freq: 1318.51, offset: 0.14, dur: 0.58 }, // E6
        { freq: 880.0, offset: 0.72, dur: 0.42 }, // A5
        { freq: 1318.51, offset: 0.86, dur: 0.75 }, // E6
      ]
      for (const s of strikes) {
        const osc1 = ctx.createOscillator()
        const osc2 = ctx.createOscillator()
        const gain = ctx.createGain()

        osc1.type = 'triangle'
        osc2.type = 'sine'
        osc1.frequency.setValueAtTime(s.freq, now + s.offset)
        osc2.frequency.setValueAtTime(s.freq * 2, now + s.offset)

        const overtoneGain = ctx.createGain()
        overtoneGain.gain.setValueAtTime(0.25, now + s.offset)

        gain.gain.setValueAtTime(0.0001, now + s.offset)
        gain.gain.linearRampToValueAtTime(0.38, now + s.offset + 0.008)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + s.offset + s.dur)

        osc1.connect(gain)
        osc2.connect(overtoneGain)
        overtoneGain.connect(gain)
        gain.connect(dest)

        osc1.start(now + s.offset)
        osc2.start(now + s.offset)
        osc1.stop(now + s.offset + s.dur + 0.03)
        osc2.stop(now + s.offset + s.dur + 0.03)
        activePlaybackNodes.push(osc1, osc2, overtoneGain, gain)
      }
      break
    }

    case 'calm-piano': {
      // 3. Calm Piano: gentle crystalline Fmaj7 -> Cmaj arpeggio + soft resolving chord
      const melody = [
        { freq: 349.23, offset: 0.0, dur: 0.9, vol: 0.28 }, // F4
        { freq: 440.0, offset: 0.2, dur: 0.9, vol: 0.28 }, // A4
        { freq: 523.25, offset: 0.4, dur: 1.0, vol: 0.3 }, // C5
        { freq: 659.25, offset: 0.62, dur: 1.15, vol: 0.3 }, // E5
        { freq: 783.99, offset: 0.86, dur: 1.35, vol: 0.28 }, // G5
      ]
      for (const m of melody) {
        playPianoNote(ctx, dest, m.freq, now + m.offset, m.dur, m.vol)
      }
      // Warm resolving C major chord
      const chordStart = now + 1.15
      playPianoNote(ctx, dest, 523.25, chordStart, 1.45, 0.24)
      playPianoNote(ctx, dest, 659.25, chordStart + 0.02, 1.45, 0.22)
      playPianoNote(ctx, dest, 783.99, chordStart + 0.04, 1.45, 0.22)
      break
    }

    case 'bright-alert': {
      // 4. Bright Alert: cheerful uplifting major fanfare with sparkly double-chime finish
      const steps = [
        { freq: 587.33, offset: 0.0, dur: 0.22, vol: 0.32 }, // D5
        { freq: 739.99, offset: 0.11, dur: 0.22, vol: 0.34 }, // F#5
        { freq: 880.0, offset: 0.22, dur: 0.24, vol: 0.36 }, // A5
        { freq: 1174.66, offset: 0.34, dur: 0.52, vol: 0.4 }, // D6
        { freq: 880.0, offset: 0.62, dur: 0.2, vol: 0.3 }, // A5
        { freq: 1174.66, offset: 0.76, dur: 0.72, vol: 0.42 }, // D6
      ]
      for (const st of steps) {
        const osc = ctx.createOscillator()
        const oscHarm = ctx.createOscillator()
        const gain = ctx.createGain()
        const harmGain = ctx.createGain()

        osc.type = 'triangle'
        oscHarm.type = 'sine'
        osc.frequency.setValueAtTime(st.freq, now + st.offset)
        oscHarm.frequency.setValueAtTime(st.freq * 1.5, now + st.offset)
        harmGain.gain.setValueAtTime(0.18, now + st.offset)

        gain.gain.setValueAtTime(0.0001, now + st.offset)
        gain.gain.linearRampToValueAtTime(st.vol, now + st.offset + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + st.offset + st.dur)

        osc.connect(gain)
        oscHarm.connect(harmGain)
        harmGain.connect(gain)
        gain.connect(dest)

        osc.start(now + st.offset)
        oscHarm.start(now + st.offset)
        osc.stop(now + st.offset + st.dur + 0.03)
        oscHarm.stop(now + st.offset + st.dur + 0.03)
        activePlaybackNodes.push(osc, oscHarm, harmGain, gain)
      }
      break
    }

    case 'classic-alarm': {
      // 5. Classic Alarm: crisp rhythmic bedside alarm (3 bursts x 4 quick pulses)
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(2600, now)
      filter.connect(dest)
      activePlaybackNodes.push(filter)

      for (let burst = 0; burst < 3; burst++) {
        const burstBase = now + burst * 0.62
        for (let pulse = 0; pulse < 4; pulse++) {
          const t0 = burstBase + pulse * 0.105
          const dur = 0.072
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()

          osc.type = 'square'
          osc.frequency.setValueAtTime(pulse % 2 === 0 ? 1046.5 : 1318.51, t0)

          gain.gain.setValueAtTime(0.0001, t0)
          gain.gain.linearRampToValueAtTime(0.24, t0 + 0.006)
          gain.gain.setValueAtTime(0.22, t0 + dur - 0.012)
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)

          osc.connect(gain)
          gain.connect(filter)
          osc.start(t0)
          osc.stop(t0 + dur + 0.01)
          activePlaybackNodes.push(osc, gain)
        }
      }
      break
    }
  }
}

/**
 * Plays one of the 5 synthesized Web Audio API Pomodoro completion sounds.
 * Resumes suspended AudioContext automatically for iOS Safari / Android Chrome reliability.
 */
export function playPomodoroAlertSound(soundId: PomodoroSoundId): void {
  try {
    const ctx = getPomodoroAudioContext()
    if (!ctx) return

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          scheduleSound(ctx, soundId)
        })
        .catch(() => {
          // Ignore if browser strictly blocks audio without gesture
        })
    } else {
      scheduleSound(ctx, soundId)
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}
