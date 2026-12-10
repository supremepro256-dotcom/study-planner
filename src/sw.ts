import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { clientsClaim } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'

declare let self: ServiceWorkerGlobalScope

interface PushPayloadData {
  title?: string
  body?: string
  icon?: string
  badge?: string
  tag?: string
  url?: string
  friendId?: string
}

// Activate updated Service Worker immediately and claim open clients
self.skipWaiting()
clientsClaim()

// Precache Vite build assets injected by vite-plugin-pwa (injectManifest)
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// SPA fallback route for offline support & deep links (e.g. /?chat=<friendId>)
const navigationHandler = createHandlerBoundToURL('/index.html')
registerRoute(
  new NavigationRoute(navigationHandler, {
    denylist: [/^\/api\//, /\/[^/?]+\.[^/]+$/],
  }),
)

// Cache Unsplash daily nature backgrounds
registerRoute(
  ({ url }) => url.origin === 'https://images.unsplash.com',
  new CacheFirst({
    cacheName: 'unsplash-nature-backgrounds',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 35,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
    ],
  }),
)

// Cache Google Fonts (Noto Sans Thai & Inter)
registerRoute(
  ({ url }) =>
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  }),
)

// ----------------------------------------------------------------------------
// Web Push Notification Handler (works even when app is closed / screen locked)
// ----------------------------------------------------------------------------
self.addEventListener('push', (event: PushEvent) => {
  if (!event.data) return

  let payload: PushPayloadData = {}
  try {
    payload = event.data.json() as PushPayloadData
  } catch {
    payload = {
      title: 'Study Planner',
      body: event.data.text(),
    }
  }

  const title = payload.title?.trim() || 'Study Planner — ข้อความใหม่'
  const body = payload.body?.trim() || 'คุณมีข้อความใหม่จากเพื่อน'
  const friendId = payload.friendId ?? null
  const targetUrl =
    payload.url || (friendId ? `/?chat=${encodeURIComponent(friendId)}` : '/')

  const options: NotificationOptions & {
    vibrate?: number[]
    renotify?: boolean
  } = {
    body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || (friendId ? `chat-${friendId}` : 'study-planner-chat'),
    renotify: true,
    vibrate: [120, 60, 120],
    data: {
      url: targetUrl,
      friendId,
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

// ----------------------------------------------------------------------------
// Notification Click Handler — Focus existing app window or launch PWA
// ----------------------------------------------------------------------------
self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()

  const data = (event.notification.data ?? {}) as {
    url?: string
    friendId?: string | null
  }
  const targetUrl = new URL(data.url || '/', self.location.origin).href

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if (data.friendId) {
              client.postMessage({
                type: 'OPEN_FRIEND_CHAT',
                friendId: data.friendId,
              })
            }
            return client.focus()
          }
        }
        return self.clients.openWindow(targetUrl)
      }),
  )
})
