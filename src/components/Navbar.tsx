"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import BrandLogo from "@/components/BrandLogo"


export default function Navbar() {

  const router = useRouter()
  const [email, setEmail] = useState<string | null>(null)

  useEffect(() => {

    const loadUser = async () => {

      const response = await fetch("/api/auth/me")
      const data = await response.json()
      setEmail(data.user?.email || null)

    }

    loadUser()

  }, [])

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" })
    router.push("/login")

}

  return (

    <nav className="bg-gray-900 border-b border-gray-800">

      <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">

        {/* Left side */}
        <div className="flex items-center gap-8">

          <BrandLogo href="/dashboard" compact />

          <div className="flex items-center gap-6 text-sm text-gray-300">

            <Link
              href="/dashboard"
              className="hover:text-blue-400 transition"
            >
              Dashboard
            </Link>

            <Link href="/monitor" className="hover:text-blue-400 transition">Monitor</Link>

            <Link
              href="/analyze"
              className="hover:text-blue-400 transition"
            >
              Analyze
            </Link>


               <Link
              href="/account"
              className="hover:text-blue-400 transition"
            >
              My account
            </Link>

            <Link href="/logs" className="hover:text-blue-400">
              My Logs
            </Link>

            <Link href="/feedback" className="hover:text-blue-400">
              Feedback
            </Link>



          </div>

        </div>

        {/* Right side */}
        <div className="flex items-center gap-4">

          {email && (
            <span className="text-sm text-gray-400">
              {email}
            </span>
          )}

          <button
            onClick={logout}
            className="bg-red-600 hover:bg-red-700 text-white text-sm px-3 py-1.5 rounded"
          >
            Logout
          </button>

        </div>

      </div>

    </nav>

  )

}
