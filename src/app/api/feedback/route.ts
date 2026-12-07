import { z } from "zod"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { readJson, requestErrorResponse } from "@/lib/request"
import { consumeRateLimit } from "@/lib/rateLimit"

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser()
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })
    await consumeRateLimit([`feedback:${user.id}`], 1, 30)
    const { message } = await readJson(request, z.object({ message: z.string().trim().min(1).max(5000) }))
    await query("INSERT INTO feedback (user_id, message) VALUES ($1, $2)", [user.id, message])
    return Response.json({ success: true })
  } catch (error) { return requestErrorResponse(error) }
}
