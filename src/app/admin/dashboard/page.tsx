"use client"

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Activity, AlertTriangle, CheckCircle2, Loader2, RefreshCw, Search, TrendingUp, Users, Zap, MessageSquare, Save } from "lucide-react"

import { AdminShell } from "@/components/admin/admin-shell"
import {
  AdminBarChart,
  AdminCell,
  AdminEmptyState,
  AdminPanel,
  AdminProgressBar,
  AdminRow,
  AdminTable,
  formatAdminDate,
  formatAdminTime,
} from "@/components/admin/admin-page"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type MonitoringSeries = {
  searches14d: Array<{ label: string; value: number }>
  searches24h: Array<{ label: string; value: number }>
  signups14d: Array<{ label: string; value: number }>
  savedRrl14d: Array<{ label: string; value: number }>
}

type MonitoringResponse =
  | { mode: "setup"; viewerEmail: string }
  | {
      mode: "ready"
      updatedAt: string
      viewerEmail: string
      viewerName: string
      summary: {
        totalUsers: number
        activeUsersLast30Days: number
        searchesToday: number
        searchesLast7Days: number
        searchesLastHour: number
        searchesLast5Min: number
        savedRrls: number
        openFeedback: number
      }
      llm: {
        primaryProvider: string
        primaryModel: string
        fallbackProvider: string
        fallbackModel: string
        softDailyLimit: number
        softWeeklyLimit: number
        dailyUtilizationPercent: number
        weeklyUtilizationPercent: number
      }
      recentUsers: Array<{ id: string; email: string; name: string; createdAt: string }>
      series: MonitoringSeries | null
    }

type UserSearchResponse = {
  items: Array<{ id: string; email: string; name: string; createdAt: string }>
}

function useDebouncedValue(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs, value])

  return debounced
}

function formatCompactNumber(value: number) {
  return new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 }).format(value)
}

function MetricCard({
  label,
  value,
  hint,
  delta,
  deltaTone = "slate",
  icon,
  trend,
}: {
  label: string
  value: string
  hint?: string
  delta?: string
  deltaTone?: "emerald" | "amber" | "red" | "slate" | "indigo"
  icon?: ReactNode
  trend?: "up" | "down" | "neutral"
}) {
  const deltaClass =
    deltaTone === "emerald"
      ? "bg-emerald-500/10 text-emerald-600"
      : deltaTone === "amber"
        ? "bg-amber-500/10 text-amber-600"
        : deltaTone === "red"
          ? "bg-red-500/10 text-red-600"
          : "bg-slate-100 text-slate-600"

  const iconBgClass =
    deltaTone === "emerald"
      ? "bg-emerald-100/80 text-emerald-600 ring-emerald-200/50"
      : deltaTone === "amber"
        ? "bg-amber-100/80 text-amber-600 ring-amber-200/50"
        : deltaTone === "red"
          ? "bg-red-100/80 text-red-600 ring-red-200/50"
          : deltaTone === "indigo"
            ? "bg-indigo-100/80 text-indigo-600 ring-indigo-200/50"
            : "bg-slate-100/80 text-slate-600 ring-slate-200/50"

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/50 p-4 shadow-sm transition-all duration-300 hover:shadow-lg hover:border-indigo-200/80 hover:from-white hover:to-indigo-50/30">
      <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 via-transparent to-violet-500/5 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      <div className="relative flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
          {hint ? <p className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
          {delta ? (
            <div className="mt-2 flex items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1 ${
                deltaTone === "emerald" ? "bg-emerald-100/80 text-emerald-700" :
                deltaTone === "amber" ? "bg-amber-100/80 text-amber-700" :
                deltaTone === "red" ? "bg-red-100/80 text-red-700" :
                "bg-indigo-100/80 text-indigo-700"
              }`}>
                {trend === "up" && "↑"}
                {trend === "down" && "↓"}
                {trend === "neutral" && "→"} {delta}
              </span>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col items-end gap-2">
          {icon ? (
            <div className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ring-1 transition-all duration-200 ${iconBgClass}`}>
              {icon}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export default function AdminDashboardPage() {
  const router = useRouter()
  const [data, setData] = useState<MonitoringResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [userQuery, setUserQuery] = useState("")
  const [userResults, setUserResults] = useState<UserSearchResponse["items"]>([])
  const [userSearching, setUserSearching] = useState(false)
  const [userSearchError, setUserSearchError] = useState("")
  const lastFullFetchRef = useRef<number>(0)

  const debouncedUserQuery = useDebouncedValue(userQuery, 350)

  const fetchMonitoring = useCallback(async (detail: "full" | "light", isManual = false) => {
    if (isManual) {
      setRefreshing(true)
    }

    try {
      const res = await fetch(`/api/admin/monitoring?detail=${detail}`, { cache: "no-store" })
      if (res.status === 401 || res.status === 403) {
        router.replace("/admin/login?next=/admin/dashboard")
        return
      }
      const payload = (await res.json()) as MonitoringResponse & { error?: string }
      if (payload.error) {
        throw new Error(payload.error)
      }

      setData((prev) => {
        if (!prev || prev.mode !== "ready" || payload.mode !== "ready") {
          return payload
        }
        return {
          ...payload,
          series: payload.series ?? prev.series,
        }
      })
    } finally {
      setLoading(false)
      if (isManual) {
        setRefreshing(false)
      }
    }
  }, [router])

  useEffect(() => {
    void fetchMonitoring("full")
    lastFullFetchRef.current = Date.now()

    const timer = setInterval(() => {
      const now = Date.now()
      const shouldFetchFull = now - lastFullFetchRef.current > 60_000
      void fetchMonitoring(shouldFetchFull ? "full" : "light")
      if (shouldFetchFull) {
        lastFullFetchRef.current = now
      }
    }, 10_000)

    return () => clearInterval(timer)
  }, [fetchMonitoring])

  useEffect(() => {
    const run = async () => {
      if (!debouncedUserQuery.trim()) {
        setUserResults([])
        setUserSearchError("")
        return
      }

      setUserSearching(true)
      setUserSearchError("")

      try {
        const params = new URLSearchParams({
          query: debouncedUserQuery.trim(),
          page: "1",
          pageSize: "8",
        })
        const res = await fetch(`/api/admin/users?${params.toString()}`, { cache: "no-store" })
        if (!res.ok) {
          const payload = (await res.json()) as { error?: string }
          throw new Error(payload.error || "Unable to search users.")
        }
        const payload = (await res.json()) as UserSearchResponse
        setUserResults(Array.isArray(payload.items) ? payload.items : [])
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to search users."
        setUserSearchError(message)
        setUserResults([])
      } finally {
        setUserSearching(false)
      }
    }

    void run()
  }, [debouncedUserQuery])

  const headerMeta = useMemo(() => {
    if (!data || data.mode !== "ready") {
      return {
        viewerName: undefined,
        viewerEmail: undefined,
        updatedAt: null as string | null,
      }
    }
    return {
      viewerName: data.viewerName,
      viewerEmail: data.viewerEmail,
      updatedAt: data.updatedAt,
    }
  }, [data])

  const derived = useMemo(() => {
    if (!data || data.mode !== "ready") {
      return {
        requestsPerMin: 0,
        healthLabel: "Loading",
        healthTone: "slate" as const,
        healthDetails: "",
        dailyRemaining: 0,
        weeklyRemaining: 0,
      }
    }

    const requestsPerMin = data.summary.searchesLast5Min / 5

    const dailyRemaining = Math.max(0, data.llm.softDailyLimit - data.summary.searchesToday)
    const weeklyRemaining = Math.max(0, data.llm.softWeeklyLimit - data.summary.searchesLast7Days)

    const dailyUtil = data.llm.dailyUtilizationPercent
    const weeklyUtil = data.llm.weeklyUtilizationPercent
    const highFeedback = data.summary.openFeedback >= 20

    const isIncident = dailyUtil >= 100 || weeklyUtil >= 100
    const isDegraded = dailyUtil >= 90 || weeklyUtil >= 90
    const isWarning = dailyUtil >= 70 || weeklyUtil >= 70 || highFeedback

    if (isIncident) {
      return {
        requestsPerMin,
        healthLabel: "Incident",
        healthTone: "red" as const,
        healthDetails: "Usage exceeded configured limits.",
        dailyRemaining,
        weeklyRemaining,
      }
    }

    if (isDegraded) {
      return {
        requestsPerMin,
        healthLabel: "Degraded",
        healthTone: "amber" as const,
        healthDetails: "Approaching configured limits.",
        dailyRemaining,
        weeklyRemaining,
      }
    }

    if (isWarning) {
      return {
        requestsPerMin,
        healthLabel: "Attention",
        healthTone: "amber" as const,
        healthDetails: highFeedback ? "Elevated feedback volume." : "Watch usage and activity.",
        dailyRemaining,
        weeklyRemaining,
      }
    }

    return {
      requestsPerMin,
      healthLabel: "Operational",
      healthTone: "emerald" as const,
      healthDetails: "All systems operational.",
      dailyRemaining,
      weeklyRemaining,
    }
  }, [data])

  if (loading && !data) {
    return (
      <AdminShell title="Dashboard">
        <div className="mx-auto flex min-h-[70vh] w-full max-w-7xl items-center justify-center px-4 py-10 sm:px-6">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 animate-pulse" />
              <Loader2 className="absolute inset-0 m-auto h-6 w-6 text-white animate-spin" />
            </div>
            <p className="text-sm text-slate-500">Loading admin monitoring...</p>
          </div>
        </div>
      </AdminShell>
    )
  }

  return (
    <AdminShell title="Dashboard" viewerName={headerMeta.viewerName} viewerEmail={headerMeta.viewerEmail}>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        {/* Header Section */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Monitoring Overview</h1>
            </div>
            <p className="text-sm text-slate-500 max-w-2xl">
              {data?.mode === "ready" ? derived.healthDetails : "Admin setup required."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="h-9 rounded-xl px-3 text-xs font-bold bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white shadow-lg shadow-indigo-500/20 border-0 transition-all"
              onClick={() => void fetchMonitoring("full", true)}
              disabled={refreshing}
            >
              {refreshing ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1.5 h-3 w-3" />}
              Refresh
            </Button>
          </div>
        </div>

        {data?.mode === "setup" ? (
          <AdminPanel title="Admin setup required">
            <AdminEmptyState message="Admin tables are not available yet. Create the `admin_users` record for this account to enable monitoring." />
          </AdminPanel>
        ) : null}

        {data?.mode === "ready" ? (
          <div className="flex flex-col gap-6">
            {/* Metrics Grid */}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Requests / min"
                value={formatCompactNumber(Number(derived.requestsPerMin.toFixed(1)))}
                hint="Searches from the last 5 minutes"
                icon={<Zap className="h-5 w-5" />}
                deltaTone="indigo"
              />
              <MetricCard
                label="Searches today"
                value={formatCompactNumber(data.summary.searchesToday)}
                hint={`Last 7 days: ${formatCompactNumber(data.summary.searchesLast7Days)}`}
                icon={<Activity className="h-5 w-5" />}
                deltaTone="emerald"
              />
              <MetricCard
                label="LLM daily remaining"
                value={formatCompactNumber(derived.dailyRemaining)}
                hint={`${data.summary.searchesToday} / ${data.llm.softDailyLimit} used`}
                delta={`${data.llm.dailyUtilizationPercent}%`}
                deltaTone={data.llm.dailyUtilizationPercent >= 90 ? "red" : data.llm.dailyUtilizationPercent >= 70 ? "amber" : "emerald"}
                icon={<TrendingUp className="h-5 w-5" />}
              />
              <MetricCard
                label="Active users"
                value={formatCompactNumber(data.summary.activeUsersLast30Days)}
                hint={`${formatCompactNumber(data.summary.totalUsers)} total users`}
                icon={<Users className="h-5 w-5" />}
                deltaTone="indigo"
              />
            </div>

            {/* Charts & LLM Usage Grid */}
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                {data.series ? (
                  <AdminBarChart
                    title="Traffic Analysis"
                    subtitle="Searches processed over the last 24 hours"
                    data={data.series.searches24h}
                    highlightLast={false}
                  />
                ) : (
                  <AdminPanel title="Traffic Analysis">
                    <AdminEmptyState message="No chart data available." icon={<Activity className="h-8 w-8" />} />
                  </AdminPanel>
                )}
              </div>

              <AdminPanel title="LLM Usage & Quotas">
                <div className="space-y-6">
                  <AdminProgressBar
                    label="Daily Budget"
                    value={data.summary.searchesToday}
                    max={data.llm.softDailyLimit}
                    hint={`${derived.dailyRemaining} remaining`}
                    tone={data.llm.dailyUtilizationPercent >= 90 ? "red" : data.llm.dailyUtilizationPercent >= 70 ? "amber" : "emerald"}
                    size="lg"
                  />
                  <AdminProgressBar
                    label="Weekly Budget"
                    value={data.summary.searchesLast7Days}
                    max={data.llm.softWeeklyLimit}
                    hint={`${derived.weeklyRemaining} remaining`}
                    tone={data.llm.weeklyUtilizationPercent >= 90 ? "red" : data.llm.weeklyUtilizationPercent >= 70 ? "amber" : "emerald"}
                    size="lg"
                  />
                  <div className="rounded-xl border border-indigo-200/40 bg-gradient-to-br from-indigo-50/60 to-violet-50/30 p-5 shadow-sm ring-1 ring-indigo-100/30">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-600">Active Provider</p>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{data.llm.primaryProvider}</p>
                    <p className="mt-1 text-xs text-slate-600 font-medium">{data.llm.primaryModel}</p>
                  </div>
                </div>
              </AdminPanel>
            </div>

          </div>
        ) : null}
      </div>
    </AdminShell>
  )
}
