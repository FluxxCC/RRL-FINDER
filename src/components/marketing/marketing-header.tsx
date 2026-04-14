import Link from "next/link"
import { BookOpen } from "lucide-react"

import { Button } from "@/components/ui/button"

type MarketingHeaderProps = {
  currentPage?: "landing" | "login" | "register"
}

function navHref(currentPage: MarketingHeaderProps["currentPage"], hash: string) {
  return currentPage === "landing" ? hash : `/${hash}`
}

export function MarketingHeader({ currentPage = "landing" }: MarketingHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/60 bg-white/80 backdrop-blur-xl supports-[backdrop-filter]:bg-white/70">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-6 px-4 py-3.5 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[1.05rem] font-bold tracking-tight text-slate-950">
              RRL Finder
            </p>
            <p className="hidden truncate text-xs text-slate-500 sm:block">
              AI-powered literature review workspace
            </p>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50/50 p-1 lg:flex">
          {[
            { href: navHref(currentPage, "#features"), label: "Features" },
            { href: navHref(currentPage, "#how-it-works"), label: "How it works" },
            { href: navHref(currentPage, "#pricing"), label: "Pricing" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-full px-4 py-2 text-sm font-medium text-slate-600 transition-all hover:bg-white hover:text-slate-950 hover:shadow-sm"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          {currentPage === "login" ? (
            <>
              <Button
                variant="ghost"
                className="hidden rounded-xl px-4 text-slate-600 sm:inline-flex"
              >
                Log in
              </Button>
              <Button className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-shadow border-0" asChild>
                <Link href="/register">Sign up</Link>
              </Button>
            </>
          ) : currentPage === "register" ? (
            <>
              <Button
                variant="ghost"
                className="hidden rounded-xl px-4 text-slate-600 sm:inline-flex"
                asChild
              >
                <Link href="/login">Log in</Link>
              </Button>
              <Button className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-shadow border-0">
                Sign up
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                className="hidden rounded-xl px-4 text-slate-600 sm:inline-flex"
                asChild
              >
                <Link href="/login">Log in</Link>
              </Button>
              <Button className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-shadow border-0" asChild>
                <Link href="/register">Sign up</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
