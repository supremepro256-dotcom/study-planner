import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  ChatMediaType,
  ChatMessage,
  FriendProfile,
  FriendRelation,
} from '../types'
import { translateErrorMessage } from './authErrors'
import {
  isCloudinaryConfigured,
  uploadOriginalMediaToCloudinary,
} from './cloudinary'
import { isSupabaseConfigured, supabase } from './supabase'

// ---------------------------------------------------------------------------
// Local Preview Storage (used ONLY when .env still contains placeholder keys)
// ---------------------------------------------------------------------------
const LOCAL_USERS_KEY = 'study_planner_preview_users_v1'
const LOCAL_FRIENDSHIPS_KEY = 'study_planner_preview_friendships_v1'
const LOCAL_MESSAGES_KEY = 'study_planner_preview_messages_v1'

interface LocalStoredUserLite {
  id: string
  email: string
  display_name: string
  avatar_url?: string | null
  friend_code?: string
  streak_count: number
  study_progress?: number
}

interface LocalFriendshipRow {
  id: string
  requester_id: string
  addressee_id: string
  status: 'pending' | 'accepted' | 'rejected'
  created_at: string
  updated_at: string
}

const PREVIEW_COMMUNITY_USERS: LocalStoredUserLite[] = [
  {
    id: 'friend-fah-local',
    email: 'fah@studyplanner.local',
    display_name: 'น้องฟ้า',
    friend_code: 'STU-2048',
    streak_count: 6,
    study_progress: 80,
  },
  {
    id: 'friend-tonkla-local',
    email: 'tonkla@studyplanner.local',
    display_name: 'ต้นกล้า',
    friend_code: 'STU-5192',
    streak_count: 4,
    study_progress: 65,
  },
  {
    id: 'friend-praewa-local',
    email: 'praewa@studyplanner.local',
    display_name: 'แพรวา',
    friend_code: 'STU-7731',
    streak_count: 9,
    study_progress: 90,
  },
  {
    id: 'friend-beam-local',
    email: 'beam@studyplanner.local',
    display_name: 'บีม',
    friend_code: 'STU-8842',
    streak_count: 2,
    study_progress: 45,
  },
]

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson<T>(key: string, value: T): void {
  window.localStorage.setItem(key, JSON.stringify(value))
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `soc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function generateLocalFriendCode(seed?: string): string {
  if (seed) {
    let hash = 0
    for (let i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) % 10000
    }
    return `STU-${String(hash).padStart(4, '0')}`
  }
  const num = Math.floor(1000 + Math.random() * 9000)
  return `STU-${num}`
}

function getLocalAllProfiles(): LocalStoredUserLite[] {
  const registered = readJson<LocalStoredUserLite[]>(LOCAL_USERS_KEY, [])
  const map = new Map<string, LocalStoredUserLite>()
  for (const community of PREVIEW_COMMUNITY_USERS) {
    map.set(community.id, community)
  }
  for (const user of registered) {
    map.set(user.id, {
      ...user,
      friend_code: user.friend_code || generateLocalFriendCode(user.id),
      study_progress: user.study_progress ?? 0,
    })
  }
  return Array.from(map.values())
}

function ensureDemoSocialSeed(userId: string): void {
  if (userId !== 'demo-user-local') return

  const friendships = readJson<LocalFriendshipRow[]>(LOCAL_FRIENDSHIPS_KEY, [])
  const hasAny = friendships.some(
    (f) => f.requester_id === userId || f.addressee_id === userId,
  )
  if (!hasAny) {
    const now = new Date()
    const t1 = new Date(now.getTime() - 3 * 86400000).toISOString()
    const t2 = new Date(now.getTime() - 1 * 86400000).toISOString()
    const t3 = new Date(now.getTime() - 2 * 3600000).toISOString()

    const seededFriendships: LocalFriendshipRow[] = [
      {
        id: 'fs-demo-fah',
        requester_id: 'friend-fah-local',
        addressee_id: userId,
        status: 'accepted',
        created_at: t1,
        updated_at: t1,
      },
      {
        id: 'fs-demo-tonkla',
        requester_id: userId,
        addressee_id: 'friend-tonkla-local',
        status: 'accepted',
        created_at: t2,
        updated_at: t2,
      },
      {
        id: 'fs-demo-praewa',
        requester_id: 'friend-praewa-local',
        addressee_id: userId,
        status: 'pending',
        created_at: t3,
        updated_at: t3,
      },
    ]
    writeJson(LOCAL_FRIENDSHIPS_KEY, [...seededFriendships, ...friendships])
  }

  const messages = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, [])
  const hasMsg = messages.some(
    (m) => m.sender_id === userId || m.receiver_id === userId,
  )
  if (!hasMsg) {
    const now = new Date()
    const seededMessages: ChatMessage[] = [
      {
        id: 'msg-demo-1',
        sender_id: 'friend-fah-local',
        receiver_id: userId,
        content: 'วันนี้เราอ่านแคลคูลัสจบไป 80% แล้ว สู้ๆ นะ!',
        is_read: true,
        created_at: new Date(now.getTime() - 45 * 60000).toISOString(),
      },
      {
        id: 'msg-demo-2',
        sender_id: userId,
        receiver_id: 'friend-fah-local',
        content: 'เก่งมากเลย! เดี๋ยวเรากำลังจะเคลียร์ภาษาอังกฤษต่อเหมือนกัน',
        is_read: true,
        created_at: new Date(now.getTime() - 32 * 60000).toISOString(),
      },
      {
        id: 'msg-demo-3',
        sender_id: 'friend-fah-local',
        receiver_id: userId,
        content: 'คืนนี้อ่านจบแล้วทักมาบอกด้วยนะ จะได้เก็บไฟต่อเนื่องไปด้วยกัน 🔥',
        is_read: false,
        created_at: new Date(now.getTime() - 8 * 60000).toISOString(),
      },
    ]
    writeJson(LOCAL_MESSAGES_KEY, [...seededMessages, ...messages])
  }
}

// BroadcastChannel for cross-tab real-time feel in Local Preview Mode
const previewBroadcast =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new window.BroadcastChannel('study_planner_social_preview_v1')
    : null

// ---------------------------------------------------------------------------
// Public Social API (Supabase first-class + Local Preview fallback)
// ---------------------------------------------------------------------------
export type SendFriendRequestOutcome =
  | 'sent'
  | 'already_friends'
  | 'already_pending_outgoing'
  | 'already_pending_incoming'

export interface FriendshipRealtimeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE'
  friendshipId?: string
  requesterId?: string
  addresseeId?: string
  status?: string
}

export async function fetchFriendRelations(
  userId: string,
): Promise<FriendRelation[]> {
  if (isSupabaseConfigured && supabase) {
    const { data: rows, error } = await supabase
      .from('friendships')
      .select('id, requester_id, addressee_id, status, created_at')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .neq('status', 'rejected')
      .order('created_at', { ascending: false })

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }

    const list = rows ?? []
    if (list.length === 0) return []

    const peerIds = Array.from(
      new Set(
        list.map((r) =>
          r.requester_id === userId ? r.addressee_id : r.requester_id,
        ),
      ),
    )

    // Fetch peer profiles gracefully (retry without avatar_url if media_avatar_schema.sql hasn't been run yet)
    type PeerProfileRow = {
      id: string
      display_name?: string | null
      avatar_url?: string | null
      friend_code?: string | null
      streak_count?: number | null
      study_progress?: number | null
    }

    let profileRows: PeerProfileRow[] = []
    const firstProfRes = await supabase
      .from('profiles')
      .select(
        'id, display_name, avatar_url, friend_code, streak_count, study_progress',
      )
      .in('id', peerIds)

    if (firstProfRes.error) {
      if (/avatar_url/i.test(firstProfRes.error.message)) {
        const retryProf = await supabase
          .from('profiles')
          .select('id, display_name, friend_code, streak_count, study_progress')
          .in('id', peerIds)
        if (retryProf.error) {
          throw new Error(translateErrorMessage(retryProf.error.message))
        }
        profileRows = (retryProf.data ?? []) as PeerProfileRow[]
      } else {
        throw new Error(translateErrorMessage(firstProfRes.error.message))
      }
    } else {
      profileRows = (firstProfRes.data ?? []) as PeerProfileRow[]
    }

    // Fetch recent messages independently so any messages schema mismatch never hides friend requests
    type RecentMsgRow = {
      id: string
      sender_id: string
      receiver_id: string
      content?: string | null
      image_url?: string | null
      media_url?: string | null
      media_type?: string | null
      file_name?: string | null
      is_read?: boolean | null
      created_at: string
    }

    let recentMsgs: RecentMsgRow[] = []
    const firstMsgRes = await supabase
      .from('messages')
      .select(
        'id, sender_id, receiver_id, content, image_url, media_url, media_type, file_name, is_read, created_at',
      )
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
      .order('created_at', { ascending: false })
      .limit(250)

    if (!firstMsgRes.error) {
      recentMsgs = (firstMsgRes.data ?? []) as RecentMsgRow[]
    } else if (/media_url|media_type|file_name|image_url/i.test(firstMsgRes.error.message)) {
      const retryMsgRes = await supabase
        .from('messages')
        .select('id, sender_id, receiver_id, content, is_read, created_at')
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
        .order('created_at', { ascending: false })
        .limit(250)
      if (!retryMsgRes.error) {
        recentMsgs = (retryMsgRes.data ?? []) as RecentMsgRow[]
      }
    }

    const profileMap = new Map<string, FriendProfile>()
    for (const p of profileRows) {
      profileMap.set(p.id, {
        id: p.id,
        display_name: p.display_name || 'ผู้เรียน',
        avatar_url: p.avatar_url ?? null,
        friend_code: p.friend_code || 'STU-0000',
        streak_count: p.streak_count ?? 1,
        study_progress: p.study_progress ?? 0,
      })
    }

    const unreadByPeer = new Map<string, number>()
    const lastMsgByPeer = new Map<
      string,
      { content: string; created_at: string }
    >()

    for (const m of recentMsgs) {
      const peerId = m.sender_id === userId ? m.receiver_id : m.sender_id
      if (!lastMsgByPeer.has(peerId)) {
        const preview = formatMediaPreviewFallback(
          m.content,
          (m.media_type as ChatMediaType | null) ??
            (m.image_url ? 'image' : null),
          m.file_name,
          m.media_url ?? m.image_url,
        )
        lastMsgByPeer.set(peerId, {
          content: preview,
          created_at: m.created_at,
        })
      }
      if (m.receiver_id === userId && !m.is_read) {
        unreadByPeer.set(peerId, (unreadByPeer.get(peerId) ?? 0) + 1)
      }
    }

    return list.map((row) => {
      const isOutgoing = row.requester_id === userId
      const peerId = isOutgoing ? row.addressee_id : row.requester_id
      const friend = profileMap.get(peerId) ?? {
        id: peerId,
        display_name: 'ผู้เรียน',
        avatar_url: null,
        friend_code: 'STU-0000',
        streak_count: 1,
        study_progress: 0,
      }
      const last = lastMsgByPeer.get(peerId)
      return {
        friendship_id: row.id,
        status: row.status as FriendRelation['status'],
        direction: isOutgoing ? 'outgoing' : 'incoming',
        created_at: row.created_at,
        friend,
        unread_count: unreadByPeer.get(peerId) ?? 0,
        last_message: last?.content ?? null,
        last_message_at: last?.created_at ?? null,
      }
    })
  }

  // Local Preview Mode
  ensureDemoSocialSeed(userId)
  const friendships = readJson<LocalFriendshipRow[]>(LOCAL_FRIENDSHIPS_KEY, [])
    .filter(
      (f) =>
        (f.requester_id === userId || f.addressee_id === userId) &&
        f.status !== 'rejected',
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

  const profiles = getLocalAllProfiles()
  const profileMap = new Map(profiles.map((p) => [p.id, p]))
  const messages = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, []).sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  )

  return friendships.map((row) => {
    const isOutgoing = row.requester_id === userId
    const peerId = isOutgoing ? row.addressee_id : row.requester_id
    const peer = profileMap.get(peerId)
    const pairMessages = messages.filter(
      (m) =>
        (m.sender_id === userId && m.receiver_id === peerId) ||
        (m.sender_id === peerId && m.receiver_id === userId),
    )
    const unread = pairMessages.filter(
      (m) => m.receiver_id === userId && !m.is_read,
    ).length
    const latest = pairMessages[0]

    return {
      friendship_id: row.id,
      status: row.status,
      direction: isOutgoing ? 'outgoing' : 'incoming',
      created_at: row.created_at,
      friend: {
        id: peerId,
        display_name: peer?.display_name ?? 'ผู้เรียน',
        avatar_url: peer?.avatar_url ?? null,
        friend_code: peer?.friend_code ?? generateLocalFriendCode(peerId),
        streak_count: peer?.streak_count ?? 1,
        study_progress: peer?.study_progress ?? 0,
      },
      unread_count: unread,
      last_message: latest
        ? formatMediaPreviewFallback(
            latest.content,
            latest.media_type ?? (latest.image_url ? 'image' : null),
            latest.file_name,
            latest.media_url ?? latest.image_url,
          ) || null
        : null,
      last_message_at: latest?.created_at ?? null,
    }
  })
}

export async function searchFriendByQuery(
  currentUserId: string,
  query: string,
): Promise<FriendProfile | null> {
  const clean = query.trim()
  if (!clean) return null

  if (isSupabaseConfigured && supabase) {
    // 1. Primary secure RPC (supports exact match on BOTH friend_code and auth.users.email)
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'find_user_by_friend_query',
      { search_query: clean },
    )

    if (!rpcError) {
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData
      if (row) {
        return {
          id: row.id,
          display_name: row.display_name || 'ผู้เรียน',
          avatar_url: row.avatar_url ?? null,
          friend_code: row.friend_code || 'STU-0000',
          streak_count: row.streak_count ?? 1,
          study_progress: row.study_progress ?? 0,
        }
      }
    }

    // 2. Direct profiles table lookup fallback by Friend Code (uses unlocked profiles SELECT RLS)
    if (!clean.includes('@')) {
      type DirectProfileRow = {
        id: string
        display_name?: string | null
        avatar_url?: string | null
        friend_code?: string | null
        streak_count?: number | null
        study_progress?: number | null
      }

      let directRow: DirectProfileRow | null = null
      let directError: { message: string } | null = null

      const firstDirect = await supabase
        .from('profiles')
        .select(
          'id, display_name, avatar_url, friend_code, streak_count, study_progress',
        )
        .neq('id', currentUserId)
        .ilike('friend_code', clean)
        .limit(1)
        .maybeSingle()

      if (firstDirect.error && /avatar_url/i.test(firstDirect.error.message)) {
        const retryDirect = await supabase
          .from('profiles')
          .select('id, display_name, friend_code, streak_count, study_progress')
          .neq('id', currentUserId)
          .ilike('friend_code', clean)
          .limit(1)
          .maybeSingle()
        directRow = (retryDirect.data as DirectProfileRow | null) ?? null
        directError = retryDirect.error
      } else {
        directRow = (firstDirect.data as DirectProfileRow | null) ?? null
        directError = firstDirect.error
      }

      if (!directError && directRow) {
        return {
          id: directRow.id,
          display_name: directRow.display_name || 'ผู้เรียน',
          avatar_url: directRow.avatar_url ?? null,
          friend_code: directRow.friend_code || 'STU-0000',
          streak_count: directRow.streak_count ?? 1,
          study_progress: directRow.study_progress ?? 0,
        }
      }

      if (rpcError && directError) {
        throw new Error(translateErrorMessage(directError.message))
      }
    } else if (rpcError) {
      throw new Error(translateErrorMessage(rpcError.message))
    }

    return null
  }

  const all = getLocalAllProfiles()
  const lower = clean.toLowerCase()
  const upper = clean.toUpperCase()
  const match = all.find(
    (u) =>
      u.id !== currentUserId &&
      ((u.friend_code ?? '').toUpperCase() === upper ||
        u.email.toLowerCase() === lower),
  )

  if (!match) return null
  return {
    id: match.id,
    display_name: match.display_name,
    avatar_url: match.avatar_url ?? null,
    friend_code: match.friend_code || generateLocalFriendCode(match.id),
    streak_count: match.streak_count,
    study_progress: match.study_progress ?? 0,
  }
}

export async function sendFriendRequest(
  requesterId: string,
  addresseeId: string,
): Promise<SendFriendRequestOutcome> {
  if (requesterId === addresseeId) {
    throw new Error('ไม่สามารถเพิ่มบัญชีของตัวเองเป็นเพื่อนได้')
  }

  if (isSupabaseConfigured && supabase) {
    const { data: existing, error: existingError } = await supabase
      .from('friendships')
      .select('id, status, requester_id, addressee_id')
      .or(
        `and(requester_id.eq.${requesterId},addressee_id.eq.${addresseeId}),and(requester_id.eq.${addresseeId},addressee_id.eq.${requesterId})`,
      )
      .maybeSingle()

    if (existingError) {
      throw new Error(translateErrorMessage(existingError.message))
    }

    if (existing) {
      if (existing.status === 'accepted') {
        return 'already_friends'
      }
      if (existing.status === 'rejected') {
        const { error: delError } = await supabase
          .from('friendships')
          .delete()
          .eq('id', existing.id)
        if (delError) throw new Error(translateErrorMessage(delError.message))
      } else {
        return existing.requester_id === requesterId
          ? 'already_pending_outgoing'
          : 'already_pending_incoming'
      }
    }

    const { data: inserted, error } = await supabase
      .from('friendships')
      .insert({
        requester_id: requesterId,
        addressee_id: addresseeId,
        status: 'pending',
      })
      .select('id, requester_id, addressee_id, status')
      .single()

    if (error || !inserted) {
      throw new Error(
        translateErrorMessage(
          error?.message ?? 'ไม่สามารถบันทึกคำขอเป็นเพื่อนได้ (ตรวจสอบ RLS)',
        ),
      )
    }
    return 'sent'
  }

  const friendships = readJson<LocalFriendshipRow[]>(LOCAL_FRIENDSHIPS_KEY, [])
  const existingIdx = friendships.findIndex(
    (f) =>
      (f.requester_id === requesterId && f.addressee_id === addresseeId) ||
      (f.requester_id === addresseeId && f.addressee_id === requesterId),
  )

  const now = new Date().toISOString()
  if (existingIdx !== -1) {
    const current = friendships[existingIdx]
    if (current.status === 'accepted') return 'already_friends'
    if (current.status === 'rejected') {
      friendships[existingIdx] = {
        ...current,
        requester_id: requesterId,
        addressee_id: addresseeId,
        status: 'pending',
        updated_at: now,
      }
      writeJson(LOCAL_FRIENDSHIPS_KEY, friendships)
      previewBroadcast?.postMessage({
        type: 'friendships_changed',
        event: {
          eventType: 'INSERT',
          friendshipId: current.id,
          requesterId,
          addresseeId,
          status: 'pending',
        } satisfies FriendshipRealtimeEvent,
      })
      return 'sent'
    }
    return current.requester_id === requesterId
      ? 'already_pending_outgoing'
      : 'already_pending_incoming'
  }

  const newId = createUuid()
  friendships.unshift({
    id: newId,
    requester_id: requesterId,
    addressee_id: addresseeId,
    status: 'pending',
    created_at: now,
    updated_at: now,
  })
  writeJson(LOCAL_FRIENDSHIPS_KEY, friendships)
  previewBroadcast?.postMessage({
    type: 'friendships_changed',
    event: {
      eventType: 'INSERT',
      friendshipId: newId,
      requesterId,
      addresseeId,
      status: 'pending',
    } satisfies FriendshipRealtimeEvent,
  })
  return 'sent'
}

export async function respondToFriendRequest(
  friendshipId: string,
  decision: 'accepted' | 'rejected',
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    if (decision === 'rejected') {
      const { error } = await supabase
        .from('friendships')
        .delete()
        .eq('id', friendshipId)
      if (error) throw new Error(translateErrorMessage(error.message))
      return
    }

    const { data, error } = await supabase
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('id', friendshipId)
      .select('id, status')
      .maybeSingle()
    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
    if (!data) {
      throw new Error(
        'ไม่สามารถยอมรับคำขอได้ กรุณารันคำสั่ง SQL ปลดล็อกสิทธิ์ RLS ของตาราง friendships',
      )
    }
    return
  }

  const friendships = readJson<LocalFriendshipRow[]>(LOCAL_FRIENDSHIPS_KEY, [])
  const target = friendships.find((f) => f.id === friendshipId)
  if (decision === 'rejected') {
    writeJson(
      LOCAL_FRIENDSHIPS_KEY,
      friendships.filter((f) => f.id !== friendshipId),
    )
    previewBroadcast?.postMessage({
      type: 'friendships_changed',
      event: {
        eventType: 'DELETE',
        friendshipId,
        requesterId: target?.requester_id,
        addresseeId: target?.addressee_id,
      } satisfies FriendshipRealtimeEvent,
    })
  } else {
    const next = friendships.map((f) =>
      f.id === friendshipId
        ? { ...f, status: 'accepted' as const, updated_at: new Date().toISOString() }
        : f,
    )
    writeJson(LOCAL_FRIENDSHIPS_KEY, next)
    previewBroadcast?.postMessage({
      type: 'friendships_changed',
      event: {
        eventType: 'UPDATE',
        friendshipId,
        requesterId: target?.requester_id,
        addresseeId: target?.addressee_id,
        status: 'accepted',
      } satisfies FriendshipRealtimeEvent,
    })
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('friendships')
      .delete()
      .eq('id', friendshipId)
    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
    return
  }

  const friendships = readJson<LocalFriendshipRow[]>(LOCAL_FRIENDSHIPS_KEY, [])
  const target = friendships.find((f) => f.id === friendshipId)
  writeJson(
    LOCAL_FRIENDSHIPS_KEY,
    friendships.filter((f) => f.id !== friendshipId),
  )
  previewBroadcast?.postMessage({
    type: 'friendships_changed',
    event: {
      eventType: 'DELETE',
      friendshipId,
      requesterId: target?.requester_id,
      addresseeId: target?.addressee_id,
    } satisfies FriendshipRealtimeEvent,
  })
}

// ---------------------------------------------------------------------------
// Chat Messages CRUD + Cloudinary 4-Type Media Upload + Real-time Subscriptions
// ---------------------------------------------------------------------------
export interface ChatAttachmentInput {
  file: File
  mediaType: ChatMediaType
}

function formatMediaPreviewFallback(
  content?: string | null,
  mediaType?: ChatMediaType | null,
  fileName?: string | null,
  mediaUrl?: string | null,
): string {
  const trimmed = (content ?? '').trim()
  if (trimmed) return trimmed
  if (!mediaUrl && !mediaType) return ''
  switch (mediaType) {
    case 'video':
      return '🎬 วิดีโอ'
    case 'audio':
      return '🎤 ข้อความเสียง'
    case 'document':
      return fileName ? `📄 ${fileName}` : '📄 เอกสาร'
    default:
      return '📷 รูปภาพ'
  }
}

function readRawFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์ต้นฉบับได้'))
      }
    }
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ต้นฉบับได้'))
    // Preserves untouched binary bytes with zero re-encoding or compression
    reader.readAsDataURL(file)
  })
}

function normalizeMessageRow(row: {
  id: string
  sender_id: string
  receiver_id: string
  content?: string | null
  image_url?: string | null
  media_url?: string | null
  media_type?: string | null
  file_name?: string | null
  file_size?: number | null
  is_read?: boolean | null
  is_edited?: boolean | null
  created_at?: string | null
}): ChatMessage {
  const resolvedMediaUrl = row.media_url ?? row.image_url ?? null
  const rawType = row.media_type
  const resolvedMediaType: ChatMediaType | null =
    rawType === 'image' ||
    rawType === 'video' ||
    rawType === 'audio' ||
    rawType === 'document'
      ? rawType
      : row.image_url
        ? 'image'
        : null

  return {
    id: row.id,
    sender_id: row.sender_id,
    receiver_id: row.receiver_id,
    content: row.content ?? '',
    image_url:
      row.image_url ??
      (resolvedMediaType === 'image' ? resolvedMediaUrl : null),
    media_url: resolvedMediaUrl,
    media_type: resolvedMediaType,
    file_name: row.file_name ?? null,
    file_size: row.file_size ?? null,
    is_read: Boolean(row.is_read),
    is_edited: Boolean(row.is_edited),
    created_at: row.created_at ?? new Date().toISOString(),
  }
}

const MESSAGE_SELECT_FULL =
  'id, sender_id, receiver_id, content, image_url, media_url, media_type, file_name, is_read, is_edited, created_at'
const MESSAGE_SELECT_LEGACY =
  'id, sender_id, receiver_id, content, image_url, media_url, media_type, file_name, is_read, created_at'

/**
 * Uploads untouched original chat media (image, video, audio/voice note, document)
 * directly to Cloudinary without any client-side compression/resizing.
 * In Local Preview Mode (when Supabase .env is still placeholder), falls back to
 * local untouched bytes if Cloudinary is unreachable in an offline/sandboxed network.
 */
export async function uploadChatMedia(
  file: File,
  mediaType: ChatMediaType,
  onProgress?: (percent: number) => void,
): Promise<{
  url: string
  mediaType: ChatMediaType
  fileName: string
  fileSize: number
}> {
  if (isCloudinaryConfigured) {
    try {
      const uploaded = await uploadOriginalMediaToCloudinary(
        file,
        mediaType,
        onProgress,
      )
      return {
        url: uploaded.url,
        mediaType: uploaded.mediaType,
        fileName: uploaded.fileName,
        fileSize: uploaded.fileSize,
      }
    } catch (err) {
      // In production (Supabase configured), surface the exact Cloudinary upload error
      if (isSupabaseConfigured) {
        throw err
      }
      // In offline Local Preview Mode, gracefully fall back to local preview URL
    }
  } else if (isSupabaseConfigured) {
    throw new Error(
      'ยังไม่ได้ตั้งค่า Cloudinary (VITE_CLOUDINARY_CLOUD_NAME / VITE_CLOUDINARY_UPLOAD_PRESET)',
    )
  }

  onProgress?.(100)
  const localUrl =
    file.size <= 2.5 * 1024 * 1024
      ? await readRawFileAsDataUrl(file)
      : URL.createObjectURL(file)
  return {
    url: localUrl,
    mediaType,
    fileName: file.name,
    fileSize: file.size,
  }
}

export async function fetchConversationMessages(
  userId: string,
  friendId: string,
): Promise<ChatMessage[]> {
  if (isSupabaseConfigured && supabase) {
    type RawMessageRow = Parameters<typeof normalizeMessageRow>[0]
    const filter = `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`

    let rows: RawMessageRow[] = []
    const firstRes = await supabase
      .from('messages')
      .select(MESSAGE_SELECT_FULL)
      .or(filter)
      .order('created_at', { ascending: true })
      .limit(200)

    if (firstRes.error) {
      if (/is_edited/i.test(firstRes.error.message)) {
        const retryRes = await supabase
          .from('messages')
          .select(MESSAGE_SELECT_LEGACY)
          .or(filter)
          .order('created_at', { ascending: true })
          .limit(200)
        if (retryRes.error) {
          throw new Error(translateErrorMessage(retryRes.error.message))
        }
        rows = (retryRes.data ?? []) as RawMessageRow[]
      } else {
        throw new Error(translateErrorMessage(firstRes.error.message))
      }
    } else {
      rows = (firstRes.data ?? []) as RawMessageRow[]
    }

    return rows.map((row) => normalizeMessageRow(row))
  }

  const all = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, [])
  return all
    .filter(
      (m) =>
        (m.sender_id === userId && m.receiver_id === friendId) ||
        (m.sender_id === friendId && m.receiver_id === userId),
    )
    .map((m) => normalizeMessageRow(m))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function sendChatMessage(
  senderId: string,
  receiverId: string,
  content: string,
  attachment?: ChatAttachmentInput | null,
  onProgress?: (percent: number) => void,
): Promise<ChatMessage> {
  const clean = content.trim()
  if (!clean && !attachment) {
    throw new Error('กรุณาพิมพ์ข้อความหรือแนบไฟล์')
  }

  let mediaUrl: string | null = null
  let mediaType: ChatMediaType | null = null
  let fileName: string | null = null
  let fileSize: number | null = null

  if (attachment) {
    const uploaded = await uploadChatMedia(
      attachment.file,
      attachment.mediaType,
      onProgress,
    )
    mediaUrl = uploaded.url
    mediaType = uploaded.mediaType
    fileName = uploaded.fileName
    fileSize = uploaded.fileSize
  }

  if (isSupabaseConfigured && supabase) {
    type RawMessageRow = Parameters<typeof normalizeMessageRow>[0]
    const insertPayload = {
      sender_id: senderId,
      receiver_id: receiverId,
      content: clean,
      image_url: mediaType === 'image' ? mediaUrl : null,
      media_url: mediaUrl,
      media_type: mediaType,
      file_name: fileName,
    }

    let insertedRow: RawMessageRow | null = null
    const firstRes = await supabase
      .from('messages')
      .insert(insertPayload)
      .select(MESSAGE_SELECT_FULL)
      .single()

    if (firstRes.error) {
      if (/is_edited/i.test(firstRes.error.message)) {
        const retryRes = await supabase
          .from('messages')
          .insert(insertPayload)
          .select(MESSAGE_SELECT_LEGACY)
          .single()
        if (retryRes.error) {
          throw new Error(translateErrorMessage(retryRes.error.message))
        }
        insertedRow = retryRes.data as RawMessageRow
      } else {
        throw new Error(translateErrorMessage(firstRes.error.message))
      }
    } else {
      insertedRow = firstRes.data as RawMessageRow
    }

    return normalizeMessageRow({ ...insertedRow, file_size: fileSize })
  }

  const msg: ChatMessage = {
    id: createUuid(),
    sender_id: senderId,
    receiver_id: receiverId,
    content: clean,
    image_url: mediaType === 'image' ? mediaUrl : null,
    media_url: mediaUrl,
    media_type: mediaType,
    file_name: fileName,
    file_size: fileSize,
    is_read: false,
    is_edited: false,
    created_at: new Date().toISOString(),
  }
  const all = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, [])
  try {
    writeJson(LOCAL_MESSAGES_KEY, [...all, msg])
  } catch {
    if (attachment) {
      const objUrl = URL.createObjectURL(attachment.file)
      msg.media_url = objUrl
      if (mediaType === 'image') msg.image_url = objUrl
    }
  }
  previewBroadcast?.postMessage({ type: 'message_inserted', message: msg })
  return msg
}

export async function editChatMessage(
  senderId: string,
  messageId: string,
  nextContent: string,
): Promise<ChatMessage> {
  const clean = nextContent.trim()
  if (!clean) {
    throw new Error('กรุณาพิมพ์ข้อความที่ต้องการแก้ไข')
  }

  if (isSupabaseConfigured && supabase) {
    type RawMessageRow = Parameters<typeof normalizeMessageRow>[0]
    let updatedRow: RawMessageRow | null = null

    const firstRes = await supabase
      .from('messages')
      .update({ content: clean, is_edited: true })
      .eq('id', messageId)
      .eq('sender_id', senderId)
      .select(MESSAGE_SELECT_FULL)
      .maybeSingle()

    if (firstRes.error) {
      if (/is_edited/i.test(firstRes.error.message)) {
        const retryRes = await supabase
          .from('messages')
          .update({ content: clean })
          .eq('id', messageId)
          .eq('sender_id', senderId)
          .select(MESSAGE_SELECT_LEGACY)
          .maybeSingle()
        if (retryRes.error) {
          throw new Error(translateErrorMessage(retryRes.error.message))
        }
        updatedRow = retryRes.data
          ? { ...(retryRes.data as RawMessageRow), is_edited: true }
          : null
      } else {
        throw new Error(translateErrorMessage(firstRes.error.message))
      }
    } else {
      updatedRow = (firstRes.data as RawMessageRow | null) ?? null
    }

    if (!updatedRow) {
      throw new Error(
        'ไม่สามารถแก้ไขข้อความได้ กรุณารันคำสั่ง SQL เพิ่มสิทธิ์ UPDATE ของผู้ส่งใน Supabase',
      )
    }

    return normalizeMessageRow(updatedRow)
  }

  const all = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, [])
  let updatedMsg: ChatMessage | null = null
  const next = all.map((m) => {
    if (m.id === messageId && m.sender_id === senderId) {
      updatedMsg = normalizeMessageRow({
        ...m,
        content: clean,
        is_edited: true,
      })
      return updatedMsg
    }
    return m
  })
  if (!updatedMsg) {
    throw new Error('ไม่พบข้อความที่ต้องการแก้ไข')
  }
  writeJson(LOCAL_MESSAGES_KEY, next)
  previewBroadcast?.postMessage({ type: 'message_updated', message: updatedMsg })
  return updatedMsg
}

export async function unsendChatMessage(
  senderId: string,
  messageId: string,
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('messages')
      .delete()
      .eq('id', messageId)
      .eq('sender_id', senderId)
      .select('id')
      .maybeSingle()

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
    if (!data) {
      throw new Error(
        'ไม่สามารถยกเลิกข้อความได้ กรุณารันคำสั่ง SQL เพิ่มสิทธิ์ DELETE ของผู้ส่งใน Supabase',
      )
    }
    return
  }

  const all = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, [])
  const target = all.find((m) => m.id === messageId && m.sender_id === senderId)
  if (!target) {
    throw new Error('ไม่พบข้อความที่ต้องการยกเลิก')
  }
  writeJson(
    LOCAL_MESSAGES_KEY,
    all.filter((m) => m.id !== messageId),
  )
  previewBroadcast?.postMessage({
    type: 'message_deleted',
    messageId,
    senderId: target.sender_id,
    receiverId: target.receiver_id,
  })
}

export async function markConversationAsRead(
  userId: string,
  friendId: string,
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('messages')
      .update({ is_read: true })
      .eq('sender_id', friendId)
      .eq('receiver_id', userId)
      .eq('is_read', false)
    return
  }

  const all = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, [])
  const newlyRead: ChatMessage[] = []
  const next = all.map((m) => {
    if (m.sender_id === friendId && m.receiver_id === userId && !m.is_read) {
      const updated = normalizeMessageRow({ ...m, is_read: true })
      newlyRead.push(updated)
      return updated
    }
    return m
  })
  if (newlyRead.length > 0) {
    writeJson(LOCAL_MESSAGES_KEY, next)
    for (const msg of newlyRead) {
      previewBroadcast?.postMessage({ type: 'message_updated', message: msg })
    }
    previewBroadcast?.postMessage({ type: 'messages_read' })
  }
}

/**
 * Subscribes to live Supabase Realtime events on `messages` (INSERT/UPDATE/DELETE)
 * and `friendships` (and BroadcastChannel in Local Preview Mode) for instant 2-way updates.
 */
export function subscribeToSocialRealtime(
  userId: string,
  handlers: {
    onMessageInsert: (message: ChatMessage) => void
    onMessageUpdate: (message: ChatMessage) => void
    onMessageDelete: (messageId: string) => void
    onFriendshipChange: (change?: FriendshipRealtimeEvent) => void
  },
): () => void {
  if (isSupabaseConfigured && supabase) {
    const emitFriendship = (
      eventType: 'INSERT' | 'UPDATE' | 'DELETE',
      raw: Record<string, unknown> | null | undefined,
    ) => {
      handlers.onFriendshipChange({
        eventType,
        friendshipId: typeof raw?.id === 'string' ? raw.id : undefined,
        requesterId:
          typeof raw?.requester_id === 'string' ? raw.requester_id : undefined,
        addresseeId:
          typeof raw?.addressee_id === 'string' ? raw.addressee_id : undefined,
        status: typeof raw?.status === 'string' ? raw.status : undefined,
      })
    }

    const channel: RealtimeChannel = supabase
      .channel(`social-realtime-${userId}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const row = payload.new as Partial<ChatMessage> | null
          if (!row?.id || !row.sender_id || !row.receiver_id) return
          if (row.sender_id === userId || row.receiver_id === userId) {
            handlers.onMessageInsert(
              normalizeMessageRow({
                ...row,
                id: row.id,
                sender_id: row.sender_id,
                receiver_id: row.receiver_id,
              }),
            )
          }
        },
      )
      // Real-time UPDATE: Read Receipts (is_read = true) & Edited messages (is_edited = true)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          const row = payload.new as Partial<ChatMessage> | null
          if (!row?.id || !row.sender_id || !row.receiver_id) return
          if (row.sender_id === userId || row.receiver_id === userId) {
            handlers.onMessageUpdate(
              normalizeMessageRow({
                ...row,
                id: row.id,
                sender_id: row.sender_id,
                receiver_id: row.receiver_id,
              }),
            )
          }
        },
      )
      // Real-time DELETE: Unsend message synced instantaneously to both sides
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages' },
        (payload) => {
          const oldRow = payload.old as Partial<ChatMessage> | null
          if (!oldRow?.id) return
          const isMineOrToMe =
            (!oldRow.sender_id && !oldRow.receiver_id) ||
            oldRow.sender_id === userId ||
            oldRow.receiver_id === userId
          if (isMineOrToMe) {
            handlers.onMessageDelete(oldRow.id)
          }
        },
      )
      // Incoming friend requests sent TO this user (instant popup without page refresh)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'friendships',
          filter: `addressee_id=eq.${userId}`,
        },
        (payload) => {
          emitFriendship('INSERT', payload.new as Record<string, unknown>)
        },
      )
      // Outgoing friend requests sent BY this user (sync across devices/tabs)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'friendships',
          filter: `requester_id=eq.${userId}`,
        },
        (payload) => {
          emitFriendship('INSERT', payload.new as Record<string, unknown>)
        },
      )
      // Friend request accepted/updated where this user is the requester
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'friendships',
          filter: `requester_id=eq.${userId}`,
        },
        (payload) => {
          emitFriendship('UPDATE', payload.new as Record<string, unknown>)
        },
      )
      // Friend request updated where this user is the addressee
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'friendships',
          filter: `addressee_id=eq.${userId}`,
        },
        (payload) => {
          emitFriendship('UPDATE', payload.new as Record<string, unknown>)
        },
      )
      // Friend request canceled, rejected, or unfriended
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'friendships',
        },
        (payload) => {
          const oldRow = payload.old as Record<string, unknown> | null
          const reqId =
            typeof oldRow?.requester_id === 'string'
              ? oldRow.requester_id
              : undefined
          const addrId =
            typeof oldRow?.addressee_id === 'string'
              ? oldRow.addressee_id
              : undefined
          // Refresh if this row belongs to user OR if REPLICA IDENTITY wasn't FULL (oldRow only has id)
          if ((!reqId && !addrId) || reqId === userId || addrId === userId) {
            emitFriendship('DELETE', oldRow)
          }
        },
      )
      .subscribe()

    return () => {
      void supabase?.removeChannel(channel)
    }
  }

  // Local Preview cross-tab & single-tab incoming listener
  const onMsg = (event: MessageEvent) => {
    const payload = event.data as
      | { type: 'message_inserted'; message: ChatMessage }
      | { type: 'message_updated'; message: ChatMessage }
      | {
          type: 'message_deleted'
          messageId: string
          senderId?: string
          receiverId?: string
        }
      | { type: 'friendships_changed'; event?: FriendshipRealtimeEvent }
      | { type: 'messages_read' }
      | undefined
    if (!payload) return
    if (
      payload.type === 'message_inserted' &&
      (payload.message.sender_id === userId ||
        payload.message.receiver_id === userId)
    ) {
      handlers.onMessageInsert(payload.message)
    } else if (
      payload.type === 'message_updated' &&
      (payload.message.sender_id === userId ||
        payload.message.receiver_id === userId)
    ) {
      handlers.onMessageUpdate(payload.message)
    } else if (
      payload.type === 'message_deleted' &&
      ((!payload.senderId && !payload.receiverId) ||
        payload.senderId === userId ||
        payload.receiverId === userId)
    ) {
      handlers.onMessageDelete(payload.messageId)
    } else if (payload.type === 'friendships_changed') {
      handlers.onFriendshipChange(payload.event)
    } else if (payload.type === 'messages_read') {
      handlers.onFriendshipChange()
    }
  }

  const onCustomIncoming = (event: Event) => {
    const custom = event as CustomEvent<ChatMessage>
    const msg = custom.detail
    if (!msg?.id || !msg.sender_id || !msg.receiver_id) return
    if (msg.sender_id === userId || msg.receiver_id === userId) {
      const existing = readJson<ChatMessage[]>(LOCAL_MESSAGES_KEY, [])
      if (!existing.some((item) => item.id === msg.id)) {
        writeJson(LOCAL_MESSAGES_KEY, [...existing, msg])
      }
      handlers.onMessageInsert(msg)
    }
  }

  const onCustomIncomingFriendship = (event: Event) => {
    const custom = event as CustomEvent<FriendshipRealtimeEvent>
    const detail = custom.detail
    if (!detail) return
    if (detail.addresseeId === userId || detail.requesterId === userId) {
      handlers.onFriendshipChange(detail)
    }
  }

  previewBroadcast?.addEventListener('message', onMsg)
  window.addEventListener('study_planner_preview_incoming_message', onCustomIncoming)
  window.addEventListener(
    'study_planner_preview_friendship_change',
    onCustomIncomingFriendship,
  )
  return () => {
    previewBroadcast?.removeEventListener('message', onMsg)
    window.removeEventListener(
      'study_planner_preview_incoming_message',
      onCustomIncoming,
    )
    window.removeEventListener(
      'study_planner_preview_friendship_change',
      onCustomIncomingFriendship,
    )
  }
}
