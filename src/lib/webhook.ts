import "server-only"
import { createHmac } from "node:crypto"
import { query } from "@/lib/db"
import { postPublicWebhook } from "@/lib/outbound"
import { decryptCredential } from "./security.mjs"
import { sanitizeValue } from "./redaction.mjs"

type WebhookConfig = { webhook_url: string | null; webhook_secret: string | null; webhook_enabled: boolean }
const severityRank: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 }

export async function deliverIncidentWebhook(userId: string, incidentId: string) {
  const configResult = await query<WebhookConfig>(
    "SELECT webhook_url, webhook_secret, webhook_enabled FROM users WHERE id = $1",
    [userId]
  )
  const config = configResult.rows[0]
  if (!config?.webhook_enabled || !config.webhook_url || !config.webhook_secret) return

  const incidentResult = await query(
    "SELECT id, title, status, service_name, environment, severity, summary, root_cause, confidence, created_at FROM incidents WHERE id = $1 AND user_id = $2",
    [incidentId, userId]
  )
  const incident = sanitizeValue(incidentResult.rows[0])
  if (!incident) return

  const body = JSON.stringify({ event: "incident.created", created_at: new Date().toISOString(), incident })
  const signature = createHmac("sha256", decryptCredential(config.webhook_secret)!).update(body).digest("hex")
  try {
    const status = await postPublicWebhook(decryptCredential(config.webhook_url)!, {
      "Content-Type": "application/json",
      "User-Agent": "LogAnalyzer-Webhook/1.0",
      "X-Log-Analyzer-Signature": `sha256=${signature}`,
      "X-Log-Analyzer-Event": "incident.created",
    }, body)
    if (status < 200 || status >= 300) console.error("Incident webhook delivery failed", status)
  } catch {
    console.error("Incident webhook delivery failed")
  }

}

export async function sendWebhookTest(url: string, secret: string) {
  const body = JSON.stringify({ event: "webhook.test", created_at: new Date().toISOString(), message: "Webhook connection test" })
  const signature = createHmac("sha256", secret).update(body).digest("hex")
  const status = await postPublicWebhook(url, {
    "Content-Type": "application/json", "User-Agent": "LogAnalyzer-Webhook/1.0",
    "X-Log-Analyzer-Signature": `sha256=${signature}`, "X-Log-Analyzer-Event": "webhook.test",
  }, body)
  return status >= 200 && status < 300

}

type NotificationConfig = { notification_provider: "slack" | "teams" | null; notification_url: string | null; notification_enabled: boolean; notification_min_severity: string }

export async function deliverIncidentNotification(userId: string, incidentId: string, origin: string) {
  const configResult = await query<NotificationConfig>("SELECT notification_provider, notification_url, notification_enabled, notification_min_severity FROM users WHERE id = $1", [userId])
  const config = configResult.rows[0]
  if (!config?.notification_enabled || !config.notification_url || !config.notification_provider) return

  const incidentResult = await query<{ id: string; title: string; severity: string; service_name: string | null; root_cause: string; summary: string }>("SELECT id, title, severity, service_name, root_cause, summary FROM incidents WHERE id = $1 AND user_id = $2", [incidentId, userId])
  const incident = sanitizeValue(incidentResult.rows[0])
  if (!incident || severityRank[incident.severity] < severityRank[config.notification_min_severity]) return

  const incidentUrl = `${origin}/incidents/${incident.id}`
  const title = `${incident.severity.toUpperCase()} incident: ${incident.title}`
  const service = incident.service_name || "Not specified"
  const rootCause = incident.root_cause || "Not determined"
  const body = config.notification_provider === "slack"
    ? { text: title, blocks: [{ type: "header", text: { type: "plain_text", text: title } }, { type: "section", fields: [{ type: "mrkdwn", text: `*Severity*\n${incident.severity}` }, { type: "mrkdwn", text: `*Service*\n${service}` }] }, { type: "section", text: { type: "mrkdwn", text: `*Root cause*\n${rootCause}` } }, { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Open incident" }, url: incidentUrl }, { type: "button", text: { type: "plain_text", text: "Open dashboard" }, url: `${origin}/dashboard` }] }] }
    : { type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: { "$schema": "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4", body: [{ type: "TextBlock", text: title, weight: "Bolder", size: "Medium", wrap: true }, { type: "FactSet", facts: [{ title: "Severity", value: incident.severity }, { title: "Service", value: service }] }, { type: "TextBlock", text: `Root cause: ${rootCause}`, wrap: true }, { type: "TextBlock", text: incident.summary, wrap: true }], actions: [{ type: "Action.OpenUrl", title: "Open incident", url: incidentUrl }, { type: "Action.OpenUrl", title: "Open dashboard", url: `${origin}/dashboard` }] } }] }

  try {
    const status = await postPublicWebhook(decryptCredential(config.notification_url)!, { "Content-Type": "application/json", "User-Agent": "LogAnalyzer-Notifications/1.0" }, JSON.stringify(body))
    if (status < 200 || status >= 300) console.error("Incident notification delivery failed", status)
  } catch {
    console.error("Incident notification delivery failed")
  }

}

export async function sendNotificationTest(provider: "slack" | "teams", url: string) {
  const title = "Log Analyzer notification test"
  const body = provider === "slack"
    ? { text: title, blocks: [{ type: "header", text: { type: "plain_text", text: title } }, { type: "section", text: { type: "mrkdwn", text: "Your chat notification integration is configured correctly." } }] }
    : { type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: { "$schema": "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4", body: [{ type: "TextBlock", text: title, weight: "Bolder", size: "Medium" }, { type: "TextBlock", text: "Your chat notification integration is configured correctly.", wrap: true }] } }] }
  const status = await postPublicWebhook(url, { "Content-Type": "application/json", "User-Agent": "LogAnalyzer-Notifications/1.0" }, JSON.stringify(body))
  return status >= 200 && status < 300
}
