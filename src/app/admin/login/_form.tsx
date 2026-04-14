"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, Loader2 } from "lucide-react"

import { AuthShell } from "@/components/auth/auth-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createClient } from "@/lib/supabase/client"
import {
  getRememberSessionPreferenceFromDocument,
  persistRememberSessionPreference,
  sanitizeNextPath,
} from "@/lib/auth/session-preferences"
import { toast } from "sonner"

function getAdminNextPath(nextPath: string | null) {
  const safePath = sanitizeNextPath(nextPath, "/admin/dashboard")
  return safePath.startsWith("/admin") ? safePath : "/admin/dashboard"
}

export function AdminLoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [keepSignedIn, setKeepSignedIn] = useState(() => getRememberSessionPreferenceFromDocument(true))
  const nextPath = getAdminNextPath(searchParams.get("next"))

  useEffect(() => {
    let active = true

    const checkExistingAdminSession = async () => {
      const supabase = createClient(undefined, { rememberSession: keepSignedIn })

      if (!supabase) {
        return
      }

      const { data: authData } = await supabase.auth.getUser()
      const currentUser = authData.user

      if (!active || !currentUser) {
        return
      }

      const { data } = await supabase
        .from("admin_users")
        .select("id, is_active")
        .eq("id", currentUser.id)
        .maybeSingle()

      if (active && data?.is_active) {
        router.replace(nextPath)
      }
    }

    void checkExistingAdminSession()

    return () => {
      active = false
    }
  }, [keepSignedIn, nextPath, router])

  const getClient = () => {
    const supabase = createClient(undefined, { rememberSession: keepSignedIn })

    if (!supabase) {
      toast.error("Authentication is not configured correctly.")
      return null
    }

    return supabase
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const supabase = getClient()
    if (!supabase) {
      return
    }

    persistRememberSessionPreference(keepSignedIn)
    setLoading(true)

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      toast.error(error.message)
      setLoading(false)
      return
    }

    const currentUser = data.user

    if (!currentUser) {
      toast.error("Admin login failed.")
      setLoading(false)
      return
    }

    const { data: adminData, error: adminError } = await supabase
      .from("admin_users")
      .select("id, is_active")
      .eq("id", currentUser.id)
      .maybeSingle()

    if (adminError || !adminData?.is_active) {
      await supabase.auth.signOut()
      toast.error("This account is not allowed to use the admin dashboard.")
      setLoading(false)
      return
    }

    toast.success("Admin login successful.")
    router.push(nextPath)
    router.refresh()
    setLoading(false)
  }

  return (
    <AuthShell
      currentPage="login"
      title="Admin Console"
      subtitle="Secure access to RRL Finder administration panel"
      footerText="Need the regular user workspace?"
      footerLinkHref="/login"
      footerLinkText="Go to user login"
    >
      <div className="space-y-6">
        {/* Admin Badge */}
        <div className="rounded-2xl border border-amber-200/60 bg-gradient-to-br from-amber-50/90 to-amber-100/50 p-4 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 shadow-lg shadow-amber-500/20">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-700">Admin-Only Access</p>
              <p className="text-xs text-amber-600 mt-0.5">
                Restricted to authorized accounts only
              </p>
            </div>
          </div>
        </div>

        {/* Keep Signed In Toggle */}
        <label className="flex items-start gap-3 rounded-xl border border-slate-200/60 bg-white/80 px-4 py-3.5 backdrop-blur-sm cursor-pointer hover:bg-slate-50/80 transition-colors">
          <input
            type="checkbox"
            checked={keepSignedIn}
            onChange={(e) => {
              const checked = e.target.checked
              setKeepSignedIn(checked)
              persistRememberSessionPreference(checked)
            }}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span className="text-sm text-slate-600">
            Keep me signed in on this private device
          </span>
        </label>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="admin-email" className="text-sm font-semibold text-slate-700">Admin Email</Label>
            <div className="relative group">
              <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
              <Input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@rrlfinder.com"
                className="h-12 rounded-xl border-slate-200/60 bg-white pl-11 pr-4 shadow-sm focus:border-indigo-500/50 focus:ring-indigo-500/20 transition-all"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-password" className="text-sm font-semibold text-slate-700">Password</Label>
            <div className="relative group">
              <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
              <Input
                id="admin-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="h-12 rounded-xl border-slate-200/60 bg-white pl-11 pr-11 shadow-sm focus:border-indigo-500/50 focus:ring-indigo-500/20 transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-500 transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            className="h-12 w-full rounded-xl text-sm font-semibold bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-lg shadow-indigo-500/25 border-0 transition-all hover:shadow-indigo-500/40"
            disabled={loading}
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Verifying access...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                Sign In as Admin
                <ArrowRight className="h-4 w-4" />
              </span>
            )}
          </Button>
        </form>

        {/* Security Note */}
        <p className="text-center text-xs text-slate-400">
          Protected by secure authentication. Unauthorized access is monitored and logged.
        </p>
      </div>
    </AuthShell>
  )
}
