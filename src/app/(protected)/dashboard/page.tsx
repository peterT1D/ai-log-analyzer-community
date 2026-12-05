// src/app/(protected)/dashboard/page.tsx
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import DashboardClientView, { type Incident } from "@/components/DashboardClientView"

export const dynamic = "force-dynamic"

type ChartCount = { label: string; count: number }
type DailyIncidentCount = { day: string; count: number }

export default async function DashboardPage() {
  const user = await getCurrentUser()
  if (!user) return <p className="text-red-500 p-8">Session missing.</p>

  const [incidentsResult, countsResult, statusResult, trendResult, jobHistoryResult, clockResult] = await Promise.all([
    query<Incident>("SELECT id, title, summary, severity, status, created_at FROM incidents WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10", [user.id]),
    query<{ severity: string; count: number }>("SELECT severity, COUNT(*)::int AS count FROM incidents WHERE user_id = $1 GROUP BY severity", [user.id]),
    query<ChartCount>("SELECT status AS label, COUNT(*)::int AS count FROM incidents WHERE user_id = $1 GROUP BY status", [user.id]),
    query<DailyIncidentCount>(`SELECT days.day::date::text AS day, COUNT(incidents.id)::int AS count
      FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day') AS days(day)
      LEFT JOIN incidents ON incidents.user_id = $1 AND incidents.created_at >= days.day AND incidents.created_at < days.day + INTERVAL '1 day'
      GROUP BY days.day ORDER BY days.day`, [user.id]),
    query<{ id: string; title: string | null; status: string; progress: number; severity: string | null; created_at: string; completed_at: string | null; incident_id: string | null }>("SELECT id, title, status, progress, severity, created_at, completed_at, incident_id FROM analysis_jobs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 8", [user.id]),
    query<{ current_time: number }>("SELECT EXTRACT(EPOCH FROM NOW()) * 1000 AS current_time"),
  ])

  const globalCounts = {
    total: countsResult.rows.reduce((sum, row) => sum + row.count, 0),
    critical: countsResult.rows.find((row) => row.severity === "critical")?.count || 0,
    high: countsResult.rows.find((row) => row.severity === "high")?.count || 0,
    medium: countsResult.rows.find((row) => row.severity === "medium")?.count || 0,
    low: countsResult.rows.find((row) => row.severity === "low")?.count || 0,
  }

  const statusCounts = ["new", "investigating", "resolved", "ignored"].map((status) => ({
    label: status,
    count: statusResult.rows.find((row) => row.label === status)?.count || 0,
  }))

  return (
    <DashboardClientView
      userId={user.id}
      currentTime={Number(clockResult.rows[0].current_time)}
      initialIncidents={incidentsResult.rows}
      initialJobs={jobHistoryResult.rows}
      globalCounts={globalCounts}
      statusCounts={statusCounts}
      dailyCounts={trendResult.rows}
    />
  )
}
