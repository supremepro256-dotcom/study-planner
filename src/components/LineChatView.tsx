import {
  ArrowLeft,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  Maximize2,
  MessageCircle,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '../context/preferencesStore'
import { formatChatDayDivider, formatChatTime, getLocalDateString } from '../lib/date'
import type { ChatMessage, FriendProfile } from '../types'

const MAX_IMAGE_BYTES = 50 * 1024 * 1024

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function deriveDownloadFileName(url: string, msgId: string): string {
  if (url.startsWith('data:image/')) {
    const mimeMatch = /^data:image\/([a-z0-9+.-]+);/i.exec(url)
    const rawExt = (mimeMatch?.[1] ?? 'png').toLowerCase()
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt.replace(/[^a-z0-9]/g, '') || 'png'
    return `study-planner-photo-${msgId.slice(0, 8)}.${ext}`
  }
  try {
    const parsed = new URL(url, window.location.origin)
    const segment = parsed.pathname.split('/').pop()
    if (segment && /\.[a-z0-9]{2,6}$/i.test(segment)) {
      return decodeURIComponent(segment)
    }
  } catch {
    // ignore URL parse error
  }
  return `study-planner-photo-${msgId.slice(0, 8)}.png`
}

async function downloadOriginalImage(url: string, msgId: string): Promise<void> {
  const filename = deriveDownloadFileName(url, msgId)
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Download failed')
    const blob = await response.blob()
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
  } catch {
    // Fallback for cross-origin URLs without CORS download permission
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }
}

interface LineChatViewProps {
  currentUserId: string
  friend: FriendProfile
  messages: ChatMessage[]
  isLoading: boolean
  onBack: () => void
  onSendMessage: (content: string, imageFile?: File | null) => Promise<void>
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
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [lightboxImage, setLightboxImage] = useState<{
    url: string
    msgId: string
    caption?: string
  } | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)

  const scrollEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, friend.id])

  // Clean up object URL whenever pending preview changes or unmounts
  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) {
        URL.revokeObjectURL(pendingPreviewUrl)
      }
    }
  }, [pendingPreviewUrl])

  // Close Lightbox on Escape before FriendsChatDrawer Escape listener runs
  useEffect(() => {
    if (!lightboxImage) return
    const handleLightboxEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        setLightboxImage(null)
      }
    }
    window.addEventListener('keydown', handleLightboxEscape, true)
    return () => {
      window.removeEventListener('keydown', handleLightboxEscape, true)
    }
  }, [lightboxImage])

  const clearPendingFile = () => {
    setPendingFile(null)
    setPendingPreviewUrl(null)
    setUploadError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleSelectImage = (event: ChangeEvent<HTMLInputElement>) => {
    setUploadError(null)
    const file = event.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setUploadError(t.chatImageInvalidType)
      event.target.value = ''
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError(t.chatImageTooLarge)
      event.target.value = ''
      return
    }

    setPendingFile(file)
    setPendingPreviewUrl(URL.createObjectURL(file))
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const clean = draft.trim()
    const fileToSend = pendingFile
    if ((!clean && !fileToSend) || isSending) return

    setUploadError(null)
    setIsSending(true)
    setDraft('')
    try {
      await onSendMessage(clean, fileToSend)
      clearPendingFile()
    } catch {
      // Restore draft if sending failed
      setDraft(clean)
    } finally {
      setIsSending(false)
    }
  }

  const handleDownload = async (url: string, msgId: string) => {
    if (isDownloading) return
    setIsDownloading(true)
    try {
      await downloadOriginalImage(url, msgId)
    } finally {
      setIsDownloading(false)
    }
  }

  const friendInitial = (friend.display_name || 'F').trim().charAt(0).toUpperCase()
  const canSend = (Boolean(draft.trim()) || Boolean(pendingFile)) && !isSending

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
                !isMine &&
                (!prevMsg ||
                  prevMsg.sender_id !== msg.sender_id ||
                  showDateDivider)
              const hasImage = Boolean(msg.image_url)
              const hasText = Boolean(msg.content?.trim())

              const renderBubbleContent = () => (
                <div className={hasText && hasImage ? 'space-y-1.5' : ''}>
                  {hasImage && msg.image_url && (
                    <div className="group/img relative overflow-hidden rounded-xl">
                      <button
                        type="button"
                        data-testid="chat-image-preview-btn"
                        aria-label={t.chatImageViewFull}
                        title={t.chatImageViewFull}
                        onClick={() =>
                          setLightboxImage({
                            url: msg.image_url!,
                            msgId: msg.id,
                            caption: hasText ? msg.content : undefined,
                          })
                        }
                        className="relative block w-full cursor-zoom-in overflow-hidden leading-none focus:outline-none"
                      >
                        <img
                          src={msg.image_url}
                          alt={hasText ? msg.content : t.chatImageAlt}
                          loading="lazy"
                          className="block max-h-64 w-full max-w-[260px] rounded-xl object-cover transition-transform duration-200 group-hover/img:scale-[1.02]"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-10 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition group-hover/img:bg-black/75"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </span>
                      </button>

                      {/* Original File Direct Download Button */}
                      <button
                        type="button"
                        data-testid="chat-image-download-btn"
                        title={t.chatImageDownloadOriginal}
                        aria-label={t.chatImageDownloadOriginal}
                        onClick={() => void handleDownload(msg.image_url!, msg.id)}
                        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition hover:bg-black/75 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {hasText && (
                    <div className={hasImage ? 'px-1.5 pb-0.5 pt-0.5' : ''}>
                      {msg.content}
                    </div>
                  )}
                </div>
              )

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
                      <div
                        className={`max-w-[78%] break-words rounded-2xl rounded-tr-[4px] bg-[#9FE870] text-sm leading-relaxed text-[#1B2B1E] shadow-xs dark:bg-[#2B7A4F] dark:text-white ${
                          hasImage ? 'p-1.5' : 'px-3.5 py-2'
                        }`}
                      >
                        {renderBubbleContent()}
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
                      <div
                        className={`max-w-[78%] break-words rounded-2xl rounded-tl-[4px] bg-white text-sm leading-relaxed text-[#2f3437] shadow-xs dark:bg-[#232a27] dark:text-[#eceeed] ${
                          hasImage ? 'p-1.5' : 'px-3.5 py-2'
                        }`}
                      >
                        {renderBubbleContent()}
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

      {/* Validation Error Banner */}
      {uploadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-t border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            aria-label={t.close}
            className="rounded p-0.5 hover:bg-red-200/50 dark:hover:bg-red-500/20 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pending Original-Quality Image Preview Strip */}
      {pendingFile && pendingPreviewUrl && (
        <div
          id="chat-pending-image-bar"
          className="flex items-center gap-3 border-t border-[#2f3437]/10 bg-[#f7f9f8] px-3 py-2.5 dark:border-white/10 dark:bg-[#161c1a]"
        >
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#2f3437]/12 bg-black/5 dark:border-white/15">
            <img
              src={pendingPreviewUrl}
              alt={pendingFile.name}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-300">
                <Sparkles className="h-2.5 w-2.5" />
                {t.chatOriginalQualityBadge}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs font-medium text-[#2f3437] dark:text-[#eceeed]">
              {isSending ? t.chatUploadingImage : pendingFile.name}
            </p>
            <p className="text-[10.5px] text-[#6b6f76] dark:text-[#989f9c] tabular-nums">
              {formatFileSize(pendingFile.size)}
            </p>
          </div>

          <button
            id="chat-remove-pending-image-btn"
            type="button"
            disabled={isSending}
            onClick={clearPendingFile}
            aria-label={t.chatRemovePendingImage}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#6b6f76] transition hover:bg-black/8 hover:text-[#1e2326] disabled:opacity-40 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Bottom LINE-style Message Composer with Original Image Upload Button */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[#2f3437]/10 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#191f1d] safe-bottom"
      >
        <input
          ref={fileInputRef}
          id="chat-image-input"
          type="file"
          accept="image/*"
          onChange={handleSelectImage}
          className="hidden"
        />

        <button
          id="chat-image-upload-btn"
          type="button"
          disabled={isSending}
          onClick={() => fileInputRef.current?.click()}
          title={t.chatAttachImageTitle}
          aria-label={t.chatAttachImageAria}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition cursor-pointer disabled:opacity-45 ${
            pendingFile
              ? 'border-[#2e483b]/35 bg-[#eef3f0] text-[#2e483b] dark:border-[#5cb58a]/40 dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]'
              : 'border-[#2f3437]/12 bg-[#f5f6f7] text-[#52565c] hover:bg-[#e9ecef] hover:text-[#1e2326] dark:border-white/12 dark:bg-white/[0.06] dark:text-[#b4bab7] dark:hover:bg-white/[0.12] dark:hover:text-white'
          }`}
        >
          <ImagePlus className="h-4 w-4" />
        </button>

        <input
          id="chat-message-input"
          type="text"
          autoComplete="off"
          placeholder={
            pendingFile
              ? t.chatImageCaptionPlaceholder
              : t.chatInputPlaceholder
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="flex-1 rounded-full border border-[#2f3437]/12 bg-[#f5f6f7] px-4 py-2 text-sm text-[#2f3437] placeholder-[#8b8e93] outline-none transition focus:border-[#2E8B57] focus:bg-white dark:border-white/12 dark:bg-white/[0.06] dark:text-[#eceeed] dark:placeholder-[#787e7b] dark:focus:border-[#4D9A76]"
        />

        <button
          id="chat-send-btn"
          type="submit"
          disabled={!canSend}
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

      {/* Full-Screen Original Quality Image Lightbox (portaled to document.body for true full-viewport display) */}
      {lightboxImage &&
        createPortal(
          <div
            id="chat-image-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={t.chatImageViewFull}
            className="fixed inset-0 z-[70] flex flex-col bg-black/92 backdrop-blur-md"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxImage(null)
            }}
          >
            {/* Lightbox Top Action Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-black/50 px-4 py-3 text-white safe-top">
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                {t.chatOriginalQualityBadge}
              </span>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  id="lightbox-download-btn"
                  type="button"
                  disabled={isDownloading}
                  onClick={() =>
                    void handleDownload(lightboxImage.url, lightboxImage.msgId)
                  }
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/25 disabled:opacity-50 cursor-pointer"
                >
                  {isDownloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>{t.chatImageDownloadOriginal}</span>
                </button>

                <a
                  href={lightboxImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t.chatImageOpenNewTab}
                  aria-label={t.chatImageOpenNewTab}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                <button
                  id="lightbox-close-btn"
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  aria-label={t.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Full-Resolution Image Canvas */}
            <div
              className="flex flex-1 flex-col items-center justify-center overflow-auto p-4 sm:p-6"
              onClick={(e) => {
                if (e.target === e.currentTarget) setLightboxImage(null)
              }}
            >
              <img
                id="lightbox-full-image"
                src={lightboxImage.url}
                alt={lightboxImage.caption || t.chatImageAlt}
                className="max-h-[82dvh] max-w-[94vw] rounded-xl object-contain shadow-2xl"
              />
              {lightboxImage.caption && (
                <p className="mt-3 max-w-xl rounded-xl bg-black/55 px-4 py-2 text-center text-sm text-white/95">
                  {lightboxImage.caption}
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
