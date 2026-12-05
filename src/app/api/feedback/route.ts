import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"


const RATE_LIMIT_WINDOW = 30 * 1000 // 30 seconds
const RATE_LIMIT_MAX = 1

const rateLimitMap = new Map<string, number[]>()

function rateLimit(ip: string): boolean {
  const now = Date.now()
  const timestamps = rateLimitMap.get(ip) || []

  // Remove old timestamps
  const recent = timestamps.filter(ts => now - ts < RATE_LIMIT_WINDOW)

  if (recent.length >= RATE_LIMIT_MAX) {
    return false
  }

  recent.push(now)
  rateLimitMap.set(ip, recent)
  return true
}


export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for") || "unknown"

if (!rateLimit(ip)) {
  return NextResponse.json(
    { error: "Too many requests. Please wait a moment." },
    { status: 429 }
  )
}

  try {
    const { message } = await req.json()

    if (!message || message.trim().length === 0) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 })
    }

    const user = await getCurrentUser()

    // Insert feedback
    await query("INSERT INTO feedback (user_id, message) VALUES ($1, $2)", [user?.id ?? null, message.trim()])

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}
