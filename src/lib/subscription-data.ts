export const BILLING_INTERVAL_OPTIONS = ["month", "year", "lifetime"] as const

export const SUBSCRIPTION_STATUS_OPTIONS = [
  "trialing",
  "active",
  "past_due",
  "canceled",
  "expired",
  "paused",
] as const

export type BillingInterval = (typeof BILLING_INTERVAL_OPTIONS)[number]
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUS_OPTIONS)[number]

export type SubscriptionPlan = {
  code: string
  name: string
  description: string
  pricePhp: number
  billingInterval: BillingInterval
  searchLimit: number | null
  rrlLimit: number | null
  savedDraftLimit: number | null
  features: string[]
  isActive: boolean
  createdAt: string | null
  updatedAt: string | null
}

export type SubscriptionRecord = {
  id: string
  userId: string
  userName: string
  userEmail: string
  planCode: string
  planName: string
  status: string
  amountPhp: number
  billingInterval: BillingInterval
  currentPeriodStart: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  createdAt: string | null
  updatedAt: string | null
}

type SubscriptionProfile = {
  name?: string | null
  email?: string | null
}

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
})

function getText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

function getNumber(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return null
  }

  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : null
}

function getBoolean(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback
}

function isBillingInterval(value: string): value is BillingInterval {
  return (BILLING_INTERVAL_OPTIONS as readonly string[]).includes(value)
}

function parseBillingInterval(value: unknown): BillingInterval {
  const normalized = getText(value, "month").toLowerCase()
  return isBillingInterval(normalized) ? normalized : "month"
}

function parseFeatures(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .map((entry) => getText(entry))
      .filter(Boolean)
  }

  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) {
        return parsed
          .map((entry) => getText(entry))
          .filter(Boolean)
      }
    } catch {
      return value
        .split(/\r?\n|,/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    }
  }

  return [] as string[]
}

export function formatPlanPricePhp(value: number) {
  return pesoFormatter.format(value)
}

export function billingIntervalLabel(interval: BillingInterval, prefix = "/ ") {
  if (interval === "lifetime") {
    return "one-time"
  }

  return `${prefix}${interval}`
}

export function isCurrentSubscriptionStatus(status: string) {
  return ["trialing", "active", "past_due", "paused"].includes(status)
}

export function linesToFeatures(value: string) {
  return value
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

export function featuresToLines(features: string[]) {
  return features.join("\n")
}

export function getPlanFeatureHighlights(plan: Pick<SubscriptionPlan, "features" | "searchLimit" | "rrlLimit" | "savedDraftLimit">) {
  if (plan.features.length > 0) {
    return plan.features
  }

  const fallbackFeatures: string[] = []

  fallbackFeatures.push(
    plan.searchLimit === null ? "Unlimited AI searches" : `${plan.searchLimit} AI searches`
  )
  fallbackFeatures.push(
    plan.rrlLimit === null ? "Unlimited RRL drafts" : `${plan.rrlLimit} RRL drafts`
  )
  fallbackFeatures.push(
    plan.savedDraftLimit === null ? "Unlimited saved drafts" : `${plan.savedDraftLimit} saved drafts`
  )

  return fallbackFeatures
}

export function sortSubscriptionPlans(plans: SubscriptionPlan[]) {
  return [...plans].sort((left, right) => {
    if (left.pricePhp !== right.pricePhp) {
      return left.pricePhp - right.pricePhp
    }

    return left.name.localeCompare(right.name)
  })
}

export function parseSubscriptionPlanRow(row: Record<string, unknown>): SubscriptionPlan {
  return {
    code: getText(row.code),
    name: getText(row.name, "Untitled plan"),
    description: getText(row.description, "No description yet."),
    pricePhp: getNumber(row.price_php) ?? 0,
    billingInterval: parseBillingInterval(row.billing_interval),
    searchLimit: getNumber(row.search_limit),
    rrlLimit: getNumber(row.rrl_limit),
    savedDraftLimit: getNumber(row.saved_draft_limit),
    features: parseFeatures(row.features),
    isActive: getBoolean(row.is_active, true),
    createdAt: getText(row.created_at) || null,
    updatedAt: getText(row.updated_at) || null,
  }
}

export function parseSubscriptionRecordRow(
  row: Record<string, unknown>,
  profile?: SubscriptionProfile | null
): SubscriptionRecord {
  return {
    id: getText(row.id),
    userId: getText(row.user_id),
    userName: getText(profile?.name, "Unknown user"),
    userEmail: getText(profile?.email, "No email"),
    planCode: getText(row.plan_code, "free"),
    planName: getText(row.plan_name, "Unknown plan"),
    status: getText(row.status, "inactive"),
    amountPhp: getNumber(row.amount_php) ?? 0,
    billingInterval: parseBillingInterval(row.billing_interval),
    currentPeriodStart: getText(row.current_period_start) || null,
    currentPeriodEnd: getText(row.current_period_end) || null,
    cancelAtPeriodEnd: getBoolean(row.cancel_at_period_end, false),
    createdAt: getText(row.created_at) || null,
    updatedAt: getText(row.updated_at) || null,
  }
}

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    code: "free",
    name: "Free",
    description: "A good starting point for trying the product.",
    pricePhp: 0,
    billingInterval: "month",
    searchLimit: 25,
    rrlLimit: 5,
    savedDraftLimit: 5,
    features: ["Limited AI searches", "Basic RRL generation", "APA references"],
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    code: "plus",
    name: "Plus",
    description: "Best for students working on a real thesis or capstone.",
    pricePhp: 99,
    billingInterval: "month",
    searchLimit: 250,
    rrlLimit: 40,
    savedDraftLimit: 50,
    features: ["More AI searches", "More saved drafts", "Better monthly usage"],
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    code: "premium",
    name: "Premium",
    description: "For heavier research workflows and near-unlimited use.",
    pricePhp: 499,
    billingInterval: "month",
    searchLimit: null,
    rrlLimit: null,
    savedDraftLimit: null,
    features: ["Very high or unlimited usage", "Unlimited saved drafts", "Priority features"],
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
]
