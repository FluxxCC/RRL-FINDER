"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, RefreshCw, Activity, Search, FileText, Save } from "lucide-react"

import { AdminShell } from "@/components/admin/admin-shell"
import {
  AdminBarChart,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminStatGrid,
  formatAdminTime,
} from "@/components/admin/admin-page"
import { Button } from "@/components/ui/button"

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
        savedRrls: number
        openFeedback: number
      }
      series: MonitoringSeries | null
    }

function getPercent(value: number, base: number) {
  if (base <= 0) return 0
  return Math.min(999, Math.round((value / base) * 100))
}

export default function AdminAnalyticsPage() {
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
        router.replace("/admin/login?next=/admin/analytics")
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
    }, 15_000)

    return () => clearInterval(timer)
  }, [fetchMonitoring])

  const derived = useMemo(() => {
    if (!data || data.mode !== "ready") {
      return {
        avgSearchesPerActiveUser: 0,
        saveRatePercent: 0,
        feedbackRatePercent: 0,
      }
    }

    const avgSearchesPerActiveUser =
      data.summary.activeUsersLast30Days > 0
        ? Number((data.summary.searchesLast7Days / data.summary.activeUsersLast30Days).toFixed(1))
        : 0

    return {
      avgSearchesPerActiveUser,
      saveRatePercent: getPercent(data.summary.savedRrls, data.summary.totalUsers),
      feedbackRatePercent: getPercent(data.summary.openFeedback, data.summary.totalUsers),
    }
  }, [data])

  if (loading && !data) {
    return (
      <AdminShell title="Analytics">
        <div className="mx-auto flex min-h-[70vh] w-full max-w-7xl items-center justify-center px-4 py-10 sm:px-6">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 animate-pulse" />
              <Loader2 className="absolute inset-0 m-auto h-6 w-6 text-white animate-spin" />
            </div>
            <p className="text-sm text-slate-500">Loading analytics...</p>
          </div>
        </div>
      </AdminShell>
    )
  }

  const viewerName = data?.mode === "ready" ? data.viewerName : undefined
  const viewerEmail = data?.viewerEmail
  const updatedAt = data?.mode === "ready" ? data.updatedAt : null

  return (
    <AdminShell title="Analytics" viewerName={viewerName} viewerEmail={viewerEmail}>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Analytics & Engagement</h1>
            <p className="mt-1 text-sm text-slate-500">Track user activity, engagement, and platform metrics</p>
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
                  label: "Searches Today",
                  value: data.summary.searchesToday.toLocaleString(),
                  icon: <Search className="h-5 w-5" />,
                },
                {
                  label: "Searches (1h)",
                  value: data.summary.searchesLastHour.toString(),
                  icon: <Activity className="h-5 w-5" />,
                },
                {
                  label: "7-Day Searches",
                  value: data.summary.searchesLast7Days.toLocaleString(),
                  icon: <FileText className="h-5 w-5" />,
                },
                {
                  label: "Saved RRLs",
                  value: data.summary.savedRrls.toString(),
                  icon: <Save className="h-5 w-5" />,
                },
              ]}
            />

            <AdminPanel title="Engagement Metrics" className="lg:col-span-3">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="flex items-center gap-4 p-5 rounded-xl bg-gradient-to-br from-indigo-50/60 to-violet-50/30 border border-indigo-200/40 ring-1 ring-indigo-100/30 shadow-sm hover:shadow-md transition-all">
                  <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-indigo-100/80 to-indigo-50/80 flex items-center justify-center text-indigo-600 ring-1 ring-indigo-200/50">
                    <Activity className="h-5 w-5" />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Avg Searches per User</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{derived.avgSearchesPerActiveUser}</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 p-5 rounded-xl bg-gradient-to-br from-emerald-50/60 to-teal-50/30 border border-emerald-200/40 ring-1 ring-emerald-100/30 shadow-sm hover:shadow-md transition-all">
                  <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-emerald-100/80 to-emerald-50/80 flex items-center justify-center text-emerald-600 ring-1 ring-emerald-200/50">
                    <Save className="h-5 w-5" />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Save Rate</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{derived.saveRatePercent}%</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 p-5 rounded-xl bg-gradient-to-br from-amber-50/60 to-orange-50/30 border border-amber-200/40 ring-1 ring-amber-100/30 shadow-sm hover:shadow-md transition-all">
                  <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-amber-100/80 to-amber-50/80 flex items-center justify-center text-amber-600 ring-1 ring-amber-200/50">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Feedback Rate</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{derived.feedbackRatePercent}%</p>
                  </div>
                </div>
              </div>
            </AdminPanel>

            {data.series ? (
              <div className="grid gap-6 lg:grid-cols-2">
                <AdminBarChart
                  title="Search Volume"
                  subtitle="Last 14 days"
                  data={data.series.searches14d}
                />
                <AdminBarChart
                  title="Saved RRL Drafts"
                  subtitle="Last 14 days"
                  data={data.series.savedRrl14d}
                />
              </div>
            ) : null}

            {data.series ? (
              <AdminBarChart
                title="Search Activity"
                subtitle="Last 24 hours"
                data={data.series.searches24h}
                highlightLast={false}
              />
            ) : null}
          </>
        ) : null}
      </div>
    </AdminShell>
  )
}
