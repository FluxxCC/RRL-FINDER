import Link from "next/link"
import { motion } from "framer-motion"
import { BookOpen, GraduationCap, Sparkles } from "lucide-react"

import { MarketingHeader } from "@/components/marketing/marketing-header"

type AuthShellProps = {
  currentPage: "login" | "register"
  title: string
  subtitle: string
  footerText: string
  footerLinkHref: string
  footerLinkText: string
  children: React.ReactNode
}

export function AuthShell({
  currentPage,
  title,
  subtitle,
  footerText,
  footerLinkHref,
  footerLinkText,
  children,
}: AuthShellProps) {
  return (
    <div className="min-h-screen bg-background px-4 sm:px-6">
      <MarketingHeader currentPage={currentPage} />

      <div className="mx-auto flex min-h-screen max-w-6xl flex-col">
        <div className="relative mx-auto flex w-full flex-1 items-center justify-center py-10 sm:py-14">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="flex w-full max-w-4xl overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_20px_50px_rgba(15,23,42,0.08)]"
          >
            {/* Decorative left panel */}
            <div className="hidden w-[280px] shrink-0 flex-col justify-between bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 p-8 lg:flex">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur-sm">
                  <BookOpen className="h-5 w-5" />
                </div>
                <h2 className="mt-6 text-xl font-bold text-white">RRL Finder</h2>
                <p className="mt-2 text-sm leading-6 text-indigo-100">
                  AI-powered research workspace for students and researchers.
                </p>
              </div>

              <div className="space-y-4">
                <div className="rounded-2xl bg-white/10 p-4 backdrop-blur-sm">
                  <GraduationCap className="h-5 w-5 text-amber-300" />
                  <p className="mt-2 text-sm font-medium text-white">12+ databases</p>
                  <p className="mt-1 text-xs leading-5 text-indigo-200">Search Semantic Scholar, OpenAlex, Crossref, and more in one click.</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-4 backdrop-blur-sm">
                  <Sparkles className="h-5 w-5 text-amber-300" />
                  <p className="mt-2 text-sm font-medium text-white">AI drafting</p>
                  <p className="mt-1 text-xs leading-5 text-indigo-200">Generate Chapter 2 drafts with APA references automatically.</p>
                </div>
              </div>

              <p className="text-xs text-indigo-200/80">
                &copy; {new Date().getFullYear()} RRL Finder
              </p>
            </div>

            {/* Form panel */}
            <div className="flex-1 p-6 sm:p-8">
              <div className="mb-7 flex flex-col items-center text-center">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/80 px-4 py-1.5 text-xs font-semibold text-indigo-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Secure access to your workspace
                </div>
                <h1 className="text-balance text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{title}</h1>
                <p className="mt-2.5 max-w-sm text-sm leading-6 text-slate-500">{subtitle}</p>
              </div>

              {children}

              <p className="mt-6 text-center text-sm text-slate-500">
                {footerText}{" "}
                <Link href={footerLinkHref} className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline transition-colors">
                  {footerLinkText}
                </Link>
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
