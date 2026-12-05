// src/app/(protected)/logs/page.tsx
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import LogsClientView, { type AuditLog } from "@/components/LogsClientView"

export const dynamic = "force-dynamic"

export default async function LogsPage() {
  const user = await getCurrentUser()

  if (!user) {
    return <div className="p-10 text-gray-400">Unauthorized. Please log in.</div>
  }

  // Fetching directly from audit_logs on the server
  const { rows: logs } = await query<AuditLog>("SELECT * FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC", [user.id])

  return <LogsClientView initialLogs={logs} />
}