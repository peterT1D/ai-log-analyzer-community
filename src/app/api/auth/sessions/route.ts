import { cookies } from "next/headers"
import { z } from "zod"
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth"
import { query, withTransaction } from "@/lib/db"
import { hashToken } from "@/lib/security.mjs"
import { readJson, requestErrorResponse, uuidSchema } from "@/lib/request"

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })
  const token = (await cookies()).get(SESSION_COOKIE)?.value || ""
  const result = await query("SELECT id, created_at, expires_at, token_hash = $2 AS current FROM sessions WHERE user_id = $1 AND expires_at > NOW() ORDER BY created_at DESC LIMIT 100", [user.id, hashToken(token)])
  return Response.json({ sessions: result.rows }, { headers: { "Cache-Control": "no-store" } })
}

export async function DELETE(request: Request) {
  try {
    const user = await getCurrentUser()
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })
    const body = await readJson(request, z.union([z.object({ id: uuidSchema }), z.object({ all: z.literal(true) })]))
    await withTransaction(async client => {
      if ("all" in body) await client.query("DELETE FROM sessions WHERE user_id = $1", [user.id])
      else await client.query("DELETE FROM sessions WHERE id = $1 AND user_id = $2", [body.id, user.id])
      await client.query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'revoke_sessions')", [user.id])
    })
    return Response.json({ success: true })
  } catch (error) { return requestErrorResponse(error) }
}
