"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  FileText,
  GraduationCap,
  Search,
  Shield,
  Sparkles,
  Wand2,
  Zap,
} from "lucide-react"

import { MarketingHeader } from "@/components/marketing/marketing-header"
import { Button } from "@/components/ui/button"
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  billingIntervalLabel,
  formatPlanPricePhp,
  getPlanFeatureHighlights,
  type SubscriptionPlan,
} from "@/lib/subscription-data"

const features = [
  {
    icon: Search,
    title: "AI source discovery",
    description: "Search 12+ academic databases from one prompt instead of manually collecting papers one by one.",
    gradient: "from-blue-500 to-cyan-500",
    detail: "Semantic Scholar, OpenAlex, Crossref, and more",
  },
  {
    icon: Wand2,
    title: "Paraphrased RRL drafting",
    description: "Turn selected studies into a cleaner Chapter 2 draft that feels more like a writing assistant.",
    gradient: "from-violet-500 to-purple-500",
    detail: "Coherent, synthesized, properly cited",
  },
  {
    icon: FileText,
    title: "APA-ready references",
    description: "Generate references alongside the draft so your output is easier to bring into a research paper.",
    gradient: "from-indigo-500 to-blue-500",
    detail: "7th edition APA format, auto-generated",
  },
]

const steps = [
  {
    number: "01",
    title: "Enter your topic",
    description: "Start with a title, problem statement, or a plain-language research topic.",
  },
  {
    number: "02",
    title: "Review suggested sources",
    description: "RRL Finder gathers relevant papers so you can choose the strongest studies quickly.",
  },
  {
    number: "03",
    title: "Generate and save",
    description: "Create a Chapter 2-style draft with APA references, then save the work to your workspace.",
  },
]

const testimonials = [
  {
    quote: "Went from 3 days of manual source hunting to 30 minutes. The gap finder alone saved my thesis proposal.",
    name: "Maria Santos",
    role: "Graduate Student, Education",
  },
  {
    quote: "The APA references come out clean every time. I actually trust the output enough to use it directly.",
    name: "James Rivera",
    role: "Senior, Psychology",
  },
  {
    quote: "I recommended it to my whole class. The free plan is genuinely useful, not just a teaser.",
    name: "Angela Cruz",
    role: "Master's Student, CS",
  },
]

function mapPricingPlans(plans: SubscriptionPlan[]) {
  return plans.map((plan, index) => ({
    code: plan.code,
    name: plan.name,
    price: formatPlanPricePhp(plan.pricePhp),
    period: billingIntervalLabel(plan.billingInterval),
    description: plan.description,
    features: getPlanFeatureHighlights(plan),
    cta: plan.code === "free" ? "Start free" : `Choose ${plan.name}`,
    href: "/register",
    featured: plan.code === "plus" || (plans.length > 1 && index === 1),
  }))
}

export default function Home() {
  const [pricingPlans, setPricingPlans] = useState(() => mapPricingPlans(DEFAULT_SUBSCRIPTION_PLANS))

  useEffect(() => {
    let active = true

    const loadPlans = async () => {
      try {
        const response = await fetch("/api/subscription-plans", { cache: "no-store" })
        const payload = (await response.json()) as { plans?: SubscriptionPlan[] }

        if (!active || !response.ok || !payload.plans || payload.plans.length === 0) {
          return
        }

        setPricingPlans(mapPricingPlans(payload.plans))
      } catch {
        // Keep the local fallback plans while the Supabase tables are still being created.
      }
    }

    void loadPlans()

    return () => {
      active = false
    }
  }, [])

  return (
    <div className="min-h-screen bg-background">
      <MarketingHeader currentPage="landing" />

      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 sm:px-6">
        {/* Hero */}
        <section className="relative flex min-h-[80vh] items-center justify-center py-16 sm:py-20">
          <div className="absolute inset-0 -z-10 overflow-hidden">
            <div className="absolute left-1/2 top-0 -translate-x-1/2 h-[600px] w-[900px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(99,102,241,0.08)_0%,transparent_70%)]" />
            <div className="absolute right-0 top-1/4 h-[400px] w-[400px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(139,92,246,0.06)_0%,transparent_70%)]" />
          </div>

          <div className="w-full max-w-3xl">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="mb-4 flex justify-center"
            >
              <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200/60 bg-indigo-50/80 px-4 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-100/40">
                <Sparkles className="h-3.5 w-3.5" />
                AI-powered research assistant
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.05 }}
              className="text-center"
            >
              <h1 className="text-balance text-4xl font-bold tracking-tight text-slate-950 sm:text-[3.25rem] lg:text-6xl">
                Write your{" "}
                <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 bg-clip-text text-transparent">
                  Chapter 2
                </span>{" "}
                in minutes
              </h1>
              <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-slate-500 sm:text-lg">
                Enter your research topic and let RRL Finder search academic sources, synthesize findings, and draft your Review of Related Literature with APA references.
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.12 }}
              className="mt-10 rounded-[22px] border border-slate-200/80 bg-white p-2 shadow-[0_16px_48px_rgba(15,23,42,0.08)] ring-1 ring-slate-200/40"
            >
              <div className="flex items-center gap-2">
                <Link
                  href="/search"
                  className="flex h-12 min-w-0 flex-1 items-center rounded-xl px-4 text-base text-slate-400 transition-colors hover:text-slate-500"
                >
                  Ask RRL Finder anything about your topic...
                </Link>
                <Button size="icon" className="h-12 w-12 shrink-0 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/40 transition-shadow border-0" asChild>
                  <Link href="/search">
                    <ArrowUp className="h-5 w-5" />
                  </Link>
                </Button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.18 }}
              className="mt-8 flex flex-wrap items-center justify-center gap-3"
            >
              <Button size="lg" className="h-12 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 font-semibold shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/40 transition-shadow border-0" asChild>
                <Link href="/register">
                  Get started free
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="h-12 rounded-xl border-slate-200/80 px-6 font-semibold" asChild>
                <Link href="/search">
                  Try the workspace
                </Link>
              </Button>
            </motion.div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="mt-5 text-center text-xs text-slate-400"
            >
              No credit card required &middot; Free plan available
            </motion.p>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="py-16 sm:py-20">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="mb-10 text-center"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-600">Features</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Built for faster RRL writing
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-500">
              Every feature is designed to reduce the gap between your research question and a polished Chapter 2 draft.
            </p>
          </motion.div>

          <div className="grid gap-5 md:grid-cols-3">
            {features.map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{ duration: 0.4, delay: index * 0.1 }}
                whileHover={{ y: -6, transition: { duration: 0.25 } }}
                className="group relative overflow-hidden rounded-[24px] border border-slate-200/80 bg-white p-7 shadow-[0_12px_32px_rgba(15,23,42,0.06)] transition-shadow hover:shadow-[0_20px_44px_rgba(15,23,42,0.1)]"
              >
                <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gradient-to-br opacity-[0.07] transition-opacity group-hover:opacity-[0.12]" />
                <div className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${feature.gradient} text-white shadow-lg`}>
                  <feature.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-semibold tracking-tight text-slate-950">
                  {feature.title}
                </h3>
                <p className="mt-2.5 text-sm leading-7 text-slate-500">
                  {feature.description}
                </p>
                <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
                  {feature.detail}
                  <ArrowRight className="h-3 w-3" />
                </p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="py-16 sm:py-20">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="mb-10 text-center"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-600">How it works</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              A simpler research workflow
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-500">
              Three steps from topic to Chapter 2 draft. No manual copy-pasting between databases.
            </p>
          </motion.div>

          <div className="grid gap-5 md:grid-cols-3">
            {steps.map((step, index) => (
              <motion.div
                key={step.number}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{ duration: 0.4, delay: index * 0.1 }}
                className="group relative rounded-[24px] border border-slate-200/80 bg-white p-7 shadow-[0_12px_32px_rgba(15,23,42,0.06)]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-bold text-white shadow-sm shadow-indigo-500/20">
                  {step.number}
                </div>
                <h3 className="mt-5 text-lg font-semibold tracking-tight text-slate-950">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm leading-7 text-slate-500">
                  {step.description}
                </p>
                {index < steps.length - 1 && (
                  <div className="absolute -right-3 top-1/2 hidden h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 md:flex">
                    <ArrowRight className="h-3 w-3" />
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </section>

        {/* Testimonials */}
        <section className="py-16 sm:py-20">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="mb-10 text-center"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-600">Testimonials</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Trusted by researchers
            </h2>
          </motion.div>

          <div className="grid gap-5 md:grid-cols-3">
            {testimonials.map((testimonial, index) => (
              <motion.div
                key={testimonial.name}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{ duration: 0.4, delay: index * 0.1 }}
                className="relative rounded-[24px] border border-slate-200/80 bg-white p-7 shadow-[0_12px_32px_rgba(15,23,42,0.06)]"
              >
                <span className="absolute left-6 top-5 font-serif text-4xl leading-none text-indigo-100">&ldquo;</span>
                <p className="relative text-sm leading-7 text-slate-600 italic pl-1">
                  {testimonial.quote}
                </p>
                <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white shadow-sm shadow-indigo-500/20">
                    {testimonial.name.split(" ").map(n => n[0]).join("")}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{testimonial.name}</p>
                    <p className="text-xs text-slate-500">{testimonial.role}</p>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="py-16 pb-20 sm:pb-24">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="mb-10 text-center"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-600">Pricing</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Student-friendly plans
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-500">
              Start free, upgrade when your workload grows. No hidden fees.
            </p>
          </motion.div>

          <div className="grid gap-5 md:grid-cols-3">
            {pricingPlans.map((plan, index) => (
              <motion.div
                key={plan.code}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{ duration: 0.4, delay: index * 0.1 }}
                className={plan.featured
                  ? "relative rounded-[24px] border border-indigo-500/30 bg-gradient-to-b from-indigo-600 to-violet-700 p-7 text-white shadow-[0_20px_50px_rgba(99,102,241,0.2)]"
                  : "rounded-[24px] border border-slate-200/80 bg-white p-7 shadow-[0_12px_32px_rgba(15,23,42,0.06)]"}
              >
                {plan.featured && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-lg shadow-amber-500/25">
                    Most popular
                  </span>
                )}
                <div className="flex items-center justify-between gap-3">
                  <h3 className={plan.featured ? "text-xl font-bold" : "text-xl font-bold text-slate-950"}>
                    {plan.name}
                  </h3>
                  {plan.featured ? (
                    <Zap className="h-5 w-5 text-amber-300" />
                  ) : null}
                </div>

                <div className="mt-5 flex items-end gap-1">
                  <span className={plan.featured ? "text-4xl font-bold" : "text-4xl font-bold text-slate-950"}>
                    {plan.price}
                  </span>
                  <span className={plan.featured ? "pb-1.5 text-sm text-indigo-200" : "pb-1.5 text-sm text-slate-500"}>
                    {plan.period}
                  </span>
                </div>

                <p className={plan.featured ? "mt-3 text-sm leading-7 text-indigo-100" : "mt-3 text-sm leading-7 text-slate-500"}>
                  {plan.description}
                </p>

                <div className="mt-5 space-y-3">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex items-start gap-3">
                      <div className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${plan.featured ? "bg-white/15" : "bg-indigo-50"}`}>
                        <Check className={`h-3 w-3 ${plan.featured ? "text-white" : "text-indigo-600"}`} />
                      </div>
                      <p className={plan.featured ? "text-sm text-indigo-100" : "text-sm text-slate-600"}>
                        {feature}
                      </p>
                    </div>
                  ))}
                </div>

                <Button
                  className={plan.featured
                    ? "mt-6 h-11 w-full rounded-xl bg-white text-indigo-700 font-semibold hover:bg-indigo-50 shadow-lg shadow-black/10 border-0"
                    : "mt-6 h-11 w-full rounded-xl font-semibold"}
                  asChild
                >
                  <Link href={plan.href}>
                    {plan.cta}
                    {!plan.featured && <ArrowRight className="ml-2 h-4 w-4" />}
                  </Link>
                </Button>
              </motion.div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="py-16 sm:py-20">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="relative overflow-hidden rounded-[28px] border border-indigo-500/20 bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 p-10 text-center text-white shadow-[0_24px_60px_rgba(99,102,241,0.25)] sm:p-14"
          >
            <div className="absolute -left-20 -top-20 h-60 w-60 rounded-full bg-white/5" />
            <div className="absolute -bottom-16 -right-16 h-48 w-48 rounded-full bg-white/5" />
            <h2 className="relative text-3xl font-bold tracking-tight sm:text-4xl">
              Start writing your Chapter 2 today
            </h2>
            <p className="relative mx-auto mt-4 max-w-xl text-sm leading-7 text-indigo-100">
              Join thousands of students who have cut their RRL writing time from days to minutes.
            </p>
            <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" className="h-12 rounded-xl bg-white px-6 font-semibold text-indigo-700 shadow-lg shadow-black/10 hover:bg-indigo-50 border-0" asChild>
                <Link href="/register">
                  Get started free
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="h-12 rounded-xl border-white/20 bg-white/10 px-6 font-semibold text-white hover:bg-white/20 hover:text-white backdrop-blur-sm" asChild>
                <Link href="/search">
                  Try the workspace
                </Link>
              </Button>
            </div>
          </motion.div>
        </section>

        {/* Footer */}
        <footer className="border-t border-slate-200/80 py-10">
          <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">RRL Finder</p>
                <p className="text-xs text-slate-500">AI research workspace</p>
              </div>
            </div>
            <div className="flex items-center gap-6">
              <Link href="/#features" className="text-sm text-slate-500 transition-colors hover:text-slate-900">Features</Link>
              <Link href="/#pricing" className="text-sm text-slate-500 transition-colors hover:text-slate-900">Pricing</Link>
              <Link href="/login" className="text-sm text-slate-500 transition-colors hover:text-slate-900">Log in</Link>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Shield className="h-3.5 w-3.5" />
              <span>Secure &middot; Private &middot; No spam</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}
