"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import type { User } from "@supabase/supabase-js"
import {
  BarChart3,
  CreditCard,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Users,
  X,
  Zap,
} from "lucide-react"

import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const adminLinks = [
  { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: CreditCard },
  { href: "/admin/plans", label: "Plans", icon: Layers3 },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/llm-limits", label: "LLM Usage", icon: Zap },
  { href: "/admin/feedback", label: "Feedback", icon: MessageSquare },
] as const

function LiveIndicator() {
  return (
    <span className="relative flex h-2 w-2">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
    </span>
  )
}

function getAdminDisplayName(viewerName?: string, user?: User | null) {
  if (viewerName?.trim()) {
    return viewerName.trim()
  }

  const metadataName = typeof user?.user_metadata?.name === "string" ? user.user_metadata.name.trim() : ""
  if (metadataName) {
    return metadataName
  }

  if (user?.email) {
    return user.email.split("@")[0]
  }

  return "Admin"
}

function SidebarLinks({
  collapsed,
  pathname,
  onNavigate,
}: {
  collapsed: boolean
  pathname: string
  onNavigate?: () => void
}) {
  return (
    <nav className="space-y-0.5">
      {adminLinks.map(({ href, label, icon: Icon }) => {
        const active = pathname === href

        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className={cn(
              "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200",
              active
                ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/20"
                : "text-slate-500 hover:bg-gradient-to-r hover:from-indigo-50 hover:to-violet-50 hover:text-indigo-600",
              collapsed && "justify-center px-2 py-2.5"
            )}
            title={label}
          >
            <div className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-200",
              active
                ? "bg-white/20"
                : "bg-white group-hover:bg-indigo-100"
            )}>
              <Icon className="h-4 w-4 shrink-0" />
            </div>
            {!collapsed ? (
              <div className="flex flex-col">
                <span>{label}</span>
              </div>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}

export function AdminShell({
  children,
  title,
  viewerName,
  viewerEmail,
}: {
  children: React.ReactNode
  title: string
  viewerName?: string
  viewerEmail?: string
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [currentTime, setCurrentTime] = useState<string>("")

  useEffect(() => {
    const updateTime = () => {
      setCurrentTime(new Intl.DateTimeFormat("en-PH", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).format(new Date()))
    }
    updateTime()
    const timer = setInterval(updateTime, 60000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const supabase = createClient()

    if (!supabase) {
      return
    }

    let active = true

    supabase.auth.getUser().then((result: { data: { user: User | null } }) => {
      if (active) {
        setUser(result.data.user)
      }
    })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!mobileOpen) {
      return
    }

    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    return () => {
      document.body.style.overflow = originalOverflow
    }
  }, [mobileOpen])

  const handleSignOut = async () => {
    const supabase = createClient()

    if (!supabase) {
      return
    }

    await supabase.auth.signOut()
    setMobileOpen(false)
    router.push("/admin/login")
    router.refresh()
  }

  const name = getAdminDisplayName(viewerName, user)
  const email = viewerEmail || user?.email || ""

  return (
    <div className="flex h-screen w-full overflow-hidden bg-gradient-to-br from-white via-slate-50 to-slate-100">
      <aside className="hidden border-r border-slate-200/60 bg-white md:flex md:w-[72px] md:flex-col shadow-sm">
        <div className="flex flex-1 flex-col items-center gap-2 py-4">
          <div className="w-full px-2 flex-1 overflow-y-auto [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-slate-300 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
            <SidebarLinks collapsed pathname={pathname || ""} />
          </div>

          <div className="mt-auto w-full px-2 pb-2">
            <Button
              variant="ghost"
              size="icon"
              className="w-full rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 transition-all"
              onClick={handleSignOut}
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </aside>

      {/* Mobile Shell */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-slate-200/50 bg-gradient-to-r from-white to-slate-50/50 px-4 backdrop-blur-xl shadow-sm md:hidden">
          <div>
            <p className="font-semibold text-slate-900 text-sm">{title}</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1">
              <LiveIndicator />
              <span className="text-[10px] font-medium text-indigo-600">{currentTime}</span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 transition-all"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </header>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex flex-col bg-white md:hidden">
            <div className="flex h-16 items-center justify-between border-b border-slate-200/60 bg-gradient-to-r from-white to-slate-50/50 px-4 shadow-sm">
              <div></div>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 transition-all"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-6">
              <SidebarLinks collapsed={false} pathname={pathname || ""} onNavigate={() => setMobileOpen(false)} />
            </div>

            <div className="border-t border-slate-200/60 p-4 bg-gradient-to-t from-slate-50/50 to-white">
              <div className="flex items-center gap-3 rounded-xl bg-gradient-to-br from-indigo-50/80 to-violet-50/50 p-3 ring-1 ring-indigo-200/30">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white ring-1 ring-indigo-300/20 shadow-lg shadow-indigo-500/20">
                  <span className="text-sm font-semibold uppercase">{name.charAt(0)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{name}</p>
                  <div className="flex items-center gap-1.5">
                    <LiveIndicator />
                    <p className="truncate text-[11px] text-slate-500">Online</p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 transition-all"
                  onClick={handleSignOut}
                  aria-label="Log out"
                >
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto bg-gradient-to-br from-white via-slate-50 to-slate-100">
          <div className="mx-auto w-full max-w-[1400px] p-4 sm:p-6 lg:p-8">{children}</div>
        </main>
      </div>

    </div>
  )
}
