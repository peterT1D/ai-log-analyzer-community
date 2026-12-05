import { NextResponse } from "next/server"
import { clearSession, getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function POST() {
  const user = await getCurrentUser()
  if (user) await query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'logout')", [user.id])
  await clearSession()
  return NextResponse.json({ success: true })
}
