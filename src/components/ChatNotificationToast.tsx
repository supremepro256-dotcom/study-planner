import { MessageCircle, X } from 'lucide-react'
import { usePreferences } from '../context/preferencesStore'
import { formatChatTime } from '../lib/date'

export interface ChatToastItem {
  id: string
  friendId: string
  friendName: string
  content: string
  createdAt: string
}

interface ChatNotificationToastProps {
  items: ChatToastItem[]
  onOpenChat: (friendId: string) => void
  onDismiss: (id: string) => void
}

export function ChatNotificationToast({
  items,
  onOpenChat,
  onDismiss,
}: ChatNotificationToastProps) {
  const { t } = usePreferences()

  if (items.length === 0) return null

  return (
    <div
      id="chat-toast-container"
      aria-live="polite"
      className="pointer-events-none fixed right-3 top-16 z-50 flex w-[calc(100vw-1.5rem)] max-w-xs flex-col gap-2 sm:right-4 sm:w-80"
    >
      {items.map((item) => (
        <div
          key={item.id}
          data-testid="chat-notification-toast"
          className="pointer-events-auto animate-modal-in relative flex items-stretch overflow-hidden rounded-2xl border border-[#2f3437]/12 bg-white/96 shadow-xl backdrop-blur-xl transition hover:border-[#2e483b]/30 dark:border-white/15 dark:bg-[#1a211f]/96 dark:hover:border-[#4d9a76]/40"
        >
          <button
            type="button"
            onClick={() => {
              onDismiss(item.id)
              onOpenChat(item.friendId)
            }}
            className="flex min-w-0 flex-1 items-start gap-2.5 p-3 pr-9 text-left cursor-pointer"
          >
            {/* Avatar with Red Notification Dot */}
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2e483b]/14 text-xs font-semibold text-[#2e483b] dark:bg-[#4d9a76]/25 dark:text-[#86d1ab]">
              {item.friendName.charAt(0).toUpperCase()}
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red-500 dark:border-[#1a211f]" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-[#2f3437] dark:text-[#eceeed]">
                  {item.friendName}
                </span>
                <span className="shrink-0 text-[10px] text-[#8b8e93] dark:text-[#868c89] tabular-nums">
                  {formatChatTime(item.createdAt)}
                </span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-[#52565c] dark:text-[#b6bcba]">
                {item.content}
              </p>
              <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-[#2E6F53] dark:text-[#68b58f]">
                <MessageCircle className="h-3 w-3" />
                <span>{t.chatToastOpenHint}</span>
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onDismiss(item.id)
            }}
            aria-label={t.close}
            className="absolute right-2 top-2 rounded-lg p-1 text-[#8b8e93] transition hover:bg-black/5 hover:text-[#2f3437] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
