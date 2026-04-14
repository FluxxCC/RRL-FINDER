import "server-only"

import { redirect } from "next/navigation"
import { isMissingRelationError } from "@/lib/admin-auth"
import {
  isCurrentSubscriptionStatus,
  parseSubscriptionPlanRow,
  parseSubscriptionRecordRow,
  type SubscriptionPlan,
  type SubscriptionRecord,
} from "@/lib/subscription-data"
import { createClient } from "@/lib/supabase/server"

type OptionalQueryResult<T> = {
  data: T
  available: boolean
}

export type AdminDashboardSummary = {
  totalUsers: number
  searchesToday: number
  searchesLast7Days: number
  savedRrls: number
  openFeedback: number
  activeUsersLast30Days: number
  activeSubscriptions: number
}

export type AdminDashboardUser = {
  id: string
  email: string
  name: string
  createdAt: string
}

export type AdminDashboardFeedback = {
  id: string
  name: string
  email: string
  category: string
  status: string
  message: string
  createdAt: string
}

export type AdminDashboardSubscription = SubscriptionRecord

export type AdminDashboardPlan = SubscriptionPlan

export type AdminDashboardAnalytics = {
  averageSearchesPerActiveUser: number
  saveRatePercent: number
  feedbackRatePercent: number
}

export type AdminDashboardLlmUsage = {
  primaryProvider: string
  primaryModel: string
  fallbackProvider: string
  fallbackModel: string
  softDailyLimit: number
  softWeeklyLimit: number
  searchesToday: number
  searchesLast7Days: number
  dailyUtilizationPercent: number
  weeklyUtilizationPercent: number
}

export type AdminDashboardData =
  | {
      mode: "setup"
      viewerEmail: string
    }
  | {
      mode: "ready"
      viewerEmail: string
      viewerName: string
      summary: AdminDashboardSummary
      recentUsers: AdminDashboardUser[]
      recentFeedback: AdminDashboardFeedback[]
      recentSubscriptions: AdminDashboardSubscription[]
      plans: AdminDashboardPlan[]
      analytics: AdminDashboardAnalytics
      llmUsage: AdminDashboardLlmUsage
      hasSubscriptions: boolean
      hasPlans: boolean
    }

function getCount(value: number | null | undefined) {
  return typeof value === "number" ? value : 0
}

function getText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

function getPercent(value: number, base: number) {
  if (base <= 0) {
    return 0
  }

  return Math.min(999, Math.round((value / base) * 100))
}

async function runOptionalQuery<T>(
  queryFactory: () => PromiseLike<{
    data: T | null
    error:
      | {
          code?: string | null
          message?: string | null
        }
      | null
  }>
): Promise<OptionalQueryResult<T>> {
  const result = await queryFactory()

  if (isMissingRelationError(result.error)) {
    return {
      data: Array.isArray(result.data) ? ([] as T) : (null as T),
      available: false,
    }
  }

  if (result.error) {
    throw new Error(result.error.message || "Optional admin query failed.")
  }

  return {
    data: (result.data ?? (Array.isArray(result.data) ? [] : null)) as T,
    available: true,
  }
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/admin/login?next=/admin/dashboard")
  }

  const viewerEmail = user.email ?? ""
  const adminResult = await supabase
    .from("admin_users")
    .select("id, email, full_name, is_active")
    .eq("id", user.id)
    .maybeSingle()

  const adminError = adminResult.error
  const adminData = adminResult.data

  if (isMissingRelationError(adminError) || !adminData) {
    return {
      mode: "setup",
      viewerEmail,
    }
  }

  if (adminError) {
    throw new Error(adminError.message)
  }

  if (!adminData.is_active) {
    redirect("/admin/login")
  }

  const now = Date.now()
  const todayIso = new Date(now - 24 * 60 * 60 * 1000).toISOString()
  const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString()
  const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString()

  const [
    totalUsersResult,
    searchesTodayResult,
    searchesLast7DaysResult,
    searchesLast30DaysRowsResult,
    savedRrlsResult,
    openFeedbackResult,
    recentUsersResult,
    recentFeedbackResult,
    subscriptionsResult,
    plansResult,
  ] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("search_history").select("id", { count: "exact", head: true }).gte("searched_at", todayIso),
    supabase.from("search_history").select("id", { count: "exact", head: true }).gte("searched_at", sevenDaysAgo),
    supabase.from("search_history").select("user_id, searched_at").gte("searched_at", thirtyDaysAgo).limit(1000),
    supabase.from("saved_rrls").select("id", { count: "exact", head: true }),
    supabase
      .from("user_feedback")
      .select("id", { count: "exact", head: true })
      .in("status", ["new", "reviewed", "planned"]),
    supabase
      .from("profiles")
      .select("id, email, name, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("user_feedback")
      .select("id, name, email, category, status, message, created_at")
      .order("created_at", { ascending: false })
      .limit(6),
    runOptionalQuery(() =>
      supabase
        .from("subscriptions")
        .select(
          "id, user_id, plan_name, plan_code, status, amount_php, billing_interval, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at"
        )
        .order("updated_at", { ascending: false })
        .limit(50)
    ),
    runOptionalQuery(() =>
      supabase
        .from("subscription_plans")
        .select(
          "code, name, description, price_php, billing_interval, search_limit, rrl_limit, saved_draft_limit, features, is_active, created_at, updated_at"
        )
        .order("price_php", { ascending: true })
        .limit(50)
    ),
  ])

  const coreErrors = [
    totalUsersResult.error,
    searchesTodayResult.error,
    searchesLast7DaysResult.error,
    searchesLast30DaysRowsResult.error,
    savedRrlsResult.error,
    openFeedbackResult.error,
    recentUsersResult.error,
    recentFeedbackResult.error,
  ]

  if (coreErrors.some(isMissingRelationError)) {
    return {
      mode: "setup",
      viewerEmail,
    }
  }

  const firstError = coreErrors.find(Boolean)
  if (firstError) {
    throw new Error(firstError.message || "Unable to load the admin dashboard.")
  }

  const searchesLast30Rows = (searchesLast30DaysRowsResult.data ?? []) as Array<Record<string, unknown>>
  const activeUsersLast30Days = new Set(
    searchesLast30Rows.map((row) => getText(row.user_id)).filter(Boolean)
  ).size

  const recentSubscriptionsRows = (subscriptionsResult.data ?? []) as Array<Record<string, unknown>>
  const planRows = (plansResult.data ?? []) as Array<Record<string, unknown>>
  const subscriptionUserIds = Array.from(
    new Set(recentSubscriptionsRows.map((row) => getText(row.user_id)).filter(Boolean))
  )

  const subscriptionProfiles =
    subscriptionUserIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, email, name")
          .in("id", subscriptionUserIds)
      : {
          data: [] as Array<Record<string, unknown>>,
          error: null as { code?: string | null; message?: string | null } | null,
        }

  if (subscriptionProfiles.error && !isMissingRelationError(subscriptionProfiles.error)) {
    throw new Error(subscriptionProfiles.error.message || "Unable to load subscription user details.")
  }

  const subscriptionProfileMap = new Map(
    ((subscriptionProfiles.data ?? []) as Array<Record<string, unknown>>).map((row) => [
      getText(row.id),
      {
        email: getText(row.email, "No email"),
        name: getText(row.name, "Unknown user"),
      },
    ])
  )

  const parsedSubscriptions = recentSubscriptionsRows.map((row) =>
    parseSubscriptionRecordRow(row, subscriptionProfileMap.get(getText(row.user_id)))
  )
  const parsedPlans = planRows.map((row) => parseSubscriptionPlanRow(row))
  const activeSubscriptions = parsedSubscriptions.filter((subscription) =>
    isCurrentSubscriptionStatus(subscription.status)
  ).length

  const searchesToday = getCount(searchesTodayResult.count)
  const searchesLast7Days = getCount(searchesLast7DaysResult.count)
  const totalUsers = getCount(totalUsersResult.count)
  const savedRrls = getCount(savedRrlsResult.count)
  const openFeedback = getCount(openFeedbackResult.count)

  const softDailyLimit = 250
  const softWeeklyLimit = 1500

  return {
    mode: "ready",
    viewerEmail,
    viewerName: getText(adminData.full_name, getText(adminData.email, "Admin")),
    summary: {
      totalUsers,
      searchesToday,
      searchesLast7Days,
      savedRrls,
      openFeedback,
      activeUsersLast30Days,
      activeSubscriptions,
    },
    recentUsers: ((recentUsersResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: getText(row.id),
      email: getText(row.email, "No email"),
      name: getText(row.name, "Unnamed user"),
      createdAt: getText(row.created_at),
    })),
    recentFeedback: ((recentFeedbackResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: getText(row.id),
      name: getText(row.name, "Anonymous"),
      email: getText(row.email, "No email"),
      category: getText(row.category, "general"),
      status: getText(row.status, "new"),
      message: getText(row.message),
      createdAt: getText(row.created_at),
    })),
    recentSubscriptions: parsedSubscriptions,
    plans: parsedPlans,
    analytics: {
      averageSearchesPerActiveUser:
        activeUsersLast30Days > 0 ? Number((searchesLast7Days / activeUsersLast30Days).toFixed(1)) : 0,
      saveRatePercent: getPercent(savedRrls, totalUsers),
      feedbackRatePercent: getPercent(openFeedback, totalUsers),
    },
    llmUsage: {
      primaryProvider: "Cloudflare Workers AI",
      primaryModel: process.env.CLOUDFLARE_AI_MODEL?.trim() || "@cf/meta/llama-3.1-8b-instruct-fast",
      fallbackProvider: "OpenRouter",
      fallbackModel: process.env.OPENROUTER_MODEL?.trim() || "openrouter/free",
      softDailyLimit,
      softWeeklyLimit,
      searchesToday,
      searchesLast7Days,
      dailyUtilizationPercent: getPercent(searchesToday, softDailyLimit),
      weeklyUtilizationPercent: getPercent(searchesLast7Days, softWeeklyLimit),
    },
    hasSubscriptions: subscriptionsResult.available,
    hasPlans: plansResult.available,
  }
}
