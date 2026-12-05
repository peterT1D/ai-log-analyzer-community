// src/components/AdminSidebar.tsx
"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

export default function AdminSidebar() {
  const pathname = usePathname()

  const navItems = [
    { name: "Dashboard", href: "/admin" },
    { name: "Users", href: "/admin/users" },
    { name: "Feedback", href: "/admin/admin-feedback" },
  ]

  return (
    <aside className="w-64 border-r border-gray-800 bg-gray-900 p-6 flex flex-col">
      <h2 className="text-xl font-bold mb-8">Admin Panel</h2>

      <nav className="flex flex-col gap-3">
        {navItems.map((item) => {
          const active = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`px-3 py-2 rounded-md text-sm transition
                ${active ? "bg-gray-800 text-white" : "text-gray-400 hover:bg-gray-800 hover:text-white"}
              `}
            >
              {item.name}
            </Link>
          )
        })}
      </nav>

      <div className="mt-auto pt-6 text-xs text-gray-500">
        © {new Date().getFullYear()} Log Analyzer
      </div>
    </aside>
  )
}