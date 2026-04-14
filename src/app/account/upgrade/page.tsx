"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Check, Sparkles } from "lucide-react"

import { ChatLayout } from "@/components/workspace/chat-layout"
import { Button } from "@/components/ui/button"
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  formatPlanPricePhp,
  getPlanFeatureHighlights,
  type SubscriptionPlan,
} from "@/lib/subscription-data"

function mapUpgradeCards(plans: SubscriptionPlan[], currentPlanCode: string) {
  return plans.map((plan) => ({
    code: plan.code,
    name: plan.name,
    price: formatPlanPricePhp(plan.pricePhp),
    description: plan.description,
    features: getPlanFeatureHighlights(plan),
    current: plan.code === currentPlanCode,
  }))
}

function UpgradePlanPageContent() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_SUBSCRIPTION_PLANS)
  const [currentPlanCode, setCurrentPlanCode] = useState("free")

  useEffect(() => {
    let active = true

    const loadPlans = async () => {
      try {
        const response = await fetch("/api/subscription-plans", { cache: "no-store" })
        const payload = (await response.json()) as {
          plans?: SubscriptionPlan[]
          currentPlanCode?: string
        }

        if (!active || !response.ok) {
          return
        }

        if (payload.plans && payload.plans.length > 0) {
          setPlans(payload.plans)
        }

        if (payload.currentPlanCode) {
          setCurrentPlanCode(payload.currentPlanCode)
        }
      } catch {
        // Keep local fallback plans if the database is not ready yet.
      }
    }

    void loadPlans()

    return () => {
      active = false
    }
  }, [])

  const cards = useMemo(
    () => mapUpgradeCards(plans, currentPlanCode),
    [currentPlanCode, plans]
  )

  const currentPlanName = cards.find((plan) => plan.current)?.name || "Free"

  return (
    <ChatLayout activePage="account">
      <div className="mx-auto flex min-h-full w-full max-w-5xl items-center px-4 py-10 sm:px-6">
        <div className="w-full">
          <div className="mb-8 text-center">
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/80 px-4 py-1.5 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              Current plan: {currentPlanName}
            </p>
            <h1 className="text-4xl font-bold tracking-tight text-slate-950">Upgrade plan</h1>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-500">
              Choose the plan that fits your workload, then connect billing later when you are ready.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {cards.map((plan) => (
              <div
                key={plan.code}
                className={plan.current
                  ? "rounded-[24px] border border-indigo-500/30 bg-gradient-to-b from-indigo-600 to-violet-700 p-7 text-white shadow-[0_20px_50px_rgba(99,102,241,0.2)]"
                  : "rounded-[24px] border border-slate-200/80 bg-white p-7 shadow-[0_12px_32px_rgba(15,23,42,0.06)]"}
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className={plan.current ? "text-xl font-bold" : "text-xl font-bold text-slate-950"}>{plan.name}</h2>
                  {plan.current ? (
                    <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white">
                      Current
                    </span>
                  ) : null}
                </div>

                <p className={plan.current ? "mt-5 text-4xl font-bold" : "mt-5 text-4xl font-bold text-slate-950"}>
                  {plan.price}
                </p>
                <p className={plan.current ? "mt-3 text-sm leading-7 text-indigo-100" : "mt-3 text-sm leading-7 text-slate-500"}>
                  {plan.description}
                </p>

                <div className="mt-5 space-y-3">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex items-start gap-3">
                      <div className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${plan.current ? "bg-white/15" : "bg-indigo-50"}`}>
                        <Check className={`h-3 w-3 ${plan.current ? "text-white" : "text-indigo-600"}`} />
                      </div>
                      <p className={plan.current ? "text-sm text-indigo-100" : "text-sm text-slate-600"}>
                        {feature}
                      </p>
                    </div>
                  ))}
                </div>

                <Button
                  className={plan.current
                    ? "mt-6 h-11 w-full rounded-xl bg-white text-indigo-700 font-semibold hover:bg-indigo-50 shadow-lg shadow-black/10 border-0"
                    : "mt-6 h-11 w-full rounded-xl font-semibold"}
                  disabled={plan.current}
                >
                  {plan.current ? "Current plan" : "Choose plan"}
                </Button>
              </div>
            ))}
          </div>

          <div className="mt-8 flex justify-center">
            <Button variant="outline" className="rounded-xl" asChild>
              <Link href="/search">Back to workspace</Link>
            </Button>
          </div>
        </div>
      </div>
    </ChatLayout>
  )
}

export default function UpgradePlanPage() {
  return (
    <Suspense fallback={null}>
      <UpgradePlanPageContent />
    </Suspense>
  )
}
