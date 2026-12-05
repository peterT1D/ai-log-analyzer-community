import { NextResponse } from "next/server"
import { query } from "@/lib/db"
import { sendMail } from "@/lib/email"

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization")
  if (!process.env.CRON_SECRET || authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { rows: users } = await query<{ id: string; email: string; digest_email_enabled: boolean; digest_email_min_severity: string }>(
    "SELECT id, email, digest_email_enabled, digest_email_min_severity FROM users WHERE digest_email_enabled = TRUE"
  )

  let sent = 0

  for (const user of users) {
    const { rows: incidents } = await query<{ title: string; severity: string; created_at: string; id: string }>(
      "SELECT id, title, severity, created_at FROM incidents WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '7 days' ORDER BY created_at DESC LIMIT 5",
      [user.id]
    )

    if (incidents.length === 0) continue

    const severityRank: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 }
    const highestSeverity = incidents.reduce<{ title: string; severity: string; created_at: string; id: string }>((win, current) => {
      return (severityRank[current.severity] || 0) > (severityRank[win.severity] || 0) ? current : win
    }, incidents[0])

    const threshold = severityRank[user.digest_email_min_severity] || severityRank.high
    const filteredIncidents = incidents.filter((incident) => (severityRank[incident.severity] || 0) >= threshold)
    if (filteredIncidents.length === 0) continue

    const subject = `Log Analyzer digest: ${filteredIncidents.length} incidents in the last 7 days`
    const html = `
      <h2>Weekly incident digest</h2>
      <p>You had ${filteredIncidents.length} incidents in the past 7 days above your ${user.digest_email_min_severity} threshold. Highest severity: <strong>${highestSeverity.severity}</strong>.</p>
      <ul>
        ${filteredIncidents.map((incident) => `<li><a href="${process.env.APP_URL || "http://localhost:3000"}/incidents/${incident.id}"><strong>${incident.title}</strong></a> — ${incident.severity} — ${new Date(incident.created_at).toLocaleDateString()}</li>`).join("")}
      </ul>
      <p><a href="${process.env.APP_URL || "http://localhost:3000"}/dashboard">Open your dashboard</a></p>
    `

    try {
      await sendMail(user.email, subject, html, `Weekly incident digest for ${user.digest_email_min_severity} and above`)
      sent += 1
    } catch (error) {
      console.error("Digest email failed", { userId: user.id, email: user.email, error })
    }
  }

  return NextResponse.json({ sent })
}
