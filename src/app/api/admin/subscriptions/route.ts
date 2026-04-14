import { NextResponse } from "next/server"
import { getAdminSession, isMissingRelationError } from "@/lib/admin-auth"
import {
  BILLING_INTERVAL_OPTIONS,
  SUBSCRIPTION_STATUS_OPTIONS,
  parseSubscriptionRecordRow,
} from "@/lib/subscription-data"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

type AdminSupabaseClient = Awaited<ReturnType<typeof createClient>>

function getText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

function getOptionalNumber(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return null
  }

  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : null
}

function getBoolean(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback
}

function parseIsoDate(value: unknown, fieldLabel: string) {
  const text = getText(value)
  if (!text) {
    return null
  }

  const parsed = new Date(text)
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`${fieldLabel} must be a valid date.`)
  }

  return parsed.toISOString()
}

function parseSubscriptionPayload(payload: unknown, { requireUserEmail }: { requireUserEmail: boolean }) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid subscription payload.")
  }

  const record = payload as Record<string, unknown>
  const id = getText(record.id)
  const userEmail = getText(record.userEmail).toLowerCase()
  const planCode = getText(record.planCode).toLowerCase()
  const status = getText(record.status, "active").toLowerCase()
  const billingInterval = getText(record.billingInterval, "").toLowerCase()
  const amountPhp = getOptionalNumber(record.amountPhp)

  if (requireUserEmail && !userEmail) {
    throw new Error("User email is required.")
  }

  if (!planCode) {
    throw new Error("Plan is required.")
  }

  if (!(SUBSCRIPTION_STATUS_OPTIONS as readonly string[]).includes(status)) {
    throw new Error("Subscription status is invalid.")
  }

  if (billingInterval && !(BILLING_INTERVAL_OPTIONS as readonly string[]).includes(billingInterval)) {
    throw new Error("Billing interval must be month, year, or lifetime.")
  }

  if (amountPhp !== null && amountPhp < 0) {
    throw new Error("Amount must be 0 or higher.")
  }

  return {
    id,
    userEmail,
    planCode,
    status,
    billingInterval,
    amountPhp,
    currentPeriodStart: parseIsoDate(record.currentPeriodStart, "Current period start"),
    currentPeriodEnd: parseIsoDate(record.currentPeriodEnd, "Current period end"),
    cancelAtPeriodEnd: getBoolean(record.cancelAtPeriodEnd, false),
  }
}

async function loadPlanDefaults(
  supabase: AdminSupabaseClient,
  planCode: string
) {
  const planResult = await supabase
    .from("subscription_plans")
    .select("code, name, price_php, billing_interval")
    .eq("code", planCode)
    .maybeSingle()

  if (isMissingRelationError(planResult.error)) {
    return {
      ok: false as const,
      status: 501 as const,
      error: "The `subscription_plans` table is not available yet.",
    }
  }

  if (planResult.error) {
    throw new Error(planResult.error.message || "Unable to load the selected plan.")
  }

  if (!planResult.data) {
    return {
      ok: false as const,
      status: 404 as const,
      error: "Selected plan was not found.",
    }
  }

  return {
    ok: true as const,
    plan: planResult.data,
  }
}

async function loadProfileByEmail(
  supabase: AdminSupabaseClient,
  userEmail: string
) {
  const profileResult = await supabase
    .from("profiles")
    .select("id, email, name")
    .eq("email", userEmail)
    .maybeSingle()

  if (profileResult.error) {
    throw new Error(profileResult.error.message || "Unable to find that user.")
  }

  if (!profileResult.data) {
    return {
      ok: false as const,
      status: 404 as const,
      error: "No profile matches that email address.",
    }
  }

  return {
    ok: true as const,
    profile: profileResult.data,
  }
}

async function buildSubscriptionList(
  supabase: AdminSupabaseClient
) {
  const subscriptionsResult = await supabase
    .from("subscriptions")
    .select(
      "id, user_id, plan_name, plan_code, status, amount_php, billing_interval, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at"
    )
    .order("updated_at", { ascending: false })
    .limit(50)

  if (isMissingRelationError(subscriptionsResult.error)) {
    return {
      ok: false as const,
      status: 501 as const,
      error: "The `subscriptions` table is not available yet.",
    }
  }

  if (subscriptionsResult.error) {
    throw new Error(subscriptionsResult.error.message || "Unable to load subscriptions.")
  }

  const rows = (subscriptionsResult.data ?? []) as Array<Record<string, unknown>>
  const userIds = Array.from(new Set(rows.map((row) => getText(row.user_id)).filter(Boolean)))
  const profilesResult =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, email, name")
          .in("id", userIds)
      : {
          data: [] as Array<Record<string, unknown>>,
          error: null as { code?: string | null; message?: string | null } | null,
        }

  if (profilesResult.error) {
    throw new Error(profilesResult.error.message || "Unable to load subscription users.")
  }

  const profileMap = new Map(
    ((profilesResult.data ?? []) as Array<Record<string, unknown>>).map((row) => [
      getText(row.id),
      {
        email: getText(row.email, "No email"),
        name: getText(row.name, "Unknown user"),
      },
    ])
  )

  return {
    ok: true as const,
    subscriptions: rows.map((row) =>
      parseSubscriptionRecordRow(row, profileMap.get(getText(row.user_id)))
    ),
  }
}

export async function GET() {
  try {
    const adminSession = await getAdminSession()

    if (!adminSession.ok) {
      return NextResponse.json({ error: adminSession.error }, { status: adminSession.status })
    }

    const result = await buildSubscriptionList(adminSession.supabase)
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({ subscriptions: result.subscriptions })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load subscriptions."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const adminSession = await getAdminSession()

    if (!adminSession.ok) {
      return NextResponse.json({ error: adminSession.error }, { status: adminSession.status })
    }

    const payload = parseSubscriptionPayload(await req.json(), { requireUserEmail: true })
    const planResult = await loadPlanDefaults(adminSession.supabase, payload.planCode)
    if (!planResult.ok) {
      return NextResponse.json({ error: planResult.error }, { status: planResult.status })
    }

    const profileResult = await loadProfileByEmail(adminSession.supabase, payload.userEmail)
    if (!profileResult.ok) {
      return NextResponse.json({ error: profileResult.error }, { status: profileResult.status })
    }

    const currentPeriodStart = payload.currentPeriodStart ?? new Date().toISOString()
    const result = await adminSession.supabase
      .from("subscriptions")
      .insert({
        user_id: profileResult.profile.id,
        plan_code: planResult.plan.code,
        plan_name: planResult.plan.name,
        status: payload.status,
        amount_php: payload.amountPhp ?? Number(planResult.plan.price_php ?? 0),
        billing_interval: payload.billingInterval || planResult.plan.billing_interval || "month",
        started_at: currentPeriodStart,
        current_period_start: currentPeriodStart,
        current_period_end: payload.currentPeriodEnd,
        cancel_at_period_end: payload.cancelAtPeriodEnd,
      })
      .select(
        "id, user_id, plan_name, plan_code, status, amount_php, billing_interval, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at"
      )
      .single()

    if (isMissingRelationError(result.error)) {
      return NextResponse.json(
        { error: "The `subscriptions` table is not available yet." },
        { status: 501 }
      )
    }

    if (result.error) {
      return NextResponse.json(
        { error: result.error.message || "Unable to create the subscription." },
        { status: 400 }
      )
    }

    return NextResponse.json({
      subscription: parseSubscriptionRecordRow(
        (result.data ?? {}) as Record<string, unknown>,
        profileResult.profile
      ),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create the subscription."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

export async function PATCH(req: Request) {
  try {
    const adminSession = await getAdminSession()

    if (!adminSession.ok) {
      return NextResponse.json({ error: adminSession.error }, { status: adminSession.status })
    }

    const payload = parseSubscriptionPayload(await req.json(), { requireUserEmail: false })
    if (!payload.id) {
      return NextResponse.json({ error: "Subscription id is required." }, { status: 400 })
    }

    const planResult = await loadPlanDefaults(adminSession.supabase, payload.planCode)
    if (!planResult.ok) {
      return NextResponse.json({ error: planResult.error }, { status: planResult.status })
    }

    const currentPeriodStart = payload.currentPeriodStart ?? new Date().toISOString()
    const result = await adminSession.supabase
      .from("subscriptions")
      .update({
        plan_code: planResult.plan.code,
        plan_name: planResult.plan.name,
        status: payload.status,
        amount_php: payload.amountPhp ?? Number(planResult.plan.price_php ?? 0),
        billing_interval: payload.billingInterval || planResult.plan.billing_interval || "month",
        current_period_start: currentPeriodStart,
        current_period_end: payload.currentPeriodEnd,
        cancel_at_period_end: payload.cancelAtPeriodEnd,
      })
      .eq("id", payload.id)
      .select(
        "id, user_id, plan_name, plan_code, status, amount_php, billing_interval, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at"
      )
      .single()

    if (isMissingRelationError(result.error)) {
      return NextResponse.json(
        { error: "The `subscriptions` table is not available yet." },
        { status: 501 }
      )
    }

    if (result.error) {
      return NextResponse.json(
        { error: result.error.message || "Unable to update the subscription." },
        { status: 400 }
      )
    }

    const profileResult = await adminSession.supabase
      .from("profiles")
      .select("id, email, name")
      .eq("id", getText(result.data?.user_id))
      .maybeSingle()

    if (profileResult.error) {
      throw new Error(profileResult.error.message || "Unable to load subscription user details.")
    }

    return NextResponse.json({
      subscription: parseSubscriptionRecordRow(
        (result.data ?? {}) as Record<string, unknown>,
        profileResult.data
      ),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update the subscription."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
