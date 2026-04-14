"use client"

import { motion, useInView, useMotionValue, useTransform, animate } from "framer-motion"
import { useRef, useEffect } from "react"

function AnimatedCounter({ to, suffix = "" }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const motionVal = useMotionValue(0)
  const rounded = useTransform(motionVal, (v) => Math.round(v).toLocaleString() + suffix)
  const inView = useInView(ref, { once: true })

  useEffect(() => {
    if (inView) {
      animate(motionVal, to, { duration: 2, ease: "easeOut" })
    }
  }, [inView, motionVal, to])

  return <motion.span ref={ref}>{rounded}</motion.span>
}

const stats = [
  { value: 200, suffix: "M+", label: "Academic Papers Indexed" },
  { value: 3, suffix: " APIs", label: "Research Sources" },
  { value: 100, suffix: "%", label: "Free & Open Access" },
  { value: 60, suffix: "s", label: "Avg. RRL Generation Time" },
]

export function Stats() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: "-80px" })

  return (
    <section className="w-full py-20 bg-gradient-to-r from-slate-900 via-blue-700 to-cyan-500">
      <div className="container mx-auto px-4 md:px-6" ref={ref}>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.5 }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-8"
        >
          {stats.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={inView ? { opacity: 1, scale: 1 } : {}}
              transition={{ duration: 0.5, delay: i * 0.1 }}
              className="flex flex-col items-center text-center"
            >
              <span className="text-4xl sm:text-5xl font-extrabold text-white">
                {inView && <AnimatedCounter to={stat.value} suffix={stat.suffix} />}
              </span>
              <span className="mt-2 text-blue-100 text-sm font-medium">{stat.label}</span>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}
