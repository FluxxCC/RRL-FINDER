"use client"

import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { createClient } from "@/lib/supabase/client"
import {
  getRememberSessionPreferenceFromDocument,
  persistRememberSessionPreference,
  sanitizeNextPath,
} from "@/lib/auth/session-preferences"
import { getReadableAuthErrorMessage } from "@/lib/supabase/auth-error-message"
import { AuthShell } from "@/components/auth/auth-shell"
import { GoogleIcon } from "@/components/auth/google-icon"

export function RegisterForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [keepSignedIn, setKeepSignedIn] = useState(() => getRememberSessionPreferenceFromDocument(true))
  const nextPath = sanitizeNextPath(searchParams.get("next"), "/search")

  const getClient = () => {
    const supabase = createClient(undefined, { rememberSession: keepSignedIn })

    if (!supabase) {
      toast.error("Authentication is not configured correctly. Check your Supabase settings and environment variables.")
      return null
    }

    return supabase
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters.")
      return
    }

    const supabase = getClient()
    if (!supabase) {
      return
    }

    persistRememberSessionPreference(keepSignedIn)
    setLoading(true)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name },
      },
    })

    if (error) {
      toast.error(error.message)
    } else if (data.session) {
      toast.success("Account created! Welcome to RRL Finder.")
      router.push(nextPath)
      router.refresh()
    } else {
      toast.success("Account created. Check your email to finish signing in.")
      router.push(`/login?next=${encodeURIComponent(nextPath)}`)
    }

    setLoading(false)
  }

  const handleGoogleSignIn = async () => {
    const supabase = getClient()
    if (!supabase) {
      return
    }

    persistRememberSessionPreference(keepSignedIn)
    setGoogleLoading(true)
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}&remember=${keepSignedIn ? "1" : "0"}`
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
      },
    })

    if (error) {
      toast.error(getReadableAuthErrorMessage(error))
      setGoogleLoading(false)
    }
  }

  return (
    <AuthShell
      currentPage="register"
      title="Create your account"
      subtitle="Create an account to start AI-powered search, generate RRL drafts, and save your work."
      footerText="Already have an account?"
      footerLinkHref={`/login?next=${encodeURIComponent(nextPath)}`}
      footerLinkText="Sign in"
    >
      <div className="space-y-5">
        <div className="grid gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-12 rounded-xl border-slate-200 bg-white text-slate-700 shadow-sm hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700"
            disabled={googleLoading || loading}
            onClick={handleGoogleSignIn}
          >
            {googleLoading ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-700 animate-spin" />
                Connecting Google...
              </span>
            ) : (
              <span className="flex items-center gap-3">
                <GoogleIcon className="h-5 w-5" />
                Continue with Google
              </span>
            )}
          </Button>
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
          <input
            type="checkbox"
            checked={keepSignedIn}
            onChange={(e) => {
              const checked = e.target.checked
              setKeepSignedIn(checked)
              persistRememberSessionPreference(checked)
            }}
            className="peer sr-only"
          />
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-transparent transition-colors peer-checked:border-slate-900 peer-checked:bg-slate-900 peer-checked:text-white">
            <Check className="h-3.5 w-3.5" />
          </span>
          <span>
            <span className="block text-sm font-medium text-slate-800">Keep me signed in</span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">
              Recommended only on your private device. This applies to both email and Google sign-in.
            </span>
          </span>
        </label>

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-white px-3 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
              Or continue with email
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              Create with email
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Set up your account first, then use the workspace to search sources and save drafts.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="name" className="text-sm font-medium text-slate-700">Full name</Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="name"
                type="text"
                placeholder="Juan dela Cruz"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-12 rounded-2xl border-slate-200 bg-slate-50 pl-10 focus-visible:ring-slate-900"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-sm font-medium text-slate-700">Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="email"
                type="email"
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-2xl border-slate-200 bg-slate-50 pl-10 focus-visible:ring-slate-900"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-sm font-medium text-slate-700">Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 rounded-2xl border-slate-200 bg-slate-50 pl-10 pr-10 focus-visible:ring-slate-900"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-xs text-slate-400">Use at least 8 characters.</p>
          </div>

          <Button
            type="submit"
            className="h-12 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-sm font-semibold shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-shadow border-0"
            disabled={loading || googleLoading}
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                Creating account...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                Create Account
                <ArrowRight className="h-4 w-4" />
              </span>
            )}
          </Button>
        </form>

        <p className="text-center text-xs leading-6 text-slate-400">
          By continuing, you agree to use RRL Finder for your academic workflow responsibly.
        </p>
      </div>
    </AuthShell>
  )
}
