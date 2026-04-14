"use client"

import { motion } from "framer-motion"
import { useInView } from "framer-motion"
import { useRef } from "react"
import { Search, Brain, BookOpen, ExternalLink, Shield, Zap } from "lucide-react"

const features = [
  {
    icon: Search,
    title: "Multi-Source Smart Search",
    description: "Aggregates studies from Semantic Scholar, OpenAlex, and CrossRef simultaneously — finding the most cited, relevant papers for your topic.",
    color: "blue",
    gradient: "from-blue-600 to-cyan-500",
    bg: "bg-blue-50",
    iconBg: "bg-blue-100",
    iconColor: "text-blue-700",
  },
  {
    icon: Brain,
    title: "AI-Generated RRL",
    description: "Our AI reads, groups, and synthesizes multiple papers into a coherent Review of Related Literature paragraph, ready to use in your thesis.",
    color: "violet",
    gradient: "from-cyan-500 to-indigo-500",
    bg: "bg-cyan-50",
    iconBg: "bg-cyan-100",
    iconColor: "text-cyan-700",
  },
  {
    icon: BookOpen,
    title: "Auto APA Citation",
    description: "Every source is automatically formatted in APA 7th edition with author, year, title, journal, and DOI — zero manual citation work.",
    color: "indigo",
    gradient: "from-indigo-500 to-blue-600",
    bg: "bg-indigo-50",
    iconBg: "bg-indigo-100",
    iconColor: "text-indigo-700",
  },
  {
    icon: ExternalLink,
    title: "Clickable Source Links",
    description: "Every paper includes a direct DOI link or open-access PDF link. Verify any source in seconds with one click.",
    color: "sky",
    gradient: "from-sky-500 to-cyan-500",
    bg: "bg-sky-50",
    iconBg: "bg-sky-100",
    iconColor: "text-sky-700",
  },
  {
    icon: Shield,
    title: "Open-Access Priority",
    description: "The system prioritizes freely available research so you can always read the full paper — not just the abstract.",
    color: "emerald",
    gradient: "from-blue-500 to-teal-400",
    bg: "bg-teal-50",
    iconBg: "bg-teal-100",
    iconColor: "text-teal-700",
  },
  {
    icon: Zap,
    title: "Theme & Gap Detection",
    description: "AI identifies recurring themes across studies and highlights research gaps — helping you position your own study effectively.",
    color: "amber",
    gradient: "from-violet-500 to-blue-500",
    bg: "bg-violet-50",
    iconBg: "bg-violet-100",
    iconColor: "text-violet-700",
  },
]

function FeatureCard({ feature, index }: { feature: typeof features[0]; index: number }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: "-80px" })

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 40 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.5, delay: index * 0.1 }}
      className="group relative flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300"
    >
      <div className={`w-12 h-12 rounded-xl ${feature.iconBg} flex items-center justify-center`}>
        <feature.icon className={`h-6 w-6 ${feature.iconColor}`} />
      </div>
      <div>
        <h3 className="text-lg font-bold text-slate-800 mb-2">{feature.title}</h3>
        <p className="text-slate-500 leading-relaxed text-sm">{feature.description}</p>
      </div>
      <div className={`absolute inset-x-0 bottom-0 h-1 rounded-b-2xl bg-gradient-to-r ${feature.gradient} opacity-0 group-hover:opacity-100 transition-opacity duration-300`} />
    </motion.div>
  )
}

export function Features() {
  const headerRef = useRef(null)
  const headerInView = useInView(headerRef, { once: true, margin: "-80px" })

  return (
    <section id="features" className="w-full py-24 bg-white border-t border-slate-200">
      <div className="container mx-auto px-4 md:px-6">
        <motion.div
          ref={headerRef}
          initial={{ opacity: 0, y: 20 }}
          animate={headerInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.5 }}
          className="text-center mb-16"
        >
          <span className="text-sm font-semibold text-blue-600 uppercase tracking-wider">Features</span>
          <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Everything for your literature review
          </h2>
          <p className="mt-4 max-w-2xl mx-auto text-slate-500 text-lg">
            From raw search results to a polished RRL — all in one tool.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feature, index) => (
            <FeatureCard key={feature.title} feature={feature} index={index} />
          ))}
        </div>
      </div>
    </section>
  )
}
