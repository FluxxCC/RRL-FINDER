"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, RefreshCw, Zap, Cpu, Globe, AlertTriangle, TrendingUp, Clock, Activity } from "lucide-react"

import { AdminShell } from "@/components/admin/admin-shell"
import { cn } from "@/lib/utils"
import {
  AdminBarChart,
  AdminCell,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminProgressBar,
  AdminRow,
  AdminStatGrid,
  AdminTable,
  formatAdminTime,
} from "@/components/admin/admin-page"
import { Button } from "@/components/ui/button"

type MonitoringSeries = {
  searches24h: Array<{ label: string; value: number }>
}

type MonitoringResponse =
  | { mode: "setup"; viewerEmail: string }
  | {
      mode: "ready"
      updatedAt: string
      viewerEmail: string
      viewerName: string
      summary: {
        searchesToday: number
        searchesLast7Days: number
        searchesLastHour: number
        searchesLast5Min: number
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
      series: MonitoringSeries | null
    }

export default function AdminLlmLimitsPage() {
  const router = useRouter()
  const [data, setData] = useState<MonitoringResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const lastFullFetchRef = useRef<number>(0)

  const fetchMonitoring = useCallback(async (detail: "full" | "light", isManual = false) => {
    if (isManual) {
      setRefreshing(true)
    }

    try {
      const res = await fetch(`/api/admin/monitoring?detail=${detail}`, { cache: "no-store" })
      if (res.status === 401 || res.status === 403) {
        router.replace("/admin/login?next=/admin/llm-limits")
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

  const updatedAt = data?.mode === "ready" ? data.updatedAt : null
  const viewerName = data?.mode === "ready" ? data.viewerName : undefined
  const viewerEmail = data?.viewerEmail

  const dailyTone = useMemo(() => {
    if (!data || data.mode !== "ready") return "emerald" as const
    const percent = data.llm.dailyUtilizationPercent
    return percent >= 90 ? "red" : percent >= 70 ? "amber" : "emerald"
  }, [data])

  const weeklyTone = useMemo(() => {
    if (!data || data.mode !== "ready") return "emerald" as const
    const percent = data.llm.weeklyUtilizationPercent
    return percent >= 90 ? "red" : percent >= 70 ? "amber" : "emerald"
  }, [data])

  if (loading && !data) {
    return (
      <AdminShell title="LLM Usage">
        <div className="mx-auto flex min-h-[70vh] w-full max-w-7xl items-center justify-center px-4 py-10 sm:px-6">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 animate-pulse" />
              <Loader2 className="absolute inset-0 m-auto h-6 w-6 text-white animate-spin" />
            </div>
            <p className="text-sm text-slate-500">Loading LLM metrics...</p>
          </div>
        </div>
      </AdminShell>
    )
  }

  return (
    <AdminShell title="LLM Usage" viewerName={viewerName} viewerEmail={viewerEmail}>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">LLM Usage & Quotas</h1>
            <p className="mt-1 text-sm text-slate-500">Monitor AI provider utilization and budget allocation</p>
          </div>

          <div className="flex items-center gap-2">
            {updatedAt ? (
              <div className="hidden rounded-full border border-slate-200/80 bg-gradient-to-r from-white to-slate-50/50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-600 sm:block backdrop-blur-sm ring-1 ring-white/50">
                Updated {formatAdminTime(updatedAt)}
              </div>
            ) : null}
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
          <>
            <AdminStatGrid
              items={[
                {
                  label: "Searches (5m)",
                  value: data.summary.searchesLast5Min.toString(),
                  icon: <Zap className="h-5 w-5" />,
                },
                {
                  label: "Searches (1h)",
                  value: data.summary.searchesLastHour.toString(),
                  icon: <Clock className="h-5 w-5" />,
                },
                {
                  label: "Searches Today",
                  value: data.summary.searchesToday.toLocaleString(),
                  icon: <Activity className="h-5 w-5" />,
                },
                {
                  label: "7-Day Searches",
                  value: data.summary.searchesLast7Days.toLocaleString(),
                  icon: <TrendingUp className="h-5 w-5" />,
                },
              ]}
            />

            <div className="grid gap-6 lg:grid-cols-2">
              <AdminPanel title="Budget Utilization" className="lg:row-span-2">
                <div className="space-y-8">
                  <div className="p-5 rounded-xl bg-gradient-to-br from-indigo-50/60 to-violet-50/30 border border-indigo-200/40 ring-1 ring-indigo-100/30">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-indigo-100/80 to-violet-100/80 flex items-center justify-center ring-1 ring-indigo-200/50">
                          <Clock className="h-5 w-5 text-indigo-600" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 uppercase">Daily Budget</h3>
                          <p className="text-xs text-slate-600 mt-0.5">{data.summary.searchesToday} / {data.llm.softDailyLimit}</p>
                        </div>
                      </div>
                      <span className={cn(
                        "text-lg font-bold",
                        data.llm.dailyUtilizationPercent >= 90 ? "text-red-600" :
                        data.llm.dailyUtilizationPercent >= 70 ? "text-amber-600" : "text-emerald-600"
                      )}>
                        {data.llm.dailyUtilizationPercent}%
                      </span>
                    </div>
                    <AdminProgressBar
                      label=""
                      value={data.summary.searchesToday}
                      max={data.llm.softDailyLimit}
                      tone={dailyTone}
                      size="lg"
                      showPercentage={false}
                    />
                    <p className="mt-3 text-xs font-semibold text-slate-600">
                      {Math.max(0, data.llm.softDailyLimit - data.summary.searchesToday).toLocaleString()} remaining
                    </p>
                  </div>

                  <div className="p-5 rounded-xl bg-gradient-to-br from-emerald-50/60 to-teal-50/30 border border-emerald-200/40 ring-1 ring-emerald-100/30">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-emerald-100/80 to-teal-100/80 flex items-center justify-center ring-1 ring-emerald-200/50">
                          <TrendingUp className="h-5 w-5 text-emerald-600" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 uppercase">Weekly Budget</h3>
                          <p className="text-xs text-slate-600 mt-0.5">{data.summary.searchesLast7Days} / {data.llm.softWeeklyLimit}</p>
                        </div>
                      </div>
                      <span className={cn(
                        "text-lg font-bold",
                        data.llm.weeklyUtilizationPercent >= 90 ? "text-red-600" :
                        data.llm.weeklyUtilizationPercent >= 70 ? "text-amber-600" : "text-emerald-600"
                      )}>
                        {data.llm.weeklyUtilizationPercent}%
                      </span>
                    </div>
                    <AdminProgressBar
                      label=""
                      value={data.summary.searchesLast7Days}
                      max={data.llm.softWeeklyLimit}
                      tone={weeklyTone}
                      size="lg"
                      showPercentage={false}
                    />
                    <p className="mt-3 text-xs font-semibold text-slate-600">
                      {Math.max(0, data.llm.softWeeklyLimit - data.summary.searchesLast7Days).toLocaleString()} remaining
                    </p>
                  </div>

                  <div className="p-5 rounded-xl bg-gradient-to-br from-amber-50/60 to-orange-50/30 border border-amber-200/40 ring-1 ring-amber-100/30">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-amber-600 mt-1 flex-shrink-0" />
                      <div>
                        <h4 className="text-sm font-bold text-amber-900 uppercase tracking-wider">Usage Alert</h4>
                        <p className="text-xs text-amber-800 mt-2 font-medium">
                          {data.llm.dailyUtilizationPercent >= 80
                            ? "⚠️ Daily usage is high. Monitor closely for potential overages."
                            : "✓ Usage is within normal parameters."}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </AdminPanel>

              <div>
                {data.series ? (
                  <AdminBarChart
                    title="Search Activity"
                    subtitle="Last 24 hours"
                    data={data.series.searches24h}
                    highlightLast={false}
                  />
                ) : (
                  <AdminPanel title="Search Activity">
                    <AdminEmptyState message="No chart data available." icon={<Activity className="h-8 w-8" />} />
                  </AdminPanel>
                )}
              </div>

              <AdminPanel title="AI Providers">
                <div className="space-y-4">
                  <div className="flex items-start gap-4 p-5 rounded-xl bg-gradient-to-br from-indigo-50/60 to-violet-50/30 border border-indigo-200/40 ring-1 ring-indigo-100/30 hover:shadow-md transition-all">
                    <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20 flex-shrink-0">
                      <Cpu className="h-5 w-5 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="text-sm font-bold text-slate-900">{data.llm.primaryProvider}</h3>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-700 text-[10px] font-bold uppercase tracking-wider ring-1 ring-emerald-200/50">Active</span>
                      </div>
                      <p className="text-xs text-slate-600 font-semibold">{data.llm.primaryModel}</p>
                      <p className="text-xs text-slate-500 mt-2">Daily limit: <span className="font-bold text-slate-600">{data.llm.softDailyLimit.toLocaleString()}</span></p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4 p-5 rounded-xl bg-gradient-to-br from-slate-50/60 to-slate-50/30 border border-slate-200/60 ring-1 ring-slate-100/30 hover:shadow-md transition-all">
                    <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center shadow-lg shadow-slate-500/20 flex-shrink-0">
                      <Globe className="h-5 w-5 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="text-sm font-bold text-slate-900">{data.llm.fallbackProvider}</h3>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100/80 text-slate-700 text-[10px] font-bold uppercase tracking-wider ring-1 ring-slate-200/50">Fallback</span>
                      </div>
                      <p className="text-xs text-slate-600 font-semibold">{data.llm.fallbackModel}</p>
                      <p className="text-xs text-slate-500 mt-2">Weekly limit: <span className="font-bold text-slate-600">{data.llm.softWeeklyLimit.toLocaleString()}</span></p>
                    </div>
                  </div>
                </div>
              </AdminPanel>
            </div>
          </>
        ) : null}
      </div>
    </AdminShell>
  )
}
