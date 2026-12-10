import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Film,
  ImagePlus,
  Loader2,
  Maximize2,
  MessageCircle,
  Mic,
  MoreVertical,
  Music,
  Paperclip,
  Pencil,
  Presentation,
  Send,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react'
import {
  type ChangeEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '../context/preferencesStore'
import {
  ALLOWED_DOCUMENT_ACCEPT,
  getFileExtension,
  validateChatMediaFile,
} from '../lib/cloudinary'
import { formatChatDayDivider, formatChatTime, getLocalDateString } from '../lib/date'
import type { ChatAttachmentInput } from '../lib/socialService'
import type { ChatMediaType, ChatMessage, FriendProfile } from '../types'
import { UserAvatar } from './UserAvatar'

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function deriveDownloadFileName(
  url: string,
  msgId: string,
  preferredName?: string | null,
  fallbackExt = 'png',
): string {
  if (preferredName?.trim()) return preferredName.trim()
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
  return `study-planner-file-${msgId.slice(0, 8)}.${fallbackExt}`
}

async function downloadOriginalFile(
  url: string,
  msgId: string,
  preferredName?: string | null,
  fallbackExt = 'png',
): Promise<void> {
  const filename = deriveDownloadFileName(url, msgId, preferredName, fallbackExt)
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

function getDocumentVisual(fileName?: string | null) {
  const ext = getFileExtension(fileName ?? '')
  if (ext === 'pdf') {
    return {
      label: 'PDF',
      Icon: FileText,
      badgeClass:
        'bg-red-500/15 text-red-700 dark:bg-red-500/25 dark:text-red-300',
    }
  }
  if (ext === 'doc' || ext === 'docx') {
    return {
      label: ext.toUpperCase(),
      Icon: FileText,
      badgeClass:
        'bg-blue-500/15 text-blue-700 dark:bg-blue-500/25 dark:text-blue-300',
    }
  }
  if (ext === 'xls' || ext === 'xlsx') {
    return {
      label: ext.toUpperCase(),
      Icon: FileSpreadsheet,
      badgeClass:
        'bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300',
    }
  }
  if (ext === 'ppt' || ext === 'pptx') {
    return {
      label: ext.toUpperCase(),
      Icon: Presentation,
      badgeClass:
        'bg-orange-500/15 text-orange-700 dark:bg-orange-500/25 dark:text-orange-300',
    }
  }
  return {
    label: ext ? ext.toUpperCase() : 'FILE',
    Icon: FileText,
    badgeClass:
      'bg-slate-500/15 text-slate-700 dark:bg-white/15 dark:text-neutral-200',
  }
}

interface PendingMediaState {
  file: File
  mediaType: ChatMediaType
  previewUrl: string | null
  durationSeconds?: number
}

interface LineChatViewProps {
  currentUserId: string
  friend: FriendProfile
  messages: ChatMessage[]
  isLoading: boolean
  onBack: () => void
  onSendMessage: (
    content: string,
    attachment?: ChatAttachmentInput | null,
    onProgress?: (percent: number) => void,
  ) => Promise<void>
  onEditMessage: (messageId: string, nextContent: string) => Promise<void>
  onUnsendMessage: (messageId: string) => Promise<void>
  onCopyMessage: (content: string) => void
}

interface MessageActionMenuState {
  message: ChatMessage
  x: number
  y: number
}

const LONG_PRESS_DELAY_MS = 450
const LONG_PRESS_MOVE_THRESHOLD_PX = 10

export function LineChatView({
  currentUserId,
  friend,
  messages,
  isLoading,
  onBack,
  onSendMessage,
  onEditMessage,
  onUnsendMessage,
  onCopyMessage,
}: LineChatViewProps) {
  const { lang, t } = usePreferences()
  const [draft, setDraft] = useState('')
  const [pendingMedia, setPendingMedia] = useState<PendingMediaState | null>(null)
  const [mediaMenuOpen, setMediaMenuOpen] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [isSending, setIsSending] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [actionMenu, setActionMenu] = useState<MessageActionMenuState | null>(null)
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null)
  const [busyMessageId, setBusyMessageId] = useState<string | null>(null)
  const [lightboxImage, setLightboxImage] = useState<{
    url: string
    msgId: string
    fileName?: string | null
    caption?: string
  } | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)

  const scrollEndRef = useRef<HTMLDivElement>(null)
  const textInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)
  const docInputRef = useRef<HTMLInputElement>(null)
  const mediaMenuRef = useRef<HTMLDivElement>(null)

  // Long-press (450ms touch) refs
  const longPressTimerRef = useRef<number | null>(null)
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null)
  const longPressTriggeredRef = useRef(false)
  const menuOpenedAtRef = useRef<number>(0)

  // Voice Note MediaRecorder refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const recordTimerRef = useRef<number | null>(null)
  const recordCancelledRef = useRef(false)

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, friend.id])

  // Revoke pending object URL when cleared or unmounted
  useEffect(() => {
    const url = pendingMedia?.previewUrl
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [pendingMedia?.previewUrl])

  // Close media menu on outside click
  useEffect(() => {
    if (!mediaMenuOpen) return
    const handleClickOutside = (event: MouseEvent) => {
      if (
        mediaMenuRef.current &&
        !mediaMenuRef.current.contains(event.target as Node)
      ) {
        setMediaMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [mediaMenuOpen])

  // Cleanup microphone, recorder & long-press timer on unmount
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current)
      }
      if (recordTimerRef.current !== null) {
        window.clearInterval(recordTimerRef.current)
      }
      if (mediaRecorderRef.current?.state === 'recording') {
        recordCancelledRef.current = true
        mediaRecorderRef.current.stop()
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  // Close Lightbox, Action Menu, or Edit Mode on Escape before Drawer closes
  useEffect(() => {
    if (!lightboxImage && !actionMenu && !editingMessage) return
    const handleOverlayEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (lightboxImage) {
          setLightboxImage(null)
        } else if (actionMenu) {
          setActionMenu(null)
        } else if (editingMessage) {
          setEditingMessage(null)
          setDraft('')
        }
      }
    }
    window.addEventListener('keydown', handleOverlayEscape, true)
    return () => {
      window.removeEventListener('keydown', handleOverlayEscape, true)
    }
  }, [lightboxImage, actionMenu, editingMessage])

  const resetInputs = () => {
    if (imageInputRef.current) imageInputRef.current.value = ''
    if (videoInputRef.current) videoInputRef.current.value = ''
    if (audioInputRef.current) audioInputRef.current.value = ''
    if (docInputRef.current) docInputRef.current.value = ''
  }

  const clearPendingMedia = () => {
    setPendingMedia(null)
    setUploadError(null)
    setUploadProgress(0)
    resetInputs()
  }

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    longPressOriginRef.current = null
  }

  const canOpenMenuForMessage = (msg: ChatMessage): boolean => {
    const isMine = msg.sender_id === currentUserId
    const hasText = Boolean(msg.content?.trim())
    // Own message always has at least Unsend; friend message only opens if it has copyable text
    return isMine || hasText
  }

  const openMessageActionMenu = (msg: ChatMessage, clientX: number, clientY: number) => {
    if (!canOpenMenuForMessage(msg)) return
    setMediaMenuOpen(false)
    menuOpenedAtRef.current = Date.now()
    setActionMenu({ message: msg, x: clientX, y: clientY })
  }

  const handleBubbleContextMenu = (
    event: ReactMouseEvent<HTMLDivElement>,
    msg: ChatMessage,
  ) => {
    // Always suppress browser native context menu on mobile Chrome / iOS Safari & desktop
    event.preventDefault()
    event.stopPropagation()
    if (
      longPressTriggeredRef.current &&
      Date.now() - menuOpenedAtRef.current < 800
    ) {
      return
    }
    longPressTriggeredRef.current = false
    if (!canOpenMenuForMessage(msg)) return
    openMessageActionMenu(msg, event.clientX, event.clientY)
  }

  const handleBubbleTouchStart = (
    event: ReactTouchEvent<HTMLDivElement>,
    msg: ChatMessage,
  ) => {
    if (!canOpenMenuForMessage(msg)) return
    const touch = event.touches[0]
    if (!touch) return
    cancelLongPress()
    longPressTriggeredRef.current = false
    const startX = touch.clientX
    const startY = touch.clientY
    longPressOriginRef.current = { x: startX, y: startY }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null
      longPressTriggeredRef.current = true
      window.getSelection?.()?.removeAllRanges()
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15)
      }
      openMessageActionMenu(msg, startX, startY)
    }, LONG_PRESS_DELAY_MS)
  }

  const handleBubbleTouchMove = (event: ReactTouchEvent<HTMLDivElement>) => {
    if (!longPressOriginRef.current) return
    const touch = event.touches[0]
    if (!touch) return
    const dx = Math.abs(touch.clientX - longPressOriginRef.current.x)
    const dy = Math.abs(touch.clientY - longPressOriginRef.current.y)
    if (dx > LONG_PRESS_MOVE_THRESHOLD_PX || dy > LONG_PRESS_MOVE_THRESHOLD_PX) {
      cancelLongPress()
    }
  }

  const handleBubbleTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    cancelLongPress()
    if (longPressTriggeredRef.current) {
      // Suppress synthetic ghost click on finger lift so it won't dismiss the menu or open image lightbox
      if (event.cancelable) {
        event.preventDefault()
      }
      window.setTimeout(() => {
        longPressTriggeredRef.current = false
      }, 400)
    }
  }

  const handleMoreButtonClick = (
    event: ReactMouseEvent<HTMLButtonElement>,
    msg: ChatMessage,
  ) => {
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    openMessageActionMenu(msg, rect.left + rect.width / 2, rect.bottom + 8)
  }

  const handleStartEditMessage = (msg: ChatMessage) => {
    setActionMenu(null)
    clearPendingMedia()
    setEditingMessage(msg)
    setDraft(msg.content)
    window.setTimeout(() => {
      textInputRef.current?.focus()
      const len = msg.content.length
      textInputRef.current?.setSelectionRange(len, len)
    }, 20)
  }

  const handleCancelEditMessage = () => {
    setEditingMessage(null)
    setDraft('')
  }

  const handleTriggerCopyMessage = async (msg: ChatMessage) => {
    const text = msg.content.trim()
    setActionMenu(null)
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    onCopyMessage(text)
  }

  const handleTriggerUnsendMessage = async (msg: ChatMessage) => {
    setActionMenu(null)
    if (editingMessage?.id === msg.id) {
      setEditingMessage(null)
      setDraft('')
    }
    setBusyMessageId(msg.id)
    try {
      await onUnsendMessage(msg.id)
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถยกเลิกข้อความได้',
      )
    } finally {
      setBusyMessageId(null)
    }
  }

  const handleSelectFile = async (
    event: ChangeEvent<HTMLInputElement>,
    mediaType: ChatMediaType,
  ) => {
    setUploadError(null)
    setMediaMenuOpen(false)
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const validation = await validateChatMediaFile(file, mediaType)
    if (!validation.valid) {
      switch (validation.errorCode) {
        case 'INVALID_IMAGE':
          setUploadError(t.chatImageInvalidType)
          return
        case 'IMAGE_TOO_LARGE':
          setUploadError(t.chatImageTooLarge)
          return
        case 'INVALID_VIDEO':
          setUploadError(t.chatMediaVideoInvalid)
          return
        case 'VIDEO_TOO_LARGE':
          setUploadError(t.chatMediaVideoTooLarge)
          return
        case 'VIDEO_TOO_LONG':
          setUploadError(
            t.chatMediaVideoTooLong(validation.durationSeconds ?? 61),
          )
          return
        case 'VIDEO_UNREADABLE':
          setUploadError(t.chatMediaVideoUnreadable)
          return
        case 'INVALID_AUDIO':
          setUploadError(t.chatMediaAudioInvalid)
          return
        case 'AUDIO_TOO_LARGE':
          setUploadError(t.chatMediaAudioTooLarge)
          return
        case 'INVALID_DOCUMENT':
          setUploadError(t.chatMediaDocInvalid)
          return
        case 'DOCUMENT_TOO_LARGE':
          setUploadError(t.chatMediaDocTooLarge)
          return
        default:
          return
      }
    }

    const previewUrl =
      mediaType === 'image' || mediaType === 'video' || mediaType === 'audio'
        ? URL.createObjectURL(file)
        : null

    setPendingMedia({
      file,
      mediaType,
      previewUrl,
      durationSeconds: validation.durationSeconds,
    })
  }

  const sendPayload = async (
    text: string,
    attachment: ChatAttachmentInput | null,
  ) => {
    setUploadError(null)
    setUploadProgress(0)
    setIsSending(true)
    try {
      await onSendMessage(text, attachment, (pct) => setUploadProgress(pct))
      clearPendingMedia()
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถส่งข้อความหรือไฟล์ได้',
      )
      throw err
    } finally {
      setIsSending(false)
      setUploadProgress(0)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const clean = draft.trim()

    if (editingMessage) {
      if (!clean || isSending) return
      if (clean === editingMessage.content.trim()) {
        setEditingMessage(null)
        setDraft('')
        return
      }
      setUploadError(null)
      setIsSending(true)
      try {
        await onEditMessage(editingMessage.id, clean)
        setEditingMessage(null)
        setDraft('')
      } catch (err) {
        setUploadError(
          err instanceof Error ? err.message : 'ไม่สามารถแก้ไขข้อความได้',
        )
      } finally {
        setIsSending(false)
      }
      return
    }

    const attachmentToSend: ChatAttachmentInput | null = pendingMedia
      ? { file: pendingMedia.file, mediaType: pendingMedia.mediaType }
      : null
    if ((!clean && !attachmentToSend) || isSending) return

    setDraft('')
    try {
      await sendPayload(clean, attachmentToSend)
    } catch {
      setDraft(clean)
    }
  }

  // Voice Note Recording (🎤)
  const stopMicTracks = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    mediaStreamRef.current = null
  }

  const handleStartRecording = async () => {
    if (isRecording || isSending) return
    setUploadError(null)
    setMediaMenuOpen(false)

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setUploadError(t.chatVoiceUnsupported)
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      audioChunksRef.current = []
      recordCancelledRef.current = false

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ]
      const chosenType = preferredTypes.find(
        (type) =>
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(type),
      )

      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream)

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data)
        }
      }

      recorder.onstop = () => {
        stopMicTracks()
        setIsRecording(false)
        setRecordSeconds(0)

        if (recordCancelledRef.current || audioChunksRef.current.length === 0) {
          audioChunksRef.current = []
          return
        }

        const mimeType = recorder.mimeType || chosenType || 'audio/webm'
        const ext = mimeType.includes('mp4')
          ? 'm4a'
          : mimeType.includes('ogg')
            ? 'ogg'
            : 'webm'
        const blob = new Blob(audioChunksRef.current, { type: mimeType })
        audioChunksRef.current = []

        const voiceFile = new File(
          [blob],
          `voice-note-${Date.now()}.${ext}`,
          { type: mimeType },
        )

        void sendPayload('', { file: voiceFile, mediaType: 'audio' }).catch(
          () => {
            // error banner already shown by sendPayload
          },
        )
      }

      mediaRecorderRef.current = recorder
      recorder.start()
      setIsRecording(true)
      setRecordSeconds(0)

      const startedAt = Date.now()
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - startedAt) / 1000))
      }, 300)
    } catch {
      stopMicTracks()
      setIsRecording(false)
      setUploadError(t.chatVoicePermissionDenied)
    }
  }

  const handleStopAndSendRecording = () => {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
      return
    }
    recordCancelledRef.current = false
    mediaRecorderRef.current.stop()
  }

  const handleCancelRecording = () => {
    recordCancelledRef.current = true
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop()
    } else {
      stopMicTracks()
      setIsRecording(false)
      setRecordSeconds(0)
    }
  }

  const handleDownload = async (
    url: string,
    msgId: string,
    fileName?: string | null,
    fallbackExt = 'png',
  ) => {
    if (isDownloading) return
    setIsDownloading(true)
    try {
      await downloadOriginalFile(url, msgId, fileName, fallbackExt)
    } finally {
      setIsDownloading(false)
    }
  }

  const canSend =
    (Boolean(draft.trim()) || Boolean(pendingMedia)) && !isSending && !isRecording

  return (
    <div className="flex h-full flex-col">
      {/* LINE-style Chat Header with Friend Avatar */}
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

          <UserAvatar
            name={friend.display_name}
            avatarUrl={friend.avatar_url}
            sizeClass="h-9 w-9"
            textClass="text-sm"
          />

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

              const mediaUrl = msg.media_url || msg.image_url || null
              const mediaType: ChatMediaType | null =
                msg.media_type ?? (msg.image_url ? 'image' : null)
              const hasMedia = Boolean(mediaUrl && mediaType)
              const hasText = Boolean(msg.content?.trim())

              const renderBubbleContent = () => (
                <div className={hasText && hasMedia ? 'space-y-1.5' : ''}>
                  {/* 1. Image Bubble (Full-Resolution + Lightbox + Download) */}
                  {hasMedia && mediaUrl && mediaType === 'image' && (
                    <div
                      data-testid="chat-image-bubble"
                      className="group/img relative min-h-[84px] min-w-[140px] overflow-hidden rounded-xl bg-black/10"
                    >
                      <button
                        type="button"
                        data-testid="chat-image-preview-btn"
                        aria-label={t.chatImageViewFull}
                        title={t.chatImageViewFull}
                        onClick={() => {
                          if (longPressTriggeredRef.current) return
                          setLightboxImage({
                            url: mediaUrl,
                            msgId: msg.id,
                            fileName: msg.file_name,
                            caption: hasText ? msg.content : undefined,
                          })
                        }}
                        className="relative flex min-h-[84px] min-w-[140px] w-full cursor-zoom-in items-center justify-center overflow-hidden leading-none focus:outline-none"
                      >
                        <img
                          src={mediaUrl}
                          alt={hasText ? msg.content : t.chatImageAlt}
                          loading="lazy"
                          draggable={false}
                          className="block min-h-[84px] max-h-64 min-w-[140px] w-full max-w-[260px] rounded-xl object-cover transition-transform duration-200 group-hover/img:scale-[1.02]"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-10 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition group-hover/img:bg-black/75"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="chat-image-download-btn"
                        title={t.chatImageDownloadOriginal}
                        aria-label={t.chatImageDownloadOriginal}
                        onClick={() =>
                          void handleDownload(
                            mediaUrl,
                            msg.id,
                            msg.file_name,
                            'png',
                          )
                        }
                        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition hover:bg-black/75 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* 2. Video Bubble (Up to 4K, <= 60s, Inline Player + Download) */}
                  {hasMedia && mediaUrl && mediaType === 'video' && (
                    <div
                      data-testid="chat-video-bubble"
                      className="overflow-hidden rounded-xl bg-black/90"
                    >
                      <video
                        src={mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="block max-h-64 w-full max-w-[270px] rounded-t-xl bg-black"
                      />
                      <div className="flex items-center justify-between gap-2 bg-black/75 px-2.5 py-1.5 text-[11px] text-white/90">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Film className="h-3 w-3 shrink-0 text-emerald-300" />
                          <span className="truncate">
                            {msg.file_name || t.chatMediaVideoBadge}
                          </span>
                        </span>
                        <button
                          type="button"
                          title={t.chatImageDownloadOriginal}
                          aria-label={t.chatImageDownloadOriginal}
                          onClick={() =>
                            void handleDownload(
                              mediaUrl,
                              msg.id,
                              msg.file_name,
                              'mp4',
                            )
                          }
                          className="shrink-0 rounded-md p-1 text-white/90 transition hover:bg-white/15 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 3. Audio / Voice Note Bubble (Inline Audio Player) */}
                  {hasMedia && mediaUrl && mediaType === 'audio' && (
                    <div
                      data-testid="chat-audio-bubble"
                      className="min-w-[225px] max-w-[275px] rounded-xl bg-black/[0.06] p-2 dark:bg-black/25"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <span className="flex min-w-0 items-center gap-1.5 font-medium">
                          <Mic className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            {msg.file_name || t.chatMediaAudioBadge}
                          </span>
                        </span>
                        <button
                          type="button"
                          title={t.chatImageDownloadOriginal}
                          aria-label={t.chatImageDownloadOriginal}
                          onClick={() =>
                            void handleDownload(
                              mediaUrl,
                              msg.id,
                              msg.file_name,
                              'webm',
                            )
                          }
                          className="shrink-0 rounded-md p-1 opacity-75 transition hover:bg-black/10 hover:opacity-100 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <audio
                        src={mediaUrl}
                        controls
                        preload="metadata"
                        className="h-9 w-full"
                      />
                    </div>
                  )}

                  {/* 4. Document Card Bubble (PDF / Word / Excel / PowerPoint) */}
                  {hasMedia && mediaUrl && mediaType === 'document' && (() => {
                    const docVis = getDocumentVisual(msg.file_name)
                    const DocIcon = docVis.Icon
                    return (
                      <div
                        data-testid="chat-document-card"
                        className="min-w-[220px] max-w-[275px] rounded-xl border border-black/10 bg-white/85 p-2.5 text-[#1e2326] shadow-2xs dark:border-white/12 dark:bg-[#19201d] dark:text-[#eceeed]"
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl ${docVis.badgeClass}`}
                          >
                            <DocIcon className="h-4 w-4" />
                            <span className="mt-0.5 text-[8px] font-bold leading-none">
                              {docVis.label}
                            </span>
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              title={msg.file_name || t.chatMediaDocBadge}
                              className="truncate text-xs font-semibold"
                            >
                              {msg.file_name || t.chatMediaDocBadge}
                            </p>
                            <p className="mt-0.5 text-[10.5px] text-[#6b6f76] dark:text-neutral-400 tabular-nums">
                              {docVis.label}
                              {msg.file_size
                                ? ` • ${formatFileSize(msg.file_size)}`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2 flex items-center gap-1.5 border-t border-black/8 pt-2 dark:border-white/10">
                          <button
                            type="button"
                            data-testid="chat-doc-download-btn"
                            onClick={() =>
                              void handleDownload(
                                mediaUrl,
                                msg.id,
                                msg.file_name,
                                getFileExtension(msg.file_name ?? '') || 'pdf',
                              )
                            }
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2e483b] px-2.5 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#243a2f] dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            <span>{t.chatMediaOpenOrDownload}</span>
                          </button>
                          <a
                            href={mediaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={t.chatImageOpenNewTab}
                            aria-label={t.chatImageOpenNewTab}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/10 text-[#52565c] transition hover:bg-black/5 dark:border-white/12 dark:text-neutral-300 dark:hover:bg-white/10"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    )
                  })()}

                  {hasText && (
                    <div
                      className={`whitespace-pre-wrap ${
                        hasMedia ? 'px-1.5 pb-0.5 pt-0.5' : ''
                      }`}
                    >
                      <span>{msg.content}</span>
                      {msg.is_edited && (
                        <span
                          data-testid="chat-edited-badge"
                          className={`ml-1.5 inline-block text-[10.5px] font-normal italic ${
                            isMine
                              ? 'text-neutral-700/80 dark:text-emerald-100/80'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          {t.chatEditedTag}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )

              const isMenuOpenForThis = actionMenu?.message.id === msg.id
              const isBusyThis = busyMessageId === msg.id

              return (
                <div key={msg.id} data-message-id={msg.id}>
                  {showDateDivider && (
                    <div className="my-3 flex justify-center">
                      <span className="rounded-full bg-black/25 px-3 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs dark:bg-white/12 dark:text-neutral-200">
                        {formatChatDayDivider(msg.created_at, lang)}
                      </span>
                    </div>
                  )}

                  {isMine ? (
                    /* My Message Bubble — Right-aligned LINE Green (Long press 450ms / Right-click / ⋮ button) */
                    <div
                      data-sender="me"
                      className={`flex items-end justify-end gap-1.5 transition-opacity ${
                        isBusyThis ? 'opacity-50' : ''
                      }`}
                    >
                      <button
                        type="button"
                        data-testid="chat-message-more-btn"
                        aria-label={t.chatActionMenuTitle}
                        title={t.chatActionMenuTitle}
                        onClick={(e) => handleMoreButtonClick(e, msg)}
                        onContextMenu={(e) => e.preventDefault()}
                        className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-neutral-600 opacity-75 transition hover:bg-black/10 hover:opacity-100 active:scale-95 dark:bg-white/[0.08] dark:text-neutral-300 dark:hover:bg-white/15 cursor-pointer"
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                      <div className="flex flex-col items-end pb-0.5 text-[10px] leading-tight text-neutral-600 dark:text-neutral-400 tabular-nums">
                        {msg.is_read && (
                          <span
                            data-testid="chat-read-badge"
                            className="font-medium text-[#2E6F53] dark:text-[#68b58f]"
                          >
                            {t.chatReadLabel}
                          </span>
                        )}
                        <span>{formatChatTime(msg.created_at)}</span>
                      </div>
                      <div
                        data-testid="chat-message-bubble"
                        onContextMenu={(e) => handleBubbleContextMenu(e, msg)}
                        onTouchStart={(e) => handleBubbleTouchStart(e, msg)}
                        onTouchMove={handleBubbleTouchMove}
                        onTouchEnd={handleBubbleTouchEnd}
                        onTouchCancel={handleBubbleTouchEnd}
                        style={{
                          WebkitTouchCallout: 'none',
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                        }}
                        className={`select-none chat-bubble-no-select max-w-[75%] break-words rounded-2xl rounded-tr-[4px] bg-[#9FE870] text-sm leading-relaxed text-neutral-900 shadow-xs transition dark:bg-[#1F6F45] dark:text-white ${
                          hasMedia ? 'p-1.5' : 'px-3.5 py-2'
                        } ${
                          isMenuOpenForThis
                            ? 'ring-2 ring-[#2E6F53] dark:ring-emerald-300'
                            : ''
                        }`}
                      >
                        {renderBubbleContent()}
                      </div>
                    </div>
                  ) : (
                    /* Friend Message Bubble — Left-aligned Crisp White (Light) / Neutral-800 (Dark) */
                    <div
                      data-sender="friend"
                      className="flex items-end justify-start gap-1.5"
                    >
                      <div className="w-7 shrink-0 self-start">
                        {showFriendAvatar && (
                          <UserAvatar
                            name={friend.display_name}
                            avatarUrl={friend.avatar_url}
                            sizeClass="h-7 w-7 shadow-2xs"
                            textClass="text-xs"
                            fallbackClass="bg-white text-[#2e483b] dark:bg-neutral-800 dark:text-[#86d1ab]"
                          />
                        )}
                      </div>
                      <div
                        data-testid="chat-message-bubble"
                        onContextMenu={(e) => handleBubbleContextMenu(e, msg)}
                        onTouchStart={(e) => handleBubbleTouchStart(e, msg)}
                        onTouchMove={handleBubbleTouchMove}
                        onTouchEnd={handleBubbleTouchEnd}
                        onTouchCancel={handleBubbleTouchEnd}
                        style={{
                          WebkitTouchCallout: 'none',
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                        }}
                        className={`select-none chat-bubble-no-select max-w-[75%] break-words rounded-2xl rounded-tl-[4px] border border-black/[0.05] bg-white text-sm leading-relaxed text-neutral-900 shadow-xs transition dark:border-white/10 dark:bg-neutral-800 dark:text-white ${
                          hasMedia ? 'p-1.5' : 'px-3.5 py-2'
                        } ${
                          isMenuOpenForThis
                            ? 'ring-2 ring-[#2E6F53] dark:ring-emerald-300'
                            : ''
                        }`}
                      >
                        {renderBubbleContent()}
                      </div>
                      <span className="pb-0.5 text-[10px] text-neutral-600 dark:text-neutral-400 tabular-nums">
                        {formatChatTime(msg.created_at)}
                      </span>
                      {hasText && (
                        <button
                          type="button"
                          data-testid="chat-message-more-btn"
                          aria-label={t.chatActionMenuTitle}
                          title={t.chatActionMenuTitle}
                          onClick={(e) => handleMoreButtonClick(e, msg)}
                          onContextMenu={(e) => e.preventDefault()}
                          className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-neutral-600 opacity-75 transition hover:bg-black/10 hover:opacity-100 active:scale-95 dark:bg-white/[0.08] dark:text-neutral-300 dark:hover:bg-white/15 cursor-pointer"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Inline Editing Message Banner */}
      {editingMessage && (
        <div
          id="chat-editing-banner"
          className="flex items-center justify-between gap-2 border-t border-emerald-500/25 bg-emerald-50/95 px-3 py-2 text-xs dark:border-emerald-400/25 dark:bg-emerald-950/60"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
              <Pencil className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                {t.chatEditingBannerTitle}
              </p>
              <p className="truncate text-[11px] text-neutral-600 dark:text-neutral-300">
                {editingMessage.content}
              </p>
            </div>
          </div>
          <button
            id="chat-cancel-edit-btn"
            type="button"
            onClick={handleCancelEditMessage}
            aria-label={t.chatEditingCancelAria}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-neutral-600 transition hover:bg-black/8 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Validation / Upload Error Banner */}
      {uploadError && (
        <div
          id="chat-media-error-banner"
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

      {/* Live Voice Recording Bar */}
      {isRecording && (
        <div
          id="chat-voice-recording-bar"
          className="flex items-center justify-between gap-2 border-t border-red-200/80 bg-red-50/95 px-3 py-2.5 dark:border-red-500/30 dark:bg-red-500/15"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
            <span>{t.chatVoiceRecordingLabel}</span>
            <span className="font-mono tabular-nums">
              {formatSeconds(recordSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              id="chat-voice-cancel-btn"
              type="button"
              onClick={handleCancelRecording}
              className="rounded-lg border border-red-300/70 bg-white/80 px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-white dark:border-red-400/30 dark:bg-black/25 dark:text-red-300 cursor-pointer"
            >
              {t.chatVoiceCancel}
            </button>
            <button
              id="chat-voice-stop-btn"
              type="button"
              onClick={handleStopAndSendRecording}
              className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-red-700 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>{t.chatVoiceStopSend}</span>
            </button>
          </div>
        </div>
      )}

      {/* Pending Media / Document Preview Strip */}
      {pendingMedia && !isRecording && (
        <div
          id="chat-pending-image-bar"
          className="border-t border-[#2f3437]/10 bg-[#f7f9f8] px-3 py-2.5 dark:border-white/10 dark:bg-[#161c1a]"
        >
          <div className="flex items-center gap-3">
            {pendingMedia.mediaType === 'image' && pendingMedia.previewUrl ? (
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#2f3437]/12 bg-black/5 dark:border-white/15">
                <img
                  src={pendingMedia.previewUrl}
                  alt={pendingMedia.file.name}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : pendingMedia.mediaType === 'video' && pendingMedia.previewUrl ? (
              <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl border border-[#2f3437]/12 bg-black dark:border-white/15">
                <video
                  src={pendingMedia.previewUrl}
                  muted
                  preload="metadata"
                  className="h-full w-full object-cover"
                />
                {pendingMedia.durationSeconds !== undefined && (
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] font-semibold text-white tabular-nums">
                    {formatSeconds(pendingMedia.durationSeconds)}
                  </span>
                )}
              </div>
            ) : pendingMedia.mediaType === 'audio' ? (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                <Music className="h-5 w-5" />
              </span>
            ) : (() => {
              const docVis = getDocumentVisual(pendingMedia.file.name)
              const DocIcon = docVis.Icon
              return (
                <span
                  className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl ${docVis.badgeClass}`}
                >
                  <DocIcon className="h-4 w-4" />
                  <span className="mt-0.5 text-[8px] font-bold leading-none">
                    {docVis.label}
                  </span>
                </span>
              )
            })()}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  {pendingMedia.mediaType === 'image'
                    ? t.chatOriginalQualityBadge
                    : pendingMedia.mediaType === 'video'
                      ? t.chatMediaVideoBadge
                      : pendingMedia.mediaType === 'audio'
                        ? t.chatMediaAudioBadge
                        : t.chatMediaDocBadge}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs font-medium text-[#2f3437] dark:text-[#eceeed]">
                {isSending
                  ? t.chatUploadingMedia(uploadProgress)
                  : pendingMedia.file.name}
              </p>
              <p className="text-[10.5px] text-[#6b6f76] dark:text-[#989f9c] tabular-nums">
                {formatFileSize(pendingMedia.file.size)}
              </p>
            </div>

            <button
              id="chat-remove-pending-image-btn"
              type="button"
              disabled={isSending}
              onClick={clearPendingMedia}
              aria-label={t.chatRemovePendingImage}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#6b6f76] transition hover:bg-black/8 hover:text-[#1e2326] disabled:opacity-40 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {isSending && uploadProgress > 0 && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-[#2e483b] transition-all duration-150 dark:bg-[#5cb58a]"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Bottom LINE-style Message Composer: Image + Video/Audio/Doc Menu + Mic + Input + Send */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 border-t border-neutral-200 bg-[#f8faf9] px-2.5 py-2.5 dark:border-white/10 dark:bg-neutral-900 sm:gap-2 sm:px-3 safe-bottom"
      >
        {/* Hidden File Inputs for all 4 types */}
        <input
          ref={imageInputRef}
          id="chat-image-input"
          type="file"
          accept="image/*"
          onChange={(e) => void handleSelectFile(e, 'image')}
          className="hidden"
        />
        <input
          ref={videoInputRef}
          id="chat-video-input"
          type="file"
          accept="video/*"
          onChange={(e) => void handleSelectFile(e, 'video')}
          className="hidden"
        />
        <input
          ref={audioInputRef}
          id="chat-audio-input"
          type="file"
          accept="audio/*"
          onChange={(e) => void handleSelectFile(e, 'audio')}
          className="hidden"
        />
        <input
          ref={docInputRef}
          id="chat-doc-input"
          type="file"
          accept={ALLOWED_DOCUMENT_ACCEPT}
          onChange={(e) => void handleSelectFile(e, 'document')}
          className="hidden"
        />

        {/* 1. Original-Quality Image Picker Button */}
        <button
          id="chat-image-upload-btn"
          type="button"
          disabled={isSending || isRecording || Boolean(editingMessage)}
          onClick={() => imageInputRef.current?.click()}
          title={t.chatAttachImageTitle}
          aria-label={t.chatAttachImageAria}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition cursor-pointer disabled:opacity-45 ${
            pendingMedia?.mediaType === 'image'
              ? 'border-[#2e483b]/35 bg-[#eef3f0] text-[#2e483b] dark:border-[#5cb58a]/40 dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]'
              : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
          }`}
        >
          <ImagePlus className="h-4 w-4" />
        </button>

        {/* 2. Video / Audio / Document Attachment Popover Button */}
        <div className="relative shrink-0" ref={mediaMenuRef}>
          <button
            id="chat-media-menu-btn"
            type="button"
            disabled={isSending || isRecording || Boolean(editingMessage)}
            aria-expanded={mediaMenuOpen}
            aria-haspopup="menu"
            onClick={() => setMediaMenuOpen((prev) => !prev)}
            title={t.chatAttachMediaTitle}
            aria-label={t.chatAttachMediaAria}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition cursor-pointer disabled:opacity-45 ${
              mediaMenuOpen ||
              (pendingMedia && pendingMedia.mediaType !== 'image')
                ? 'border-[#2e483b]/35 bg-[#eef3f0] text-[#2e483b] dark:border-[#5cb58a]/40 dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]'
                : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
            }`}
          >
            <Paperclip className="h-4 w-4" />
          </button>

          {mediaMenuOpen && (
            <div
              id="chat-media-menu"
              role="menu"
              className="animate-modal-in absolute bottom-11 left-0 z-40 w-64 origin-bottom-left rounded-2xl border border-[#2f3437]/12 bg-white/98 p-1.5 shadow-xl backdrop-blur-xl dark:border-white/14 dark:bg-[#1a1f1e]/98"
            >
              <button
                id="chat-pick-video-btn"
                type="button"
                role="menuitem"
                onClick={() => {
                  setMediaMenuOpen(false)
                  videoInputRef.current?.click()
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[#f5f6f7] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/12 text-purple-700 dark:bg-purple-400/20 dark:text-purple-300">
                  <Film className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                    {t.chatMenuVideoTitle}
                  </p>
                  <p className="text-[10.5px] text-[#6b6f76] dark:text-neutral-400">
                    {t.chatMenuVideoSub}
                  </p>
                </div>
              </button>

              <button
                id="chat-pick-audio-btn"
                type="button"
                role="menuitem"
                onClick={() => {
                  setMediaMenuOpen(false)
                  audioInputRef.current?.click()
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[#f5f6f7] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                  <Music className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                    {t.chatMenuAudioTitle}
                  </p>
                  <p className="text-[10.5px] text-[#6b6f76] dark:text-neutral-400">
                    {t.chatMenuAudioSub}
                  </p>
                </div>
              </button>

              <button
                id="chat-pick-doc-btn"
                type="button"
                role="menuitem"
                onClick={() => {
                  setMediaMenuOpen(false)
                  docInputRef.current?.click()
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[#f5f6f7] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/12 text-blue-700 dark:bg-blue-400/20 dark:text-blue-300">
                  <FileText className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                    {t.chatMenuDocTitle}
                  </p>
                  <p className="text-[10.5px] text-[#6b6f76] dark:text-neutral-400">
                    {t.chatMenuDocSub}
                  </p>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* 3. Microphone Voice Note Button (🎤) */}
        <button
          id="chat-voice-record-btn"
          type="button"
          disabled={isSending || Boolean(editingMessage)}
          onClick={() =>
            isRecording
              ? handleStopAndSendRecording()
              : void handleStartRecording()
          }
          title={t.chatVoiceRecordTitle}
          aria-label={t.chatVoiceRecordAria}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition cursor-pointer disabled:opacity-45 ${
            isRecording
              ? 'border-red-500 bg-red-500 text-white shadow-xs hover:bg-red-600'
              : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
          }`}
        >
          {isRecording ? (
            <Square className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>

        {/* Message Text Input (explicit high-contrast Light & Dark Mode including :focus) */}
        <input
          ref={textInputRef}
          id="chat-message-input"
          type="text"
          autoComplete="off"
          disabled={isRecording}
          placeholder={
            editingMessage
              ? t.chatEditingPlaceholder
              : pendingMedia
                ? t.chatImageCaptionPlaceholder
                : t.chatInputPlaceholder
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="min-w-0 flex-1 rounded-full border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-900 placeholder-neutral-400 caret-neutral-900 outline-none transition focus:border-[#2E8B57] focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-400 dark:caret-white dark:focus:border-[#4D9A76] dark:focus:bg-slate-800"
        />

        {/* Send / Save Edit Button */}
        <button
          id="chat-send-btn"
          type="submit"
          disabled={!canSend}
          aria-label={editingMessage ? t.chatEditingSaveAria : t.chatSendAria}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#06C755] text-white shadow-xs transition hover:bg-[#05b24c] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#2E8B57] dark:hover:bg-[#257448] cursor-pointer"
        >
          {isSending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : editingMessage ? (
            <Check className="h-4 w-4 stroke-[2.5]" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>

      {/* Long-Press (0.5s Mobile) / Right-Click (Desktop) Message Action Pop-up Menu */}
      {actionMenu &&
        createPortal(
          (() => {
            const msg = actionMenu.message
            const isMine = msg.sender_id === currentUserId
            const hasText = Boolean(msg.content?.trim())
            const hasMedia = Boolean(msg.media_url || msg.image_url)
            const canEdit = isMine && hasText && !hasMedia
            const canUnsend = isMine
            const canCopy = hasText

            const menuWidth = 224
            const approxHeight =
              60 + (canCopy ? 42 : 0) + (canEdit ? 42 : 0) + (canUnsend ? 42 : 0)
            const vw =
              typeof window !== 'undefined' ? window.innerWidth : 1280
            const vh =
              typeof window !== 'undefined' ? window.innerHeight : 800
            const left = Math.max(
              12,
              Math.min(actionMenu.x - menuWidth / 2, vw - menuWidth - 12),
            )
            const top = Math.max(
              16,
              Math.min(actionMenu.y - 16, vh - approxHeight - 16),
            )

            const previewSnippet = hasText
              ? msg.content.trim()
              : msg.media_type === 'video'
                ? t.chatVideoSentPreview
                : msg.media_type === 'audio'
                  ? t.chatAudioSentPreview
                  : msg.media_type === 'document'
                    ? t.chatDocSentPreview(msg.file_name)
                    : t.chatImageSentPreview

            return (
              <div
                id="chat-message-action-backdrop"
                className="select-none chat-bubble-no-select fixed inset-0 z-[75] bg-black/25 backdrop-blur-[1px]"
                onClick={() => {
                  if (Date.now() - menuOpenedAtRef.current < 350) return
                  setActionMenu(null)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (Date.now() - menuOpenedAtRef.current < 450) return
                  setActionMenu(null)
                }}
              >
                <div
                  id="chat-message-action-menu"
                  role="menu"
                  aria-label={t.chatActionMenuTitle}
                  style={{ left, top, width: menuWidth }}
                  onClick={(e) => e.stopPropagation()}
                  className="animate-modal-in fixed overflow-hidden rounded-2xl border border-neutral-200 bg-white/98 p-1.5 shadow-2xl backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/98"
                >
                  <div className="border-b border-neutral-200/80 px-2.5 py-2 dark:border-slate-800">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-slate-400">
                      {t.chatActionMenuTitle}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-neutral-800 dark:text-slate-200">
                      {previewSnippet}
                    </p>
                  </div>

                  <div className="mt-1 space-y-0.5">
                    {canCopy && (
                      <button
                        id="chat-action-copy-btn"
                        type="button"
                        role="menuitem"
                        onClick={() => void handleTriggerCopyMessage(msg)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5 shrink-0 text-neutral-500 dark:text-slate-400" />
                        <span>{t.chatActionCopy}</span>
                      </button>
                    )}

                    {canEdit && (
                      <button
                        id="chat-action-edit-btn"
                        type="button"
                        role="menuitem"
                        onClick={() => handleStartEditMessage(msg)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-neutral-800 transition hover:bg-neutral-100 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{t.chatActionEdit}</span>
                      </button>
                    )}

                    {canUnsend && (
                      <button
                        id="chat-action-unsend-btn"
                        type="button"
                        role="menuitem"
                        onClick={() => void handleTriggerUnsendMessage(msg)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.chatActionUnsend}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })(),
          document.body,
        )}

      {/* Full-Screen Original Quality Image Lightbox (portaled to document.body) */}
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
                    void handleDownload(
                      lightboxImage.url,
                      lightboxImage.msgId,
                      lightboxImage.fileName,
                      'png',
                    )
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
