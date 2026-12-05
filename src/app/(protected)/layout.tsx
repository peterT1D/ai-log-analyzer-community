// src/app/(protected)/layout.tsx
import type { Metadata } from "next"
import { getCurrentUser } from "@/lib/auth"
import { redirect } from "next/navigation"
import Navbar from "@/components/Navbar" // Uses the top Navbar, not the Admin Sidebar
import AccountDeletionBanner from "@/components/AccountDeletionBanner"
import { query } from "@/lib/db"

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    noarchive: true,
  },
}

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // 1. Instantly check the secure user session on the server side
  const user = await getCurrentUser()

  // 2. Security fallback
  if (!user) {
    redirect("/login")
  }

  const { rows } = await query<{ scheduled_for_deletion: boolean; delete_after: string | null }>(
    "SELECT scheduled_for_deletion, delete_after FROM profiles WHERE id = $1",
    [user.id]
  )
  const deletion = rows[0]

  // 3. Render the top Navbar and children instantly with no client "Checking session..." flash
  return (
    <>
      <Navbar />
      {deletion?.scheduled_for_deletion && <AccountDeletionBanner deleteAfter={deletion.delete_after} />}
      <main className="min-h-screen bg-gray-950 text-white">
        {children}
      </main>
    </>
  )
}