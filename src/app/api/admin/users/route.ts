import { NextResponse } from "next/server"
import { getAdminSession, isMissingRelationError } from "@/lib/admin-auth"

export const dynamic = "force-dynamic"

function getText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

function getNumber(value: unknown, fallback = 0) {
  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : fallback
}

export async function GET(req: Request) {
  try {
    const adminSession = await getAdminSession()

    if (!adminSession.ok) {
      return NextResponse.json({ error: adminSession.error }, { status: adminSession.status })
    }

    const url = new URL(req.url)
    const query = (url.searchParams.get("query") || "").trim()
    const page = Math.max(1, Math.floor(getNumber(url.searchParams.get("page"), 1)))
    const pageSize = Math.min(50, Math.max(5, Math.floor(getNumber(url.searchParams.get("pageSize"), 20))))
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1

    let request = adminSession.supabase
      .from("profiles")
      .select("id, email, name, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to)

    if (query) {
      const escaped = query.replace(/%/g, "\\%").replace(/_/g, "\\_")
      request = request.or(`email.ilike.%${escaped}%,name.ilike.%${escaped}%`)
    }

    const result = await request

    if (isMissingRelationError(result.error)) {
      return NextResponse.json({ error: "Profiles table not available" }, { status: 501 })
    }

    if (result.error) {
      return NextResponse.json({ error: result.error.message || "Failed to load users" }, { status: 500 })
    }

    const rows = (result.data ?? []) as Array<Record<string, unknown>>
    const userIds = rows.map((row) => getText(row.id)).filter(Boolean)

    const [subscriptionsResult, adminUsersResult] = await Promise.all([
      userIds.length > 0
        ? adminSession.supabase
            .from("subscriptions")
            .select("user_id, plan_code, status, current_period_end, updated_at")
            .in("user_id", userIds)
            .order("current_period_end", { ascending: false, nullsFirst: false })
            .order("updated_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      userIds.length > 0
        ? adminSession.supabase
            .from("admin_users")
            .select("id")
            .in("id", userIds)
        : Promise.resolve({ data: [], error: null }),
    ])

    if (subscriptionsResult.error && !isMissingRelationError(subscriptionsResult.error)) {
      return NextResponse.json(
        { error: subscriptionsResult.error.message || "Failed to load subscription data" },
        { status: 500 }
      )
    }

    if (adminUsersResult.error && !isMissingRelationError(adminUsersResult.error)) {
      return NextResponse.json(
        { error: adminUsersResult.error.message || "Failed to load admin data" },
        { status: 500 }
      )
    }

    const latestSubscriptionByUser = new Map<string, { planCode: string; status: string }>()
    for (const row of ((subscriptionsResult.data ?? []) as Array<Record<string, unknown>>)) {
      const userId = getText(row.user_id)
      if (!userId || latestSubscriptionByUser.has(userId)) {
        continue
      }

      latestSubscriptionByUser.set(userId, {
        planCode: getText(row.plan_code, "free"),
        status: getText(row.status, "inactive"),
      })
    }

    const adminIds = new Set(
      ((adminUsersResult.data ?? []) as Array<Record<string, unknown>>).map((row) => getText(row.id))
    )

    return NextResponse.json({
      page,
      pageSize,
      total: typeof result.count === "number" ? result.count : 0,
      items: rows.map((row) => ({
        id: getText(row.id),
        email: getText(row.email, "No email"),
        name: getText(row.name, "Unnamed user"),
        createdAt: getText(row.created_at),
        plan: latestSubscriptionByUser.get(getText(row.id))?.planCode || "free",
        status: latestSubscriptionByUser.get(getText(row.id))?.status || "inactive",
        provider: "email",
        role: adminIds.has(getText(row.id)) ? "admin" : "user",
      })),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
