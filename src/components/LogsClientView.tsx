// src/components/LogsClientView.tsx
"use client"

import { useState } from "react"
import { toast } from "sonner"

interface LogsClientViewProps {
  initialLogs: AuditLog[]
}

export interface AuditLog {
  id: string
  action: string
  created_at: string
}

export default function LogsClientView({ initialLogs }: LogsClientViewProps) {
  const [logs] = useState<AuditLog[]>(initialLogs)

  const downloadLogs = () => {
    if (logs.length === 0) {
      toast.error("No activity history logs found to download.")
      return
    }

    try {
      const blob = new Blob(
        [JSON.stringify(logs, null, 2)],
        { type: "application/json" }
      )
      const url = URL.createObjectURL(blob)

      const a = document.createElement("a")
      a.href = url
      a.download = "my-activity-logs.json"
      a.click()

      URL.revokeObjectURL(url)
      toast.success("Activity logs downloaded successfully")
    } catch {
      toast.error("Failed to compile log download files")
    }
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <div className="max-w-4xl mx-auto px-6 py-10">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold tracking-tight text-gray-100">
            My Activity
          </h1>
          <button
            onClick={downloadLogs}
            disabled={logs.length === 0}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-2 rounded-lg text-sm font-semibold transition-colors shadow-sm"
          >
            Download Logs
          </button>
        </div>

        {/* Audit Activity List */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-md">
          {logs.length === 0 ? (
            <p className="text-gray-400 text-sm italic">
              No activity recorded yet in your audit dashboard stream.
            </p>
          ) : (
            <div className="space-y-3">
              {logs.map((log) => {
                const icons: Record<string, string> = {
                  login: "🔐",
                  logout: "🚪",
                  create_incident: "📝",
                  delete_incident: "🗑️",
                  export_data: "📦",
                  delete_account: "❌",
                }
                const icon = icons[log.action as string] || "📄"

                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between bg-gray-800/60 border border-gray-800 rounded-xl px-4 py-3.5 text-sm transition-all hover:bg-gray-800/90"
                  >
                    <div className="flex items-center gap-3 text-gray-200">
                      <span className="text-base select-none">{icon}</span>
                      <span className="font-medium tracking-wide capitalize">
                        {log.action ? log.action.replace(/_/g, " ") : "Unknown Activity"}
                      </span>
                    </div>

                    <span className="text-gray-500 text-xs font-mono">
                      {log.created_at ? new Date(log.created_at).toLocaleString() : ""}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
