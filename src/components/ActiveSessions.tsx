"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

type Session = { id: string; created_at: string; expires_at: string; current: boolean }

export function ActiveSessions() {
  const [sessions, setSessions] = useState<Session[]>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const router = useRouter()
  useEffect(() => {
    fetch("/api/auth/sessions").then(async response => {
      if (!response.ok) throw new Error()
      setSessions((await response.json()).sessions)
    }).catch(() => setError("Unable to load sessions"))
  }, [])
  async function revoke(id?: string) {
    setBusy(true)
    try {
      const response = await fetch("/api/auth/sessions", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id ? { id } : { all: true }) })
      if (!response.ok) throw new Error()
      if (!id || sessions.find(session => session.id === id)?.current) { router.push("/login"); router.refresh() }
      else setSessions(sessions.filter(session => session.id !== id))
    } catch { setError("Unable to revoke session") }
    finally { setBusy(false) }
  }
  return <section className="my-8 rounded-lg border border-gray-800 bg-gray-900 p-6">
    <h2 className="mb-4 text-xl font-semibold">Active sessions</h2>
    {error && <p role="alert" className="text-red-400">{error}</p>}
    <ul className="space-y-4">{sessions.map(session => <li key={session.id} className="flex items-center justify-between gap-4">
      <span className="text-sm text-gray-300">{session.current ? "This session" : "Another session"} · Signed in {new Date(session.created_at).toLocaleString()} · Expires {new Date(session.expires_at).toLocaleString()}</span>
      <button disabled={busy} onClick={() => revoke(session.id)} className="text-sm text-red-400 disabled:opacity-50">Revoke</button>
    </li>)}</ul>
    <button disabled={busy} onClick={() => revoke()} className="mt-6 rounded border border-gray-600 px-4 py-2 text-sm disabled:opacity-50">Sign out all devices</button>
  </section>
}
