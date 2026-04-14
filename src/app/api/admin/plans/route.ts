import { NextResponse } from "next/server"
import { getAdminSession, isMissingRelationError } from "@/lib/admin-auth"
import {
  BILLING_INTERVAL_OPTIONS,
  linesToFeatures,
  parseSubscriptionPlanRow,
  sortSubscriptionPlans,
} from "@/lib/subscription-data"

export const dynamic = "force-dynamic"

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

function normalizePlanCode(value: unknown) {
  return getText(value)
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
}

function getFeatures(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((entry) => getText(entry)).filter(Boolean)
  }

  if (typeof value === "string") {
    return linesToFeatures(value)
  }

  return [] as string[]
}

function parsePlanPayload(payload: unknown, { requireCode }: { requireCode: boolean }) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid plan payload.")
  }

  const record = payload as Record<string, unknown>
  const code = normalizePlanCode(record.code)
  const name = getText(record.name)
  const description = getText(record.description)
  const pricePhp = getOptionalNumber(record.pricePhp)
  const billingInterval = getText(record.billingInterval, "month").toLowerCase()

  if (requireCode && !code) {
    throw new Error("Plan code is required.")
  }

  if (requireCode && !/^[a-z0-9][a-z0-9_-]*$/.test(code)) {
    throw new Error("Plan code can only use lowercase letters, numbers, hyphens, and underscores.")
  }

  if (!name) {
    throw new Error("Plan name is required.")
  }

  if (pricePhp === null || pricePhp < 0) {
    throw new Error("Plan price must be 0 or higher.")
  }

  if (!(BILLING_INTERVAL_OPTIONS as readonly string[]).includes(billingInterval)) {
    throw new Error("Billing interval must be month, year, or lifetime.")
  }

  return {
    code,
    name,
    description,
    price_php: pricePhp,
    billing_interval: billingInterval,
    search_limit: getOptionalNumber(record.searchLimit),
    rrl_limit: getOptionalNumber(record.rrlLimit),
    saved_draft_limit: getOptionalNumber(record.savedDraftLimit),
    features: getFeatures(record.features),
    is_active: getBoolean(record.isActive, true),
  }
}

async function loadPlans() {
  const adminSession = await getAdminSession()

  if (!adminSession.ok) {
    return adminSession
  }

  const plansResult = await adminSession.supabase
    .from("subscription_plans")
    .select(
      "code, name, description, price_php, billing_interval, search_limit, rrl_limit, saved_draft_limit, features, is_active, created_at, updated_at"
    )
    .order("price_php", { ascending: true })

  if (isMissingRelationError(plansResult.error)) {
    return {
      ok: false as const,
      status: 501 as const,
      error: "The `subscription_plans` table is not available yet.",
    }
  }

  if (plansResult.error) {
    throw new Error(plansResult.error.message || "Unable to load plans.")
  }

  return {
    ok: true as const,
    plans: sortSubscriptionPlans(
      ((plansResult.data ?? []) as Array<Record<string, unknown>>).map((row) =>
        parseSubscriptionPlanRow(row)
      )
    ),
    supabase: adminSession.supabase,
  }
}

export async function GET() {
  try {
    const result = await loadPlans()

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({ plans: result.plans })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load plans."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const adminSession = await getAdminSession()

    if (!adminSession.ok) {
      return NextResponse.json({ error: adminSession.error }, { status: adminSession.status })
    }

    const payload = parsePlanPayload(await req.json(), { requireCode: true })
    const result = await adminSession.supabase
      .from("subscription_plans")
      .insert(payload)
      .select(
        "code, name, description, price_php, billing_interval, search_limit, rrl_limit, saved_draft_limit, features, is_active, created_at, updated_at"
      )
      .single()

    if (isMissingRelationError(result.error)) {
      return NextResponse.json(
        { error: "The `subscription_plans` table is not available yet." },
        { status: 501 }
      )
    }

    if (result.error) {
      return NextResponse.json(
        { error: result.error.message || "Unable to create the plan." },
        { status: 400 }
      )
    }

    return NextResponse.json({
      plan: parseSubscriptionPlanRow((result.data ?? {}) as Record<string, unknown>),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create the plan."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

export async function PATCH(req: Request) {
  try {
    const adminSession = await getAdminSession()

    if (!adminSession.ok) {
      return NextResponse.json({ error: adminSession.error }, { status: adminSession.status })
    }

    const payload = parsePlanPayload(await req.json(), { requireCode: true })
    const result = await adminSession.supabase
      .from("subscription_plans")
      .update({
        name: payload.name,
        description: payload.description,
        price_php: payload.price_php,
        billing_interval: payload.billing_interval,
        search_limit: payload.search_limit,
        rrl_limit: payload.rrl_limit,
        saved_draft_limit: payload.saved_draft_limit,
        features: payload.features,
        is_active: payload.is_active,
      })
      .eq("code", payload.code)
      .select(
        "code, name, description, price_php, billing_interval, search_limit, rrl_limit, saved_draft_limit, features, is_active, created_at, updated_at"
      )
      .single()

    if (isMissingRelationError(result.error)) {
      return NextResponse.json(
        { error: "The `subscription_plans` table is not available yet." },
        { status: 501 }
      )
    }

    if (result.error) {
      return NextResponse.json(
        { error: result.error.message || "Unable to update the plan." },
        { status: 400 }
      )
    }

    return NextResponse.json({
      plan: parseSubscriptionPlanRow((result.data ?? {}) as Record<string, unknown>),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update the plan."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
