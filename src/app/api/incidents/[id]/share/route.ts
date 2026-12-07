import { z } from "zod"
import { readJson, requestErrorResponse } from "@/lib/request"
import { randomBytes } from "node:crypto"
import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { withTransaction } from "@/lib/db"
import { hashToken } from "@/lib/security.mjs"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  let body
  try { body = await readJson(request, z.object({ days: z.number().optional() })) } catch (error) { return requestErrorResponse(error) }
  const requestedDays = Number(body?.days || 7)
  const days = [1, 7, 30].includes(requestedDays) ? requestedDays : 7
  const token = randomBytes(32).toString("hex")
  const result = await withTransaction(async client => {
    const updated = await client.query<{ share_expires_at: string }>(
      "UPDATE incidents SET share_token_hash = $1, share_token = NULL, share_expires_at = NOW() + ($2::int * INTERVAL '1 day') WHERE id = $3 AND user_id = $4 RETURNING share_expires_at",
      [hashToken(token), days, id, user.id]
    )
    if (updated.rowCount) await client.query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'share_incident', $2)", [user.id, JSON.stringify({ incident_id: id })])
    return updated
  })
  if (!result.rows[0]) return NextResponse.json({ error: "Incident not found" }, { status: 404 })
  const origin = process.env.APP_URL || "http://localhost:3000"
  return NextResponse.json({ url: `${origin}/share/${token}`, expiresAt: result.rows[0].share_expires_at })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  await withTransaction(async client => {
    const updated = await client.query("UPDATE incidents SET share_token_hash = NULL, share_token = NULL, share_expires_at = NULL WHERE id = $1 AND user_id = $2 RETURNING id", [id, user.id])
    if (updated.rowCount) await client.query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'revoke_incident_share', $2)", [user.id, JSON.stringify({ incident_id: id })])
  })
  return NextResponse.json({ success: true })
}
