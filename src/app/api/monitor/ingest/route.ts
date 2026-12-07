import { createHash } from "node:crypto"
import { NextResponse } from "next/server"
import { query, withTransaction } from "@/lib/db"
import { sanitizeLog } from "@/lib/sanitizeLog"
import { detectPII } from "@/lib/piiDetector"

const MAX_BYTES = 64 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (la_[a-f0-9]{64})$/)?.[1]
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const hash = createHash("sha256").update(token).digest("hex")
  const source = await query<{ id: string; user_id: string }>("SELECT id, user_id FROM monitor_sources WHERE token_hash = $1", [hash])
  if (!source.rows[0]) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return NextResponse.json({ error: "Batch too large" }, { status: 413 })
  const reader = request.body?.getReader()
  if (!reader) return NextResponse.json({ error: "Missing body" }, { status: 400 })
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_BYTES) { await reader.cancel(); return NextResponse.json({ error: "Batch too large" }, { status: 413 }) }
    parts.push(value)
  }
  let body: { batchId?: unknown; lines?: unknown }
  try { body = JSON.parse(Buffer.concat(parts).toString("utf8")) } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }
  if (typeof body?.batchId !== "string" || !UUID.test(body.batchId) || !Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 100 || body.lines.some((line: unknown) => typeof line !== "string" || line.length > 4000)) {
    return NextResponse.json({ error: "Invalid batch" }, { status: 400 })
  }
  const batchLines: string[] = body.lines
  // Reject known sensitive values instead of storing them; redaction is not exhaustive.
  if (batchLines.some((line) => detectPII(sanitizeLog(line)))) return NextResponse.json({ error: "Batch contains sensitive data" }, { status: 400 })
  const lines = batchLines.map((line) => sanitizeLog(line)).join("\n")
  const result = await withTransaction(async (client) => {
    // Serialize quotas, key rotation, and grouping per source.
    const locked = await client.query("SELECT id FROM monitor_sources WHERE id = $1 AND token_hash = $2 FOR UPDATE", [source.rows[0].id, hash])
    if (!locked.rowCount) return "unauthorized"
    const duplicate = await client.query("SELECT 1 FROM monitor_batches WHERE source_id = $1 AND batch_id = $2", [source.rows[0].id, body.batchId])
    if (duplicate.rowCount) return "duplicate"
    const rate = await client.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM monitor_batches WHERE source_id = $1 AND received_at > NOW() - INTERVAL '1 minute'", [source.rows[0].id])
    if (rate.rows[0].count >= 60) return "limited"
    const backlog = await client.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM monitor_groups WHERE source_id = $1 AND status IN ('queued', 'processing')", [source.rows[0].id])
    if (backlog.rows[0].count >= 100) return "limited"
    const group = await client.query(`INSERT INTO monitor_groups (source_id, user_id, window_start, log_text, event_count)
      VALUES ($1, $2, to_timestamp(floor(extract(epoch from now()) / 300) * 300), $3, $4)
      ON CONFLICT (source_id, window_start) DO UPDATE SET
        log_text = left(monitor_groups.log_text || E'\\n' || EXCLUDED.log_text, 40000),
        event_count = monitor_groups.event_count + EXCLUDED.event_count
      WHERE monitor_groups.status = 'queued' RETURNING id`, [source.rows[0].id, source.rows[0].user_id, lines.slice(0, 40000), batchLines.length])
    if (!group.rowCount) return "limited"
    await client.query("INSERT INTO monitor_batches (source_id, batch_id) VALUES ($1, $2)", [source.rows[0].id, body.batchId])
    await client.query("UPDATE monitor_sources SET last_seen_at = NOW() WHERE id = $1", [source.rows[0].id])
    return "accepted"
  })
  if (result === "unauthorized") return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (result === "limited") return NextResponse.json({ error: "Rate limit reached" }, { status: 429, headers: { "Retry-After": "60" } })
  return NextResponse.json({ success: true, duplicate: result === "duplicate" }, { status: 202 })
}
