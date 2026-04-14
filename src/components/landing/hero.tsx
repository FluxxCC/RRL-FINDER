"use client"

import { motion } from "framer-motion"
import { Search, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useRouter } from "next/navigation"
import { useState } from "react"

export function Hero() {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const container = {
    hidden: {},
    show: {
      transition: {
        staggerChildren: 0.08,
      },
    },
  }
  const item = {
    hidden: { opacity: 0, y: 18 },
    show: { opacity: 1, y: 0 },
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (query.trim()) router.push(`/search?q=${encodeURIComponent(query)}`)
  }

  const exampleTopics = [
    "AI in education",
    "Climate change solutions",
    "Mental health interventions",
    "Machine learning healthcare",
  ]

  return (
    <section id="home" className="relative w-full min-h-[calc(100vh-4rem)] flex items-center justify-center overflow-hidden bg-[linear-gradient(145deg,#f8fafc_0%,#ffffff_50%,#eff6ff_100%)]">
      {/* Animated blobs */}
      <motion.div
        className="absolute top-20 left-10 w-72 h-72 rounded-full bg-gradient-to-br from-blue-200/50 to-cyan-100/25 blur-3xl"
        animate={{ x: [0, 30, 0], y: [0, -20, 0], scale: [1, 1.1, 1] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute bottom-20 right-10 w-96 h-96 rounded-full bg-gradient-to-br from-sky-100/60 to-blue-100/50 blur-3xl"
        animate={{ x: [0, -25, 0], y: [0, 20, 0], scale: [1, 1.15, 1] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 1 }}
      />
      <motion.div
        className="absolute top-1/2 left-1/3 w-64 h-64 rounded-full bg-gradient-to-br from-cyan-100/45 to-indigo-100/30 blur-3xl"
        animate={{ x: [0, 20, -10, 0], y: [0, -30, 10, 0], scale: [1, 1.05, 0.95, 1] }}
        transition={{ duration: 12, repeat: Infinity, ease: "easeInOut", delay: 2 }}
      />

      {/* Floating academic paper cards */}
      <motion.div
        className="absolute top-24 right-16 hidden lg:block bg-white/90 backdrop-blur border border-slate-200 rounded-xl shadow-lg shadow-slate-200/40 p-4 w-56"
        initial={{ opacity: 0, y: 20, rotate: 3 }}
        animate={{ opacity: 1, y: [0, -8, 0], rotate: 3 }}
        transition={{ opacity: { duration: 0.8, delay: 1 }, y: { duration: 4, repeat: Infinity, ease: "easeInOut", delay: 1 } }}
      >
        <div className="flex items-start gap-2">
          <div className="w-2 h-2 mt-1.5 rounded-full bg-blue-500 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-slate-700">Impact of AI on Learning</p>
            <p className="text-xs text-slate-500 mt-1">Smith et al. (2023)</p>
            <div className="mt-2 flex gap-1">
              <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Open Access</span>
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div
        className="absolute bottom-32 left-16 hidden lg:block bg-white/90 backdrop-blur border border-slate-200 rounded-xl shadow-lg shadow-slate-200/40 p-4 w-60"
        initial={{ opacity: 0, y: 20, rotate: -2 }}
        animate={{ opacity: 1, y: [0, 8, 0], rotate: -2 }}
        transition={{ opacity: { duration: 0.8, delay: 1.4 }, y: { duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.5 } }}
      >
        <div className="flex items-start gap-2">
          <div className="w-2 h-2 mt-1.5 rounded-full bg-cyan-500 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-slate-700">Deep Learning in Healthcare</p>
            <p className="text-xs text-slate-500 mt-1">Johnson & Lee (2024)</p>
            <div className="mt-2 flex gap-1">
              <span className="text-[10px] bg-cyan-100 text-cyan-700 px-2 py-0.5 rounded-full">DOI Available</span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Main content */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="relative z-10 container mx-auto px-4 md:px-6 text-center"
      >
        <motion.h1
          variants={item}
          className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight text-slate-900 mb-6 leading-tight"
          transition={{ duration: 0.55, ease: "easeOut" }}
        >
          Your{" "}
          <span className="relative">
            <span className="bg-gradient-to-r from-slate-900 via-blue-600 to-cyan-500 bg-clip-text text-transparent">
              RRL
            </span>
          </span>
          ,{" "}
          <br className="hidden sm:block" />
          Written by AI.
        </motion.h1>

        <motion.p
          variants={item}
          className="mx-auto max-w-[650px] text-slate-500 text-lg md:text-xl mb-10 leading-relaxed"
          transition={{ duration: 0.55, ease: "easeOut" }}
        >
          Search across <span className="font-semibold text-slate-700">Semantic Scholar</span>, <span className="font-semibold text-slate-700">OpenAlex</span>, and <span className="font-semibold text-slate-700">CrossRef</span>. Let AI summarize, group, and generate your entire literature review with proper APA citations.
        </motion.p>

        <motion.div
          variants={item}
          className="max-w-xl mx-auto"
          transition={{ duration: 0.55, ease: "easeOut" }}
        >
          <motion.form
            whileHover={{ y: -2, boxShadow: "0 24px 48px rgba(59,130,246,0.12)" }}
            transition={{ duration: 0.2 }}
            onSubmit={handleSearch}
            className="flex gap-2 p-2 bg-white rounded-2xl shadow-xl shadow-blue-100/40 border border-slate-200"
          >
            <Search className="ml-2 h-5 w-5 self-center text-slate-400 shrink-0" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 border-none shadow-none focus-visible:ring-0 text-base h-11 bg-transparent placeholder:text-slate-400"
              placeholder="Enter your research topic..."
              type="text"
            />
            <Button type="submit" className="h-11 px-6 rounded-xl text-sm font-semibold shrink-0">
              Search
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </motion.form>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {exampleTopics.map((topic, index) => (
              <motion.button
                key={topic}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.35 + index * 0.05 }}
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => router.push(`/search?q=${encodeURIComponent(topic)}`)}
                className="text-xs px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-500 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
              >
                {topic}
              </motion.button>
            ))}
          </div>
        </motion.div>

        <motion.div
          variants={item}
          className="mt-10 flex items-center justify-center gap-6 text-sm text-slate-500"
          transition={{ duration: 0.5 }}
        >
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-400" />Open-access priority</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-cyan-400" />APA auto-citation</span>
        </motion.div>
      </motion.div>
    </section>
  )
}
