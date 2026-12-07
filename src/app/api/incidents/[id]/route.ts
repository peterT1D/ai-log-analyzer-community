import { z } from "zod"
import { readJson, requestErrorResponse } from "@/lib/request"
import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"

const allowedStatuses = new Set(["new", "investigating", "resolved", "ignored"])

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  let body
  try { body = await readJson(request, z.object({ status: z.enum(["new", "investigating", "resolved", "ignored"]).optional(), title: z.string().trim().min(1).max(500).optional(), service_name: z.string().max(500).nullable().optional(), environment: z.string().max(500).nullable().optional(), release: z.string().max(500).nullable().optional(), resolution_notes: z.string().max(500).nullable().optional() })) } catch (error) { return requestErrorResponse(error) }
  const updates: { field: string; value: string | null }[] = []
  const current = await query<{ status: string; status_history: unknown }>("SELECT status, status_history FROM incidents WHERE id = $1 AND user_id = $2", [id, user.id])
  if (!current.rows[0]) return NextResponse.json({ error: "Incident not found" }, { status: 404 })
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !allowedStatuses.has(body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 })
    updates.push({ field: "status", value: body.status })
    if (body.status !== current.rows[0].status) {
      const history = Array.isArray(current.rows[0].status_history) ? current.rows[0].status_history : []
      updates.push({ field: "status_history", value: JSON.stringify([...history, { status: body.status, changed_at: new Date().toISOString() }]) })
    }
  }
  for (const field of ["title", "service_name", "environment", "release", "resolution_notes"] as const) {
    const value = body[field]
    if (value !== undefined) {
      updates.push({ field, value: value === null ? null : value.trim() || null })
    }
  }
  if (!updates.length) return NextResponse.json({ error: "No changes provided" }, { status: 400 })

  const setClause = updates.map((update, index) => `${update.field} = ${update.field === "status_history" ? `$${index + 1}::jsonb` : `$${index + 1}`}`).join(", ")
  const values = updates.map((update) => update.value)
  const result = await query(`UPDATE incidents SET ${setClause} WHERE id = $${values.length + 1} AND user_id = $${values.length + 2}`, [...values, id, user.id])
  if (!result.rowCount) return NextResponse.json({ error: "Incident not found" }, { status: 404 })
  await query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'update_incident', $2)", [user.id, JSON.stringify({ incident_id: id, changes: Object.fromEntries(updates.map((update) => [update.field, update.value])) })])
  return NextResponse.json({ success: true })
}
