// src/components/FeedbackClientTable.tsx
"use client"

import { useState } from "react"
import { toast } from "sonner"

interface FeedbackItem {
  id: string
  user_id: string // This now holds the email address (or "Anonymous" / "Unknown User")
  message: string
  created_at: string
}

export default function FeedbackClientTable({
  initialFeedback,
}: {
  initialFeedback: FeedbackItem[]
}) {
  const [feedback, setFeedback] = useState<FeedbackItem[]>(initialFeedback)

  const deleteFeedback = async (id: string) => {
    toast("Delete this feedback?", {
      action: {
        label: "Confirm",
        onClick: async () => {
          const response = await fetch(`/api/admin/feedback/${id}`, { method: "DELETE" })
          if (!response.ok) {
            return toast.error("Failed to delete feedback")
          }

          setFeedback((prev) => prev.filter((f) => f.id !== id))
          toast.success("Feedback deleted")
        },
      },
    })
  }

  if (feedback.length === 0) {
    return (
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-6">
        <p className="text-gray-400">No feedback submitted yet.</p>
      </div>
    )
  }

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-6 shadow-md">
      <table className="w-full text-left">
        <thead>
          <tr className="text-gray-400 border-b border-gray-800 text-sm font-medium">
            <th className="py-2">User Email</th>
            <th className="py-2">Message</th>
            <th className="py-2">Date</th>
            <th className="py-2"></th>
          </tr>
        </thead>

        <tbody>
          {feedback.map((f) => (
            <tr
              key={f.id}
              className="border-b border-gray-800 hover:bg-gray-800/40 transition-colors"
            >
              {/* Displays the full email address cleanly without slicing it */}
              <td className="py-3 text-sm text-gray-300 font-medium max-w-[200px] truncate">
                {f.user_id}
              </td>

              <td className="py-3 text-sm text-gray-100 max-w-lg break-words">
                {f.message}
              </td>

              <td className="py-3 text-sm text-gray-400">
                {new Date(f.created_at).toLocaleString()}
              </td>

              <td className="py-3 text-right">
                <button
                  onClick={() => deleteFeedback(f.id)}
                  className="text-red-500 hover:text-red-400 text-sm font-medium transition-colors"
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
