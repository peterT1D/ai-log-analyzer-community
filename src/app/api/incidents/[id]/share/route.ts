import { randomBytes } from "node:crypto"
import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const body = await request.json().catch(() => null)
  const requestedDays = Number(body?.days || 7)
  const days = [1, 7, 30].includes(requestedDays) ? requestedDays : 7
  const token = randomBytes(32).toString("hex")
  const result = await query<{ share_expires_at: string }>(
    "UPDATE incidents SET share_token = $1, share_expires_at = NOW() + ($2::int * INTERVAL '1 day') WHERE id = $3 AND user_id = $4 RETURNING share_expires_at",
    [token, days, id, user.id]
  )
  if (!result.rows[0]) return NextResponse.json({ error: "Incident not found" }, { status: 404 })
  const origin = new URL(request.url).origin
  return NextResponse.json({ url: `${origin}/share/${token}`, expiresAt: result.rows[0].share_expires_at })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  await query("UPDATE incidents SET share_token = NULL, share_expires_at = NULL WHERE id = $1 AND user_id = $2", [id, user.id])
  return NextResponse.json({ success: true })
}
