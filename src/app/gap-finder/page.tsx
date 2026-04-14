"use client"

import { Suspense, useMemo, useState } from "react"
import { CheckCircle2, Lightbulb, Loader2, SearchCheck, Sparkles, Split, Target } from "lucide-react"

import { ChatLayout } from "@/components/workspace/chat-layout"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "sonner"

export const dynamic = "force-dynamic"

type StructuredStudy = {
  systemApplication: string
  interventionTechnology: string
  keyFeatures: string[]
  intendedOutcomes: string[]
  contextDomain: string
  evaluationMethod: string
}

type RrlEntry = {
  id: string
  label: string
  rawText: string
  title: string
  authorsYear: string
  topicApplication: string
  variablesFocus: string[]
  contextDomain: string
  findings: string
  limitations: string
  evaluationMethod: string
}

type RrlComparison = {
  rrlId: string
  rrlLabel: string
  alignment: string
  differences: string[]
  potentialGapSignals: string[]
}

type DetectedGap = {
  type: "population gap" | "application gap" | "feature gap" | "context gap" | "evaluation gap"
  title: string
  explanation: string
  evidence: string
  whyItMatters: string
}

type GapAnalysis = {
  overview: string
  studyStructure: StructuredStudy
  detectedRrlEntries: RrlEntry[]
  comparisons: RrlComparison[]
  detectedGaps: DetectedGap[]
  researchGapParagraph: string
  sourceLabel: string
  extractedCharacters: number
  usedFallback: boolean
  fallbackReason: string | null
}

type AnalysisStageKey =
  | "analyzing-study"
  | "splitting-rrl"
  | "preparing-analysis"
  | "creating-analysis"
  | "finding-gaps"
  | "completed"

type AnalysisProgressDetails = {
  entryCount?: number
  fastMode?: boolean
  sourceLabel?: string
  usedFallback?: boolean
  retrying?: boolean
}

type GapFinderStreamEvent =
  | {
      type: "progress"
      stage: AnalysisStageKey
      details?: AnalysisProgressDetails
    }
  | {
      type: "result"
      data: GapAnalysis
    }
  | {
      type: "error"
      error: string
    }

const ANALYSIS_STAGE_ORDER: AnalysisStageKey[] = [
  "analyzing-study",
  "splitting-rrl",
  "preparing-analysis",
  "creating-analysis",
  "finding-gaps",
  "completed",
]

const ANALYSIS_STAGE_META: Record<
  AnalysisStageKey,
  { title: string; description: string; icon: typeof SearchCheck }
> = {
  "analyzing-study": {
    title: "Analyzing your study",
    description: "Reading the study description and extracting the main focus, outcomes, and context.",
    icon: SearchCheck,
  },
  "splitting-rrl": {
    title: "Splitting the RRL corpus",
    description: "Detecting boundaries between reviewed studies and organizing them into candidate entries.",
    icon: Split,
  },
  "preparing-analysis": {
    title: "Preparing the analysis set",
    description: "Selecting the working literature set and building structured evidence for comparison.",
    icon: Target,
  },
  "creating-analysis": {
    title: "Creating structured analysis",
    description: "Generating the AI-backed literature comparison and validating the extracted structure.",
    icon: Sparkles,
  },
  "finding-gaps": {
    title: "Finding the research gap",
    description: "Comparing the study against the reviewed literature and assembling the final gap statements.",
    icon: Lightbulb,
  },
  completed: {
    title: "Analysis complete",
    description: "The research gap analysis is ready and the results have been loaded below.",
    icon: CheckCircle2,
  },
}

export default function GapFinderPageWrapper() {
  return (
    <Suspense fallback={<GapFinderLoading />}>
      <GapFinderPage />
    </Suspense>
  )
}

function getAnalysisStageIndex(stage: AnalysisStageKey) {
  return ANALYSIS_STAGE_ORDER.indexOf(stage)
}

function describeStageDetails(stage: AnalysisStageKey, details: AnalysisProgressDetails | null) {
  if (!details) return null

  if (stage === "splitting-rrl" && typeof details.entryCount === "number") {
    return `${details.entryCount} candidate RRL entr${details.entryCount === 1 ? "y" : "ies"} detected so far.`
  }

  if (stage === "preparing-analysis") {
    const parts: string[] = []
    if (typeof details.entryCount === "number") {
      parts.push(`${details.entryCount} entries prepared for structured comparison.`)
    }
    if (details.fastMode) {
      parts.push("Fast mode is active to keep the analysis responsive.")
    }
    return parts.join(" ")
  }

  if (stage === "creating-analysis" && details.retrying) {
    return "Retrying the structured analysis path to recover a cleaner result."
  }

  if (stage === "finding-gaps") {
    if (details.retrying) {
      return "Recovering the final comparison and gap statements from the backup AI path."
    }
    if (details.sourceLabel) {
      return `Using ${details.sourceLabel} to finalize the gap analysis.`
    }
  }

  if (stage === "completed") {
    if (details.usedFallback) {
      return "Completed using the fallback analysis path."
    }
    if (details.sourceLabel) {
      return `Completed using ${details.sourceLabel}.`
    }
  }

  return null
}

function AnalysisProgressModal({
  open,
  activeStage,
  stageDetails,
}: {
  open: boolean
  activeStage: AnalysisStageKey
  stageDetails: AnalysisProgressDetails | null
}) {
  const activeIndex = getAnalysisStageIndex(activeStage)
  const progressValue = Math.max(8, ((activeIndex + 1) / ANALYSIS_STAGE_ORDER.length) * 100)
  const meta = ANALYSIS_STAGE_META[activeStage]
  const Icon = meta.icon
  const completedSteps = activeIndex
  const isComplete = activeStage === "completed"

  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        className="w-[min(92vw,36rem)] max-w-[36rem] rounded-[28px] border border-slate-200 bg-white p-0 text-slate-900 shadow-[0_24px_70px_rgba(15,23,42,0.18)] overflow-hidden"
      >
        {/* Progress bar at top */}
        <div className="h-1 w-full bg-slate-100">
          <div
            className="h-full bg-[linear-gradient(90deg,#6366f1,#8b5cf6,#a78bfa)] transition-[width] duration-700 ease-out"
            style={{ width: `${progressValue}%` }}
          />
        </div>

        <div className="px-6 pt-6 pb-2 sm:px-7">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-lg font-semibold tracking-tight text-slate-950">
              Gap Analysis
            </DialogTitle>
            <span className="text-xs font-semibold tabular-nums text-slate-400">
              {Math.round(progressValue)}%
            </span>
          </div>
          {/* Step dots */}
          <div className="mt-4 flex items-center gap-1.5">
            {ANALYSIS_STAGE_ORDER.map((stage, index) => {
              const isDone = index < activeIndex
              const isCurrent = index === activeIndex
              return (
                <div key={stage} className="flex items-center gap-1.5">
                  <div
                    className={[
                      "h-1.5 rounded-full transition-all duration-500",
                      isCurrent
                        ? "w-6 bg-indigo-500"
                        : isDone
                          ? "w-1.5 bg-indigo-400"
                          : "w-1.5 bg-slate-200",
                    ].join(" ")}
                  />
                </div>
              )
            })}
          </div>
        </div>

        {/* Single active step card with transition */}
        <div className="px-6 pb-6 sm:px-7">
          <div
            key={activeStage}
            className={[
              "rounded-[22px] border p-5 transition-all duration-300",
              isComplete
                ? "border-emerald-200 bg-gradient-to-br from-emerald-50 to-green-50/50"
                : "border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-violet-50/50",
            ].join(" ")}
          >
            <div className="flex items-center gap-4">
              <div
                className={[
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ring-1 transition-colors duration-300",
                  isComplete
                    ? "bg-emerald-100 text-emerald-600 ring-emerald-200"
                    : "bg-white text-indigo-600 ring-indigo-200 shadow-sm",
                ].join(" ")}
              >
                {isComplete ? (
                  <CheckCircle2 className="h-6 w-6" />
                ) : (
                  <Loader2 className="h-6 w-6 animate-spin" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{meta.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  {describeStageDetails(activeStage, stageDetails) || meta.description}
                </p>
              </div>
            </div>
          </div>

          {/* Completed steps summary */}
          {completedSteps > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ANALYSIS_STAGE_ORDER.slice(0, activeIndex).map((stage) => {
                const stepMeta = ANALYSIS_STAGE_META[stage]
                return (
                  <span
                    key={stage}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"
                  >
                    <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                    {stepMeta.title}
                  </span>
                )
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function GapFinderPage() {
  const [studyText, setStudyText] = useState("")
  const [rrlCorpus, setRrlCorpus] = useState("")
  const [analysis, setAnalysis] = useState<GapAnalysis | null>(null)
  const [loading, setLoading] = useState(false)
  const [activeStage, setActiveStage] = useState<AnalysisStageKey>("analyzing-study")
  const [stageDetails, setStageDetails] = useState<AnalysisProgressDetails | null>(null)

  const studyCharacterCount = useMemo(() => studyText.trim().length, [studyText])
  const corpusCharacterCount = useMemo(() => rrlCorpus.trim().length, [rrlCorpus])

  const handleAnalyze = async () => {
    if (!studyText.trim()) {
      toast.error("Add your study description, objectives, or problem statement first.")
      return
    }

    if (!rrlCorpus.trim()) {
      toast.error("Paste your RRL corpus before analyzing.")
      return
    }

    setLoading(true)
    setActiveStage("analyzing-study")
    setStageDetails(null)

    try {
      const response = await fetch("/api/gap-finder", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-gap-finder-stream": "1",
        },
        body: JSON.stringify({
          studyText,
          rrlCorpus,
        }),
      })

      if (!response.ok) {
        const payload = await response.json()
        throw new Error(typeof payload?.error === "string" ? payload.error : "Gap analysis failed.")
      }

      if (!response.body) {
        throw new Error("Gap analysis stream was not available.")
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let finalAnalysis: GapAnalysis | null = null
      let streamedError: string | null = null

      const processLine = (line: string) => {
        if (!line.trim()) return
        const event = JSON.parse(line) as GapFinderStreamEvent

        if (event.type === "progress") {
          setActiveStage(event.stage)
          setStageDetails(event.details ?? null)
          return
        }

        if (event.type === "result") {
          finalAnalysis = event.data
          setActiveStage("completed")
          setStageDetails({
            sourceLabel: event.data.sourceLabel,
            usedFallback: event.data.usedFallback,
          })
          return
        }

        streamedError = event.error
      }

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split("\n")
        buffer = lines.pop() ?? ""

        for (const line of lines) {
          processLine(line)
        }
      }

      const trailing = decoder.decode()
      if (trailing) buffer += trailing
      if (buffer.trim()) {
        processLine(buffer)
      }

      if (streamedError) {
        throw new Error(streamedError)
      }

      if (!finalAnalysis) {
        throw new Error("Gap analysis finished without returning a result.")
      }

      setAnalysis(finalAnalysis)
      toast.success("Research gap analysis generated.")
    } catch (error) {
      const message = error instanceof Error ? error.message : "Gap analysis failed."
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  const clearForm = () => {
    setStudyText("")
    setRrlCorpus("")
    setAnalysis(null)
    setActiveStage("analyzing-study")
    setStageDetails(null)
  }

  const comparisonMap = new Map(analysis?.comparisons.map((comparison) => [comparison.rrlId, comparison]) ?? [])

  return (
    <ChatLayout activePage="gap-finder">
      <AnalysisProgressModal open={loading} activeStage={activeStage} stageDetails={stageDetails} />
      <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
        <section className="rounded-[24px] border border-slate-200/80 bg-white p-6 shadow-[0_12px_32px_rgba(15,23,42,0.06)] sm:p-8">
          <div className="max-w-4xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/80 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              AI-powered analysis
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Research Gap Finder
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-500 sm:text-base">
              Paste your proposed study and your full RRL corpus. The system automatically detects individual reviewed
              studies, structures them, compares them against your study, and generates literature-based research gaps.
            </p>
          </div>
        </section>

        <section className="rounded-[24px] border border-slate-200/80 bg-white p-6 shadow-[0_12px_32px_rgba(15,23,42,0.06)] sm:p-8">
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-200/80 bg-gradient-to-br from-slate-50/80 to-indigo-50/30 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-950">Your Study</p>
                  <p className="mt-1 text-sm leading-6 text-slate-500">
                    Paste your objectives, study description, or problem statement.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500">
                  {studyCharacterCount.toLocaleString()} chars
                </div>
              </div>

              <textarea
                value={studyText}
                onChange={(event) => setStudyText(event.target.value)}
                placeholder="Example: This study aims to determine how digital study planners influence the time management and academic performance of Grade 12 STEM students in private schools."
                className="mt-4 min-h-[220px] w-full rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm leading-7 text-slate-700 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 placeholder:text-slate-400"
              />
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-gradient-to-br from-slate-50/80 to-violet-50/30 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-950">RRL Corpus</p>
                  <p className="mt-1 text-sm leading-6 text-slate-500">
                    Paste your reviewed studies in one block of text. The system will automatically detect study
                    boundaries and split them into individual RRL entries.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500">
                  {corpusCharacterCount.toLocaleString()} chars
                </div>
              </div>

              <textarea
                value={rrlCorpus}
                onChange={(event) => setRrlCorpus(event.target.value)}
                placeholder="Paste your full RRL corpus here. You can include multiple reviewed studies in one block."
                className="mt-4 min-h-[320px] w-full rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm leading-7 text-slate-700 outline-none transition focus:border-violet-300 focus:ring-2 focus:ring-violet-100 placeholder:text-slate-400"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-5 py-4">
              <p className="text-sm text-slate-500">
                On analyze, the corpus is automatically split into candidate RRL entries and then compared against your
                proposed study.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button type="button" className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-shadow border-0" disabled={loading} onClick={handleAnalyze}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {ANALYSIS_STAGE_META[activeStage].title}
                    </>
                  ) : (
                    <>
                      <Lightbulb className="mr-2 h-4 w-4" />
                      Analyze
                    </>
                  )}
                </Button>
                <Button type="button" variant="outline" className="rounded-xl" disabled={loading} onClick={clearForm}>
                  Clear
                </Button>
              </div>
            </div>
          </div>
        </section>

        {analysis ? (
          <section className="rounded-[24px] border border-slate-200/80 bg-white p-6 shadow-[0_12px_32px_rgba(15,23,42,0.06)] sm:p-8">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Analysis result</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                  Automatically detected literature comparison
                </h2>
              </div>
              <div className="rounded-[24px] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <p className="font-medium text-slate-900">{analysis.sourceLabel}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {analysis.extractedCharacters.toLocaleString()} characters reviewed
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {analysis.usedFallback ? "Fallback analysis used" : "AI structured analysis used"}
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-6">
              {analysis.usedFallback ? (
                <div className="rounded-[24px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <p className="font-medium">AI analysis fallback was used.</p>
                  <p className="mt-1 text-sm">
                    {analysis.fallbackReason || "The model returned incomplete structured output, so the heuristic fallback was shown instead."}
                  </p>
                </div>
              ) : null}

              <div className="rounded-[28px] border border-slate-200 bg-slate-50/70 p-5">
                <p className="text-sm font-semibold text-slate-900">Overview</p>
                <p className="mt-3 text-sm leading-7 text-slate-600">{analysis.overview}</p>
              </div>

              <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-slate-500" />
                  <p className="text-sm font-semibold text-slate-900">Extracted study structure</p>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div className="rounded-[20px] bg-slate-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">System / application</p>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{analysis.studyStructure.systemApplication}</p>
                  </div>
                  <div className="rounded-[20px] bg-slate-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Intervention / technology</p>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{analysis.studyStructure.interventionTechnology}</p>
                  </div>
                  <div className="rounded-[20px] bg-slate-50 p-4 md:col-span-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Key features</p>
                    <p className="mt-2 text-sm leading-6 text-slate-700">
                      {analysis.studyStructure.keyFeatures.length > 0
                        ? analysis.studyStructure.keyFeatures.join(", ")
                        : "No feature list extracted."}
                    </p>
                  </div>
                  <div className="rounded-[20px] bg-slate-50 p-4 md:col-span-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Intended outcomes</p>
                    <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
                      {analysis.studyStructure.intendedOutcomes.length > 0 ? (
                        analysis.studyStructure.intendedOutcomes.map((outcome) => (
                          <li key={outcome} className="rounded-[16px] bg-white px-3 py-2">
                            {outcome}
                          </li>
                        ))
                      ) : (
                        <li className="rounded-[16px] bg-white px-3 py-2">No outcome list extracted.</li>
                      )}
                    </ul>
                  </div>
                  <div className="rounded-[20px] bg-slate-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Context / domain</p>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{analysis.studyStructure.contextDomain}</p>
                  </div>
                  <div className="rounded-[20px] bg-slate-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Evaluation method</p>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{analysis.studyStructure.evaluationMethod}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-900">Automatically detected RRL entries</p>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  Review these parsed entries to verify that the RRL corpus was split correctly.
                </p>
                <div className="mt-4 space-y-4">
                  {analysis.detectedRrlEntries.map((entry) => {
                    const comparison = comparisonMap.get(entry.id)

                    return (
                      <article key={entry.id} className="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-950">{entry.label}</p>
                            <p className="mt-1 text-sm text-slate-600">{entry.title}</p>
                          </div>
                          <div className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-500">
                            {entry.authorsYear}
                          </div>
                        </div>

                        <div className="mt-4 grid gap-3 md:grid-cols-2">
                          <div className="rounded-[18px] bg-white p-3">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Topic / application</p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{entry.topicApplication}</p>
                          </div>
                          <div className="rounded-[18px] bg-white p-3">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Context / domain</p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{entry.contextDomain}</p>
                          </div>
                          <div className="rounded-[18px] bg-white p-3 md:col-span-2">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Variables or focus</p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">
                              {entry.variablesFocus.length > 0 ? entry.variablesFocus.join(", ") : "Not clearly stated"}
                            </p>
                          </div>
                          <div className="rounded-[18px] bg-white p-3 md:col-span-2">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Findings</p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{entry.findings}</p>
                          </div>
                          <div className="rounded-[18px] bg-white p-3">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Limitations</p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{entry.limitations}</p>
                          </div>
                          <div className="rounded-[18px] bg-white p-3">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Evaluation method</p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{entry.evaluationMethod}</p>
                          </div>
                        </div>

                        <details className="mt-4 rounded-[18px] border border-slate-200 bg-white p-3">
                          <summary className="cursor-pointer text-sm font-medium text-slate-700">View normalized source text</summary>
                          <p className="mt-3 text-sm leading-6 text-slate-600">{entry.rawText}</p>
                        </details>

                        {comparison ? (
                          <div className="mt-4 rounded-[20px] border border-slate-200 bg-white p-4">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                              Structured comparison against the proposed study
                            </p>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{comparison.alignment}</p>
                            {comparison.differences.length > 0 ? (
                              <div className="mt-3">
                                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Key differences</p>
                                <ul className="mt-2 space-y-2 text-sm leading-6 text-slate-700">
                                  {comparison.differences.map((difference) => (
                                    <li key={difference} className="rounded-[16px] bg-slate-50 px-3 py-2">
                                      {difference}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                            {comparison.potentialGapSignals.length > 0 ? (
                              <div className="mt-3">
                                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Potential gap signals</p>
                                <ul className="mt-2 space-y-2 text-sm leading-6 text-slate-700">
                                  {comparison.potentialGapSignals.map((signal) => (
                                    <li key={signal} className="rounded-[16px] bg-slate-50 px-3 py-2">
                                      {signal}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </article>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-4">
                {analysis.detectedGaps.map((gap) => (
                  <article key={`${gap.type}-${gap.title}`} className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
                    <div>
                      <p className="text-lg font-semibold tracking-tight text-slate-950">{gap.title}</p>
                      <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">{gap.type}</p>
                    </div>
                    <p className="mt-4 text-sm leading-7 text-slate-600">{gap.explanation}</p>
                    <div className="mt-4 rounded-[22px] bg-slate-50 px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Evidence from reviewed literature</p>
                      <p className="mt-2 text-sm leading-6 text-slate-700">{gap.evidence}</p>
                    </div>
                    <div className="mt-4 rounded-[22px] bg-emerald-50 px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Why it matters</p>
                      <p className="mt-2 text-sm leading-6 text-emerald-900">{gap.whyItMatters}</p>
                    </div>
                  </article>
                ))}
              </div>

              <div className="rounded-xl border border-indigo-500/30 bg-gradient-to-b from-indigo-600 to-violet-700 p-5 text-white shadow-lg shadow-indigo-500/15">
                <p className="text-sm font-semibold">Academic-style research gap paragraph</p>
                <p className="mt-3 text-sm leading-7 text-indigo-100">{analysis.researchGapParagraph}</p>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </ChatLayout>
  )
}

function GapFinderLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="h-8 w-8 animate-spin text-slate-700" />
    </div>
  )
}
