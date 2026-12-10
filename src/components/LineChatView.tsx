import { ArrowLeft, Loader2, MessageCircle, Send } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { formatChatDayDivider, formatChatTime, getLocalDateString } from '../lib/date'
import type { ChatMessage, FriendProfile } from '../types'

interface LineChatViewProps {
  currentUserId: string
  friend: FriendProfile
  messages: ChatMessage[]
  isLoading: boolean
  onBack: () => void
  onSendMessage: (content: string) => Promise<void>
}

export function LineChatView({
  currentUserId,
  friend,
  messages,
  isLoading,
  onBack,
  onSendMessage,
}: LineChatViewProps) {
  const { lang, t } = usePreferences()
  const [draft, setDraft] = useState('')
  const [isSending, setIsSending] = useState(false)
  const scrollEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, friend.id])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const clean = draft.trim()
    if (!clean || isSending) return

    setIsSending(true)
    setDraft('')
    try {
      await onSendMessage(clean)
    } catch {
      // Restore draft if sending failed
      setDraft(clean)
    } finally {
      setIsSending(false)
    }
  }

  const friendInitial = (friend.display_name || 'F').trim().charAt(0).toUpperCase()

  return (
    <div className="flex h-full flex-col">
      {/* LINE-style Chat Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#2f3437]/10 bg-white/95 px-3 py-3 dark:border-white/10 dark:bg-[#191f1d]/95">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            id="chat-back-btn"
            type="button"
            onClick={onBack}
            aria-label={t.chatBackToFriends}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#52565c] transition hover:bg-[#2f3437]/[0.06] hover:text-[#2f3437] dark:text-[#a4aaa7] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2e483b]/15 text-sm font-semibold text-[#2e483b] dark:bg-[#4d9a76]/25 dark:text-[#86d1ab]">
            {friendInitial}
          </div>

          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
              {friend.display_name}
            </h3>
            <p className="truncate text-[11px] text-[#6b6f76] dark:text-[#989f9c] tabular-nums">
              {t.friendStudyProgressLabel} {friend.study_progress}% • 🔥{' '}
              {friend.streak_count}
            </p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
          {t.chatRealtimeBadge}
        </span>
      </div>

      {/* LINE-style Chat Message Feed */}
      <div
        id="line-chat-messages"
        className="flex-1 overflow-y-auto bg-[#E5EDF2] px-3.5 py-4 dark:bg-[#111615]"
      >
        {isLoading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-[#2e483b] dark:text-[#68b58f]" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-[#2e483b] shadow-xs dark:bg-white/[0.07] dark:text-[#7ccba4]">
              <MessageCircle className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
              {t.chatEmptyTitle}
            </p>
            <p className="mt-1 text-xs text-[#6b6f76] dark:text-[#989f9c]">
              {t.chatEmptySub}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {messages.map((msg, idx) => {
              const isMine = msg.sender_id === currentUserId
              const prevMsg = idx > 0 ? messages[idx - 1] : null
              const currentDayKey = getLocalDateString(new Date(msg.created_at))
              const prevDayKey = prevMsg
                ? getLocalDateString(new Date(prevMsg.created_at))
                : null
              const showDateDivider = currentDayKey !== prevDayKey
              const showFriendAvatar =
                !isMine && (!prevMsg || prevMsg.sender_id !== msg.sender_id || showDateDivider)

              return (
                <div key={msg.id}>
                  {showDateDivider && (
                    <div className="my-3 flex justify-center">
                      <span className="rounded-full bg-black/15 px-3 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs dark:bg-white/10 dark:text-[#c7cdca]">
                        {formatChatDayDivider(msg.created_at, lang)}
                      </span>
                    </div>
                  )}

                  {isMine ? (
                    /* My Message Bubble — Right-aligned LINE Green */
                    <div
                      data-sender="me"
                      className="flex items-end justify-end gap-1.5"
                    >
                      <div className="flex flex-col items-end pb-0.5 text-[10px] leading-tight text-[#5e6c78] dark:text-[#7f8a86] tabular-nums">
                        {msg.is_read && (
                          <span className="font-medium text-[#2E6F53] dark:text-[#68b58f]">
                            {t.chatReadLabel}
                          </span>
                        )}
                        <span>{formatChatTime(msg.created_at)}</span>
                      </div>
                      <div className="max-w-[75%] break-words rounded-2xl rounded-tr-[4px] bg-[#9FE870] px-3.5 py-2 text-sm leading-relaxed text-[#1B2B1E] shadow-xs dark:bg-[#2B7A4F] dark:text-white">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    /* Friend Message Bubble — Left-aligned Clean White / Dark Card */
                    <div
                      data-sender="friend"
                      className="flex items-end justify-start gap-2"
                    >
                      <div className="w-7 shrink-0 self-start">
                        {showFriendAvatar && (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-semibold text-[#2e483b] shadow-2xs dark:bg-[#242c29] dark:text-[#86d1ab]">
                            {friendInitial}
                          </div>
                        )}
                      </div>
                      <div className="max-w-[75%] break-words rounded-2xl rounded-tl-[4px] bg-white px-3.5 py-2 text-sm leading-relaxed text-[#2f3437] shadow-xs dark:bg-[#232a27] dark:text-[#eceeed]">
                        {msg.content}
                      </div>
                      <span className="pb-0.5 text-[10px] text-[#5e6c78] dark:text-[#7f8a86] tabular-nums">
                        {formatChatTime(msg.created_at)}
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Bottom LINE-style Message Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[#2f3437]/10 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#191f1d] safe-bottom"
      >
        <input
          id="chat-message-input"
          type="text"
          autoComplete="off"
          placeholder={t.chatInputPlaceholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="flex-1 rounded-full border border-[#2f3437]/12 bg-[#f5f6f7] px-4 py-2 text-sm text-[#2f3437] placeholder-[#8b8e93] outline-none transition focus:border-[#2E8B57] focus:bg-white dark:border-white/12 dark:bg-white/[0.06] dark:text-[#eceeed] dark:placeholder-[#787e7b] dark:focus:border-[#4D9A76]"
        />
        <button
          id="chat-send-btn"
          type="submit"
          disabled={!draft.trim() || isSending}
          aria-label={t.chatSendAria}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#06C755] text-white shadow-xs transition hover:bg-[#05b24c] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#2E8B57] dark:hover:bg-[#257448] cursor-pointer"
        >
          {isSending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>
    </div>
  )
}
