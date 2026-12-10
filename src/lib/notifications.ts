export type BrowserNotificationState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported'

let sharedAudioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!Ctx) return null
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx()
  }
  return sharedAudioCtx
}

/**
 * Unlocks Web Audio on the first user gesture so real-time chat chimes play reliably.
 */
export function unlockNotificationAudio(): void {
  try {
    const ctx = getAudioContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume()
    }
  } catch {
    // Ignore autoplay errors silently
  }
}

/**
 * Synthesizes a soft, pleasant two-note notification chime using Web Audio API.
 * Requires zero external audio assets.
 */
export function playChatNotificationSound(): void {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    if (ctx.state === 'suspended') {
      void ctx.resume()
    }

    const now = ctx.currentTime

    // Note 1: warm soft chime (E5 - 659.25 Hz)
    const osc1 = ctx.createOscillator()
    const gain1 = ctx.createGain()
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(659.25, now)
    gain1.gain.setValueAtTime(0.0001, now)
    gain1.gain.exponentialRampToValueAtTime(0.075, now + 0.02)
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.24)
    osc1.connect(gain1)
    gain1.connect(ctx.destination)
    osc1.start(now)
    osc1.stop(now + 0.26)

    // Note 2: gentle uplift harmonic (A5 - 880 Hz)
    const osc2 = ctx.createOscillator()
    const gain2 = ctx.createGain()
    osc2.type = 'sine'
    osc2.frequency.setValueAtTime(880, now + 0.11)
    gain2.gain.setValueAtTime(0.0001, now + 0.11)
    gain2.gain.exponentialRampToValueAtTime(0.065, now + 0.13)
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.42)
    osc2.connect(gain2)
    gain2.connect(ctx.destination)
    osc2.start(now + 0.11)
    osc2.stop(now + 0.44)
  } catch {
    // Ignore audio API errors on restricted browsers
  }
}

export function getBrowserNotificationPermission(): BrowserNotificationState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return window.Notification.permission
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  try {
    const result = await window.Notification.requestPermission()
    return result
  } catch {
    return window.Notification.permission
  }
}

export async function showBrowserChatNotification(options: {
  title: string
  body: string
  tag: string
  onClick?: () => void
}): Promise<void> {
  if (getBrowserNotificationPermission() !== 'granted') return

  const notificationOptions: NotificationOptions = {
    body: options.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: options.tag,
    silent: false,
  }

  try {
    // Prefer Service Worker notification for full Android Chrome PWA support
    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      navigator.serviceWorker.controller
    ) {
      const registration = await navigator.serviceWorker.ready
      await registration.showNotification(options.title, notificationOptions)
      return
    }
  } catch {
    // Fall back to standard Window Notification below
  }

  try {
    const notif = new window.Notification(options.title, notificationOptions)
    notif.onclick = () => {
      window.focus()
      options.onClick?.()
      notif.close()
    }
  } catch {
    // Ignore if blocked by platform policy
  }
}
