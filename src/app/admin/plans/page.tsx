import { AdminShell } from "@/components/admin/admin-shell"
import {
  AdminEmptyState,
  AdminPanel,
} from "@/components/admin/admin-page"
import { PlansManager } from "@/components/admin/plans-manager"
import { getAdminDashboardData } from "@/lib/admin-dashboard"

export const dynamic = "force-dynamic"

export default async function AdminPlansPage() {
  const dashboard = await getAdminDashboardData()

  return (
    <AdminShell
      title="Plans"
      viewerName={dashboard.mode === "ready" ? dashboard.viewerName : undefined}
      viewerEmail={dashboard.viewerEmail}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subscription Plans</h1>
          <p className="mt-1 text-sm text-slate-500">Manage and configure your pricing plans</p>
        </div>

        {dashboard.mode === "ready" ? (
          <PlansManager hasPlans={dashboard.hasPlans} initialPlans={dashboard.plans} />
        ) : null}

        {dashboard.mode === "setup" ? (
          <AdminPanel title="Admin setup required">
            <AdminEmptyState message="Admin tables are not available yet. Create the `admin_users` record for this account to enable plan management." />
          </AdminPanel>
        ) : null}
      </div>
    </AdminShell>
  )
}
