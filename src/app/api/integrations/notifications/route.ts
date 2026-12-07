import { z } from "zod"
import { readJson, requestErrorResponse } from "@/lib/request"
import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { sendMail } from "@/lib/email"
import { sendNotificationTest } from "@/lib/webhook"
import { parseOutboundUrl } from "@/lib/outbound"
import { encryptCredential, decryptCredential, htmlEscape } from "@/lib/security.mjs"
import { sanitizeLog } from "@/lib/sanitizeLog"

const providers = new Set(["slack", "teams"])
const severities = new Set(["low", "medium", "high", "critical"])

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const result = await query("SELECT notification_provider, notification_url, notification_enabled, notification_min_severity, digest_email_enabled, digest_email_min_severity FROM users WHERE id = $1", [user.id])
  const settings = result.rows[0]
  return NextResponse.json({
    provider: settings?.notification_provider || "slack",
    enabled: settings?.notification_enabled || false,
    minSeverity: settings?.notification_min_severity || "critical",
    configured: Boolean(settings?.notification_url),
    digestEnabled: settings?.digest_email_enabled || false,
    digestMinSeverity: settings?.digest_email_min_severity || "high",
  }, { headers: { "Cache-Control": "private, no-store" } })
}

export async function PUT(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  let body
  try { body = await readJson(request, z.object({ url: z.string().max(2048).optional(), provider: z.enum(["slack", "teams"]).optional(), enabled: z.boolean().optional(), minSeverity: z.enum(["low", "medium", "high", "critical"]).optional(), digestOnly: z.boolean().optional(), digestEnabled: z.boolean().optional(), digestMinSeverity: z.enum(["low", "medium", "high", "critical"]).optional(), digestTest: z.boolean().optional() })) } catch (error) { return requestErrorResponse(error) }
  if (body?.digestOnly === true) {
    if (!body.digestMinSeverity || !severities.has(body.digestMinSeverity)) return NextResponse.json({ error: "Enter a valid digest email severity" }, { status: 400 })
    await query("UPDATE users SET digest_email_enabled = $1, digest_email_min_severity = $2 WHERE id = $3", [body.digestEnabled === true, body.digestMinSeverity, user.id])
    return NextResponse.json({ success: true })
  }
  const url = typeof body?.url === "string" ? body.url.trim() : ""
  if (!body.provider || !body.minSeverity || !providers.has(body.provider) || (url && !parseOutboundUrl(url, true)) || !severities.has(body.minSeverity)) return NextResponse.json({ error: "Enter a valid public HTTPS URL, provider, and minimum severity" }, { status: 400 })
  if (body?.digestMinSeverity && !severities.has(body.digestMinSeverity)) return NextResponse.json({ error: "Enter a valid digest email severity" }, { status: 400 })
  const updated = await query(`UPDATE users SET notification_provider = $1, notification_url = COALESCE($2, notification_url), notification_enabled = $3, notification_min_severity = $4, digest_email_enabled = $5, digest_email_min_severity = $6
    WHERE id = $7 AND ($2::text IS NOT NULL OR (notification_url IS NOT NULL AND notification_provider = $1))`, [body.provider, url ? encryptCredential(url) : null, body.enabled === true, body.minSeverity, body.digestEnabled === true, body.digestMinSeverity || "high", user.id])
  if (!updated.rowCount) return NextResponse.json({ error: "Enter a webhook URL for this provider" }, { status: 400 })
  return NextResponse.json({ success: true })
}

export async function DELETE() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  await query("UPDATE users SET notification_provider = NULL, notification_url = NULL, notification_enabled = FALSE, notification_min_severity = 'critical', digest_email_enabled = FALSE, digest_email_min_severity = 'high' WHERE id = $1", [user.id])
  return NextResponse.json({ success: true })
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  let body: { digestTest?: boolean } = {}
  try { if (request.body) body = await readJson(request, z.object({ digestTest: z.boolean().optional() })) } catch (error) { return requestErrorResponse(error) }
  const digestTest = body?.digestTest === true || new URL(request.url).searchParams.get("digestTest") === "1"

  if (digestTest) {
    const settingsResult = await query<{ email: string; digest_email_min_severity: string }>(
      "SELECT email, digest_email_min_severity FROM users WHERE id = $1",
      [user.id]
    )
    const settings = settingsResult.rows[0]
    if (!settings) return NextResponse.json({ error: "Account settings not found" }, { status: 404 })

    const { rows: incidents } = await query<{ id: string; title: string; severity: string; created_at: string }>(
      "SELECT id, title, severity, created_at FROM incidents WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '7 days' AND array_position(ARRAY['low','medium','high','critical'], severity) >= array_position(ARRAY['low','medium','high','critical'], $2) ORDER BY created_at DESC LIMIT 50",
      [user.id, settings.digest_email_min_severity]
    )
    const severityRank: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 }
    const threshold = severityRank[settings.digest_email_min_severity] || severityRank.high
    const filteredIncidents = incidents.filter((incident) => (severityRank[incident.severity] || 0) >= threshold)
    if (filteredIncidents.length === 0) return NextResponse.json({ error: "No incidents match your digest threshold from the last 7 days" }, { status: 400 })

    const highestSeverity = filteredIncidents.reduce((highest, incident) => (
      (severityRank[incident.severity] || 0) > (severityRank[highest.severity] || 0) ? incident : highest
    ), filteredIncidents[0])
    const subject = `Log Analyzer digest: ${filteredIncidents.length} incidents in the last 7 days`
    const html = `
      <h2>Weekly incident digest</h2>
      <p>This is a test digest with ${filteredIncidents.length} incident${filteredIncidents.length === 1 ? "" : "s"} at or above your ${settings.digest_email_min_severity} threshold. Highest severity: <strong>${highestSeverity.severity}</strong>.</p>
      <ul>
        ${filteredIncidents.map((incident) => `<li><a href="${htmlEscape(process.env.APP_URL || "http://localhost:3000")}/incidents/${incident.id}"><strong>${htmlEscape(sanitizeLog(incident.title))}</strong></a> — ${htmlEscape(incident.severity)} — ${new Date(incident.created_at).toLocaleDateString()}</li>`).join("")}
      </ul>
      <p><a href="${process.env.APP_URL || "http://localhost:3000"}/dashboard">Open your dashboard</a></p>
    `

    try {
      await sendMail(settings.email, subject, html, `Test weekly incident digest with ${filteredIncidents.length} matching incidents`)
      return NextResponse.json({ success: true })
    } catch {
      console.error("Digest test email failed")
      return NextResponse.json({ error: "Could not send the digest email. Check your SMTP configuration." }, { status: 502 })
    }
  }

  const result = await query<{ notification_provider: "slack" | "teams" | null; notification_url: string | null }>("SELECT notification_provider, notification_url FROM users WHERE id = $1", [user.id])
  const settings = result.rows[0]
  if (!settings?.notification_provider || !settings.notification_url) return NextResponse.json({ error: "Save a chat notification integration before testing it" }, { status: 400 })

  try {
    const delivered = await sendNotificationTest(settings.notification_provider, decryptCredential(settings.notification_url)!)
    return delivered
      ? NextResponse.json({ success: true })
      : NextResponse.json({ error: "The provider returned an unsuccessful response" }, { status: 502 })
  } catch {
    return NextResponse.json({ error: "Could not reach the notification provider" }, { status: 502 })
  }
}
