// src/app/(admin)/admin/admin-feedback/page.tsx
import { query } from "@/lib/db"
import FeedbackClientTable from "@/components/FeedbackClientTable"
import { requireAdmin } from "@/lib/auth"

export const dynamic = "force-dynamic"

export default async function AdminFeedbackPage() {
  await requireAdmin()
  const { rows: rawFeedback } = await query("SELECT feedback.id, feedback.user_id, feedback.message, feedback.created_at, users.email FROM feedback LEFT JOIN users ON users.id = feedback.user_id ORDER BY feedback.created_at DESC")

  // 3. Map values carefully with clean fallbacks
  const mappedFeedback = rawFeedback.map((item) => {
    let identifier = "Anonymous"

    if (item.user_id) {
      const foundEmail = item.email
      if (foundEmail) {
        identifier = foundEmail
      } else {
        // If the ID exists but isn't found in auth, it's a deleted user account
        identifier = `Deleted User (${item.user_id.slice(0, 8)}...)`
      }
    }

    return {
      id: item.id,
      message: item.message,
      created_at: item.created_at,
      user_id: identifier
    }
  })

  return (
    <div className="max-w-6xl mx-auto px-6">
      <h1 className="text-3xl font-bold mb-8">User Feedback</h1>
      <FeedbackClientTable initialFeedback={mappedFeedback} />
    </div>
  )
}
