import { AdminShell } from "@/components/admin/admin-shell"
import {
  AdminEmptyState,
  AdminPanel,
} from "@/components/admin/admin-page"
import { SubscriptionsManager } from "@/components/admin/subscriptions-manager"
import { getAdminDashboardData } from "@/lib/admin-dashboard"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function getText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

async function getAllUsersWithPlans() {
  const supabase = await createClient()

  // Fetch all profiles
  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, email, name, created_at")
    .order("created_at", { ascending: false })

  if (profilesError) {
    return { error: profilesError.message, users: [] }
  }

  const userIds = (profiles ?? []).map((p) => p.id).filter(Boolean)

  // Fetch subscriptions for these users
  const { data: subscriptions } = await supabase
    .from("subscriptions")
    .select("user_id, plan_code, plan_name, status, amount_php, billing_interval, current_period_end, updated_at")
    .in("user_id", userIds)
    .order("updated_at", { ascending: false })

  // Map latest subscription per user
  const latestSubByUser = new Map()
  for (const sub of subscriptions ?? []) {
    if (!latestSubByUser.has(sub.user_id)) {
      latestSubByUser.set(sub.user_id, sub)
    }
  }

  // Combine data
  const usersWithPlans = (profiles ?? []).map((profile) => {
    const sub = latestSubByUser.get(profile.id)
    return {
      id: profile.id,
      email: getText(profile.email, "No email"),
      name: getText(profile.name, "Unnamed user"),
      createdAt: getText(profile.created_at),
      planCode: sub?.plan_code || "free",
      planName: sub?.plan_name || "Free Plan",
      status: sub?.status || "inactive",
      amountPhp: sub?.amount_php || 0,
      billingInterval: sub?.billing_interval || "month",
      currentPeriodEnd: sub?.current_period_end || null,
      hasSubscription: !!sub,
    }
  })

  return { users: usersWithPlans, error: null }
}

export default async function AdminSubscriptionsPage() {
  const dashboard = await getAdminDashboardData()
  const usersData = dashboard.mode === "ready" ? await getAllUsersWithPlans() : { users: [], error: null }

  return (
    <AdminShell
      title="Subscriptions"
      viewerName={dashboard.mode === "ready" ? dashboard.viewerName : undefined}
      viewerEmail={dashboard.viewerEmail}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {dashboard.mode === "ready" ? (
          <SubscriptionsManager
            hasPlans={dashboard.hasPlans}
            hasSubscriptions={dashboard.hasSubscriptions}
            initialPlans={dashboard.plans}
            initialUsers={usersData.users}
            usersError={usersData.error}
          />
        ) : null}

        {dashboard.mode === "setup" ? (
          <AdminPanel title="Admin setup required">
            <AdminEmptyState message="Admin tables are not available yet. Create the `admin_users` record for this account to enable subscription management." />
          </AdminPanel>
        ) : null}
      </div>
    </AdminShell>
  )
}
