"use client"

import { AnimatePresence, motion } from "framer-motion"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { BookOpen, Home, Menu, Search, X } from "lucide-react"
import { useRouter } from "next/navigation"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js"

function getDisplayName(user: User | null) {
  const metadataName = typeof user?.user_metadata?.name === "string" ? user.user_metadata.name.trim() : ""

  if (metadataName) {
    return metadataName
  }

  if (user?.email) {
    return user.email.split("@")[0]
  }

  return "Researcher"
}

function getInitials(user: User | null) {
  return getDisplayName(user)
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "R"
}

export function Navbar() {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    const supabase = createClient()

    if (!supabase) {
      return
    }

    supabase.auth.getUser().then((result: { data: { user: User | null } }) => {
      setUser(result.data.user)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      setUser(session?.user ?? null)
    })
    return () => subscription.unsubscribe()
  }, [])

  const handleSignOut = async () => {
    const supabase = createClient()
    if (!supabase) {
      return
    }
    await supabase.auth.signOut()
    setMobileOpen(false)
    router.push("/")
    router.refresh()
  }

  const isAuthenticated = !!user
  const isWorkspaceRoute =
    pathname?.startsWith("/dashboard") ||
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/search") ||
    pathname?.startsWith("/gap-finder") ||
    pathname?.startsWith("/account")
  const isAuthRoute = pathname?.startsWith("/login") || pathname?.startsWith("/register")
  const displayName = getDisplayName(user)
  const initials = getInitials(user)

  const publicLinks = [
    { href: "/", label: "Home", icon: Home },
    { href: "/#features", label: "Features", icon: BookOpen },
    { href: "/#how-it-works", label: "How it works", icon: Search },
  ]

  const workspaceLinks = [
    { href: "/search", label: "Workspace", icon: Search },
  ]

  const navLinks = isWorkspaceRoute ? workspaceLinks : publicLinks
  const navLabel = isWorkspaceRoute ? "Workspace" : "Website"

  const isLinkActive = (href: string) => {
    if (href === "/") {
      return pathname === "/"
    }

    if (href.startsWith("/#")) {
      return pathname === "/"
    }

    return pathname?.startsWith(href)
  }

  if (isWorkspaceRoute || isAuthRoute || pathname === "/") {
    return null
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/60 bg-white/80 backdrop-blur-xl supports-[backdrop-filter]:bg-white/70">
      <div className="container mx-auto flex h-[4.5rem] items-center justify-between gap-4 px-4 py-3 md:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold tracking-tight text-slate-950">
              RRL Finder
            </p>
            <p className="hidden text-xs text-slate-500 md:block">
              Find sources, organize evidence, and build literature reviews faster.
            </p>
          </div>
        </Link>

        <div className="hidden items-center gap-3 lg:flex">
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
            {navLabel}
          </span>
          <nav className="flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50/50 p-1">
            {navLinks.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all",
                  isLinkActive(href)
                    ? "bg-white text-slate-950 shadow-sm ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-sm"
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <>
              {!isWorkspaceRoute && (
                <Button variant="outline" className="hidden rounded-xl md:inline-flex" asChild>
                  <Link href="/search">Open workspace</Link>
                </Button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white pl-1 pr-3 py-1.5 shadow-sm transition-colors hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2">
                  <Avatar className="h-9 w-9 border-0">
                    <AvatarFallback className="bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-semibold text-white">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="hidden text-left sm:block">
                    <p className="max-w-36 truncate text-sm font-semibold text-slate-900">
                      {displayName}
                    </p>
                    <p className="max-w-36 truncate text-xs text-slate-500">
                      {isWorkspaceRoute ? "Research workspace" : "Signed in"}
                    </p>
                  </div>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-60" align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex flex-col space-y-1">
                        <p className="text-sm font-semibold leading-none text-slate-800">
                          {displayName}
                        </p>
                        <p className="text-xs leading-none text-slate-500">{user?.email}</p>
                      </div>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => router.push("/search")}>Search papers</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={handleSignOut}>Log out</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Button variant="ghost" className="hidden rounded-xl text-slate-600 md:inline-flex" asChild>
                <Link href="/login">Log in</Link>
              </Button>
              <Button className="hidden rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-shadow border-0 md:inline-flex" asChild>
                <Link href="/register">Sign up</Link>
              </Button>
            </>
          )}

          <button
            className="rounded-xl border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 md:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="overflow-hidden border-t border-slate-200 bg-white md:hidden"
          >
            <div className="container mx-auto px-4 py-4">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
                <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                  {navLabel}
                </p>
                <div className="flex flex-col gap-1">
                  {navLinks.map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                        isLinkActive(href)
                          ? "bg-white text-slate-950 shadow-sm ring-1 ring-slate-200/80"
                          : "text-slate-600 hover:bg-white hover:text-slate-900"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </Link>
                  ))}
                </div>
              </div>

              {isAuthenticated ? (
                <div className="mt-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
                  <p className="text-sm font-semibold text-slate-900">{displayName}</p>
                  <p className="mt-1 text-xs text-slate-500">{user?.email}</p>
                  <div className="mt-4 flex flex-col gap-2">
                    <Button variant="outline" className="w-full justify-center rounded-xl" asChild>
                      <Link href="/search" onClick={() => setMobileOpen(false)}>
                        Open workspace
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      className="w-full justify-center rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={handleSignOut}
                    >
                      Log out
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-2">
                  <Button variant="outline" className="w-full rounded-xl" asChild>
                    <Link href="/login" onClick={() => setMobileOpen(false)}>
                      Log in
                    </Link>
                  </Button>
                  <Button className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-500/20 border-0" asChild>
                    <Link href="/register" onClick={() => setMobileOpen(false)}>
                      Create account
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}
