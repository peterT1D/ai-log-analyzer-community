// src/app/(protected)/account/page.tsx
import { getCurrentUser } from "@/lib/auth"
import { AccountClientActions } from "@/components/AccountClientActions"
import { ActiveSessions } from "@/components/ActiveSessions"

export const dynamic = "force-dynamic"
export default async function AccountPage() {
  const user = await getCurrentUser()

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <h1 className="text-3xl font-bold mb-10">Account</h1>

      {/* Account info card rendered instantly via Server */}
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-6 mb-8 shadow-md">
        <p className="text-sm text-gray-400 mb-1">Signed in as</p>
        <p className="text-lg font-medium text-white">
          {user?.email ?? "Not signed in"}
        </p>
      </div>


      {/* 2. Pass the authenticated user metadata down to client controller */}
      <AccountClientActions userId={user?.id ?? ""} />
      <ActiveSessions />
    </div>
  )
}
