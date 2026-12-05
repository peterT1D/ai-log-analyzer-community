import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { withTransaction } from "@/lib/db"

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getCurrentUser()
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (admin.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { id } = await params
  if (id === admin.id) return NextResponse.json({ error: "You cannot delete your own admin account" }, { status: 400 })

  const deleted = await withTransaction(async (client) => {
    const result = await client.query<{ email: string }>("DELETE FROM users WHERE id = $1 RETURNING email", [id])
    if (!result.rowCount) return false
    await client.query(
      "INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'admin_delete_user', $2)",
      [admin.id, JSON.stringify({ deleted_user_id: id, email: result.rows[0].email })]
    )
    return true
  })

  if (!deleted) return NextResponse.json({ error: "User not found" }, { status: 404 })
  return NextResponse.json({ success: true })
}