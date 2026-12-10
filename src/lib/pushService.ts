import { translateErrorMessage } from './authErrors'
import { isSupabaseConfigured, supabase } from './supabase'

export type WebPushStatus =
  | 'subscribed'
  | 'unsubscribed'
  | 'denied'
  | 'unsupported'
  | 'missing_vapid'

const LOCAL_PUSH_KEY = 'study_planner_preview_push_v1'

const rawVapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim()

export function isVapidPublicKeyConfigured(): boolean {
  return Boolean(
    rawVapidPublicKey &&
      rawVapidPublicKey.length > 32 &&
      !rawVapidPublicKey.includes('[') &&
      !rawVapidPublicKey.includes('วาง'),
  )
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/**
 * Converts a URL-safe base64 VAPID Public Key to Uint8Array<ArrayBuffer>
 * required by PushManager.subscribe({ applicationServerKey }).
 */
export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  try {
    const existing = await navigator.serviceWorker.getRegistration()
    if (existing) {
      return await navigator.serviceWorker.ready
    }
    return null
  } catch {
    return null
  }
}

export async function getWebPushStatus(): Promise<WebPushStatus> {
  if (!isWebPushSupported()) return 'unsupported'
  if (!isVapidPublicKeyConfigured()) return 'missing_vapid'
  if (window.Notification.permission === 'denied') return 'denied'

  const registration = await getReadyServiceWorkerRegistration()
  if (registration) {
    try {
      const existing = await registration.pushManager.getSubscription()
      if (existing) return 'subscribed'
    } catch {
      // Ignore probe error
    }
  }

  // In local preview mode (without Supabase), check saved preview subscription state
  if (!isSupabaseConfigured) {
    try {
      if (window.localStorage.getItem(LOCAL_PUSH_KEY) === 'subscribed') {
        return 'subscribed'
      }
    } catch {
      // ignore storage errors
    }
  }

  return 'unsubscribed'
}

export async function subscribeDeviceToWebPush(
  userId: string,
): Promise<{ status: WebPushStatus; endpoint?: string }> {
  if (!isWebPushSupported()) {
    return { status: 'unsupported' }
  }
  if (!isVapidPublicKeyConfigured()) {
    return { status: 'missing_vapid' }
  }

  const permission = await window.Notification.requestPermission()
  if (permission === 'denied') {
    return { status: 'denied' }
  }
  if (permission !== 'granted') {
    return { status: 'unsubscribed' }
  }

  const registration = await getReadyServiceWorkerRegistration()
  if (!registration) {
    throw new Error(
      'Service Worker ยังไม่พร้อมทำงาน (กรุณาเปิดผ่าน HTTPS หรือ Production Build แล้วลองใหม่อีกครั้ง)',
    )
  }

  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(rawVapidPublicKey),
    })
  }

  const json = subscription.toJSON()
  const endpoint = json.endpoint ?? subscription.endpoint
  const p256dh = json.keys?.p256dh ?? ''
  const auth = json.keys?.auth ?? ''

  if (!endpoint || !p256dh || !auth) {
    throw new Error('ไม่สามารถอ่านกุญแจ Push Subscription จากอุปกรณ์นี้ได้')
  }

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint,
        p256dh,
        auth,
      },
      { onConflict: 'endpoint' },
    )

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
  } else {
    try {
      window.localStorage.setItem(LOCAL_PUSH_KEY, 'subscribed')
    } catch {
      // ignore
    }
  }

  return { status: 'subscribed', endpoint }
}

export async function unsubscribeDeviceFromWebPush(
  userId: string,
): Promise<WebPushStatus> {
  if (!isWebPushSupported()) return 'unsupported'

  const registration = await getReadyServiceWorkerRegistration()
  if (registration) {
    const existing = await registration.pushManager.getSubscription()
    if (existing) {
      const endpoint = existing.endpoint
      await existing.unsubscribe()

      if (isSupabaseConfigured && supabase) {
        await supabase
          .from('push_subscriptions')
          .delete()
          .eq('user_id', userId)
          .eq('endpoint', endpoint)
      }
    }
  }

  try {
    window.localStorage.removeItem(LOCAL_PUSH_KEY)
  } catch {
    // ignore
  }

  return 'unsubscribed'
}
