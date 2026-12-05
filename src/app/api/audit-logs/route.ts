import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function POST(req: Request) {

  try {

    const body = await req.json()
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { action, metadata } = body

    // If action exists → insert audit log
    if (action) {

      await query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, $2, $3)", [user.id, action, metadata ? JSON.stringify(metadata) : null])

      return NextResponse.json({ success: true })

    }

    // Otherwise return logs
    const { rows: data } = await query("SELECT * FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC", [user.id])

    return NextResponse.json({ logs: data })

  } catch (err: unknown) {
    console.error("Audit log request failed", err)

    return NextResponse.json(
      { error: "Unable to process audit logs" },
      { status: 500 }
    )

  }

}
