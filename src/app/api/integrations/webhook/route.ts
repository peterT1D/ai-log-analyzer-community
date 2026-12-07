import { z } from "zod"
import { readJson, requestErrorResponse } from "@/lib/request"
import { randomBytes } from "node:crypto"
import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { sendWebhookTest } from "@/lib/webhook"
import { parseOutboundUrl } from "@/lib/outbound"
import { decryptCredential, encryptCredential } from "@/lib/security.mjs"

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const result = await query<{ webhook_url: string | null; webhook_enabled: boolean; webhook_secret: string | null }>(
    "SELECT webhook_url, webhook_enabled, webhook_secret FROM users WHERE id = $1",
    [user.id]
  )
  const config = result.rows[0]
  return NextResponse.json({
    enabled: config?.webhook_enabled || false,
    configured: Boolean(config?.webhook_url && config?.webhook_secret),
  }, { headers: { "Cache-Control": "private, no-store" } })
}

export async function PUT(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  let body
  try { body = await readJson(request, z.object({ url: z.string().max(2048).optional(), enabled: z.boolean().optional() })) } catch (error) { return requestErrorResponse(error) }
  const url = typeof body?.url === "string" ? body.url.trim() : ""
  const enabled = body?.enabled === true
  if (url && !parseOutboundUrl(url)) return NextResponse.json({ error: "Enter a valid public HTTP or HTTPS webhook URL" }, { status: 400 })

  const existing = await query<{ webhook_secret: string | null; webhook_url: string | null }>("SELECT webhook_secret, webhook_url FROM users WHERE id = $1", [user.id])
  if (!url && !existing.rows[0]?.webhook_url) return NextResponse.json({ error: "Enter a webhook URL" }, { status: 400 })
  const secret = decryptCredential(existing.rows[0]?.webhook_secret) || randomBytes(32).toString("hex")
  await query("UPDATE users SET webhook_url = COALESCE($1, webhook_url), webhook_secret = $2, webhook_enabled = $3 WHERE id = $4", [url ? encryptCredential(url) : null, encryptCredential(secret), enabled, user.id])

  return NextResponse.json({ success: true, secret: existing.rows[0]?.webhook_secret ? undefined : secret }, { headers: { "Cache-Control": "no-store" } })
}

export async function DELETE() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  await query("UPDATE users SET webhook_url = NULL, webhook_secret = NULL, webhook_enabled = FALSE WHERE id = $1", [user.id])
  return NextResponse.json({ success: true })
}

export async function POST() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const result = await query<{ webhook_url: string | null; webhook_secret: string | null }>(
    "SELECT webhook_url, webhook_secret FROM users WHERE id = $1",
    [user.id]
  )
  const config = result.rows[0]
  if (!config?.webhook_url || !config.webhook_secret) return NextResponse.json({ error: "Save a webhook before testing it" }, { status: 400 })

  try {
    const delivered = await sendWebhookTest(decryptCredential(config.webhook_url)!, decryptCredential(config.webhook_secret)!)
    return delivered
      ? NextResponse.json({ success: true })
      : NextResponse.json({ error: "The webhook returned an unsuccessful response" }, { status: 502 })
  } catch {
    return NextResponse.json({ error: "Could not reach the webhook" }, { status: 502 })
  }
}
