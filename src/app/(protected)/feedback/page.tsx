// src/app/(protected)/feedback/page.tsx
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { redirect } from "next/navigation"
import FeedbackToastTrigger from "@/components/FeedbackToastTrigger"

interface PageProps {
  searchParams: Promise<{ success?: string }>
}

export default async function FeedbackPage({ searchParams }: PageProps) {
  // 1. Await and extract the success parameter from the URL query string
  const params = await searchParams
  const isSuccess = params.success === "true"

  // 2. Define the Server Action directly inside the Server Component
  async function submitFeedbackAction(formData: FormData) {
    "use server"

    const message = formData.get("message")?.toString()
    if (!message || !message.trim()) return

    const user = await getCurrentUser()
    if (!user) throw new Error("Unauthorized")

    // Insert data securely with the user_id attached
    await query("INSERT INTO feedback (user_id, message) VALUES ($1, $2)", [user.id, message.trim()])

    // Redirect the user to clear the form fields and append the success token
    redirect("/feedback?success=true")
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <h1 className="text-3xl font-bold mb-8">Feedback</h1>

      {/* Bind the server action directly to the HTML form action attribute */}
      <form action={submitFeedbackAction} className="bg-gray-900 border border-gray-800 rounded-lg p-6">
        <label className="block text-sm text-gray-400 mb-2">
          Tell us what you think:
        </label>

        <textarea
          name="message" // 👈 The 'name' attribute is what the formData object reads
          rows={6}
          className="w-full bg-gray-800 border border-gray-700 rounded-lg p-3 text-gray-100 focus:outline-none focus:border-blue-600"
          placeholder="Write your feedback here..."
          required
        />

        <button
          type="submit"
          className="mt-4 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm font-medium transition-colors"
        >
          Submit Feedback
        </button>
      </form>

      {/* 3. Render the client-side toast controller if the URL flag is active */}
      {isSuccess && <FeedbackToastTrigger />}
    </div>
  )
}
