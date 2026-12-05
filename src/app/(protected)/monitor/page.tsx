import Link from "next/link"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import MonitorSource from "@/components/MonitorSource"
import { analysisErrorMessage } from "@/lib/analysisErrors"

export const dynamic = "force-dynamic"

export default async function MonitorPage() {
  const user = await getCurrentUser()
  if (!user) return null
  const [sources, groups] = await Promise.all([
    query<{ name: string; last_seen_at: string | null }>("SELECT name, last_seen_at FROM monitor_sources WHERE user_id = $1", [user.id]),
    query<{ id: string; status: string; event_count: number; error_message: string | null; incident_id: string | null; email_sent_at: string | null; email_skipped_at: string | null; created_at: string }>("SELECT id, status, event_count, error_message, incident_id, email_sent_at, email_skipped_at, created_at FROM monitor_groups WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20", [user.id]),
  ])
  return <div className="max-w-4xl mx-auto px-6 py-10">
    <h1 className="text-3xl font-bold mb-2">Live monitoring</h1>
    <p className="text-gray-400 mb-6">Connect one Docker container or system journal, including on a remote server.</p>
    <MonitorSource appUrl={publicAppOrigin()} source={sources.rows[0] ? { name: sources.rows[0].name, lastSeen: sources.rows[0].last_seen_at ? new Date(sources.rows[0].last_seen_at).toISOString() : null } : null} />
    <section className="mt-8 rounded-xl border border-gray-800 bg-gray-900 p-6">
      <h2 className="text-lg font-semibold mb-2">Recent monitoring groups</h2>
      <p className="text-sm text-gray-400 mb-4">Reports are generated after each five-minute window. Reports use your configured AI provider; provider charges may apply.</p>
      {groups.rows.length === 0 ? <p className="text-gray-500 text-sm">No events received yet.</p> : <div className="space-y-3">{groups.rows.map(group => <div key={group.id} className="border border-gray-800 rounded-lg p-3 text-sm">
        <div className="flex justify-between gap-4"><span>{new Date(group.created_at).toLocaleString()} · {group.event_count} lines</span><span className="capitalize">{group.status}</span></div>
        {group.error_message && <p className="text-amber-400 mt-2">Waiting to retry: {analysisErrorMessage(group.error_message)}</p>}
        {group.incident_id && <p className="mt-2"><Link href={`/incidents/${group.incident_id}`} className="text-blue-400">Open report</Link> <span className="text-gray-400">· Email {group.email_sent_at ? "sent" : group.email_skipped_at ? "disabled" : "pending"}</span></p>}
      </div>)}</div>}
    </section>
  </div>
}

function publicAppOrigin() {
  try {
    const url = new URL(process.env.APP_URL || "http://localhost:3000")
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin
  } catch { /* An invalid configured URL is not sent to the browser. */ }
  return "http://localhost:3000"
}
