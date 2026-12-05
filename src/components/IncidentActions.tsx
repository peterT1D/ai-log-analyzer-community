"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Copy, Download, Printer, Share2 } from "lucide-react"

const statuses = ["new", "investigating", "resolved", "ignored"] as const

type Status = typeof statuses[number]

export default function IncidentActions({ incidentId, status, report }: { incidentId: string; status: Status; report: string }) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareDays, setShareDays] = useState(7)
  const [sharing, setSharing] = useState(false)

  const updateStatus = async (nextStatus: Status) => {
    setSaving(true)
    const response = await fetch(`/api/incidents/${incidentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    })
    setSaving(false)
    if (!response.ok) {
      toast.error("Unable to update incident status")
      return
    }
    router.refresh()
    toast.success("Incident status updated")
  }

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report)
      toast.success("Incident report copied")
    } catch {
      toast.error("Unable to copy incident report")
    }
  }

  const downloadReport = () => {
    const blob = new Blob([report], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "incident-report.md"
    link.click()
    URL.revokeObjectURL(url)
    toast.success("Markdown report downloaded")
  }

  const downloadHtmlReport = () => {
    const escapedReport = report.replace(/[&<>]/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;"
    })[character] || character)
    const html = `<html><head><meta charset="utf-8"><title>Incident report</title><style>body{font-family:Arial,sans-serif;color:#111;max-width:900px;margin:40px auto;padding:0 24px}pre{white-space:pre-wrap;font:14px/1.6 Arial,sans-serif}h1{font-size:22px;border-bottom:2px solid #111;padding-bottom:12px}</style></head><body><h1>Incident report</h1><pre>${escapedReport}</pre></body></html>`
    const blob = new Blob([html], { type: "text/html;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "incident-report.html"
    link.click()
    URL.revokeObjectURL(url)
    toast.success("HTML report downloaded")
  }

  const printReport = () => {
    window.print()
  }

  const shareReport = () => setShareOpen(true)

  const createShareLink = async () => {
    setSharing(true)
    try {
      const response = await fetch(`/api/incidents/${incidentId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: shareDays }),
      })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "Unable to create share link")
      await navigator.clipboard.writeText(result.url)
      setShareOpen(false)
      toast.success(`Share link copied. Expires ${new Date(result.expiresAt).toLocaleDateString()}`)
    } catch {
      toast.error("Unable to create share link")
    } finally {
      setSharing(false)
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <select aria-label="Incident status" value={status} disabled={saving} onChange={(event) => updateStatus(event.target.value as Status)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200">
          {statuses.map((option) => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}
        </select>
        <button type="button" onClick={copyReport} title="Copy incident report" className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 px-3 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Copy size={15} /> Copy</button>
        <button type="button" onClick={downloadReport} title="Download Markdown report" className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 px-3 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Download size={15} /> Markdown</button>
        <button type="button" onClick={downloadHtmlReport} title="Download standalone HTML report" className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 px-3 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Download size={15} /> HTML</button>
        <button type="button" onClick={printReport} title="Print or save as PDF" className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Printer size={15} /> PDF</button>
        <button type="button" onClick={shareReport} title="Create expiring read-only share link" className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 px-3 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Share2 size={15} /> Share</button>
      </div>
      {shareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
          <div className="w-full max-w-md rounded-xl border border-gray-700 bg-gray-900 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 mb-2">
              <div>
                <h2 id="share-dialog-title" className="text-lg font-semibold text-gray-100">Share incident report</h2>
                <p className="text-sm text-gray-400 mt-1">Create a read-only link that expires automatically.</p>
              </div>
              <button type="button" onClick={() => setShareOpen(false)} aria-label="Close share dialog" className="text-gray-500 hover:text-gray-200 text-xl leading-none">×</button>
            </div>
            <div className="grid grid-cols-3 gap-2 my-6">
              {[1, 7, 30].map((days) => <button key={days} type="button" onClick={() => setShareDays(days)} className={`rounded-lg border px-3 py-3 text-sm transition-colors ${shareDays === days ? "border-blue-400 bg-blue-500/15 text-blue-200" : "border-gray-700 text-gray-400 hover:bg-gray-800"}`}><span className="block text-lg font-semibold">{days}</span><span className="text-xs">{days === 1 ? "day" : "days"}</span></button>)}
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setShareOpen(false)} className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-300 hover:bg-gray-800">Cancel</button>
              <button type="button" onClick={createShareLink} disabled={sharing} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{sharing ? "Creating..." : "Create link"}</button>
            </div>
          </div>
        </div>
      )}
      <div className="incident-print-report hidden print:block">
        <h1>Incident report</h1>
        <pre>{report}</pre>
      </div>
    </>
  )
}
