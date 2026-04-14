"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Search, Users, ChevronLeft, ChevronRight, User, AlertTriangle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AdminShell } from "@/components/admin/admin-shell"
import {
  AdminCell,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminRow,
  AdminStatGrid,
  AdminTable,
  AdminStatusBadge,
  formatAdminDate,
  formatAdminStatus,
} from "@/components/admin/admin-page"

type MonitoringResponse =
  | { mode: "setup"; viewerEmail: string }
  | {
      mode: "ready"
      viewerEmail: string
      viewerName: string
      summary: {
        totalUsers: number
        activeUsersLast30Days: number
      }
    }

type UsersResponse = {
  page: number
  pageSize: number
  total: number
  items: Array<{ 
    id: string
    email: string
    name: string
    createdAt: string
    plan: string
    status: string
    provider: string
    role: string
  }>
}

function useDebouncedValue(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs, value])

  return debounced
}

export default function AdminUsersPage() {
  const router = useRouter()
  const [monitoring, setMonitoring] = useState<MonitoringResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [users, setUsers] = useState<UsersResponse | null>(null)
  const [tableLoading, setTableLoading] = useState(false)
  const [tableError, setTableError] = useState("")

  const debouncedQuery = useDebouncedValue(query, 350)

  useEffect(() => {
    const loadViewer = async () => {
      try {
        const res = await fetch("/api/admin/monitoring?detail=light", { cache: "no-store" })
        if (res.status === 401 || res.status === 403) {
          router.replace("/admin/login?next=/admin/users")
          return
        }
        const payload = (await res.json()) as MonitoringResponse & { error?: string }
        if (payload.error) {
          throw new Error(payload.error)
        }
        setMonitoring(payload)
      } finally {
        setLoading(false)
      }
    }

    void loadViewer()
  }, [router])

  useEffect(() => {
    setPage(1)
  }, [debouncedQuery])

  useEffect(() => {
    const loadUsers = async () => {
      setTableLoading(true)
      setTableError("")
      try {
        const params = new URLSearchParams({
          query: debouncedQuery.trim(),
          page: page.toString(),
          pageSize: pageSize.toString(),
        })
        const res = await fetch(`/api/admin/users?${params.toString()}`, { cache: "no-store" })
        if (res.status === 401 || res.status === 403) {
          router.replace("/admin/login?next=/admin/users")
          return
        }
        const payload = (await res.json()) as UsersResponse & { error?: string }
        if (!res.ok || payload.error) {
          throw new Error(payload.error || "Unable to load users.")
        }
        setUsers(payload)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to load users."
        setTableError(message)
        setUsers(null)
      } finally {
        setTableLoading(false)
      }
    }

    if (!loading) {
      void loadUsers()
    }
  }, [debouncedQuery, loading, page, pageSize, router])

  const viewerName = monitoring?.mode === "ready" ? monitoring.viewerName : undefined
  const viewerEmail = monitoring?.viewerEmail

  const totalPages = useMemo(() => {
    if (!users) return 1
    return Math.max(1, Math.ceil(users.total / users.pageSize))
  }, [users])

  return (
    <AdminShell title="Users" viewerName={viewerName} viewerEmail={viewerEmail}>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">User Management</h1>
          <p className="mt-1 text-sm text-slate-500">Manage user accounts and view activity across the platform</p>
        </div>

        {monitoring?.mode === "setup" ? (
          <AdminPanel title="Admin setup required">
            <AdminEmptyState message="Admin tables are not available yet. Create the `admin_users` record for this account to enable monitoring." icon={<Users className="h-8 w-8" />} />
          </AdminPanel>
        ) : null}

        {monitoring?.mode === "ready" ? (
          <AdminStatGrid
            items={[
              {
                label: "Total Users",
                value: monitoring.summary.totalUsers.toString(),
                icon: <Users className="h-5 w-5" />,
              },
              {
                label: "Active Users",
                value: monitoring.summary.activeUsersLast30Days.toString(),
                hint: "Last 30 days",
                icon: <User className="h-5 w-5" />,
              },
              {
                label: "Results",
                value: users ? users.total.toString() : "-",
                hint: "Matching search",
                icon: <Search className="h-5 w-5" />,
              },
            ]}
          />
        ) : null}

        <AdminPanel
          title="Browse Users"
          actions={
            users && users.total > 0 ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 bg-slate-100/60 px-3 py-1.5 rounded-full">
                Page {page} of {totalPages}
              </div>
            ) : null
          }
        >
          <div className="mb-6 flex flex-col gap-4">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or email..."
                className="h-10 rounded-xl border-slate-200/80 bg-white pl-10 shadow-sm focus-visible:ring-indigo-500/30 focus-visible:border-indigo-500/60 text-sm transition-all font-medium"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-xl border-slate-200/60 shadow-sm bg-white hover:bg-slate-50 hover:border-indigo-200/60 transition-all"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={tableLoading || page <= 1}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-medium text-slate-500 min-w-[80px] text-center">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-xl border-slate-200/60 shadow-sm bg-white hover:bg-slate-50 hover:border-indigo-200/60 transition-all"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={tableLoading || page >= totalPages}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {tableLoading ? (
            <div className="flex items-center justify-center py-12 text-sm text-slate-500 gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
              Loading users...
            </div>
          ) : tableError ? (
            <AdminEmptyState message={tableError} icon={<AlertTriangle className="h-8 w-8" />} />
          ) : users && users.items.length > 0 ? (
            <AdminTable columns={["User", "Plan & Status", "Provider", "Joined"]}>
              {users.items.map((u) => (
                <AdminRow key={u.id}>
                  <AdminCell>
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 flex items-center justify-center text-xs font-bold text-white">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex flex-col">
                        <span className="font-medium text-slate-900">{u.name}</span>
                        <span className="text-xs text-slate-500">{u.email}</span>
                        {u.role === "admin" && (
                          <span className="mt-1 w-fit rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">
                            Admin
                          </span>
                        )}
                      </div>
                    </div>
                  </AdminCell>
                  <AdminCell>
                    <div className="flex flex-col gap-1.5 items-start">
                      <span className="capitalize text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 ring-1 ring-slate-200/50">
                        {u.plan}
                      </span>
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                        u.status === "active" || u.status === "trialing"
                          ? "bg-emerald-500/10 text-emerald-600"
                          : "bg-slate-100 text-slate-500"
                      }`}>
                        {u.status.charAt(0).toUpperCase() + u.status.slice(1)}
                      </span>
                    </div>
                  </AdminCell>
                  <AdminCell>
                    <span className="capitalize text-sm text-slate-600 font-medium">{u.provider}</span>
                  </AdminCell>
                  <AdminCell muted>{formatAdminDate(u.createdAt)}</AdminCell>
                </AdminRow>
              ))}
            </AdminTable>
          ) : (
            <AdminEmptyState message="No user records found." icon={<Users className="h-8 w-8" />} />
          )}
        </AdminPanel>
      </div>
    </AdminShell>
  )
}
