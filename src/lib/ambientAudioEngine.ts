/**
 * Procedural Web Audio API Ambient Nature Soundscape Engine.
 * Generates seamless, zero-dependency, looping ambient nature audio matched to
 * all 10 ambient nature video scenes so background video sound works 100%
 * offline/PWA and never fails with 404 or CORS errors on desktop, Android, or iOS.
 */

interface ActiveSceneRig {
  sceneId: string
  masterGain: GainNode
  nodes: AudioNode[]
  timers: number[]
}

let ambientAudioCtx: AudioContext | null = null
let sharedPinkBuffer: AudioBuffer | null = null
let sharedBrownBuffer: AudioBuffer | null = null
let activeRig: ActiveSceneRig | null = null
let desiredSceneId: string | null = null
let desiredVolume = 0.45

function getAmbientAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!Ctx) return null
  if (!ambientAudioCtx) {
    ambientAudioCtx = new Ctx()
  }
  return ambientAudioCtx
}

function getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedPinkBuffer && sharedPinkBuffer.sampleRate === ctx.sampleRate) {
    return sharedPinkBuffer
  }
  const length = ctx.sampleRate * 6
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch)
    let b0 = 0
    let b1 = 0
    let b2 = 0
    let b3 = 0
    let b4 = 0
    let b5 = 0
    let b6 = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + white * 0.0555179
      b1 = 0.99332 * b1 + white * 0.0750759
      b2 = 0.969 * b2 + white * 0.153852
      b3 = 0.8665 * b3 + white * 0.3104856
      b4 = 0.55 * b4 + white * 0.5329522
      b5 = -0.7616 * b5 - white * 0.016898
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055
      b6 = white * 0.115926
    }
  }
  sharedPinkBuffer = buffer
  return buffer
}

function getBrownNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedBrownBuffer && sharedBrownBuffer.sampleRate === ctx.sampleRate) {
    return sharedBrownBuffer
  }
  const length = ctx.sampleRate * 6
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch)
    let lastOut = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      lastOut = (lastOut + 0.02 * white) / 1.02
      out[i] = lastOut * 1.8
    }
  }
  sharedBrownBuffer = buffer
  return buffer
}

function createLoopingNoise(
  ctx: AudioContext,
  type: 'pink' | 'brown',
): AudioBufferSourceNode {
  const src = ctx.createBufferSource()
  src.buffer =
    type === 'brown' ? getBrownNoiseBuffer(ctx) : getPinkNoiseBuffer(ctx)
  src.loop = true
  src.start()
  return src
}

function addLfo(
  ctx: AudioContext,
  nodes: AudioNode[],
  freq: number,
  depth: number,
  target: AudioParam,
): void {
  const lfo = ctx.createOscillator()
  const lfoGain = ctx.createGain()
  lfo.type = 'sine'
  lfo.frequency.setValueAtTime(freq, ctx.currentTime)
  lfoGain.gain.setValueAtTime(depth, ctx.currentTime)
  lfo.connect(lfoGain)
  lfoGain.connect(target)
  lfo.start()
  nodes.push(lfo, lfoGain)
}

function teardownRig(rig: ActiveSceneRig, ctx: AudioContext, immediate = false): void {
  for (const id of rig.timers) {
    window.clearInterval(id)
    window.clearTimeout(id)
  }
  rig.timers = []

  const now = ctx.currentTime
  try {
    rig.masterGain.gain.cancelScheduledValues(now)
    rig.masterGain.gain.setValueAtTime(
      Math.max(0.0001, rig.masterGain.gain.value),
      now,
    )
    if (immediate) {
      rig.masterGain.gain.setValueAtTime(0.0001, now)
    } else {
      rig.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3)
    }
  } catch {
    // ignore audio scheduling edge cases
  }

  const cleanup = () => {
    for (const node of rig.nodes) {
      try {
        if ('stop' in node && typeof (node as AudioBufferSourceNode).stop === 'function') {
          ;(node as AudioBufferSourceNode).stop()
        }
        node.disconnect()
      } catch {
        // already stopped
      }
    }
    try {
      rig.masterGain.disconnect()
    } catch {
      // ignore
    }
  }

  if (immediate) {
    cleanup()
  } else {
    window.setTimeout(cleanup, 340)
  }
}

function buildSceneRig(
  ctx: AudioContext,
  sceneId: string,
  targetVolume: number,
): ActiveSceneRig {
  const now = ctx.currentTime
  const masterGain = ctx.createGain()
  masterGain.gain.setValueAtTime(0.0001, now)
  masterGain.gain.linearRampToValueAtTime(
    Math.max(0.0001, targetVolume),
    now + 0.65,
  )
  masterGain.connect(ctx.destination)

  const nodes: AudioNode[] = []
  const timers: number[] = []

  const addFilteredNoise = (
    noiseType: 'pink' | 'brown',
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    gainVal: number,
    lfoFreq?: number,
    lfoFreqDepth?: number,
    lfoGainFreq?: number,
    lfoGainDepth?: number,
  ) => {
    const src = createLoopingNoise(ctx, noiseType)
    const filter = ctx.createBiquadFilter()
    filter.type = filterType
    filter.frequency.setValueAtTime(freq, now)
    filter.Q.setValueAtTime(q, now)

    const g = ctx.createGain()
    g.gain.setValueAtTime(gainVal, now)

    src.connect(filter)
    filter.connect(g)
    g.connect(masterGain)
    nodes.push(src, filter, g)

    if (lfoFreq && lfoFreqDepth) {
      addLfo(ctx, nodes, lfoFreq, lfoFreqDepth, filter.frequency)
    }
    if (lfoGainFreq && lfoGainDepth) {
      addLfo(ctx, nodes, lfoGainFreq, lfoGainDepth, g.gain)
    }
  }

  switch (sceneId) {
    case 'ocean-cliff': {
      // Rhythmic ocean waves swelling and receding + soft sea spray
      addFilteredNoise('brown', 'lowpass', 380, 0.7, 0.52, 0.115, 240, 0.115, 0.24)
      addFilteredNoise('pink', 'bandpass', 920, 0.55, 0.26, 0.115, 520, 0.115, 0.14)
      addFilteredNoise('pink', 'highpass', 2400, 0.5, 0.04, 0.08, 400)
      break
    }

    case 'river-waterfall': {
      // Steady rushing waterfall low-mid body + lively sparkling forest stream
      addFilteredNoise('brown', 'lowpass', 460, 0.6, 0.42, 0.18, 80)
      addFilteredNoise('pink', 'bandpass', 1150, 0.5, 0.34, 0.27, 260)
      addFilteredNoise('pink', 'bandpass', 2700, 0.9, 0.13, 0.42, 480, 0.33, 0.04)
      break
    }

    case 'rainforest': {
      // Gentle steady rain across leaves + soft distant rumble + periodic raindrop plinks
      addFilteredNoise('brown', 'lowpass', 220, 0.7, 0.24, 0.08, 45)
      addFilteredNoise('pink', 'bandpass', 1650, 0.45, 0.34, 0.16, 280)
      addFilteredNoise('pink', 'highpass', 3600, 0.5, 0.11, 0.22, 500)

      const dropTimer = window.setInterval(() => {
        if (ctx.state !== 'running') return
        if (Math.random() > 0.68) return
        const t0 = ctx.currentTime + Math.random() * 0.18
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        const baseFreq = 950 + Math.random() * 1400
        osc.type = 'sine'
        osc.frequency.setValueAtTime(baseFreq, t0)
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, t0 + 0.045)
        g.gain.setValueAtTime(0.0001, t0)
        g.gain.linearRampToValueAtTime(0.022 + Math.random() * 0.018, t0 + 0.006)
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065)
        osc.connect(g)
        g.connect(masterGain)
        osc.start(t0)
        osc.stop(t0 + 0.08)
      }, 420)
      timers.push(dropTimer)
      break
    }

    case 'mountains-mist': {
      // Cool morning highland breeze drifting through tall pines
      addFilteredNoise('brown', 'lowpass', 280, 0.8, 0.38, 0.085, 110, 0.085, 0.12)
      addFilteredNoise('pink', 'bandpass', 620, 1.4, 0.18, 0.11, 220, 0.095, 0.07)
      addFilteredNoise('pink', 'bandpass', 1450, 0.9, 0.06, 0.14, 300)
      break
    }

    case 'snowy-peaks': {
      // Crisp alpine winter wind sweeping over snow peaks
      addFilteredNoise('brown', 'lowpass', 240, 0.7, 0.34, 0.075, 90)
      addFilteredNoise('pink', 'bandpass', 520, 3.2, 0.16, 0.09, 210, 0.09, 0.07)
      addFilteredNoise('pink', 'bandpass', 880, 2.8, 0.09, 0.13, 280, 0.11, 0.04)
      break
    }

    case 'aurora-borealis': {
      // Hushed arctic night air + ethereal warm northern-lights ambient drone
      addFilteredNoise('brown', 'lowpass', 240, 0.8, 0.25, 0.07, 70)
      addFilteredNoise('pink', 'bandpass', 540, 1.8, 0.08, 0.06, 140)

      const droneFreqs = [130.81, 196.0, 293.66, 392.0] // C3, G3, D4, G4
      for (const [i, freq] of droneFreqs.entries()) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now)
        const baseG = i < 2 ? 0.048 : 0.022
        g.gain.setValueAtTime(baseG, now)
        addLfo(ctx, nodes, 0.055 + i * 0.017, baseG * 0.45, g.gain)
        osc.connect(g)
        g.connect(masterGain)
        osc.start(now)
        nodes.push(osc, g)
      }
      break
    }

    case 'clouds-sky': {
      // High-altitude airy breeze + calm open sky warmth
      addFilteredNoise('pink', 'bandpass', 440, 0.85, 0.24, 0.075, 160, 0.075, 0.09)
      addFilteredNoise('brown', 'lowpass', 200, 0.6, 0.26, 0.06, 55)
      const skyFreqs = [174.61, 261.63] // F3, C4
      for (const [i, freq] of skyFreqs.entries()) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now)
        const baseG = i === 0 ? 0.032 : 0.02
        g.gain.setValueAtTime(baseG, now)
        addLfo(ctx, nodes, 0.06 + i * 0.02, baseG * 0.4, g.gain)
        osc.connect(g)
        g.connect(masterGain)
        osc.start(now)
        nodes.push(osc, g)
      }
      break
    }

    case 'flower-meadow': {
      // Gentle sunlit meadow breeze + soft distant spring bird chirps
      addFilteredNoise('pink', 'bandpass', 950, 0.75, 0.16, 0.12, 320, 0.12, 0.06)
      addFilteredNoise('brown', 'lowpass', 240, 0.6, 0.2, 0.09, 60)

      const birdTimer = window.setInterval(() => {
        if (ctx.state !== 'running') return
        if (Math.random() > 0.55) return
        const baseTime = ctx.currentTime + 0.05
        const notes = 2 + Math.floor(Math.random() * 2)
        const startPitch = 2100 + Math.random() * 900
        for (let n = 0; n < notes; n++) {
          const t0 = baseTime + n * 0.13
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.type = 'sine'
          const p0 = startPitch + n * 180
          osc.frequency.setValueAtTime(p0, t0)
          osc.frequency.exponentialRampToValueAtTime(p0 * 1.24, t0 + 0.055)
          osc.frequency.exponentialRampToValueAtTime(p0 * 0.94, t0 + 0.1)
          g.gain.setValueAtTime(0.0001, t0)
          g.gain.linearRampToValueAtTime(0.024, t0 + 0.015)
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11)
          osc.connect(g)
          g.connect(masterGain)
          osc.start(t0)
          osc.stop(t0 + 0.12)
        }
      }, 2600)
      timers.push(birdTimer)
      break
    }

    case 'starry-night': {
      // Peaceful starry night hush + subtle evening cricket chorus
      addFilteredNoise('brown', 'lowpass', 210, 0.7, 0.22, 0.06, 45)
      addFilteredNoise('pink', 'bandpass', 700, 0.8, 0.05, 0.08, 120)

      const cricketTimer = window.setInterval(() => {
        if (ctx.state !== 'running') return
        const tBase = ctx.currentTime + 0.04
        const carrierFreq = 3950 + (Math.random() * 260 - 130)
        // 3 soft rapid cricket chirps
        for (let k = 0; k < 3; k++) {
          const t0 = tBase + k * 0.085
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(carrierFreq, t0)
          g.gain.setValueAtTime(0.0001, t0)
          g.gain.linearRampToValueAtTime(0.016, t0 + 0.014)
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06)
          osc.connect(g)
          g.connect(masterGain)
          osc.start(t0)
          osc.stop(t0 + 0.07)
        }
      }, 1650)
      timers.push(cricketTimer)
      break
    }

    case 'lakeside-sunset': {
      // Calm golden-hour lakeside ripples lapping softly + warm dusk breeze
      addFilteredNoise('brown', 'lowpass', 300, 0.7, 0.34, 0.21, 90, 0.21, 0.12)
      addFilteredNoise('pink', 'bandpass', 780, 0.8, 0.2, 0.29, 260, 0.29, 0.09)
      addFilteredNoise('pink', 'bandpass', 1800, 1.1, 0.06, 0.34, 340)
      break
    }

    default: {
      // Gentle universal nature breeze fallback
      addFilteredNoise('brown', 'lowpass', 300, 0.7, 0.32, 0.09, 100)
      addFilteredNoise('pink', 'bandpass', 800, 0.8, 0.14, 0.12, 220)
      break
    }
  }

  return {
    sceneId,
    masterGain,
    nodes,
    timers,
  }
}

export function getSceneSoundLabel(
  sceneId: string,
  lang: 'th' | 'en',
): string {
  const map: Record<string, { th: string; en: string }> = {
    'mountains-mist': {
      th: 'สายลมภูเขาและป่าสน',
      en: 'Mountain Breeze & Pines',
    },
    'river-waterfall': {
      th: 'เสียงน้ำตกและลำธารไหล',
      en: 'Waterfall & Forest Stream',
    },
    'ocean-cliff': {
      th: 'เสียงเกลียวคลื่นทะเลซัดฝั่ง',
      en: 'Ocean Waves & Coastal Surf',
    },
    'aurora-borealis': {
      th: 'ลมหนาวขั้วโลกและเสียงราตรี',
      en: 'Arctic Breeze & Aurora Hum',
    },
    rainforest: {
      th: 'เสียงฝนโปรยปรายและหยดน้ำ',
      en: 'Gentle Rainforest Rainfall',
    },
    'snowy-peaks': {
      th: 'เสียงลมหนาวบนยอดเขาหิมะ',
      en: 'Alpine Winter Wind',
    },
    'clouds-sky': {
      th: 'สายลมท้องฟ้าโปร่ง',
      en: 'High-Altitude Sky Breeze',
    },
    'flower-meadow': {
      th: 'ลมทุ่งดอกไม้และเสียงนกยามเช้า',
      en: 'Meadow Breeze & Distant Birds',
    },
    'starry-night': {
      th: 'เสียงธรรมชาติยามค่ำคืน',
      en: 'Peaceful Night Ambience',
    },
    'lakeside-sunset': {
      th: 'เสียงคลื่นน้ำทะเลสาบยามเย็น',
      en: 'Calm Lakeside Ripples',
    },
  }
  const entry = map[sceneId] ?? { th: 'เสียงธรรมชาติ', en: 'Nature Ambience' }
  return lang === 'en' ? entry.en : entry.th
}

/**
 * Starts or smoothly switches the looping ambient nature soundscape for `sceneId`.
 * Volume is in 0..100 scale.
 */
export function startAmbientVideoSound(
  sceneId: string,
  volumePercent: number,
): void {
  desiredSceneId = sceneId
  desiredVolume = Math.min(1, Math.max(0, volumePercent / 100))

  try {
    const ctx = getAmbientAudioContext()
    if (!ctx) return

    const launch = () => {
      if (desiredSceneId !== sceneId) return
      if (activeRig && activeRig.sceneId === sceneId) {
        activeRig.masterGain.gain.setTargetAtTime(
          Math.max(0.0001, desiredVolume),
          ctx.currentTime,
          0.08,
        )
        return
      }
      if (activeRig) {
        teardownRig(activeRig, ctx, false)
        activeRig = null
      }
      activeRig = buildSceneRig(ctx, sceneId, desiredVolume)
    }

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(launch)
        .catch(() => {
          // Will resume automatically on next user gesture via unlockAmbientVideoAudio()
        })
    } else {
      launch()
    }
  } catch {
    // Ignore restricted Web Audio contexts
  }
}

export function setAmbientVideoVolume(volumePercent: number): void {
  desiredVolume = Math.min(1, Math.max(0, volumePercent / 100))
  if (!ambientAudioCtx || !activeRig) return
  try {
    activeRig.masterGain.gain.setTargetAtTime(
      Math.max(0.0001, desiredVolume),
      ambientAudioCtx.currentTime,
      0.06,
    )
  } catch {
    // ignore
  }
}

export function stopAmbientVideoSound(immediate = false): void {
  desiredSceneId = null
  if (!ambientAudioCtx || !activeRig) return
  teardownRig(activeRig, ambientAudioCtx, immediate)
  activeRig = null
}

/**
 * Call on first user gesture so if Background Video Sound was saved ON in localStorage,
 * it begins playing smoothly as soon as the browser allows audio playback.
 */
export function unlockAmbientVideoAudio(): void {
  if (!desiredSceneId) return
  startAmbientVideoSound(desiredSceneId, Math.round(desiredVolume * 100))
}
