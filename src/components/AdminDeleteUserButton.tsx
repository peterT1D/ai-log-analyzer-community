"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

export default function AdminDeleteUserButton({ userId, email }: { userId: string; email: string }) {
  const [deleting, setDeleting] = useState(false)
  const router = useRouter()

  const deleteUser = () => {
    toast(`Permanently delete ${email} and all data?`, {
      action: {
        label: "Delete",
        onClick: async () => {
          setDeleting(true)
          try {
            const response = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" })
            const result = await response.json()
            if (!response.ok) throw new Error(result.error || "Delete failed")
            toast.success("User permanently deleted")
            router.refresh()
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Failed to delete user")
            setDeleting(false)
          }
        },
      },
    })
  }

  return (
    <button type="button" onClick={deleteUser} disabled={deleting} className="bg-red-950 hover:bg-red-900 disabled:opacity-50 border border-red-800 px-2 py-1 rounded text-xs">
      {deleting ? "Deleting..." : "Delete user"}
    </button>
  )
}