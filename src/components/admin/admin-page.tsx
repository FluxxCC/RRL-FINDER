import type { ReactNode } from "react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  month: "short",
  day: "numeric",
  year: "numeric",
})

const timeFormatter = new Intl.DateTimeFormat("en-PH", {
  hour: "numeric",
  minute: "2-digit",
})

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
})

// Sparkline component for metric cards
function Sparkline({ data, tone = "indigo" }: { data: number[]; tone?: "indigo" | "emerald" | "amber" | "red" | "blue" }) {
  const max = Math.max(...data, 1)
  const min = Math.min(...data, 0)
  const range = max - min || 1
  const points = data.map((value, i) => {
    const x = (i / (data.length - 1)) * 100
    const y = 100 - ((value - min) / range) * 80 - 10
    return `${x},${y}`
  }).join(" ")

  const colorClass = {
    indigo: "stroke-indigo-500",
    emerald: "stroke-emerald-500",
    amber: "stroke-amber-500",
    red: "stroke-red-500",
    blue: "stroke-blue-500",
  }[tone]

  return (
    <svg className="h-8 w-24 overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`sparkline-${tone}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.3" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={`M0,100 L${points} L100,100 Z`}
        className={`fill-indigo-500/10 ${colorClass.replace("stroke-", "fill-").replace("500", "500/10")}`}
      />
      <polyline
        points={points}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={colorClass}
      />
    </svg>
  )
}

export function formatAdminDate(value: string | null) {
  if (!value) {
    return "-"
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? "-" : dateFormatter.format(parsed)
}

export function formatAdminTime(value: string | null) {
  if (!value) {
    return "-"
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? "-" : timeFormatter.format(parsed)
}

export function formatAdminStatus(value: string) {
  return value
    .split(/[_-\s]+/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ")
}

export function formatAdminPeso(value: number) {
  return pesoFormatter.format(value)
}

export function statusBadgeClass(status: string) {
  if (status === "active" || status === "trialing") return "bg-emerald-100/80 text-emerald-700 hover:bg-emerald-200/80 border-transparent font-semibold ring-1 ring-emerald-200/50"
  if (status === "new") return "bg-blue-100/80 text-blue-700 hover:bg-blue-200/80 border-transparent font-semibold ring-1 ring-blue-200/50"
  if (status === "past_due" || status === "reviewed" || status === "planned") return "bg-amber-100/80 text-amber-700 hover:bg-amber-200/80 border-transparent font-semibold ring-1 ring-amber-200/50"
  return "bg-slate-100/80 text-slate-700 hover:bg-slate-200/80 border-transparent font-semibold ring-1 ring-slate-200/50"
}

export function AdminPageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function AdminStatGrid({
  items,
}: {
  items: Array<{
    label: string
    value: string
    hint?: string
    trend?: "up" | "down" | "neutral"
    trendValue?: string
    sparklineData?: number[]
    icon?: ReactNode
  }>
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/50 p-5 shadow-sm transition-all duration-300 hover:shadow-lg hover:border-indigo-200/80 hover:from-white hover:to-indigo-50/30"
        >
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 via-transparent to-violet-500/5 opacity-0 transition-opacity group-hover:opacity-100" />
          <div className="relative">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{item.label}</p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{item.value}</p>
                {item.hint ? (
                  <p className="mt-1.5 text-xs text-slate-500">{item.hint}</p>
                ) : null}
                {item.trend && item.trendValue ? (
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span
                      className={cn(
                        "text-xs font-semibold flex items-center gap-0.5",
                        item.trend === "up" && "text-emerald-600",
                        item.trend === "down" && "text-red-600",
                        item.trend === "neutral" && "text-slate-500"
                      )}
                    >
                      {item.trend === "up" && "↑"}
                      {item.trend === "down" && "↓"}
                      {item.trend === "neutral" && "→"} {item.trendValue}
                    </span>
                    <span className="text-[11px] text-slate-400">vs last period</span>
                  </div>
                ) : null}
              </div>
              <div className="flex flex-col items-end gap-2.5">
                {item.icon ? (
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-100/80 to-violet-100/80 text-indigo-600 ring-1 ring-indigo-200/50 shadow-sm group-hover:from-indigo-200/80 group-hover:to-violet-200/80 transition-all">
                    {item.icon}
                  </div>
                ) : null}
                {item.sparklineData ? (
                  <Sparkline data={item.sparklineData} tone={item.trend === "up" ? "emerald" : item.trend === "down" ? "red" : "indigo"} />
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function AdminPanel({
  title,
  children,
  actions,
  className,
}: {
  title: string
  children: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <section className={cn("rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/50 shadow-sm overflow-hidden transition-all hover:shadow-md", className)}>
      <div className="flex items-center justify-between border-b border-slate-200/60 bg-gradient-to-r from-white/80 to-slate-50/80 px-5 py-3 backdrop-blur-sm">
        <h2 className="text-xs font-bold tracking-tight text-slate-900 uppercase">{title}</h2>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </div>
      <div className="p-5">
        {children}
      </div>
    </section>
  )
}

export function AdminEmptyState({ message, icon }: { message: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300/80 bg-gradient-to-br from-slate-50/50 to-indigo-50/20 p-12 text-center">
      {icon ? <div className="mb-4 text-slate-300 opacity-60 transition-opacity group-hover:opacity-100">{icon}</div> : null}
      <p className="text-sm font-medium text-slate-600">{message}</p>
    </div>
  )
}

export function AdminProgressBar({
  label,
  value,
  max,
  hint,
  tone = "indigo",
  size = "md",
  showPercentage = true,
}: {
  label: string
  value: number
  max: number
  hint?: string
  tone?: "indigo" | "emerald" | "amber" | "red" | "blue" | "slate"
  size?: "sm" | "md" | "lg"
  showPercentage?: boolean
}) {
  const safeMax = max > 0 ? max : 1
  const percent = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)))

  const toneClasses = {
    indigo: "bg-gradient-to-r from-indigo-500 via-violet-500 to-violet-500 shadow-lg shadow-indigo-500/30",
    emerald: "bg-gradient-to-r from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/30",
    amber: "bg-gradient-to-r from-amber-500 to-orange-500 shadow-lg shadow-amber-500/30",
    red: "bg-gradient-to-r from-red-500 to-rose-500 shadow-lg shadow-red-500/30",
    blue: "bg-gradient-to-r from-blue-500 to-cyan-500 shadow-lg shadow-blue-500/30",
    slate: "bg-gradient-to-r from-slate-600 to-slate-500",
  }[tone]

  const sizeClasses = {
    sm: "h-1.5",
    md: "h-2.5",
    lg: "h-3.5",
  }[size]

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">{label}</p>
          {hint ? <p className="text-xs text-slate-500 mt-0.5">{hint}</p> : null}
        </div>
        {showPercentage ? (
          <div className="flex items-baseline gap-1">
            <p className="text-lg font-bold text-slate-900">{percent}</p>
            <p className="text-xs text-slate-500">%</p>
          </div>
        ) : null}
      </div>
      <div className={`w-full overflow-hidden rounded-full bg-slate-200/60 ${sizeClasses}`}>
        <div
          className={`h-full rounded-full ${toneClasses} transition-all duration-700 ease-out`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}

export function AdminBarChart({
  title,
  subtitle,
  data,
  highlightLast = true,
  className,
}: {
  title: string
  subtitle?: string
  data: Array<{ label: string; value: number }>
  highlightLast?: boolean
  className?: string
}) {
  const maxValue = Math.max(1, ...data.map((point) => point.value))
  const lastIndex = data.length - 1
  const totalValue = data.reduce((sum, point) => sum + point.value, 0)

  return (
    <div className={cn("rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/50 shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-all", className)}>
      <div className="border-b border-slate-200/60 bg-gradient-to-r from-white/80 to-slate-50/80 px-5 py-3 backdrop-blur-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xs font-bold tracking-tight text-slate-900 uppercase">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p> : null}
          </div>
          <div className="text-right">
            <p className="text-xl font-bold text-slate-900">{totalValue.toLocaleString()}</p>
            <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">Total</p>
          </div>
        </div>
      </div>

      <div className="flex-1 p-5 pt-6">
        <div className="flex h-[140px] items-end gap-1">
          {data.map((point, idx) => {
            const height = Math.round((point.value / maxValue) * 100)
            const emphasized = highlightLast && idx === lastIndex
            return (
              <div key={`${point.label}-${idx}`} className="group relative flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <div className="flex h-[120px] w-full items-end justify-center">
                  <div
                    className={cn(
                      "w-full rounded-lg transition-all duration-300",
                      emphasized
                        ? "bg-gradient-to-t from-indigo-600 via-indigo-500 to-indigo-400 shadow-lg shadow-indigo-500/40"
                        : "bg-gradient-to-t from-slate-300 via-slate-250 to-slate-200 group-hover:from-indigo-400 group-hover:via-indigo-300 group-hover:to-indigo-200"
                    )}
                    style={{ height: `${Math.max(6, height)}%` }}
                  />
                </div>
                <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 rounded-lg bg-slate-900 px-2 py-1 text-xs text-white opacity-0 shadow-lg transition-all group-hover:opacity-100 z-10 whitespace-nowrap font-semibold">
                  {point.value.toLocaleString()}
                </div>
                <p className="w-full truncate text-center text-[9px] font-semibold text-slate-500 group-hover:text-slate-700 transition-colors">{point.label}</p>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function AdminTable({
  columns,
  children,
  className,
}: {
  columns: string[]
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/50 shadow-sm hover:shadow-md transition-all", className)}>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200/60">
          <thead className="bg-gradient-to-r from-white/80 to-slate-50/80 backdrop-blur-sm">
            <tr>
              {columns.map((column) => (
                <th
                  key={column}
                  className="px-5 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60 bg-white">{children}</tbody>
        </table>
      </div>
    </div>
  )
}

export function AdminRow({ children, className }: { children: ReactNode; className?: string }) {
  return <tr className={cn("hover:bg-indigo-50/50 transition-colors duration-200", className)}>{children}</tr>
}

export function AdminCell({
  children,
  muted = false,
  className,
}: {
  children: ReactNode
  muted?: boolean
  className?: string
}) {
  return (
    <td className={cn(
      "px-5 py-3 whitespace-nowrap text-sm",
      muted ? "text-slate-500" : "text-slate-900 font-semibold",
      className
    )}>
      {children}
    </td>
  )
}

export function AdminStatusBadge({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const sizeClasses = {
    sm: "px-2.5 py-1 text-[10px]",
    md: "px-3 py-1.5 text-xs",
  }[size]

  return (
    <Badge className={cn(
      "rounded-full font-semibold border-0 shadow-sm",
      sizeClasses,
      statusBadgeClass(status)
    )}>
      {formatAdminStatus(status)}
    </Badge>
  )
}
