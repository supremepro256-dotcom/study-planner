export function translateErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'

  const lower = raw.toLowerCase()

  if (lower.includes('invalid login credentials')) {
    return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'
  }
  if (lower.includes('email not confirmed')) {
    return 'กรุณายืนยันอีเมลจากลิงก์ในกล่องข้อความของคุณก่อนเข้าสู่ระบบ'
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'อีเมลนี้ถูกสมัครใช้งานแล้ว กรุณาเข้าสู่ระบบแทน'
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร'
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'รูปแบบอีเมลไม่ถูกต้อง กรุณากรอกอีเมลให้ครบถ้วน'
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'มีการส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง'
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตหรือค่า .env'
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'ไม่มีสิทธิ์เข้าถึงข้อมูล (RLS) กรุณารันคำสั่ง SQL ปลดล็อกสิทธิ์ใน Supabase SQL Editor'
  }
  if (
    lower.includes('idx_friendships_unique_pair') ||
    lower.includes('duplicate key value')
  ) {
    return 'มีคำขอเป็นเพื่อนหรือเป็นเพื่อนกับบัญชีนี้อยู่แล้ว'
  }
  if (
    lower.includes('find_user_by_friend_query') ||
    lower.includes('could not find the function')
  ) {
    return 'ยังไม่ได้สร้างฟังก์ชันค้นหาเพื่อนใน Supabase กรุณารันคำสั่ง SQL fix_friends_rls.sql ก่อน'
  }
  if (
    lower.includes('relation "public.friendships" does not exist') ||
    lower.includes('friendships') && lower.includes('does not exist')
  ) {
    return 'ยังไม่ได้สร้างตาราง friendships ใน Supabase กรุณารันคำสั่ง SQL ก่อน'
  }

  return raw
}
