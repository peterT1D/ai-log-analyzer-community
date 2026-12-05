// src/components/IncidentDeleteButton.tsx
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

export function IncidentDeleteButton({ incidentId }: { incidentId: string }) {
  const [deleting, setDeleting] = useState(false)
  const router = useRouter()

  const initiateDelete = () => {
    // Non-blocking toast confirmation
    toast("Are you sure you want to delete this incident?", {
      action: {
        label: "Delete",
        onClick: () => executeDelete(),
      },
    })
  }

  const executeDelete = async () => {
    setDeleting(true)

    try {
      const response = await fetch("/api/incidents", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: incidentId }),
      })
      if (!response.ok) throw new Error("Delete failed")

      // 1. UI Toast (Sonner)
      toast.success("Incident deleted successfully.")

      // 2. Classic Browser Notification
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Incident Manager", { body: "The incident has been removed." });
      } else if ("Notification" in window && Notification.permission !== "denied") {
        Notification.requestPermission().then(permission => {
          if (permission === "granted") {
            new Notification("Incident Manager", { body: "The incident has been removed." });
          }
        });
      }

      router.push("/dashboard")
      router.refresh()
    } catch (err) {
      console.error(err)
      toast.error("Failed to delete incident.")
      setDeleting(false)
    }
  }

  return (
    <button
      onClick={initiateDelete}
      disabled={deleting}
      className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg font-medium shadow-sm transition-colors"
    >
      {deleting ? "Deleting..." : "Delete Incident"}
    </button>
  )
}