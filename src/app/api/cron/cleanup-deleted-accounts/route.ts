import { secretValue } from "@/lib/security.mjs"
import { NextResponse } from "next/server"
import { withTransaction } from "@/lib/db"

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization")
  const cronSecret = secretValue("CRON_SECRET")
  if (!cronSecret || authorization !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const deleted = await withTransaction(async (client) => {
    const accounts = await client.query<{ id: string }>(
      `SELECT u.id FROM users u
       JOIN profiles p ON p.id = u.id
       WHERE p.scheduled_for_deletion = TRUE AND p.delete_after <= NOW()
       FOR UPDATE`
    )
    for (const account of accounts.rows) {
      await client.query("DELETE FROM users WHERE id = $1", [account.id])
    }
    return accounts.rows.length
  })

  return NextResponse.json({ deleted })
}