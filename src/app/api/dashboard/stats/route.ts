import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

const allowedRanges = new Set([7, 14, 30, 90])

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const requestedDays = Number(new URL(request.url).searchParams.get("days") || 14)
  const days = allowedRanges.has(requestedDays) ? requestedDays : 14
  const [severityResult, statusResult, dailyResult] = await Promise.all([
    query<{ severity: string; count: number }>("SELECT severity, COUNT(*)::int AS count FROM incidents WHERE user_id = $1 AND created_at >= CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day' GROUP BY severity", [user.id, days]),
    query<{ status: string; count: number }>("SELECT status, COUNT(*)::int AS count FROM incidents WHERE user_id = $1 AND created_at >= CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day' GROUP BY status", [user.id, days]),
    query<{ day: string; count: number }>(`SELECT days.day::date::text AS day, COUNT(incidents.id)::int AS count
      FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS days(day)
      LEFT JOIN incidents ON incidents.user_id = $1 AND incidents.created_at >= days.day AND incidents.created_at < days.day + INTERVAL '1 day'
      GROUP BY days.day ORDER BY days.day`, [user.id, days]),
  ])

  return NextResponse.json({
    severityCounts: severityResult.rows,
    statusCounts: statusResult.rows.map((row) => ({ label: row.status, count: row.count })),
    dailyCounts: dailyResult.rows,
  })
}
