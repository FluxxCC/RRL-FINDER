"use client"

import { useMemo, useState } from "react"
import { CreditCard, Loader2, PencilLine, Plus, Users, Layers3, CheckCircle, XCircle } from "lucide-react"
import { toast } from "sonner"

import {
  AdminCell,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminRow,
  AdminStatGrid,
  AdminStatusBadge,
  AdminTable,
  formatAdminDate,
  formatAdminPeso,
} from "@/components/admin/admin-page"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  BILLING_INTERVAL_OPTIONS,
  SUBSCRIPTION_STATUS_OPTIONS,
  isCurrentSubscriptionStatus,
  sortSubscriptionPlans,
  type SubscriptionPlan,
  type SubscriptionRecord,
} from "@/lib/subscription-data"

type UserWithPlan = {
  id: string
  email: string
  name: string
  createdAt: string
  planCode: string
  planName: string
  status: string
  amountPhp: number
  billingInterval: string
  currentPeriodEnd: string | null
  hasSubscription: boolean
}

type SubscriptionsManagerProps = {
  hasPlans: boolean
  hasSubscriptions: boolean
  initialPlans: SubscriptionPlan[]
  initialUsers: UserWithPlan[]
  usersError: string | null
}

type SubscriptionFormState = {
  id: string
  userEmail: string
  userName: string
  planCode: string
  status: string
  billingInterval: string
  amountPhp: string
  currentPeriodStart: string
  currentPeriodEnd: string
  cancelAtPeriodEnd: boolean
}

const EMPTY_FORM: SubscriptionFormState = {
  id: "",
  userEmail: "",
  userName: "",
  planCode: "",
  status: "active",
  billingInterval: "month",
  amountPhp: "0",
  currentPeriodStart: "",
  currentPeriodEnd: "",
  cancelAtPeriodEnd: false,
}

function toDateTimeLocalValue(value: string | null) {
  if (!value) {
    return ""
  }

  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return ""
  }

  const localDate = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function sortSubscriptions(subscriptions: SubscriptionRecord[]) {
  return [...subscriptions].sort((left, right) => {
    const leftTime = new Date(left.updatedAt || left.createdAt || 0).getTime()
    const rightTime = new Date(right.updatedAt || right.createdAt || 0).getTime()
    return rightTime - leftTime
  })
}

function toFormState(subscription: SubscriptionRecord): SubscriptionFormState {
  return {
    id: subscription.id,
    userEmail: subscription.userEmail,
    userName: subscription.userName,
    planCode: subscription.planCode,
    status: subscription.status,
    billingInterval: subscription.billingInterval,
    amountPhp: String(subscription.amountPhp),
    currentPeriodStart: toDateTimeLocalValue(subscription.currentPeriodStart),
    currentPeriodEnd: toDateTimeLocalValue(subscription.currentPeriodEnd),
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
  }
}

export function SubscriptionsManager({
  hasPlans,
  hasSubscriptions,
  initialPlans,
  initialUsers,
  usersError,
}: SubscriptionsManagerProps) {
  const [plans] = useState(() => sortSubscriptionPlans(initialPlans))
  const [users, setUsers] = useState(initialUsers)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<SubscriptionFormState>(() => ({
    ...EMPTY_FORM,
    planCode: initialPlans[0]?.code || "",
    billingInterval: initialPlans[0]?.billingInterval || "month",
    amountPhp: String(initialPlans[0]?.pricePhp ?? 0),
  }))
  const [saving, setSaving] = useState(false)

  const activeCount = useMemo(
    () => users.filter((user) => isCurrentSubscriptionStatus(user.status)).length,
    [users]
  )

  const planLookup = useMemo(
    () => new Map(plans.map((plan) => [plan.code, plan])),
    [plans]
  )

  const applyPlanDefaults = (planCode: string) => {
    const plan = planLookup.get(planCode)
    if (!plan) {
      return
    }

    setForm((current) => ({
      ...current,
      planCode,
      billingInterval: plan.billingInterval,
      amountPhp: String(plan.pricePhp),
    }))
  }

  const openCreateDialog = () => {
    const defaultPlan = plans[0]
    setEditingId(null)
    setForm({
      ...EMPTY_FORM,
      planCode: defaultPlan?.code || "",
      billingInterval: defaultPlan?.billingInterval || "month",
      amountPhp: String(defaultPlan?.pricePhp ?? 0),
      currentPeriodStart: toDateTimeLocalValue(new Date().toISOString()),
    })
    setDialogOpen(true)
  }

  const openEditDialog = (user: UserWithPlan) => {
    setEditingId(user.id)
    setForm({
      id: user.id,
      userEmail: user.email,
      userName: user.name,
      planCode: user.planCode,
      status: user.status,
      billingInterval: user.billingInterval,
      amountPhp: String(user.amountPhp),
      currentPeriodStart: toDateTimeLocalValue(new Date().toISOString()),
      currentPeriodEnd: user.currentPeriodEnd ? toDateTimeLocalValue(user.currentPeriodEnd) : "",
      cancelAtPeriodEnd: false,
    })
    setDialogOpen(true)
  }

  const updateForm = <K extends keyof SubscriptionFormState>(key: K, value: SubscriptionFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)

    try {
      const response = await fetch("/api/admin/subscriptions", {
        method: editingId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: form.id,
          userEmail: form.userEmail,
          planCode: form.planCode,
          status: form.status,
          billingInterval: form.billingInterval,
          amountPhp: form.amountPhp,
          currentPeriodStart: form.currentPeriodStart ? new Date(form.currentPeriodStart).toISOString() : null,
          currentPeriodEnd: form.currentPeriodEnd ? new Date(form.currentPeriodEnd).toISOString() : null,
          cancelAtPeriodEnd: form.cancelAtPeriodEnd,
        }),
      })

      const payload = (await response.json()) as {
        error?: string
        subscription?: SubscriptionRecord
      }

      if (!response.ok || !payload.subscription) {
        throw new Error(payload.error || "Unable to save the subscription.")
      }

      const savedSubscription = payload.subscription

      // Update the user in the list with the new plan info
      setUsers((current) =>
        current.map((user) =>
          user.id === savedSubscription.userId
            ? {
                ...user,
                planCode: savedSubscription.planCode,
                planName: savedSubscription.planName,
                status: savedSubscription.status,
                amountPhp: savedSubscription.amountPhp,
                billingInterval: savedSubscription.billingInterval,
                currentPeriodEnd: savedSubscription.currentPeriodEnd,
                hasSubscription: true,
              }
            : user
        )
      )
      setDialogOpen(false)
      setEditingId(null)
      toast.success(editingId ? "Subscription updated." : "Subscription created.")
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save the subscription."
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <AdminPageHeader
        title="Subscriptions"
        subtitle="Manage user subscriptions and billing status"
        actions={
          <Button
            className="h-9 rounded-xl px-4 text-xs font-medium bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-lg shadow-indigo-500/20 border-0"
            onClick={openCreateDialog}
            disabled={!hasPlans}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Subscription
          </Button>
        }
      />

      <AdminStatGrid
        items={[
          {
            label: "Active Subs",
            value: activeCount.toString(),
            icon: <CheckCircle className="h-5 w-5" />,
          },
          {
            label: "Total Users",
            value: users.length.toString(),
            icon: <Users className="h-5 w-5" />,
          },
          {
            label: "Plan Table",
            value: hasPlans ? "Connected" : "Not Connected",
            icon: <Layers3 className="h-5 w-5" />,
          },
          {
            label: "Free Users",
            value: users.filter(u => u.planCode === "free").length.toString(),
            icon: <CreditCard className="h-5 w-5" />,
          },
        ]}
      />

      <AdminPanel
        title="All Users & Plans"
        actions={
          <span className="text-xs text-slate-500">
            {users.length} total users
          </span>
        }
      >
        {usersError ? (
          <AdminEmptyState
            message={usersError}
            icon={<CreditCard className="h-8 w-8" />}
          />
        ) : users.length > 0 ? (
          <AdminTable columns={["User", "Current Plan", "Status", "Amount", "Period End", "Action"]}>
            {users.map((user) => (
              <AdminRow key={user.id}>
                <AdminCell>
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-100 to-violet-100 flex items-center justify-center text-xs font-semibold text-indigo-600">
                      {user.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex flex-col">
                      <span className="font-medium text-slate-900">{user.name}</span>
                      <span className="text-xs text-slate-500">{user.email}</span>
                    </div>
                  </div>
                </AdminCell>
                <AdminCell>
                  <div className="flex flex-col">
                    <span className="font-medium text-slate-900">{user.planName}</span>
                    <span className="text-xs text-slate-500">{user.planCode}</span>
                  </div>
                </AdminCell>
                <AdminCell>
                  <div className="flex flex-col gap-2 items-start">
                    <AdminStatusBadge status={user.status} size="sm" />
                    {!user.hasSubscription && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200/50">
                        No subscription
                      </span>
                    )}
                  </div>
                </AdminCell>
                <AdminCell>
                  <span className="font-semibold text-slate-900">{formatAdminPeso(user.amountPhp)}</span>
                </AdminCell>
                <AdminCell muted>{user.currentPeriodEnd ? formatAdminDate(user.currentPeriodEnd) : "—"}</AdminCell>
                <AdminCell>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-lg px-3 border-slate-200/60 shadow-sm bg-white hover:bg-slate-50 hover:border-indigo-200/60 text-xs font-medium transition-all"
                    onClick={() => openEditDialog(user)}
                    disabled={!hasPlans}
                  >
                    <PencilLine className="h-3.5 w-3.5 mr-1.5" />
                    Edit Plan
                  </Button>
                </AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        ) : (
          <AdminEmptyState message="No users found." icon={<Users className="h-8 w-8" />} />
        )}
      </AdminPanel>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="flex flex-col max-h-[calc(100vh-3rem)] rounded-2xl border border-slate-200/60 bg-white text-slate-900 shadow-lg sm:max-w-[700px] p-0">
          <form onSubmit={handleSubmit} className="flex flex-col h-full overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent hover:scrollbar-thumb-slate-400">
              <DialogHeader className="gap-3 border-b border-slate-200/60 pb-5 mb-6">
                <DialogTitle className="text-xl font-semibold tracking-tight text-slate-900">
                  {editingId ? "Edit subscription" : "Create subscription"}
                </DialogTitle>
                <DialogDescription className="text-xs leading-5 text-slate-500">
                  Manually assign a plan to a user or adjust an existing subscription record.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="subscription-email" className="text-xs font-medium">User email</Label>
                  <Input
                    id="subscription-email"
                    value={form.userEmail}
                    onChange={(event) => updateForm("userEmail", event.target.value)}
                    placeholder="student@example.com"
                    disabled={Boolean(editingId)}
                    className="h-9 rounded-lg text-sm"
                  />
                  {!editingId ? (
                    <p className="text-xs text-slate-400 mt-1">
                      The email must match a row in your `profiles` table.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="subscription-plan" className="text-xs font-medium">Plan</Label>
                  <select
                    id="subscription-plan"
                    value={form.planCode}
                    onChange={(event) => applyPlanDefaults(event.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200/60 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-indigo-200/60 focus:ring-1 focus:ring-indigo-200/60"
                  >
                    {plans.map((plan) => (
                      <option key={plan.code} value={plan.code}>
                        {plan.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="subscription-status" className="text-xs font-medium">Status</Label>
                  <select
                    id="subscription-status"
                    value={form.status}
                    onChange={(event) => updateForm("status", event.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200/60 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-indigo-200/60 focus:ring-1 focus:ring-indigo-200/60"
                  >
                    {SUBSCRIPTION_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="subscription-amount" className="text-xs font-medium">Amount (PHP)</Label>
                  <Input
                    id="subscription-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.amountPhp}
                    onChange={(event) => updateForm("amountPhp", event.target.value)}
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="subscription-interval" className="text-xs font-medium">Billing interval</Label>
                  <select
                    id="subscription-interval"
                    value={form.billingInterval}
                    onChange={(event) => updateForm("billingInterval", event.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200/60 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-indigo-200/60 focus:ring-1 focus:ring-indigo-200/60"
                  >
                    {BILLING_INTERVAL_OPTIONS.map((interval) => (
                      <option key={interval} value={interval}>
                        {interval}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="subscription-start" className="text-xs font-medium">Current period start</Label>
                  <Input
                    id="subscription-start"
                    type="datetime-local"
                    value={form.currentPeriodStart}
                    onChange={(event) => updateForm("currentPeriodStart", event.target.value)}
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="subscription-end" className="text-xs font-medium">Current period end</Label>
                  <Input
                    id="subscription-end"
                    type="datetime-local"
                    value={form.currentPeriodEnd}
                    onChange={(event) => updateForm("currentPeriodEnd", event.target.value)}
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-slate-200/60 bg-slate-50/50 px-3 py-2 sm:col-span-2">
                  <input
                    id="subscription-cancel"
                    type="checkbox"
                    checked={form.cancelAtPeriodEnd}
                    onChange={(event) => updateForm("cancelAtPeriodEnd", event.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-300"
                  />
                  <Label htmlFor="subscription-cancel" className="cursor-pointer text-xs">
                    Cancel this subscription at the end of the current period
                  </Label>
                </div>
              </div>

              {!hasPlans ? (
                <div className="mt-4 rounded-lg border border-amber-200/60 bg-amber-50/50 px-3 py-2 text-xs text-amber-700">
                  Plans are not connected yet. Create your plans first before adding subscriptions.
                </div>
              ) : null}
            </div>

            <DialogFooter className="border-t border-slate-200/60 bg-slate-50/50 px-6 py-4 sm:px-8 sm:py-5 flex-shrink-0">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => setDialogOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" className="rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white" disabled={saving || !hasPlans}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Saving...
                  </>
                ) : (
                  <>
                    <CreditCard className="h-4 w-4 mr-2" />
                    Save subscription
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
