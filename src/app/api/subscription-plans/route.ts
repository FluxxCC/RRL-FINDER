import { NextResponse } from "next/server"
import { isMissingRelationError } from "@/lib/admin-auth"
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  isCurrentSubscriptionStatus,
  parseSubscriptionPlanRow,
  sortSubscriptionPlans,
} from "@/lib/subscription-data"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function fallbackResponse(error?: string) {
  return NextResponse.json({
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    currentPlanCode: "free",
    fallback: true,
    error,
  })
}

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const plansResult = await supabase
      .from("subscription_plans")
      .select(
        "code, name, description, price_php, billing_interval, search_limit, rrl_limit, saved_draft_limit, features, is_active, created_at, updated_at"
      )
      .eq("is_active", true)
      .order("price_php", { ascending: true })

    if (isMissingRelationError(plansResult.error)) {
      return fallbackResponse()
    }

    if (plansResult.error) {
      return fallbackResponse(plansResult.error.message || "Unable to load plans.")
    }

    const plans = sortSubscriptionPlans(
      ((plansResult.data ?? []) as Array<Record<string, unknown>>).map((row) =>
        parseSubscriptionPlanRow(row)
      )
    )

    let currentPlanCode = "free"

    if (user) {
      const subscriptionResult = await supabase
        .from("subscriptions")
        .select("plan_code, status")
        .eq("user_id", user.id)
        .order("current_period_end", { ascending: false, nullsFirst: false })
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!isMissingRelationError(subscriptionResult.error)) {
        if (subscriptionResult.error) {
          return fallbackResponse(subscriptionResult.error.message || "Unable to load the current plan.")
        }

        const status = typeof subscriptionResult.data?.status === "string" ? subscriptionResult.data.status : ""
        const planCode =
          typeof subscriptionResult.data?.plan_code === "string" ? subscriptionResult.data.plan_code.trim() : ""

        if (planCode && isCurrentSubscriptionStatus(status)) {
          currentPlanCode = planCode
        }
      }
    }

    return NextResponse.json({
      plans,
      currentPlanCode,
      fallback: false,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load plans."
    return fallbackResponse(message)
  }
}
