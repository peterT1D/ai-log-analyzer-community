import { createHash, randomBytes } from "node:crypto"
import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { rows } = await query("SELECT name, created_at, last_seen_at FROM monitor_sources WHERE user_id = $1", [user.id])
  return NextResponse.json({ source: rows[0] ?? null })
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await request.json().catch(() => null)
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  if (!name || name.length > 80) return NextResponse.json({ error: "Enter a source name of up to 80 characters" }, { status: 400 })
  const token = `la_${randomBytes(32).toString("hex")}`
  const hash = createHash("sha256").update(token).digest("hex")
  // Rotating a key preserves queued groups and instantly revokes the old key.
  await query(`INSERT INTO monitor_sources (user_id, name, token_hash) VALUES ($1, $2, $3)
    ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, token_hash = EXCLUDED.token_hash`, [user.id, name, hash])
  return NextResponse.json({ token }, { headers: { "Cache-Control": "no-store" } })
}

export async function DELETE() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  await query("DELETE FROM monitor_sources WHERE user_id = $1", [user.id])
  return NextResponse.json({ success: true })
}
