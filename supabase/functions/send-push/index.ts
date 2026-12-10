// Supabase Edge Function: send-push
// ทำงานเมื่อ Database Webhook จากตาราง public.messages ส่งเหตุการณ์ INSERT เข้ามา
// จำเป็นต้องตั้งค่า Secrets ใน Supabase:
//   - VAPID_PUBLIC_KEY
//   - VAPID_PRIVATE_KEY
//   - VAPID_SUBJECT (ไม่บังคับ ค่าเริ่มต้น mailto:admin@studyplanner.app)
// (ส่วน SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY ระบบ Supabase มีให้อัตโนมัติ)

import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
}

interface MessageRecord {
  id?: string
  sender_id?: string
  receiver_id?: string
  content?: string
  image_url?: string | null
  media_url?: string | null
  media_type?: 'image' | 'video' | 'audio' | 'document' | null
  file_name?: string | null
  created_at?: string
}

interface WebhookPayload {
  type?: string
  table?: string
  record?: MessageRecord
  // รองรับกรณีทดสอบยิง JSON ตรงๆ ด้วย
  sender_id?: string
  receiver_id?: string
  content?: string
  image_url?: string | null
  media_url?: string | null
  media_type?: 'image' | 'video' | 'audio' | 'document' | null
  file_name?: string | null
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')
    const vapidSubject =
      Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@studyplanner.app'

    if (
      !supabaseUrl ||
      !serviceRoleKey ||
      !vapidPublicKey ||
      !vapidPrivateKey
    ) {
      return new Response(
        JSON.stringify({
          error:
            'Missing required secrets (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)',
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

    const body = (await req.json()) as WebhookPayload
    const record: MessageRecord = body.record ?? body
    const textContent = (record.content ?? '').trim()
    const hasMedia = Boolean(record.media_url?.trim() || record.image_url?.trim())

    if (!record.sender_id || !record.receiver_id || (!textContent && !hasMedia)) {
      return new Response(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason: 'Missing sender_id, receiver_id, or message body/media',
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    // ไม่ต้องส่งแจ้งเตือนหาตัวเอง
    if (record.sender_id === record.receiver_id) {
      return new Response(JSON.stringify({ ok: true, skipped: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    })

    // 1. ดึงชื่อแสดงผลของผู้ส่งจากตาราง profiles
    const { data: senderProfile } = await supabaseAdmin
      .from('profiles')
      .select('display_name')
      .eq('id', record.sender_id)
      .maybeSingle()

    const senderName = senderProfile?.display_name?.trim() || 'เพื่อนของคุณ'

    // 2. ดึง Push Subscriptions ทุกอุปกรณ์ของผู้รับข้อความ
    const { data: subscriptions, error: subError } = await supabaseAdmin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', record.receiver_id)

    if (subError) {
      throw subError
    }

    if (!subscriptions || subscriptions.length === 0) {
      return new Response(
        JSON.stringify({ ok: true, sent: 0, message: 'No subscriptions found' }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    // 3. เตรียม Payload สำหรับ Service Worker (src/sw.ts)
    const fallbackMediaLabel =
      record.media_type === 'video'
        ? '🎬 ส่งวิดีโอให้คุณ'
        : record.media_type === 'audio'
          ? '🎤 ส่งข้อความเสียงให้คุณ'
          : record.media_type === 'document'
            ? `📄 ส่งไฟล์เอกสาร${record.file_name ? `: ${record.file_name}` : ''}`
            : '📷 ส่งรูปภาพต้นฉบับให้คุณ'
    const rawPreview = textContent || fallbackMediaLabel
    const previewText =
      rawPreview.length > 140 ? `${rawPreview.slice(0, 137)}...` : rawPreview

    const pushPayload = JSON.stringify({
      title: `ข้อความใหม่จาก ${senderName}`,
      body: previewText,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: `chat-${record.sender_id}`,
      friendId: record.sender_id,
      url: `/?chat=${encodeURIComponent(record.sender_id)}`,
    })

    let sent = 0
    let failed = 0
    const staleIds: string[] = []

    // 4. ยิง Web Push Notification ไปยังทุกอุปกรณ์ของผู้รับ
    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            pushPayload,
            { TTL: 60 * 60 * 24 },
          )
          sent += 1
        } catch (err: unknown) {
          failed += 1
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0

          // หาก Subscription หมดอายุหรือถูกยกเลิก (404 / 410) ให้ลบทิ้งอัตโนมัติ
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id)
          } else {
            console.error('Failed to send push notification:', err)
          }
        }
      }),
    )

    if (staleIds.length > 0) {
      await supabaseAdmin
        .from('push_subscriptions')
        .delete()
        .in('id', staleIds)
    }

    return new Response(
      JSON.stringify({
        ok: true,
        sent,
        failed,
        cleaned: staleIds.length,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  } catch (error: unknown) {
    console.error('send-push error:', error)
    const message =
      error instanceof Error ? error.message : 'Unexpected server error'
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
