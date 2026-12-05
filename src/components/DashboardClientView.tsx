// src/components/DashboardClientView.tsx
"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"

export interface Incident {
  id: string
  title: string
  summary: string
  severity: string
  status?: string
  created_at: string
}

export interface AnalysisJob {
  id: string
  title: string | null
  status: string
  progress: number
  severity: string | null
  created_at: string
  completed_at: string | null
  incident_id: string | null
}

interface DashboardProps {
  userId: string
  currentTime: number
  initialIncidents: Incident[]
  initialJobs: AnalysisJob[]
  globalCounts: {
    total: number
    critical: number
    high: number
    medium: number
    low: number
  }
  statusCounts: { label: string; count: number }[]
  dailyCounts: { day: string; count: number }[]
}

export default function DashboardClientView({
  userId,
  currentTime,
  initialIncidents,
  initialJobs,
  globalCounts,
  statusCounts,
  dailyCounts,
}: DashboardProps) {
  const pageSize = 10

  const [incidents, setIncidents] = useState<Incident[]>(initialIncidents)
  const jobs = initialJobs
  const [search, setSearch] = useState("")
  const [severityFilter, setSeverityFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState("all")
  const [dateFilter, setDateFilter] = useState("all")
  const [sortBy, setSortBy] = useState("newest")
  const [chartRange, setChartRange] = useState(14)
  const [chartCounts, setChartCounts] = useState(globalCounts)
  const [chartStatusCounts, setChartStatusCounts] = useState(statusCounts)
  const [chartDailyCounts, setChartDailyCounts] = useState(dailyCounts)
  const [chartLoading, setChartLoading] = useState(false)

  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(initialIncidents.length === pageSize)

  const pageRef = useRef(1) // Starts at 1 since server preloaded page 0
  const loadingRef = useRef(false)
  const hasMoreRef = useRef(initialIncidents.length === pageSize)
  const loaderRef = useRef<HTMLDivElement | null>(null)

  // Audit log session tracking runs securely on the client once
  useEffect(() => {
    if (!sessionStorage.getItem("loginLogged")) {
      fetch("/api/audit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login" })
      })
      sessionStorage.setItem("loginLogged", "true")
    }
  }, [userId])

  const loadMore = async (reset = false) => {
    if (loadingRef.current || (!hasMoreRef.current && !reset)) return

    loadingRef.current = true
    setLoading(true)

    const currentPage = reset ? 0 : pageRef.current
    const response = await fetch(`/api/incidents?page=${currentPage}`)
    const result = await response.json()
    const data = result.incidents
    const error = response.ok ? null : new Error(result.error || "Unable to load incidents")

    if (error) {
      console.error(error)
      loadingRef.current = false
      setLoading(false)
      return
    }

    const updatedData = data || []
    if (updatedData.length < pageSize) {
      setHasMore(false)
      hasMoreRef.current = false
    } else {
      setHasMore(true)
      hasMoreRef.current = true
    }

    setIncidents(prev => (reset ? updatedData : [...prev, ...updatedData]))
    pageRef.current = currentPage + 1

    loadingRef.current = false
    setLoading(false)
  }

  // Infinite Scroll Observer Setup
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMoreRef.current && !loadingRef.current) {
          loadMore()
        }
      },
      { threshold: 0.5 }
    )

    if (loaderRef.current) observer.observe(loaderRef.current)
    return () => observer.disconnect()
  }, [])

  // Trigger content resets dynamically on filter manipulations
  useEffect(() => {
    loadMore(true)
  }, [search, severityFilter, statusFilter, dateFilter, sortBy])

  useEffect(() => {
    if (chartRange === 14) return

    let cancelled = false
    fetch(`/api/dashboard/stats?days=${chartRange}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load chart data")
        return response.json()
      })
      .then((result) => {
        if (cancelled) return
        setChartCounts({
          total: result.severityCounts.reduce((sum: number, item: { count: number }) => sum + item.count, 0),
          critical: result.severityCounts.find((item: { severity: string }) => item.severity === "critical")?.count || 0,
          high: result.severityCounts.find((item: { severity: string }) => item.severity === "high")?.count || 0,
          medium: result.severityCounts.find((item: { severity: string }) => item.severity === "medium")?.count || 0,
          low: result.severityCounts.find((item: { severity: string }) => item.severity === "low")?.count || 0,
        })
        setChartStatusCounts(result.statusCounts)
        setChartDailyCounts(result.dailyCounts)
      })
      .catch((error) => console.error(error))
      .finally(() => { if (!cancelled) setChartLoading(false) })

    return () => { cancelled = true }
  }, [chartRange, globalCounts, statusCounts, dailyCounts])

  const deleteIncident = (id: string) => {
    toast("Delete this incident?", {
      action: {
        label: "Delete",
        onClick: async () => {
          const response = await fetch("/api/incidents", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id })
          })
          if (!response.ok) return toast.error("Failed to delete incident")

          setIncidents(prev => prev.filter(i => i.id !== id))
          toast.success("Incident deleted")
        }
      }
    })
  }

  // Frontend local caching counts
  const visibleCounts = chartRange === 14 ? globalCounts : chartCounts
  const visibleStatusCounts = chartRange === 14 ? statusCounts : chartStatusCounts
  const visibleDailyCounts = chartRange === 14 ? dailyCounts : chartDailyCounts
  const total = visibleCounts.total
  const critical = visibleCounts.critical
  const high = visibleCounts.high
  const medium = visibleCounts.medium
  const low = visibleCounts.low

  const filteredIncidents = incidents
    .filter(incident => {
      const matchesSearch =
        incident.title?.toLowerCase().includes(search.toLowerCase()) ||
        incident.summary?.toLowerCase().includes(search.toLowerCase())
      const matchesSeverity = severityFilter === "all" || incident.severity === severityFilter
      const matchesStatus = statusFilter === "all" || incident.status === statusFilter

      const incidentCreated = new Date(incident.created_at).getTime()
      const sevenDaysAgo = currentTime - 7 * 24 * 60 * 60 * 1000
      const matchesDate =
        dateFilter === "all"
          ? true
          : dateFilter === "7d"
            ? incidentCreated >= sevenDaysAgo
            : incident.created_at.slice(0, 10) === dateFilter

      return matchesSearch && matchesSeverity && matchesStatus && matchesDate
    })
    .sort((a, b) => {
      if (sortBy === "newest") return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      if (sortBy === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      if (sortBy === "severity") {
        const order: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 }
        return (order[b.severity] || 0) - (order[a.severity] || 0)
      }
      return 0
    })

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <div className="max-w-5xl mx-auto px-6 py-10">

        <p className="mb-6 text-sm text-gray-400">Community Edition · Analyses use your configured AI provider. Provider charges may apply.</p>

        <div className="mb-10">
          <h1 className="text-3xl font-bold mb-2 tracking-tight">Dashboard</h1>
          <p className="text-gray-400 text-sm">Review and investigate detected log incidents</p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
          <StatCard label="Total" value={total} color="text-white" icon="📊" />
          <StatCard label="Critical" value={critical} color="text-red-500" icon="🔥" />
          <StatCard label="High" value={high} color="text-orange-400" icon="⚠️" />
          <StatCard label="Medium" value={medium} color="text-yellow-400" icon="⚡" />
          <StatCard label="Low" value={low} color="text-green-400" icon="✅" />
        </div>

        <div className="mb-8 rounded-xl border border-gray-800 bg-gray-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-gray-200">Recent analysis jobs</h2>
              <p className="text-xs text-gray-500 mt-1">Latest status updates from your log analysis runs</p>
            </div>
          </div>
          <div className="space-y-3">
            {jobs.length === 0 ? (
              <p className="text-sm text-gray-500">No analysis jobs yet.</p>
            ) : (
              jobs.map((job) => (
                <div key={job.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-800 bg-gray-950/70 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{job.title || "Log analysis"}</p>
                    <p className="text-xs text-gray-500">{new Date(job.created_at).toLocaleString()} · {job.status}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-300">{job.progress}%</span>
                    {job.incident_id ? (
                      <Link href={`/incidents/${job.incident_id}`} className="text-xs text-blue-400 hover:text-blue-300">Open</Link>
                    ) : job.status === "completed" ? (
                      <span className="text-xs text-gray-500">Incident deleted</span>
                    ) : (
                      <span className="text-xs text-gray-500">Queued</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1fr] mb-10">
          <DistributionChart
            title="Incidents by severity"
            selected={severityFilter}
            onSelect={(label) => setSeverityFilter(severityFilter === label.toLowerCase() ? "all" : label.toLowerCase())}
            items={[
              { label: "Critical", count: critical, color: "bg-red-500" },
              { label: "High", count: high, color: "bg-orange-400" },
              { label: "Medium", count: medium, color: "bg-yellow-400" },
              { label: "Low", count: low, color: "bg-green-400" },
            ]}
          />
          <DistributionChart
            title="Incidents by status"
            selected={statusFilter}
            onSelect={(label) => setStatusFilter(statusFilter === label ? "all" : label)}
            items={visibleStatusCounts.map((item) => ({
              label: item.label,
              count: item.count,
              color: item.label === "resolved" ? "bg-emerald-400" : item.label === "investigating" ? "bg-blue-400" : item.label === "ignored" ? "bg-gray-500" : "bg-violet-400",
            }))}
          />
          <div className="lg:col-span-2 bg-gray-900 border border-gray-800 rounded-lg p-5">
            <div className="flex items-baseline justify-between mb-5">
              <div>
                <h2 className="text-sm font-semibold text-gray-200">Incident activity</h2>
                <p className="text-xs text-gray-500 mt-1">Last 14 days</p>
              </div>
              <div className="flex items-center gap-3">
                {chartLoading && <span className="text-xs text-blue-400">Updating...</span>}
                <span className="text-xs text-gray-500">{visibleDailyCounts.reduce((sum, item) => sum + item.count, 0)} total</span>
              </div>
            </div>
            <div className="flex gap-1 mb-4" role="group" aria-label="Chart date range">
              {[7, 14, 30, 90].map((range) => (
                <button key={range} type="button" onClick={() => { setChartLoading(range !== 14); setChartRange(range); setDateFilter("all") }} className={`rounded px-2.5 py-1 text-xs transition-colors ${chartRange === range ? "bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/50" : "text-gray-500 hover:bg-gray-800 hover:text-gray-300"}`}>{range}d</button>
              ))}
            </div>
            <TrendChart items={visibleDailyCounts} selected={dateFilter} onSelect={(day) => setDateFilter(dateFilter === day ? "all" : day)} />
          </div>
        </div>

        {(severityFilter !== "all" || statusFilter !== "all" || dateFilter !== "all") && (
          <div className="flex flex-wrap items-center gap-2 mb-4 text-xs">
            <span className="text-gray-500">Filtered by</span>
            {severityFilter !== "all" && <FilterPill label={`Severity: ${severityFilter}`} onClear={() => setSeverityFilter("all")} />}
            {statusFilter !== "all" && <FilterPill label={`Status: ${statusFilter}`} onClear={() => setStatusFilter("all")} />}
            {dateFilter !== "all" && <FilterPill label={dateFilter === "7d" ? "Date: last 7 days" : `Date: ${dateFilter}`} onClear={() => setDateFilter("all")} />}
            <button onClick={() => { setSeverityFilter("all"); setStatusFilter("all"); setDateFilter("all") }} className="text-blue-400 hover:text-blue-300 ml-1">Clear all</button>
          </div>
        )}

        <div className="flex flex-col md:flex-row gap-4 mb-10">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search incidents..."
            className="flex-1 bg-gray-900 border border-gray-800 rounded px-4 py-2 text-sm focus:outline-none focus:border-blue-600"
          />
          <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="bg-gray-900 border border-gray-800 rounded px-3 py-2 text-sm text-gray-300 focus:outline-none">
            <option value="all">All Severities</option>
            <option value="critical">🔥 Critical</option>
            <option value="high">⚠ High</option>
            <option value="medium">⚡ Medium</option>
            <option value="low">✅ Low</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-gray-900 border border-gray-800 rounded px-3 py-2 text-sm text-gray-300 focus:outline-none">
            <option value="all">All Statuses</option>
            <option value="new">New</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
            <option value="ignored">Ignored</option>
          </select>
          <select value={dateFilter === "7d" ? "7d" : dateFilter === "all" ? "all" : "custom"} onChange={(e) => {
            const value = e.target.value
            setDateFilter(value === "7d" ? "7d" : value === "custom" ? "all" : "all")
          }} className="bg-gray-900 border border-gray-800 rounded px-3 py-2 text-sm text-gray-300 focus:outline-none">
            <option value="all">All Dates</option>
            <option value="7d">Last 7 days</option>
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="bg-gray-900 border border-gray-800 rounded px-3 py-2 text-sm text-gray-300 focus:outline-none">
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="severity">Severity</option>
          </select>
        </div>

        <div className="space-y-6">
          {filteredIncidents.map((incident) => {
            const createdAt = incident.created_at ? new Date(incident.created_at).toLocaleString() : "Unknown"
            const severityColor = incident.severity === "critical" ? "bg-red-600/80" : incident.severity === "high" ? "bg-orange-500/80" : incident.severity === "medium" ? "bg-yellow-500/80" : "bg-green-500/80"
            const severityIcon = incident.severity === "critical" ? "🔥" : incident.severity === "high" ? "⚠️" : incident.severity === "medium" ? "⚡" : "✅"

            return (
              <div key={incident.id} className="bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-sm border-t-2 transition-transform hover:-translate-y-0.5">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <Link href={`/incidents/${incident.id}`} className="text-lg font-semibold text-gray-100 hover:text-blue-400 hover:underline transition-colors">
                      {incident.title}
                    </Link>
                    <p className="text-xs text-gray-500 mt-1">Created: {createdAt}</p>
                    <p className="text-xs text-gray-500 mt-1 capitalize">Status: {incident.status || "new"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full text-white font-medium ${severityColor}`}>
                      {severityIcon} {incident.severity}
                    </span>
                    <button onClick={() => deleteIncident(incident.id)} className="bg-gray-800 hover:bg-red-900/60 text-gray-400 hover:text-red-200 border border-gray-700 text-xs px-3 py-1 rounded transition-all">
                      Delete
                    </button>
                  </div>
                </div>
                <p className="text-sm text-gray-300 leading-relaxed"><span className="text-gray-400 font-medium">Summary:</span> {incident.summary}</p>
              </div>
            )
          })}
        </div>

        <div ref={loaderRef} className="h-20 flex items-center justify-center mt-4">
          {loading && <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />}
          {!hasMore && incidents.length > 0 && <p className="text-gray-600 text-xs tracking-wide">No more incidents inside directory logs</p>}
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, color, icon }: { label: string; value: number; color: string; icon: string }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 shadow-sm">
      <p className="text-xs text-gray-500 mb-1 font-medium tracking-wide uppercase">{label}</p>
      <p className={`text-xl font-bold ${color}`}>
        <span className="mr-1 text-base">{icon}</span> {value}
      </p>
    </div>
  )
}

function DistributionChart({
  title,
  items,
  selected,
  onSelect,
}: {
  title: string
  items: { label: string; count: number; color: string }[]
  selected: string
  onSelect: (label: string) => void
}) {
  const max = Math.max(...items.map((item) => item.count), 1)

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-5">
      <h2 className="text-sm font-semibold text-gray-200 mb-5">{title}</h2>
      <div className="space-y-4">
        {items.map((item) => (
          <button key={item.label} type="button" onClick={() => onSelect(item.label)} className={`block w-full text-left rounded-md p-1 -m-1 transition-colors hover:bg-gray-800/70 ${selected === item.label.toLowerCase() ? "bg-gray-800/80" : ""}`}>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-gray-400 capitalize">{item.label}</span>
              <span className="text-gray-200 font-medium">{item.count}</span>
            </div>
            <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${item.color} transition-all`} style={{ width: `${(item.count / max) * 100}%` }} />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function TrendChart({ items, selected, onSelect }: { items: { day: string; count: number }[]; selected: string; onSelect: (day: string) => void }) {
  const max = Math.max(...items.map((item) => item.count), 1)
  const chartHeight = 36
  const points = items.map((item, index) => `${(index / Math.max(items.length - 1, 1)) * 100},${chartHeight - (item.count / max) * 30}`).join(" ")
  const areaPoints = `0,${chartHeight} ${points} 100,${chartHeight}`
  const visibleLabels = items.filter((_, index) => index === 0 || index === items.length - 1 || index % 3 === 0)

  return (
    <div className="relative pl-8">
      <div className="absolute left-0 top-0 bottom-5 flex flex-col justify-between text-[10px] text-gray-600">
        <span>{max}</span>
        <span>{Math.ceil(max / 2)}</span>
        <span>0</span>
      </div>
      <div className="relative h-40">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" role="img" aria-label="Incident count by day">
          <defs>
            <linearGradient id="incident-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[6, 21, 36].map((y) => <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="currentColor" className="text-gray-800" strokeWidth="0.35" />)}
          <polygon points={areaPoints} fill="url(#incident-area)" />
          <polyline points={points} fill="none" stroke="currentColor" className="text-blue-400" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
        </svg>
        {items.map((item, index) => (
          <button
            key={item.day}
            type="button"
            onClick={() => onSelect(item.day)}
            title={`${item.day}: ${item.count} incident${item.count === 1 ? "" : "s"}`}
            aria-label={`${item.day}: ${item.count} incident${item.count === 1 ? "" : "s"}`}
            className={`absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-400 ring-2 transition-transform hover:scale-125 ${selected === item.day ? "ring-blue-200/80 scale-125" : "ring-blue-300/20"}`}
            style={{ left: `${(index / Math.max(items.length - 1, 1)) * 100}%`, top: `${((chartHeight - (item.count / max) * 30) / 40) * 100}%` }}
          />
        ))}
      </div>
      <div className="relative h-5 text-[10px] text-gray-600 mt-1">
        {visibleLabels.map((item) => {
          const index = items.indexOf(item)
          return <span key={item.day} className="absolute -translate-x-1/2" style={{ left: `${(index / Math.max(items.length - 1, 1)) * 100}%` }}>{item.day.slice(5)}</span>
        })}
      </div>
    </div>
  )
}

function FilterPill({ label, onClear }: { label: string; onClear: () => void }) {
  return <button type="button" onClick={onClear} className="rounded-full border border-blue-400/30 bg-blue-400/10 px-2.5 py-1 text-blue-300 capitalize hover:bg-blue-400/20">{label} x</button>
}
