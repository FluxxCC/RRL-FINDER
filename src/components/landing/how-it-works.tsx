"use client"

import { motion, useInView } from "framer-motion"
import { useRef } from "react"
import { Search, ScanText, FileText, Download } from "lucide-react"

const steps = [
  {
    step: "01",
    icon: Search,
    title: "Enter Your Topic",
    description: "Type your research subject or paste keywords. The system searches multiple academic databases simultaneously.",
    color: "blue",
    iconBg: "bg-blue-100",
    iconColor: "text-blue-700",
    stepColor: "text-blue-600",
  },
  {
    step: "02",
    icon: ScanText,
    title: "AI Reads & Analyzes",
    description: "Our AI scans abstracts, extracts key findings, groups related studies by theme, and identifies research gaps.",
    color: "violet",
    iconBg: "bg-cyan-100",
    iconColor: "text-cyan-700",
    stepColor: "text-cyan-600",
  },
  {
    step: "03",
    icon: FileText,
    title: "RRL is Generated",
    description: "A coherent, well-structured literature review paragraph is generated with proper in-text APA citations.",
    color: "indigo",
    iconBg: "bg-indigo-100",
    iconColor: "text-indigo-700",
    stepColor: "text-indigo-600",
  },
  {
    step: "04",
    icon: Download,
    title: "Export & Use",
    description: "Copy your RRL and full reference list, verify sources via DOI links, and paste directly into your paper.",
    color: "emerald",
    iconBg: "bg-sky-100",
    iconColor: "text-sky-700",
    stepColor: "text-sky-600",
  },
]

function StepCard({ step, index }: { step: typeof steps[0]; index: number }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: "-60px" })

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 30 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.5, delay: index * 0.15 }}
      className="flex flex-col items-center text-center relative"
    >
      <div className={`relative z-10 w-24 h-24 rounded-2xl ${step.iconBg} flex flex-col items-center justify-center mb-6 shadow-sm border border-white`}>
        <step.icon className={`h-8 w-8 ${step.iconColor}`} />
        <span className={`text-xs font-bold mt-1 ${step.stepColor}`}>{step.step}</span>
      </div>
      <h3 className="text-lg font-bold text-slate-800 mb-2">{step.title}</h3>
      <p className="text-slate-500 text-sm leading-relaxed">{step.description}</p>
    </motion.div>
  )
}

export function HowItWorks() {
  const headerRef = useRef(null)
  const headerInView = useInView(headerRef, { once: true, margin: "-80px" })

  return (
    <section id="how-it-works" className="w-full py-24 bg-[linear-gradient(145deg,#f8fafc_0%,#ffffff_52%,#eff6ff_100%)] border-t border-slate-200">
      <div className="container mx-auto px-4 md:px-6">
        <motion.div
          ref={headerRef}
          initial={{ opacity: 0, y: 20 }}
          animate={headerInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.5 }}
          className="text-center mb-16"
        >
          <span className="text-sm font-semibold text-cyan-600 uppercase tracking-wider">How It Works</span>
          <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            From search to RRL in minutes
          </h2>
          <p className="mt-4 max-w-xl mx-auto text-slate-500 text-lg">
            No more spending hours reading dozens of papers. Let AI do the heavy lifting.
          </p>
        </motion.div>

        <div className="relative">
          {/* Connecting line */}
          <div className="absolute top-12 left-0 right-0 hidden lg:block">
            <div className="mx-auto max-w-4xl px-16">
              <div className="h-px bg-gradient-to-r from-blue-100 via-cyan-200 to-indigo-100" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {steps.map((step, index) => (
              <StepCard key={step.step} step={step} index={index} />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
