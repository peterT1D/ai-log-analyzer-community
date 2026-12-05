import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function PATCH(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { scheduled_for_deletion, delete_after } = await request.json()
  await query("UPDATE profiles SET scheduled_for_deletion = $1, delete_after = $2 WHERE id = $3", [scheduled_for_deletion, delete_after, user.id])
  await query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'cancel_account_deletion', $2)", [user.id, JSON.stringify({ reason: "user_cancelled" })])
  return NextResponse.json({ success: true })
}
