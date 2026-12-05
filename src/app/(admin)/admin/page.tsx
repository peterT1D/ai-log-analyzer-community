import { requireAdmin } from "@/lib/auth"
import { query } from "@/lib/db"

export const dynamic = "force-dynamic"

export default async function AdminHome() {
  await requireAdmin()
  const [users, analyses, incidents, pending, feedback, recentUsers] = await Promise.all([
    query<{ count: number }>("SELECT COUNT(*)::int AS count FROM users"),
    query<{ count: number }>("SELECT COUNT(*)::int AS count FROM usage_logs WHERE action = 'analyze' AND created_at >= CURRENT_DATE"),
    query<{ count: number }>("SELECT COUNT(*)::int AS count FROM incidents"),
    query<{ count: number }>("SELECT COUNT(*)::int AS count FROM monitor_groups WHERE status IN ('queued', 'processing')"),
    query<{ count: number }>("SELECT COUNT(*)::int AS count FROM feedback"),
    query<{ id: string; email: string; role: string }>("SELECT id, email, role FROM users ORDER BY created_at DESC LIMIT 8"),
  ])
  const cards = [
    ["Users", users.rows[0].count], ["Analyses today", analyses.rows[0].count],
    ["Incident reports", incidents.rows[0].count], ["Monitoring backlog", pending.rows[0].count],
    ["Feedback", feedback.rows[0].count],
  ]
  return <div className="max-w-7xl mx-auto">
    <h1 className="text-3xl font-bold mb-4">Community Edition administration</h1>
    <p className="text-gray-400 mb-8">This installation uses its own AI provider account. Provider charges may apply.</p>
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
      {cards.map(([label, value]) => <div key={label} className="bg-gray-900 border border-gray-800 rounded-lg p-5">
        <p className="text-sm text-gray-400">{label}</p><p className="text-3xl font-bold mt-3">{value}</p>
      </div>)}
    </div>
    <section className="bg-gray-900 rounded-lg p-5">
      <h2 className="font-semibold mb-4">Recent users</h2>
      <table className="w-full text-left text-sm">
        <thead><tr><th className="py-3">Email</th><th>Role</th></tr></thead>
        <tbody>{recentUsers.rows.map(account => <tr key={account.id} className="border-t border-gray-800">
          <td className="py-3 text-gray-300">{account.email}</td><td className="capitalize text-gray-400">{account.role}</td>
        </tr>)}</tbody>
      </table>
    </section>
  </div>
}
