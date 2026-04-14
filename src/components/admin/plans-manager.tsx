"use client"

import { useMemo, useState } from "react"
import { Loader2, Plus, PencilLine, Layers3, CheckCircle, XCircle, DollarSign, Zap, FileText, Infinity } from "lucide-react"
import { toast } from "sonner"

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
  featuresToLines,
  linesToFeatures,
  sortSubscriptionPlans,
  type SubscriptionPlan,
} from "@/lib/subscription-data"

type PlansManagerProps = {
  hasPlans: boolean
  initialPlans: SubscriptionPlan[]
}

type PlanFormState = {
  code: string
  name: string
  description: string
  pricePhp: string
  billingInterval: string
  searchLimit: string
  rrlLimit: string
  savedDraftLimit: string
  featuresText: string
  isActive: boolean
}

const EMPTY_FORM: PlanFormState = {
  code: "",
  name: "",
  description: "",
  pricePhp: "0",
  billingInterval: "month",
  searchLimit: "",
  rrlLimit: "",
  savedDraftLimit: "",
  featuresText: "",
  isActive: true,
}

function toFormState(plan: SubscriptionPlan): PlanFormState {
  return {
    code: plan.code,
    name: plan.name,
    description: plan.description,
    pricePhp: String(plan.pricePhp),
    billingInterval: plan.billingInterval,
    searchLimit: plan.searchLimit === null ? "" : String(plan.searchLimit),
    rrlLimit: plan.rrlLimit === null ? "" : String(plan.rrlLimit),
    savedDraftLimit: plan.savedDraftLimit === null ? "" : String(plan.savedDraftLimit),
    featuresText: featuresToLines(plan.features),
    isActive: plan.isActive,
  }
}

function formatLimit(value: number | null, label: string) {
  return value === null ? `Unlimited ${label}` : `${value} ${label}`
}

export function PlansManager({ hasPlans, initialPlans }: PlansManagerProps) {
  const [plans, setPlans] = useState(() => sortSubscriptionPlans(initialPlans))
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingPlanCode, setEditingPlanCode] = useState<string | null>(null)
  const [form, setForm] = useState<PlanFormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const dialogTitle = editingPlanCode ? "Edit plan" : "Create plan"
  const planCountLabel = useMemo(() => `${plans.length} total`, [plans.length])

  const openCreateDialog = () => {
    setEditingPlanCode(null)
    setForm(EMPTY_FORM)
    setDialogOpen(true)
  }

  const openEditDialog = (plan: SubscriptionPlan) => {
    setEditingPlanCode(plan.code)
    setForm(toFormState(plan))
    setDialogOpen(true)
  }

  const updateForm = <K extends keyof PlanFormState>(key: K, value: PlanFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)

    try {
      const response = await fetch("/api/admin/plans", {
        method: editingPlanCode ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: form.code,
          name: form.name,
          description: form.description,
          pricePhp: form.pricePhp,
          billingInterval: form.billingInterval,
          searchLimit: form.searchLimit,
          rrlLimit: form.rrlLimit,
          savedDraftLimit: form.savedDraftLimit,
          features: linesToFeatures(form.featuresText),
          isActive: form.isActive,
        }),
      })

      const payload = (await response.json()) as {
        error?: string
        plan?: SubscriptionPlan
      }

      if (!response.ok || !payload.plan) {
        throw new Error(payload.error || "Unable to save the plan.")
      }

      const savedPlan = payload.plan

      setPlans((current) =>
        sortSubscriptionPlans([
          ...current.filter((plan) => plan.code !== savedPlan.code),
          savedPlan,
        ])
      )
      setDialogOpen(false)
      setEditingPlanCode(null)
      setForm(EMPTY_FORM)
      toast.success(editingPlanCode ? "Plan updated." : "Plan created.")
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save the plan."
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <AdminPageHeader
        title="Plans"
        subtitle="Manage subscription tiers and pricing"
        actions={
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-500">{planCountLabel}</span>
            <Button
              className="h-9 rounded-xl px-4 text-xs font-medium bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-lg shadow-indigo-500/20 border-0"
              onClick={openCreateDialog}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add Plan
            </Button>
          </div>
        }
      />

      <AdminStatGrid
        items={[
          {
            label: "Total Plans",
            value: plans.length.toString(),
            icon: <Layers3 className="h-5 w-5" />,
          },
          {
            label: "Active Plans",
            value: plans.filter(p => p.isActive).length.toString(),
            icon: <CheckCircle className="h-5 w-5" />,
          },
          {
            label: "Inactive",
            value: plans.filter(p => !p.isActive).length.toString(),
            icon: <XCircle className="h-5 w-5" />,
          },
        ]}
      />

      <AdminPanel
        title="Pricing Plans"
        actions={
          hasPlans && (
            <span className="text-xs text-slate-500">
              {plans.length} plans configured
            </span>
          )
        }
      >
        {!hasPlans ? (
          <AdminEmptyState
            message="`subscription_plans` table is not available yet. Run the Supabase SQL first, then refresh this page."
            icon={<Layers3 className="h-8 w-8" />}
          />
        ) : plans.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => (
              <div
                key={plan.code}
                className="group relative overflow-hidden rounded-2xl border border-slate-200/60 bg-white p-5 shadow-sm transition-all duration-200 hover:shadow-md hover:border-indigo-200/60"
              >
                <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/30 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
                <div className="relative">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{plan.code}</span>
                        <AdminStatusBadge status={plan.isActive ? "active" : "inactive"} size="sm" />
                      </div>
                      <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-bold text-slate-900">{formatAdminPeso(plan.pricePhp)}</p>
                      <p className="text-xs text-slate-500">/{plan.billingInterval}</p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-500 mb-4 line-clamp-2">{plan.description}</p>

                  <div className="space-y-2 mb-4">
                    <div className="flex items-center gap-2 text-sm">
                      <Zap className="h-4 w-4 text-indigo-500" />
                      <span className="text-slate-600">{formatLimit(plan.searchLimit, "searches")}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <FileText className="h-4 w-4 text-emerald-500" />
                      <span className="text-slate-600">{formatLimit(plan.rrlLimit, "RRL drafts")}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <Infinity className="h-4 w-4 text-amber-500" />
                      <span className="text-slate-600">{formatLimit(plan.savedDraftLimit, "saved drafts")}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                    <span className="text-xs text-slate-400">Updated {formatAdminDate(plan.updatedAt)}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 rounded-lg px-3 border-slate-200/60 shadow-sm bg-white hover:bg-slate-50 hover:border-indigo-200/60 text-xs font-medium transition-all"
                      onClick={() => openEditDialog(plan)}
                    >
                      <PencilLine className="h-3.5 w-3.5 mr-1.5" />
                      Edit
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <AdminEmptyState message="No plans found yet. Create your first plan to power the pricing pages." icon={<Layers3 className="h-8 w-8" />} />
        )}
      </AdminPanel>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="flex flex-col max-h-[calc(100vh-3rem)] rounded-2xl border border-slate-200/60 bg-white text-slate-900 shadow-lg sm:max-w-[700px] p-0">
          <form onSubmit={handleSubmit} className="flex flex-col h-full overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent hover:scrollbar-thumb-slate-400">
              <DialogHeader className="gap-3 border-b border-slate-200/60 pb-5 mb-6">
                <DialogTitle className="text-xl font-semibold tracking-tight text-slate-900">
                  {dialogTitle}
                </DialogTitle>
                <DialogDescription className="text-xs leading-5 text-slate-500">
                  Update the plan details used by the landing page, the upgrade page, and the admin console.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="plan-code" className="text-xs font-medium">Plan code</Label>
                  <Input
                    id="plan-code"
                    value={form.code}
                    onChange={(event) => updateForm("code", event.target.value)}
                    placeholder="free"
                    disabled={Boolean(editingPlanCode)}
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="plan-name" className="text-xs font-medium">Plan name</Label>
                  <Input
                    id="plan-name"
                    value={form.name}
                    onChange={(event) => updateForm("name", event.target.value)}
                    placeholder="Free"
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="plan-description" className="text-xs font-medium">Description</Label>
                  <textarea
                    id="plan-description"
                    value={form.description}
                    onChange={(event) => updateForm("description", event.target.value)}
                    rows={3}
                    placeholder="Describe who this plan is for."
                    className="w-full rounded-lg border border-slate-200/60 bg-white px-3 py-2 text-xs leading-5 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-200/60 focus:ring-1 focus:ring-indigo-200/60"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="plan-price" className="text-xs font-medium">Price (PHP)</Label>
                  <Input
                    id="plan-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.pricePhp}
                    onChange={(event) => updateForm("pricePhp", event.target.value)}
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="plan-interval" className="text-xs font-medium">Billing interval</Label>
                  <select
                    id="plan-interval"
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
                  <Label htmlFor="plan-search-limit" className="text-xs font-medium">Search limit</Label>
                  <Input
                    id="plan-search-limit"
                    type="number"
                    min="0"
                    value={form.searchLimit}
                    onChange={(event) => updateForm("searchLimit", event.target.value)}
                    placeholder="Leave empty for unlimited"
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="plan-rrl-limit" className="text-xs font-medium">RRL draft limit</Label>
                  <Input
                    id="plan-rrl-limit"
                    type="number"
                    min="0"
                    value={form.rrlLimit}
                    onChange={(event) => updateForm("rrlLimit", event.target.value)}
                    placeholder="Leave empty for unlimited"
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="plan-draft-limit" className="text-xs font-medium">Saved draft limit</Label>
                  <Input
                    id="plan-draft-limit"
                    type="number"
                    min="0"
                    value={form.savedDraftLimit}
                    onChange={(event) => updateForm("savedDraftLimit", event.target.value)}
                    placeholder="Leave empty for unlimited"
                    className="h-9 rounded-lg text-sm"
                  />
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-slate-200/60 bg-slate-50/50 px-3 py-2 sm:col-span-2">
                  <input
                    id="plan-active"
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(event) => updateForm("isActive", event.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-300"
                  />
                  <Label htmlFor="plan-active" className="cursor-pointer text-xs">
                    Show this plan on the pricing pages
                  </Label>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="plan-features" className="text-xs font-medium">Features</Label>
                  <textarea
                    id="plan-features"
                    value={form.featuresText}
                    onChange={(event) => updateForm("featuresText", event.target.value)}
                    rows={4}
                    placeholder={"One feature per line\nMore AI searches\nMore saved drafts"}
                    className="w-full rounded-lg border border-slate-200/60 bg-white px-3 py-2 text-xs leading-5 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-200/60 focus:ring-1 focus:ring-indigo-200/60"
                  />
                </div>
              </div>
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
              <Button type="submit" className="rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Saving...
                  </>
                ) : (
                  "Save plan"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
