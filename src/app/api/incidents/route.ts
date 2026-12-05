import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const page = Math.max(Number(new URL(request.url).searchParams.get("page") || 0), 0)
  const limit = 10
  const { rows } = await query(
    "SELECT id, title, summary, severity, status, created_at FROM incidents WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
    [user.id, limit, page * limit]
  )
  return NextResponse.json({ incidents: rows, hasMore: rows.length === limit })
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await request.json()
  const result = await query("DELETE FROM incidents WHERE id = $1 AND user_id = $2", [id, user.id])
  if (!result.rowCount) return NextResponse.json({ error: "Incident not found" }, { status: 404 })
  await query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'delete_incident', $2)", [user.id, JSON.stringify({ incident_id: id })])
  return NextResponse.json({ success: true })
}
