import { z } from "zod"
import { getCurrentUser, createPasswordHash } from "@/lib/auth"
import { withTransaction } from "@/lib/db"
import { readJson, emailSchema, RequestError, requestErrorResponse } from "@/lib/request"
import { passwordError } from "@/lib/security.mjs"
import { inviteUser } from "@/lib/registration"
import { withAuthSlot } from "@/lib/rateLimit"

export async function POST(request: Request) {
  try {
    const admin = await getCurrentUser()
    if (!admin || admin.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 })
    const body = await readJson(request, z.object({ email: emailSchema, password: z.string().max(1024).optional(), invite: z.boolean().optional() }))
    if (body.invite) {
      const token = await inviteUser(body.email, admin.id)
      return Response.json({ invitation: token, expiresInHours: 48 }, { headers: { "Cache-Control": "no-store" } })
    }
    const error = passwordError(body.password)
    if (error) throw new RequestError(error)
    const hash = await withAuthSlot(() => createPasswordHash(body.password!))
    await withTransaction(async client => {
      const added = await client.query("INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id", [body.email, hash])
      await client.query("INSERT INTO profiles (id) VALUES ($1)", [added.rows[0].id])
      await client.query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'admin_create_user', $2)", [admin.id, JSON.stringify({ user_id: added.rows[0].id })])
    })
    return Response.json({ success: true })
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") return Response.json({ error: "Account could not be created" }, { status: 400 })
    return requestErrorResponse(error)
  }
}
