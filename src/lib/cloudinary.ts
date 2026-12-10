import type { ChatMediaType } from '../types'

const CLOUDINARY_CLOUD_NAME = (
  import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined
)?.trim()

const CLOUDINARY_UPLOAD_PRESET = (
  import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string | undefined
)?.trim()

export const isCloudinaryConfigured = Boolean(
  CLOUDINARY_CLOUD_NAME &&
    CLOUDINARY_UPLOAD_PRESET &&
    !CLOUDINARY_CLOUD_NAME.includes('[') &&
    !CLOUDINARY_UPLOAD_PRESET.includes('['),
)

export const MAX_CHAT_IMAGE_BYTES = 25 * 1024 * 1024 // 25 MB original image
export const MAX_CHAT_VIDEO_BYTES = 100 * 1024 * 1024 // 100 MB (up to 4K)
export const MAX_CHAT_VIDEO_SECONDS = 60 // Strictly <= 60 seconds (1 minute)
export const MAX_CHAT_AUDIO_BYTES = 25 * 1024 * 1024 // 25 MB audio / voice note
export const MAX_CHAT_DOC_BYTES = 10 * 1024 * 1024 // 10 MB documents

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
] as const

export const ALLOWED_DOCUMENT_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation'

export function getFileExtension(fileName: string): string {
  const parts = fileName.trim().toLowerCase().split('.')
  return parts.length > 1 ? (parts.pop() ?? '') : ''
}

export function isAllowedDocumentFile(file: File): boolean {
  const ext = getFileExtension(file.name)
  return (ALLOWED_DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)
}

export function getVideoDurationSeconds(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const objectUrl = URL.createObjectURL(file)
    let settled = false

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl)
      video.removeAttribute('src')
      video.load()
    }

    const timeout = window.setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('ไม่สามารถอ่านความยาวของวิดีโอได้'))
    }, 10000)

    let triedInfinityFix = false
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () => {
      if (settled) return
      if (video.duration === Number.POSITIVE_INFINITY && !triedInfinityFix) {
        triedInfinityFix = true
        video.ontimeupdate = () => {
          if (settled) return
          video.ontimeupdate = null
          const fixedDuration = video.duration
          settled = true
          window.clearTimeout(timeout)
          cleanup()
          if (!Number.isFinite(fixedDuration) || fixedDuration <= 0) {
            reject(new Error('ไม่สามารถตรวจสอบความยาวของวิดีโอได้'))
          } else {
            resolve(fixedDuration)
          }
        }
        video.currentTime = 1e101
        return
      }
      settled = true
      window.clearTimeout(timeout)
      const duration = video.duration
      cleanup()
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('ไม่สามารถตรวจสอบความยาวของวิดีโอได้'))
      } else {
        resolve(duration)
      }
    }
    video.onerror = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      cleanup()
      reject(new Error('ไฟล์วิดีโอนี้ไม่รองรับหรือเสียหาย'))
    }
    video.src = objectUrl
  })
}

export interface ChatMediaValidationResult {
  valid: boolean
  errorCode?:
    | 'INVALID_IMAGE'
    | 'IMAGE_TOO_LARGE'
    | 'INVALID_VIDEO'
    | 'VIDEO_TOO_LARGE'
    | 'VIDEO_TOO_LONG'
    | 'VIDEO_UNREADABLE'
    | 'INVALID_AUDIO'
    | 'AUDIO_TOO_LARGE'
    | 'INVALID_DOCUMENT'
    | 'DOCUMENT_TOO_LARGE'
  durationSeconds?: number
}

export async function validateChatMediaFile(
  file: File,
  mediaType: ChatMediaType,
): Promise<ChatMediaValidationResult> {
  if (mediaType === 'image') {
    if (!file.type.startsWith('image/')) {
      return { valid: false, errorCode: 'INVALID_IMAGE' }
    }
    if (file.size > MAX_CHAT_IMAGE_BYTES) {
      return { valid: false, errorCode: 'IMAGE_TOO_LARGE' }
    }
    return { valid: true }
  }

  if (mediaType === 'video') {
    if (!file.type.startsWith('video/')) {
      return { valid: false, errorCode: 'INVALID_VIDEO' }
    }
    if (file.size > MAX_CHAT_VIDEO_BYTES) {
      return { valid: false, errorCode: 'VIDEO_TOO_LARGE' }
    }
    try {
      const durationSeconds = await getVideoDurationSeconds(file)
      if (durationSeconds > MAX_CHAT_VIDEO_SECONDS) {
        return {
          valid: false,
          errorCode: 'VIDEO_TOO_LONG',
          durationSeconds,
        }
      }
      return { valid: true, durationSeconds }
    } catch {
      return { valid: false, errorCode: 'VIDEO_UNREADABLE' }
    }
  }

  if (mediaType === 'audio') {
    if (
      !file.type.startsWith('audio/') &&
      file.type !== 'video/webm' &&
      !['mp3', 'wav', 'm4a', 'ogg', 'webm', 'aac', 'flac'].includes(
        getFileExtension(file.name),
      )
    ) {
      return { valid: false, errorCode: 'INVALID_AUDIO' }
    }
    if (file.size > MAX_CHAT_AUDIO_BYTES) {
      return { valid: false, errorCode: 'AUDIO_TOO_LARGE' }
    }
    return { valid: true }
  }

  // Document (.pdf, .doc, .docx, .xls, .xlsx, .ppt, .pptx <= 10 MB)
  if (!isAllowedDocumentFile(file)) {
    return { valid: false, errorCode: 'INVALID_DOCUMENT' }
  }
  if (file.size > MAX_CHAT_DOC_BYTES) {
    return { valid: false, errorCode: 'DOCUMENT_TOO_LARGE' }
  }
  return { valid: true }
}

export function getCloudinaryEndpoint(mediaType: ChatMediaType): string {
  const cloud = CLOUDINARY_CLOUD_NAME || ''
  if (mediaType === 'image') {
    return `https://api.cloudinary.com/v1_1/${cloud}/image/upload`
  }
  if (mediaType === 'video' || mediaType === 'audio') {
    return `https://api.cloudinary.com/v1_1/${cloud}/video/upload`
  }
  return `https://api.cloudinary.com/v1_1/${cloud}/raw/upload`
}

export interface CloudinaryUploadResult {
  url: string
  fileName: string
  fileSize: number
  mediaType: ChatMediaType
}

/**
 * Uploads the untouched original file directly to Cloudinary (no client-side resize or compression)
 * using the configured unsigned upload preset and resource endpoint:
 *  - image    -> /image/upload
 *  - video    -> /video/upload
 *  - audio    -> /video/upload
 *  - document -> /raw/upload
 */
export function uploadOriginalMediaToCloudinary(
  file: File,
  mediaType: ChatMediaType,
  onProgress?: (percent: number) => void,
): Promise<CloudinaryUploadResult> {
  if (!isCloudinaryConfigured) {
    return Promise.reject(
      new Error('ยังไม่ได้ตั้งค่า VITE_CLOUDINARY_CLOUD_NAME หรือ VITE_CLOUDINARY_UPLOAD_PRESET'),
    )
  }

  const endpoint = getCloudinaryEndpoint(mediaType)
  const formData = new FormData()
  formData.append('file', file)
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET!)

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', endpoint)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100))
        onProgress(pct)
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText) as {
            secure_url?: string
            url?: string
            bytes?: number
          }
          const secureUrl = json.secure_url || json.url
          if (!secureUrl) {
            reject(new Error('ไม่ได้รับลิงก์ไฟล์ตอบกลับจาก Cloudinary'))
            return
          }
          onProgress?.(100)
          resolve({
            url: secureUrl,
            fileName: file.name,
            fileSize: json.bytes ?? file.size,
            mediaType,
          })
        } catch {
          reject(new Error('ไม่สามารถอ่านข้อมูลตอบกลับจาก Cloudinary ได้'))
        }
      } else {
        let serverMsg = `อัปโหลดไม่สำเร็จ (HTTP ${xhr.status})`
        try {
          const errJson = JSON.parse(xhr.responseText) as {
            error?: { message?: string }
          }
          if (errJson.error?.message) {
            serverMsg = errJson.error.message
          }
        } catch {
          // keep status message
        }
        reject(new Error(serverMsg))
      }
    }

    xhr.onerror = () => {
      reject(new Error('NETWORK_UPLOAD_ERROR'))
    }

    xhr.ontimeout = () => {
      reject(new Error('การอัปโหลดใช้เวลานานเกินกำหนด กรุณาลองใหม่อีกครั้ง'))
    }

    xhr.timeout = 120_000
    xhr.send(formData)
  })
}
