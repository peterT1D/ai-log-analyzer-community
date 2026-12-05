"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

type IncidentStatus = "new" | "investigating" | "resolved" | "ignored"

interface IncidentEditPanelProps {
  incidentId: string
  initialTitle: string
  initialServiceName: string
  initialEnvironment: string
  initialRelease: string
  initialStatus: IncidentStatus
  initialResolutionNotes: string
}

export default function IncidentEditPanel({ incidentId, initialTitle, initialServiceName, initialEnvironment, initialRelease, initialStatus, initialResolutionNotes }: IncidentEditPanelProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState(initialTitle)
  const [serviceName, setServiceName] = useState(initialServiceName)
  const [environment, setEnvironment] = useState(initialEnvironment)
  const [release, setRelease] = useState(initialRelease)
  const [status, setStatus] = useState<IncidentStatus>(initialStatus)
  const [resolutionNotes, setResolutionNotes] = useState(initialResolutionNotes)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    const response = await fetch(`/api/incidents/${incidentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, service_name: serviceName, environment, release, status, resolution_notes: resolutionNotes }),
    })
    const result = await response.json()
    setSaving(false)
    if (!response.ok) {
      toast.error(result.error || "Unable to save incident")
      return
    }
    setOpen(false)
    router.refresh()
    toast.success("Incident updated")
  }

  return (
    <div className="mb-8">
      <button type="button" onClick={() => setOpen((value) => !value)} className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 px-3 py-2 rounded-lg text-sm">
        {open ? "Close editor" : "Edit incident"}
      </button>
      {open && (
        <form onSubmit={save} className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-sm text-gray-400">Title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={500} required className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-100" /></label>
            <label className="text-sm text-gray-400">Service name<input value={serviceName} onChange={(event) => setServiceName(event.target.value)} maxLength={500} className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-100" /></label>
            <label className="text-sm text-gray-400">Environment<select value={environment} onChange={(event) => setEnvironment(event.target.value)} className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-100"><option value="production">Production</option><option value="staging">Staging</option><option value="development">Development</option></select></label>
            <label className="text-sm text-gray-400">Status<select value={status} onChange={(event) => setStatus(event.target.value as IncidentStatus)} className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-100"><option value="new">New</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="ignored">Ignored</option></select></label>
            <label className="text-sm text-gray-400">Release<input value={release} onChange={(event) => setRelease(event.target.value)} maxLength={500} placeholder="Example: v3.0.0" className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-100" /></label>
          </div>
          <label className="block text-sm text-gray-400">Resolution notes<textarea value={resolutionNotes} onChange={(event) => setResolutionNotes(event.target.value)} maxLength={500} rows={4} placeholder="What fixed this incident?" className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-100" /></label>
          <button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-semibold">{saving ? "Saving..." : "Save changes"}</button>
        </form>
      )}
    </div>
  )
}