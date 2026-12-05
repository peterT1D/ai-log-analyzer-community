import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function POST() {

  try {

    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { rows: incidents } = await query("SELECT id, title, status, service_name, environment, release, resolution_notes, log_type, confidence, summary, severity, root_cause, remediation, timeline, evidence, uncertainties, status_history, created_at FROM incidents WHERE user_id = $1 ORDER BY created_at DESC", [user.id])

    // log export action
    await query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'export_data')", [user.id])

    return NextResponse.json({
      incidents
    })

  } catch (err: unknown) {
    console.error("Data export failed", err)

    return NextResponse.json(
      { error: "Unable to export data" },
      { status: 500 }
    )

  }

}
