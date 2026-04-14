"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js"
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  PanelLeft,
  Sparkles,
  Trash2,
  UserCircle2,
  X,
} from "lucide-react"

import { deleteStoredThread, getStoredThreads, THREADS_UPDATED_EVENT } from "@/lib/chat-threads"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { FeedbackDialog } from "@/components/workspace/feedback-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type RecentDraft = {
  id: string
  topic: string
}

type AccountMeta = {
  subscriptionPlan: string
}

function getSubscriptionPlanFromUser(user: User | null) {
  const metadataPlan =
    typeof user?.user_metadata?.subscription_plan === "string" ? user.user_metadata.subscription_plan.trim() : ""
  return metadataPlan || "free"
}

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

function getCurrentPlan() {
  return "Free"
}

function formatPlanLabel(plan: string) {
  if (!plan) {
    return "Free"
  }

  return plan
    .split(/[_-\s]+/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ")
}

export function ChatLayout({
  activePage: _activePage,
  children,
}: {
  activePage: "dashboard" | "search" | "gap-finder" | "account"
  children: React.ReactNode
}) {
  void _activePage
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [user, setUser] = useState<User | null>(null)
  const [accountMeta, setAccountMeta] = useState<AccountMeta | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [recentDrafts, setRecentDrafts] = useState<RecentDraft[]>([])
  const activeThreadId = searchParams.get("thread") || ""

  useEffect(() => {
    const supabase = createClient()

    if (!supabase) {
      return
    }

    let active = true

    const loadAccountMeta = async (currentUser: User | null) => {
      if (!active) {
        return
      }

      if (!currentUser) {
        setAccountMeta(null)
        return
      }

      setAccountMeta({
        subscriptionPlan: getSubscriptionPlanFromUser(currentUser),
      })
    }

    supabase.auth.getUser().then((result: { data: { user: User | null } }) => {
      const currentUser = result.data.user
      setUser(currentUser)
      void loadAccountMeta(currentUser)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      const currentUser = session?.user ?? null
      setUser(currentUser)
      void loadAccountMeta(currentUser)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const loadThreads = () => {
      void (async () => {
        const threads = await getStoredThreads()
        setRecentDrafts(
          threads.map((thread) => ({
            id: thread.id,
            topic: thread.title,
          }))
        )
      })()
    }

    loadThreads()
    window.addEventListener(THREADS_UPDATED_EVENT, loadThreads)

    return () => {
      window.removeEventListener(THREADS_UPDATED_EVENT, loadThreads)
    }
  }, [])

  const initials = useMemo(() => {
    return getDisplayName(user)
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "R"
  }, [user])
  const currentPlan = accountMeta ? formatPlanLabel(accountMeta.subscriptionPlan) : getCurrentPlan()

  const handleSignOut = async () => {
    const supabase = createClient()

    if (!supabase) {
      return
    }

    setMenuOpen(false)
    setMobileMenuOpen(false)
    setMobileSidebarOpen(false)
    await supabase.auth.signOut()
    router.push("/")
    router.refresh()
  }

  const openAccountPage = (href: string) => {
    setMenuOpen(false)
    setMobileMenuOpen(false)
    setMobileSidebarOpen(false)
    router.push(href)
  }

  const openFeedbackDialog = () => {
    setMenuOpen(false)
    setMobileMenuOpen(false)
    setMobileSidebarOpen(false)
    setFeedbackOpen(true)
  }

  const handleDeleteThread = (threadId: string) => {
    void deleteStoredThread(threadId)

    if (pathname === "/search" && searchParams.get("thread") === threadId) {
      setMobileSidebarOpen(false)
      router.push("/search")
    }
  }

  const handleNewChat = () => {
    setMobileMenuOpen(false)
    setMobileSidebarOpen(false)
    router.push("/search?new=1")
  }

  const handleOpenGapFinder = () => {
    setMobileMenuOpen(false)
    setMobileSidebarOpen(false)
    router.push("/gap-finder")
  }

  const handleOpenThread = (threadId: string) => {
    setMobileMenuOpen(false)
    setMobileSidebarOpen(false)
    router.push(`/search?thread=${encodeURIComponent(threadId)}`)
  }

  useEffect(() => {
    if (!mobileSidebarOpen) {
      return
    }

    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    return () => {
      document.body.style.overflow = originalOverflow
    }
  }, [mobileSidebarOpen])

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {sidebarCollapsed ? (
        <div className="hidden h-full border-r border-slate-200 bg-muted/60 md:flex md:w-[76px] md:flex-col md:items-center md:py-4">
          <Button
            variant="ghost"
            size="icon"
            className="rounded-2xl border border-slate-200 bg-white shadow-sm"
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Open sidebar"
          >
            <PanelLeft className="h-5 w-5" />
          </Button>
        </div>
      ) : (
        <aside className="hidden h-full w-[290px] shrink-0 border-r border-slate-200/80 bg-slate-50/50 md:flex md:flex-col">
          <div className="border-b border-slate-200/70 px-5 py-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-semibold tracking-tight text-slate-900">RRL Finder</p>
                  <p className="text-xs leading-5 text-slate-500">AI research workspace</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-xl text-slate-400 hover:text-slate-600"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Close sidebar"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
            </div>
          </div>

          <div className="space-y-1 px-4 pt-5">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Workspace
            </p>
            <SidebarAction
              icon={<MessageSquarePlus className="h-4 w-4" />}
              label="New chat"
              onClick={handleNewChat}
            />
            <SidebarAction
              icon={<Sparkles className="h-4 w-4" />}
              label="RRL Gap Finder"
              onClick={handleOpenGapFinder}
            />
          </div>

          <div className="mt-4 flex-1 overflow-hidden px-4 pb-4">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Recent drafts
            </p>
            <div className="mt-2 space-y-0.5 overflow-y-auto pr-1">
              {recentDrafts.length > 0 ? (
                recentDrafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="group flex items-start gap-2 rounded-xl border border-transparent px-2 py-2 transition-colors hover:border-slate-200 hover:bg-white"
                  >
                    <Link
                      href={`/search?thread=${encodeURIComponent(draft.id)}`}
                      className="min-w-0 flex-1 rounded-lg px-1 py-0.5 text-sm leading-6 text-slate-600 transition-colors hover:text-slate-900"
                    >
                      <span className="line-clamp-2">{draft.topic}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDeleteThread(draft.id)}
                      className="mt-1 rounded-lg p-1 text-slate-400 opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-4">
                  <p className="text-sm leading-6 text-slate-400">
                    Your saved conversations will appear here.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-200/70 p-4">
            <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Account
            </p>
            <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
              <DropdownMenuTrigger className="mb-2 flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left shadow-sm transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:ring-offset-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{getDisplayName(user)}</p>
                  <p className="truncate text-xs text-slate-500">{user?.email ?? "Signed in workspace"}</p>
                </div>
                <ChevronRight className={`h-4 w-4 text-slate-400 transition-transform ${menuOpen ? "rotate-90" : ""}`} />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-[320px] rounded-xl p-2 shadow-[0_16px_40px_rgba(15,23,42,0.12)]" align="start" side="top" sideOffset={12}>
                <AccountMenuContent
                  initials={initials}
                  user={user}
                  currentPlan={currentPlan}
                  onOpenUpgrade={() => openAccountPage("/account/upgrade")}
                  onOpenProfile={() => openAccountPage("/account/profile")}
                  onOpenFeedback={openFeedbackDialog}
                  onSignOut={handleSignOut}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </aside>
      )}

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white/80 backdrop-blur-xl supports-[backdrop-filter]:bg-white/70 px-4 py-3 md:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">RRL Finder</p>
              <p className="text-[10px] text-slate-500">AI research workspace</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-xl border border-slate-200 bg-white shadow-sm"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open workspace menu"
            >
              <PanelLeft className="h-4 w-4" />
            </Button>
            <DropdownMenu open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <DropdownMenuTrigger className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-shadow hover:shadow-indigo-500/30 focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:ring-offset-2">
                {initials}
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-[300px] rounded-xl p-2 shadow-[0_16px_40px_rgba(15,23,42,0.12)]"
                align="end"
                side="bottom"
                sideOffset={10}
              >
                <AccountMenuContent
                  initials={initials}
                  user={user}
                  currentPlan={currentPlan}
                  onOpenUpgrade={() => openAccountPage("/account/upgrade")}
                  onOpenProfile={() => openAccountPage("/account/profile")}
                  onOpenFeedback={openFeedbackDialog}
                  onSignOut={handleSignOut}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>

      {mobileSidebarOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/28 backdrop-blur-[1px]"
            aria-label="Close workspace menu"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[86vw] max-w-[340px] flex-col border-r border-slate-200/80 bg-slate-50/50 shadow-[0_20px_60px_rgba(15,23,42,0.18)]">
            <div className="border-b border-slate-200/70 px-5 py-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-semibold tracking-tight text-slate-900">RRL Finder</p>
                    <p className="text-xs leading-5 text-slate-500">AI research workspace</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="rounded-2xl"
                  onClick={() => setMobileSidebarOpen(false)}
                  aria-label="Close workspace menu"
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>

            <div className="space-y-2 px-4 pt-5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                Workspace
              </p>
              <SidebarAction
                icon={<MessageSquarePlus className="h-4 w-4" />}
                label="New chat"
                onClick={handleNewChat}
              />
              <SidebarAction
                icon={<Sparkles className="h-4 w-4" />}
                label="RRL Gap Finder"
                onClick={handleOpenGapFinder}
              />
            </div>

            <div className="mt-6 flex-1 overflow-hidden px-4 pb-5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                Recent drafts
              </p>
              <div className="mt-3 space-y-1 overflow-y-auto pr-1">
                {recentDrafts.length > 0 ? (
                  recentDrafts.map((draft) => {
                    const isActive = draft.id === activeThreadId

                    return (
                      <div
                        key={draft.id}
                        className={
                          isActive
                            ? "group flex items-start gap-2 rounded-2xl border border-slate-200 bg-white px-2 py-2"
                            : "group flex items-start gap-2 rounded-2xl border border-transparent px-2 py-2 transition-colors hover:border-slate-200 hover:bg-white"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenThread(draft.id)}
                          className="min-w-0 flex-1 rounded-xl px-1 py-1 text-left text-sm leading-6 text-slate-600 transition-colors hover:text-slate-900"
                        >
                          <span className="line-clamp-2">{draft.topic}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteThread(draft.id)}
                          className="mt-1 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                          aria-label="Delete conversation"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )
                  })
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 px-3 py-4">
                    <p className="text-sm leading-6 text-slate-500">
                      Your saved conversations will appear here.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      ) : null}

      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} user={user} />
    </div>
  )
}

function AccountMenuContent({
  initials,
  user,
  currentPlan,
  onOpenUpgrade,
  onOpenProfile,
  onOpenFeedback,
  onSignOut,
}: {
  initials: string
  user: User | null
  currentPlan: string
  onOpenUpgrade: () => void
  onOpenProfile: () => void
  onOpenFeedback: () => void
  onSignOut: () => void
}) {
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="px-3 py-3 font-normal">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">{getDisplayName(user)}</p>
              <p className="truncate text-xs text-slate-500">{user?.email ?? "Signed in workspace"}</p>
            </div>
          </div>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <button
        type="button"
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-indigo-50/60"
        onClick={onOpenUpgrade}
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-slate-900">
            Upgrade plan
          </p>
          <p className="text-xs text-slate-500">
            Current plan: {currentPlan}
          </p>
        </div>
      </button>
      <button
        type="button"
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-50"
        onClick={onOpenProfile}
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <UserCircle2 className="h-4 w-4" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-slate-900">
            Profile
          </p>
          <p className="text-xs text-slate-500">
            Manage your account details
          </p>
        </div>
      </button>
      <button
        type="button"
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-50"
        onClick={onOpenFeedback}
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <MessageSquare className="h-4 w-4" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-slate-900">
            Share feedback
          </p>
          <p className="text-xs text-slate-500">
            Send suggestions, recommendations, or bug reports
          </p>
        </div>
      </button>
      <DropdownMenuSeparator />
      <DropdownMenuItem className="rounded-xl px-3 py-2.5 data-[highlighted]:bg-red-50 data-[highlighted]:text-red-700" variant="destructive" onClick={onSignOut}>
        <div className="flex w-full items-center gap-3">
          <LogOut className="h-4 w-4" />
          <span>Log out</span>
        </div>
      </DropdownMenuItem>
    </>
  )
}

function SidebarAction({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:border-slate-200 hover:bg-white hover:text-slate-900"
    >
      {icon}
      {label}
    </button>
  )
}
