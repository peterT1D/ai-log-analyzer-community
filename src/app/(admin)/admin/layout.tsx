// src/app/(admin)/admin/layout.tsx
import type { Metadata } from "next"
import { getCurrentUser } from "@/lib/auth"
import { redirect } from "next/navigation"
import AdminSidebar from "@/components/AdminSidebar"

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    noarchive: true,
  },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // 1. Server-side session verification backup
  const user = await getCurrentUser()

  // 2. Extra layer of security: Ensure role matches database custom claim
  if (!user || user.role !== "admin") {
    redirect("/dashboard")
  }

  return (
    <div className="min-h-screen flex bg-gray-950 text-white">
      {/* Sidebar with hydration matching active routes */}
      <AdminSidebar />

      {/* Main content pane renders instantly */}
      <main className="flex-1 p-10">
        {children}
      </main>
    </div>
  )
}