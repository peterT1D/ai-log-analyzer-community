// src/app/(admin)/admin/users/page.tsx
import { query, withTransaction } from "@/lib/db"
import { requireAdmin } from "@/lib/auth"
import AdminDeleteUserButton from "@/components/AdminDeleteUserButton"
import { AdminCreateUser } from "@/components/AdminCreateUser"
import { uuidSchema } from "@/lib/request"

export const dynamic = "force-dynamic"

export default async function UsersPage() {
  await requireAdmin()
  const { rows: userList } = await query<{ id: string; email: string; role: "user" | "admin"; created_at: string; scheduled_for_deletion: boolean; delete_after: string | null }>("SELECT u.id, u.email, u.role, u.created_at, COALESCE(p.scheduled_for_deletion, FALSE) AS scheduled_for_deletion, p.delete_after FROM users u LEFT JOIN profiles p ON p.id = u.id ORDER BY u.created_at DESC")

  async function manageUser(formData: FormData) {
    "use server"
    const admin = await requireAdmin()
    const userId = String(formData.get("user_id"))
    if (!uuidSchema.safeParse(userId).success || userId === admin.id) throw new Error("Cannot change this account's role")
    const action = String(formData.get("action"))
    if (action === "role") {
      const role = formData.get("role") === "admin" ? "admin" : "user"
      await withTransaction(async client => {
        await client.query("UPDATE users SET role = $1 WHERE id = $2", [role, userId])
        await client.query("DELETE FROM sessions WHERE user_id = $1", [userId])
        await client.query("INSERT INTO audit_logs (user_id, action, metadata) VALUES ($1, 'admin_change_role', $2)", [admin.id, JSON.stringify({ user_id: userId, role })])
      })
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6">
      <h1 className="text-3xl font-bold mb-8">All Users</h1>
      <AdminCreateUser />

      <div className="bg-gray-900 border border-gray-800 rounded-lg p-6 shadow-md">
        {userList.length === 0 ? (
          <p className="text-gray-400">No registered users found.</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="text-gray-400 border-b border-gray-800 text-sm font-medium">
                <th className="py-3">Email Address</th>
                <th className="py-3">Role</th>
                <th className="py-3">Deletion</th>
                <th className="py-3">Actions</th>
              </tr>
            </thead>

            <tbody>
              {userList.map((u) => (
                <tr
                  key={u.id}
                  className="border-b border-gray-800 hover:bg-gray-800/40 transition-colors"
                >
                  <td className="py-3.5 text-sm font-medium text-gray-100">
                    {u.email || "N/A"}
                  </td>
                  <td className="py-3.5 text-sm text-gray-400 capitalize">{u.role}</td>
                  <td className="py-3.5 text-xs">
                    {u.scheduled_for_deletion ? (
                      <span className={u.delete_after && new Date(u.delete_after) <= new Date() ? "text-red-400" : "text-amber-400"}>
                        Requested<br />
                        {u.delete_after ? `Expires ${new Date(u.delete_after).toLocaleDateString()}` : "Date unavailable"}
                      </span>
                    ) : <span className="text-gray-500">Not requested</span>}
                  </td>
                  <td className="py-3.5 text-sm">
                    <div className="flex flex-wrap gap-2 items-center">
                      <form action={manageUser}>
                        <input type="hidden" name="user_id" value={u.id} />
                        <input type="hidden" name="action" value="role" />
                        <input type="hidden" name="role" value={u.role === "admin" ? "user" : "admin"} />
                        <button className="bg-gray-800 hover:bg-gray-700 px-2 py-1 rounded text-xs" type="submit">{u.role === "admin" ? "Make user" : "Make admin"}</button>
                      </form>
                      <AdminDeleteUserButton userId={u.id} email={u.email} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
