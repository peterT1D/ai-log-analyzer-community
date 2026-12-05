import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

export async function POST() {

  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const deleteAfter = new Date()
    deleteAfter.setDate(deleteAfter.getDate() + 30)

    await query("UPDATE profiles SET scheduled_for_deletion = TRUE, delete_after = $1 WHERE id = $2", [deleteAfter, user.id])

    await query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'delete_account_requested')", [user.id])

    return NextResponse.json({ success: true, delete_after: deleteAfter })

  } catch (err: unknown) {
    console.error("Account deletion request failed", err)

    return NextResponse.json(
      { error: "Unable to schedule account deletion" },
      { status: 500 }
    )

  }

}
