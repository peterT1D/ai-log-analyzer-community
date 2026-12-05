"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

export default function AccountDeletionBanner({ deleteAfter }: { deleteAfter: string | null }) {
  const router = useRouter()
  const [cancelling, setCancelling] = useState(false)

  const cancelDeletion = async () => {
    setCancelling(true)
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduled_for_deletion: false, delete_after: null }),
      })
      if (!response.ok) throw new Error("Failed to cancel deletion")
      toast.success("Account deletion cancelled")
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to cancel deletion")
      setCancelling(false)
    }
  }

  return (
    <div className="bg-red-900 border border-red-700 text-red-200 px-4 py-3 flex justify-between items-center gap-4 text-sm shadow-md">
      <div>
        <span aria-hidden="true">⚠ </span>
        Your account is scheduled for deletion on <strong>{deleteAfter ? new Date(deleteAfter).toLocaleDateString() : "an upcoming date"}</strong>
      </div>
      <button onClick={cancelDeletion} disabled={cancelling} className="shrink-0 bg-red-600 hover:bg-red-700 disabled:opacity-50 px-3 py-1 rounded text-xs font-semibold transition-colors">
        {cancelling ? "Cancelling..." : "Cancel deletion"}
      </button>
    </div>
  )
}