import { readFile } from "node:fs/promises"
import path from "node:path"
import { getCurrentUser } from "@/lib/auth"

export async function GET() {
  if (!await getCurrentUser()) return Response.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const script = await readFile(path.join(process.cwd(), "scripts", "log-collector.py"), "utf8")
    return new Response(script, { headers: {
      "Content-Type": "text/x-python; charset=utf-8",
      "Content-Disposition": 'attachment; filename="log-collector.py"',
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    } })
  } catch {
    return Response.json({ error: "Collector download is unavailable" }, { status: 503 })
  }
}
