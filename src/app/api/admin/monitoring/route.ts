import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

type QueryErrorLike = {
  code?: string | null
  message?: string | null
} | null | undefined

function isMissingRelationError(error: QueryErrorLike) {
  if (!error) return false
  const message = `${error.code || ""} ${error.message || ""}`.toLowerCase()
  return (
    message.includes("does not exist") ||
    message.includes("could not find the table") ||
    message.includes("relation") ||
    message.includes("schema cache")
  )
}

function getText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

function getCount(value: number | null | undefined) {
  return typeof value === "number" ? value : 0
}

function startOfDayIso(now: Date) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return start.toISOString()
}

function bucketize(args: {
  rows: Array<Record<string, unknown>>
  timestampKey: string
  bucketCount: number
  bucketMs: number
  startMs: number
  formatter: (date: Date) => string
}) {
  const counts = new Array(args.bucketCount).fill(0) as number[]

  for (const row of args.rows) {
    const raw = row[args.timestampKey]
    const ts = typeof raw === "string" ? Date.parse(raw) : NaN
    if (Number.isNaN(ts)) continue
    const idx = Math.floor((ts - args.startMs) / args.bucketMs)
    if (idx >= 0 && idx < counts.length) {
      counts[idx] += 1
    }
  }

  return counts.map((value, idx) => ({
    label: args.formatter(new Date(args.startMs + idx * args.bucketMs)),
    value,
  }))
}

export async function GET(req: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const adminResult = await supabase
      .from("admin_users")
      .select("id, email, full_name, is_active")
      .eq("id", user.id)
      .maybeSingle()
    const adminError = adminResult.error as QueryErrorLike

    if (isMissingRelationError(adminError) || !adminResult.data) {
      return NextResponse.json(
        {
          mode: "setup",
          viewerEmail: user.email ?? "",
        },
        { status: 200 }
      )
    }

    if (adminError) {
      return NextResponse.json({ error: adminError.message || "Admin lookup failed" }, { status: 500 })
    }

    if (!adminResult.data.is_active) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const now = new Date()
    const nowMs = now.getTime()
    const todayIso = startOfDayIso(now)
    const fiveMinutesAgoIso = new Date(nowMs - 5 * 60 * 1000).toISOString()
    const hourAgoIso = new Date(nowMs - 60 * 60 * 1000).toISOString()
    const dayAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString()
    const sevenDaysAgoIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString()
    const fourteenDaysAgoIso = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString()
    const thirtyDaysAgoIso = new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString()

    const url = new URL(req.url)
    const detail = url.searchParams.get("detail") || "full"

    const [
      totalUsersResult,
      openFeedbackResult,
      savedRrlsResult,
      searchesTodayResult,
      searchesLast7DaysResult,
      searchesLast5MinResult,
      searchesLastHourResult,
      recentUsersResult,
      activeUsersRowsResult,
      searchesRowsResult,
      signupsRowsResult,
      savedRowsResult,
    ] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase
        .from("user_feedback")
        .select("id", { count: "exact", head: true })
        .in("status", ["new", "reviewed", "planned"]),
      supabase.from("saved_rrls").select("id", { count: "exact", head: true }),
      supabase.from("search_history").select("id", { count: "exact", head: true }).gte("searched_at", todayIso),
      supabase.from("search_history").select("id", { count: "exact", head: true }).gte("searched_at", sevenDaysAgoIso),
      supabase.from("search_history").select("id", { count: "exact", head: true }).gte("searched_at", fiveMinutesAgoIso),
      supabase.from("search_history").select("id", { count: "exact", head: true }).gte("searched_at", hourAgoIso),
      supabase
        .from("profiles")
        .select("id, email, name, created_at")
        .order("created_at", { ascending: false })
        .limit(10),
      supabase.from("search_history").select("user_id, searched_at").gte("searched_at", thirtyDaysAgoIso).limit(5000),
      detail === "full"
        ? supabase.from("search_history").select("searched_at").gte("searched_at", fourteenDaysAgoIso).order("searched_at", { ascending: true }).limit(10000)
        : Promise.resolve({ data: [], error: null }),
      detail === "full"
        ? supabase.from("profiles").select("created_at").gte("created_at", fourteenDaysAgoIso).order("created_at", { ascending: true }).limit(10000)
        : Promise.resolve({ data: [], error: null }),
      detail === "full"
        ? supabase.from("saved_rrls").select("created_at").gte("created_at", fourteenDaysAgoIso).order("created_at", { ascending: true }).limit(10000)
        : Promise.resolve({ data: [], error: null }),
    ])

    const coreErrors = [
      totalUsersResult.error,
      openFeedbackResult.error,
      savedRrlsResult.error,
      searchesTodayResult.error,
      searchesLast7DaysResult.error,
      searchesLast5MinResult.error,
      searchesLastHourResult.error,
      recentUsersResult.error,
      activeUsersRowsResult.error,
      searchesRowsResult.error,
      signupsRowsResult.error,
      savedRowsResult.error,
    ]

    if (coreErrors.some(isMissingRelationError)) {
      return NextResponse.json(
        {
          mode: "setup",
          viewerEmail: user.email ?? "",
        },
        { status: 200 }
      )
    }

    const firstError = coreErrors.find(Boolean)
    if (firstError) {
      return NextResponse.json({ error: firstError.message || "Unable to load monitoring data" }, { status: 500 })
    }

    const activeUsersRows = (activeUsersRowsResult.data ?? []) as Array<Record<string, unknown>>
    const activeUsersLast30Days = new Set(activeUsersRows.map((row) => getText(row.user_id)).filter(Boolean)).size

    const softDailyLimit = 250
    const softWeeklyLimit = 1500

    const searchesToday = getCount(searchesTodayResult.count)
    const searchesLast7Days = getCount(searchesLast7DaysResult.count)
    const totalUsers = getCount(totalUsersResult.count)

    const dailyUtilizationPercent = softDailyLimit > 0 ? Math.min(999, Math.round((searchesToday / softDailyLimit) * 100)) : 0
    const weeklyUtilizationPercent = softWeeklyLimit > 0 ? Math.min(999, Math.round((searchesLast7Days / softWeeklyLimit) * 100)) : 0

    const dayFormatter = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" })
    const hourFormatter = new Intl.DateTimeFormat("en-PH", { hour: "numeric" })

    const series =
      detail === "full"
        ? {
            searches14d: bucketize({
              rows: (searchesRowsResult.data ?? []) as Array<Record<string, unknown>>,
              timestampKey: "searched_at",
              bucketCount: 14,
              bucketMs: 24 * 60 * 60 * 1000,
              startMs: Date.parse(fourteenDaysAgoIso),
              formatter: (date) => dayFormatter.format(date),
            }),
            searches24h: bucketize({
              rows: (searchesRowsResult.data ?? []) as Array<Record<string, unknown>>,
              timestampKey: "searched_at",
              bucketCount: 24,
              bucketMs: 60 * 60 * 1000,
              startMs: Date.parse(dayAgoIso),
              formatter: (date) => hourFormatter.format(date),
            }),
            signups14d: bucketize({
              rows: (signupsRowsResult.data ?? []) as Array<Record<string, unknown>>,
              timestampKey: "created_at",
              bucketCount: 14,
              bucketMs: 24 * 60 * 60 * 1000,
              startMs: Date.parse(fourteenDaysAgoIso),
              formatter: (date) => dayFormatter.format(date),
            }),
            savedRrl14d: bucketize({
              rows: (savedRowsResult.data ?? []) as Array<Record<string, unknown>>,
              timestampKey: "created_at",
              bucketCount: 14,
              bucketMs: 24 * 60 * 60 * 1000,
              startMs: Date.parse(fourteenDaysAgoIso),
              formatter: (date) => dayFormatter.format(date),
            }),
          }
        : null

    return NextResponse.json({
      mode: "ready",
      updatedAt: now.toISOString(),
      viewerEmail: user.email ?? "",
      viewerName: getText(adminResult.data.full_name, getText(adminResult.data.email, "Admin")),
      summary: {
        totalUsers,
        activeUsersLast30Days,
        searchesToday,
        searchesLast7Days,
        searchesLastHour: getCount(searchesLastHourResult.count),
        searchesLast5Min: getCount(searchesLast5MinResult.count),
        savedRrls: getCount(savedRrlsResult.count),
        openFeedback: getCount(openFeedbackResult.count),
      },
      llm: {
        primaryProvider: "Cloudflare Workers AI",
        primaryModel: process.env.CLOUDFLARE_AI_MODEL?.trim() || "@cf/meta/llama-3.1-8b-instruct-fast",
        fallbackProvider: "OpenRouter",
        fallbackModel: process.env.OPENROUTER_MODEL?.trim() || "openrouter/free",
        softDailyLimit,
        softWeeklyLimit,
        dailyUtilizationPercent,
        weeklyUtilizationPercent,
      },
      recentUsers: ((recentUsersResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        id: getText(row.id),
        email: getText(row.email, "No email"),
        name: getText(row.name, "Unnamed user"),
        createdAt: getText(row.created_at),
      })),
      series,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
