// src/components/FeedbackToastTrigger.tsx
"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

export default function FeedbackToastTrigger() {
  const router = useRouter()

  useEffect(() => {
    // Fire the green successful notification window immediately
    toast.success("Thank you for your feedback!")

    // Instantly wipe the "?success=true" out of the address bar
    router.replace("/feedback")
  }, [router])

  return null
}