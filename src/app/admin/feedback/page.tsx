import { MessageSquare, FileText, CheckCircle, Clock, AlertCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { AdminShell } from "@/components/admin/admin-shell"
import {
  AdminCell,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminRow,
  AdminStatusBadge,
  AdminStatGrid,
  AdminTable,
  formatAdminDate,
  formatAdminStatus,
} from "@/components/admin/admin-page"
import { getAdminDashboardData } from "@/lib/admin-dashboard"

export const dynamic = "force-dynamic"

function FeedbackIcon({ category }: { category: string }) {
  const iconClass = "h-4 w-4"
  switch (category.toLowerCase()) {
    case "bug":
      return <AlertCircle className={`${iconClass} text-red-500`} />
    case "feature":
      return <CheckCircle className={`${iconClass} text-emerald-500`} />
    case "general":
    default:
      return <MessageSquare className={`${iconClass} text-indigo-500`} />
  }
}

export default async function AdminFeedbackPage() {
  const dashboard = await getAdminDashboardData()

  const newFeedbackCount = dashboard.mode === "ready"
    ? dashboard.recentFeedback.filter(f => f.status === "new").length
    : 0

  const reviewedFeedbackCount = dashboard.mode === "ready"
    ? dashboard.recentFeedback.filter(f => f.status === "reviewed").length
    : 0

  return (
    <AdminShell
      title="Feedback"
      viewerName={dashboard.mode === "ready" ? dashboard.viewerName : undefined}
      viewerEmail={dashboard.viewerEmail}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Feedback & Insights</h1>
            <p className="mt-1 text-sm text-slate-500">Manage user feedback and monitor feature requests</p>
          </div>
        </div>

        {dashboard.mode === "setup" ? (
          <AdminPanel title="Admin setup required">
            <AdminEmptyState
              message="Admin tables are not available yet. Create the `admin_users` record for this account to enable feedback management."
              icon={<MessageSquare className="h-8 w-8" />}
            />
          </AdminPanel>
        ) : null}

        {dashboard.mode === "ready" ? (
          <>
            <AdminStatGrid
              items={[
                {
                  label: "Total Feedback",
                  value: dashboard.recentFeedback.length.toString(),
                  icon: <MessageSquare className="h-5 w-5" />,
                },
                {
                  label: "New Items",
                  value: newFeedbackCount.toString(),
                  icon: <Clock className="h-5 w-5" />,
                },
                {
                  label: "Reviewed",
                  value: reviewedFeedbackCount.toString(),
                  icon: <CheckCircle className="h-5 w-5" />,
                },
              ]}
            />

            <AdminPanel
              title="Inbox"
              actions={
                <Button className="h-9 rounded-xl text-xs font-bold bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-lg shadow-indigo-500/20 border-0 transition-all">
                  <FileText className="mr-2 h-4 w-4" />
                  Export CSV
                </Button>
              }
            >
              {dashboard.recentFeedback.length > 0 ? (
                <AdminTable columns={["Sender", "Category", "Status", "Message", "Received"]}>
                  {dashboard.recentFeedback.map((feedback) => (
                    <AdminRow key={feedback.id} className="group cursor-pointer">
                      <AdminCell>
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-100 to-violet-100 flex items-center justify-center text-xs font-semibold text-indigo-600">
                            {feedback.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-medium text-slate-900">{feedback.name}</span>
                            <span className="block text-xs text-slate-500">{feedback.email}</span>
                          </div>
                        </div>
                      </AdminCell>
                      <AdminCell>
                        <div className="flex items-center gap-2">
                          <FeedbackIcon category={feedback.category} />
                          <span className="text-sm text-slate-600">{formatAdminStatus(feedback.category)}</span>
                        </div>
                      </AdminCell>
                      <AdminCell>
                        <AdminStatusBadge status={feedback.status} size="sm" />
                      </AdminCell>
                      <AdminCell muted className="max-w-xs truncate">
                        {feedback.message}
                      </AdminCell>
                      <AdminCell>
                        <span className="text-xs font-medium text-slate-500">{formatAdminDate(feedback.createdAt)}</span>
                      </AdminCell>
                    </AdminRow>
                  ))}
                </AdminTable>
              ) : (
                <AdminEmptyState message="No feedback items found." icon={<MessageSquare className="h-8 w-8" />} />
              )}
            </AdminPanel>
          </>
        ) : null}
      </div>
    </AdminShell>
  )
}
