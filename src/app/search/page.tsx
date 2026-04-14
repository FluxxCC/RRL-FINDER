"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { motion } from "framer-motion"
import type {
  Chapter2WritingMode,
  EffectDirection,
  PaperFinding,
  QualityCheckNote,
  ResearchMap,
  SynthesisCluster,
  SynthesisConfidence,
} from "@/types/chapter2"
import type { MatchType, Paper } from "@/types/paper"
import type { ResearchState } from "@/types/research-state"
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Loader2,
  Sparkles,
} from "lucide-react"

import { ChatLayout } from "@/components/workspace/chat-layout"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  type ConversationMessage,
  createThreadId,
  getStoredThread,
  saveStoredThread,
  type SearchSourceAlerts,
  type StoredChatThread,
  THREAD_DELETED_EVENT,
  type SearchSources,
} from "@/lib/chat-threads"
import { formatTopicLabel, looksLikeStructuredSearchQuery } from "@/lib/topic-label"
import { toast } from "sonner"

type SearchResponse = {
  papers: Paper[]
  buckets?: SearchBuckets
  sources: SearchSources | null
  sourceAlerts?: SearchSourceAlerts | null
  assistantMessage?: string
  suggestedQueries?: string[]
  databaseMatchesTotal?: number
  relevantTotal?: number
  displayedTotal?: number
  searchMode?: "topic" | "doi" | "title" | "url"
  exactPaperDoi?: string
}

type SearchBuckets = {
  direct: Paper[]
  supporting: Paper[]
  background: Paper[]
}

const RECOMMENDED_RRL_SOURCES = 4
const MIN_RRL_READY_SOURCES = 2
const AUTO_SELECT_SOURCE_COUNT = 6
const RESEARCH_SOURCE_DEFINITIONS = [
  { key: "semanticScholar", label: "Semantic Scholar", paperSources: ["semantic_scholar"] },
  { key: "openAlex", label: "OpenAlex", paperSources: ["openalex"] },
  { key: "crossref", label: "Crossref", paperSources: ["crossref"] },
  { key: "arxiv", label: "arXiv", paperSources: ["arxiv"] },
  { key: "core", label: "CORE", paperSources: ["core"] },
  { key: "doaj", label: "DOAJ", paperSources: ["doaj"] },
  { key: "pubmed", label: "PubMed", paperSources: ["pubmed"] },
  { key: "europePmc", label: "Europe PMC", paperSources: ["europe_pmc"] },
  { key: "zenodo", label: "Zenodo", paperSources: ["zenodo"] },
  { key: "figshare", label: "Figshare", paperSources: ["figshare"] },
  { key: "hal", label: "HAL", paperSources: ["hal"] },
  { key: "osf", label: "OSF", paperSources: ["osf"] },
] as const satisfies ReadonlyArray<{
  key: string
  label: string
  paperSources: ReadonlyArray<Paper["source"]>
}>

type ResearchSourceKey = (typeof RESEARCH_SOURCE_DEFINITIONS)[number]["key"]
type SourceFilterMode = "current" | "all"

function extractDoiFromInput(value: string) {
  const trimmed = value.trim()

  if (!trimmed) {
    return ""
  }

  const decoded = decodeURIComponent(trimmed)
  const doiMatch = decoded.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i)
  return doiMatch ? doiMatch[0].replace(/[)>.,\]]+$/g, "").trim() : ""
}

function isDoiInput(value: string) {
  return Boolean(extractDoiFromInput(value))
}

function extractPaperUrlCandidate(value: string) {
  const trimmed = value.trim()

  if (!trimmed) {
    return ""
  }

  const decoded = decodeURIComponent(trimmed)
  const urlMatch = decoded.match(/https?:\/\/[^\s<>"']+/i)
  return urlMatch ? urlMatch[0].replace(/[)>.,\]]+$/g, "").trim() : ""
}

function isPaperUrlInput(value: string) {
  return Boolean(extractPaperUrlCandidate(value))
}

function extractExactPaperTitleCandidate(value: string) {
  const trimmed = value.trim()

  if (!trimmed || isDoiInput(trimmed)) {
    return ""
  }

  const explicitPatterns = [
    /^(?:can you\s+)?look\s+for\s+this\s+["“”']?(.+?)["“”']?$/i,
    /^(?:can you\s+)?find\s+this\s+(?:paper|article|study|title)?\s*["“”']?(.+?)["“”']?$/i,
    /^(?:can you\s+)?search\s+(?:for\s+)?this\s+(?:paper|article|study|title)?\s*["“”']?(.+?)["“”']?$/i,
    /^(?:look\s+up|find|search)\s+paper\s*:\s*["“”']?(.+?)["“”']?$/i,
  ]

  for (const pattern of explicitPatterns) {
    const match = trimmed.match(pattern)
    const candidate = match?.[1]?.trim().replace(/^["“”']|["“”']$/g, "")

    if (candidate && candidate.split(/\s+/).length >= 6) {
      return candidate
    }
  }

  const quoted = trimmed.match(/^["“]([^"”]+)["”]$/)
  if (quoted?.[1] && quoted[1].trim().split(/\s+/).length >= 6) {
    return quoted[1].trim()
  }

  return ""
}

function formatSourceCount(value: number | null) {
  return typeof value === "number" ? String(value) : "Unavailable"
}

function getResearchSourceEntries(papers: Paper[]) {
  return RESEARCH_SOURCE_DEFINITIONS.map((source) => {
    const paperSources = source.paperSources as ReadonlyArray<Paper["source"]>
    const count = papers.filter((paper) => paperSources.includes(paper.source)).length

    return {
      ...source,
      count,
      isCurrent: count > 0,
    }
  })
}

function paperMatchesSourceFilter(paper: Paper, sourceKey: ResearchSourceKey | "all") {
  if (sourceKey === "all") {
    return true
  }

  const definition = RESEARCH_SOURCE_DEFINITIONS.find((source) => source.key === sourceKey)
  const paperSources = definition?.paperSources as ReadonlyArray<Paper["source"]> | undefined
  return paperSources ? paperSources.includes(paper.source) : true
}

function createEmptySearchBuckets(): SearchBuckets {
  return {
    direct: [],
    supporting: [],
    background: [],
  }
}

function sanitizeDisplayText(value: string | null | undefined) {
  if (!value) {
    return ""
  }

  const decoded = value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")

  return decoded
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function deriveBucketsFromPapers(papers: Paper[]): SearchBuckets {
  return papers.reduce<SearchBuckets>((groups, paper) => {
    const matchType = paper.insight?.matchType

    if (matchType === "direct") {
      groups.direct.push(paper)
    } else if (matchType === "supporting") {
      groups.supporting.push(paper)
    } else if (matchType === "background") {
      groups.background.push(paper)
    } else {
      groups.supporting.push(paper)
    }

    return groups
  }, createEmptySearchBuckets())
}

function hasMeaningfulPopulationConstraint(researchState?: ResearchState | null) {
  const combined = `${researchState?.population || ""} ${researchState?.context || ""}`
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()

  if (!combined) {
    return false
  }

  const genericOnly = new Set([
    "people",
    "persons",
    "person",
    "users",
    "items",
    "objects",
    "belongings",
    "cars",
    "vehicles",
  ])
  const tokens = combined.split(" ").filter(Boolean)

  return tokens.some((token) => !genericOnly.has(token))
}

function buildDisplayTopicLabel(query: string, researchState?: ResearchState | null) {
  const topic = formatTopicLabel(researchState?.topic || query, query || "your topic")
  const population = researchState?.population?.trim() || ""

  if (!topic || !population) {
    return topic
  }

  const normalizedTopic = topic.toLowerCase().replace(/\s+/g, " ").trim()
  const normalizedPopulation = population.toLowerCase().replace(/\s+/g, " ").trim()

  if (normalizedPopulation && normalizedTopic.includes(normalizedPopulation)) {
    return topic
  }

  return `${topic} among ${population}`
}

function chooseAutoSelectedPaperIds(
  papers: Paper[],
  researchState?: ResearchState | null,
  limit = AUTO_SELECT_SOURCE_COUNT
) {
  const rankedPapers = [...papers].sort((left, right) =>
    comparePapersByStrength(left, right, researchState)
  )

  return new Set(rankedPapers.slice(0, Math.min(limit, rankedPapers.length)).map((paper) => paper.id))
}

function paperPassesStrictValidation(paper: Paper, researchState?: ResearchState | null) {
  const insight = paper.insight
  const validation = insight?.validation

  if (!insight || !validation) {
    return false
  }

  if (insight.matchType === "background") {
    return false
  }

  const requiresPopulationMatch = hasMeaningfulPopulationConstraint(researchState)

  if (
    validation.populationFit === "mismatch" ||
    (requiresPopulationMatch &&
      validation.populationFit !== "matched" &&
      validation.populationFit !== "broader")
  ) {
    return false
  }

  if (validation.relationshipStrength !== "direct" && validation.relationshipStrength !== "indirect") {
    return false
  }

  if (validation.evidenceDepth !== "title-abstract") {
    return false
  }

  const hasExplicitOutcomeMatch = (insight.matchedVariable?.length || 0) > 0

  if (hasExplicitOutcomeMatch && validation.outcomeFit === "unclear") {
    return false
  }

  return true
}

function getPaperStrengthScore(paper: Paper, researchState?: ResearchState | null) {
  const validation = paper.insight?.validation
  let score = 0

  if (paperPassesStrictValidation(paper, researchState)) {
    score += 4000
  }

  score +=
    paper.insight?.matchType === "direct"
      ? 900
      : paper.insight?.matchType === "supporting"
        ? 600
        : paper.insight?.matchType === "background"
          ? 250
          : 100

  score +=
    validation?.relationshipStrength === "direct"
      ? 260
      : validation?.relationshipStrength === "indirect"
        ? 180
        : validation?.relationshipStrength === "contextual"
          ? 40
          : 0

  score +=
    validation?.evidenceDepth === "title-abstract"
      ? 180
      : validation?.evidenceDepth === "metadata-only"
        ? 80
        : validation?.evidenceDepth === "title-only"
          ? 30
          : 0

  score +=
    validation?.populationFit === "matched"
      ? 120
      : validation?.populationFit === "broader"
        ? 60
        : validation?.populationFit === "unclear"
          ? 20
          : validation?.populationFit === "mismatch"
            ? -300
            : 0

  score +=
    validation?.outcomeFit === "matched"
      ? 120
      : validation?.outcomeFit === "partial"
        ? 45
        : validation?.outcomeFit === "unclear"
          ? 0
          : 0

  score += Math.min(paper.citationCount || 0, 200)
  score += paper.openAccess ? 24 : 0
  score += paper.abstract ? 20 : 0
  score += paper.year ? Math.max(0, paper.year - 2015) : 0

  return score
}

function comparePapersByStrength(left: Paper, right: Paper, researchState?: ResearchState | null) {
  const scoreDifference = getPaperStrengthScore(right, researchState) - getPaperStrengthScore(left, researchState)

  if (scoreDifference !== 0) {
    return scoreDifference
  }

  const citationDifference = (right.citationCount || 0) - (left.citationCount || 0)

  if (citationDifference !== 0) {
    return citationDifference
  }

  const yearDifference = (right.year || 0) - (left.year || 0)

  if (yearDifference !== 0) {
    return yearDifference
  }

  return (left.title || "").localeCompare(right.title || "")
}

function sortPapersForDisplay(
  papers: Paper[],
  selectedIds: Set<string>,
  researchState?: ResearchState | null
) {
  return [...papers].sort((left, right) => {
    const selectionDifference = Number(selectedIds.has(right.id)) - Number(selectedIds.has(left.id))

    if (selectionDifference !== 0) {
      return selectionDifference
    }

    return comparePapersByStrength(left, right, researchState)
  })
}

type GenerationResponse = {
  assistantMessage: string
  researchMap: ResearchMap | null
  paperFindings: PaperFinding[]
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
  rrl: string
  references: string[]
  suggestedThemes: string[]
  researchGaps: string[]
  qualityChecks: QualityCheckNote[]
  nextStep: string
  usedAI: boolean
}

type ChatAssistantResponse = {
  message: string
  suggestions: string[]
  shouldSearch: boolean
  refinedQuery?: string
  usedAI: boolean
  researchState: ResearchState | null
}

const WRITING_MODE_OPTIONS: Array<{ value: Chapter2WritingMode; label: string }> = [
  { value: "thematic", label: "Thematic" },
  { value: "chronological", label: "Chronological" },
  { value: "variable-based", label: "Variable-based" },
  { value: "local-vs-foreign", label: "Local vs foreign" },
  { value: "gap-focused", label: "Gap-focused" },
]

function getWritingModeLabel(mode: Chapter2WritingMode) {
  return WRITING_MODE_OPTIONS.find((option) => option.value === mode)?.label || "Thematic"
}

function getEffectDirectionLabel(direction: EffectDirection) {
  switch (direction) {
    case "positive":
      return "Positive"
    case "negative":
      return "Negative"
    case "mixed":
      return "Mixed"
    case "insignificant":
      return "Insignificant"
    case "unclear":
    default:
      return "Unclear"
  }
}

function getEffectDirectionBadgeClass(direction: EffectDirection) {
  switch (direction) {
    case "positive":
      return "bg-emerald-100 text-emerald-700"
    case "negative":
      return "bg-rose-100 text-rose-700"
    case "mixed":
      return "bg-amber-100 text-amber-700"
    case "insignificant":
      return "bg-slate-200 text-slate-700"
    case "unclear":
    default:
      return "bg-slate-100 text-slate-600"
  }
}

function getSynthesisConfidenceLabel(confidence: SynthesisConfidence) {
  switch (confidence) {
    case "high":
      return "High confidence"
    case "moderate":
      return "Moderate confidence"
    case "low":
    default:
      return "Low confidence"
  }
}

function getSynthesisConfidenceBadgeClass(confidence: SynthesisConfidence) {
  switch (confidence) {
    case "high":
      return "bg-emerald-100 text-emerald-700"
    case "moderate":
      return "bg-amber-100 text-amber-700"
    case "low":
    default:
      return "bg-rose-100 text-rose-700"
  }
}

function getFindingConfidenceLabel(confidence?: PaperFinding["reasoningConfidence"]) {
  if (confidence === "high") return "High reasoning confidence"
  if (confidence === "moderate") return "Moderate reasoning confidence"
  return "Low reasoning confidence"
}

function getFindingConfidenceBadgeClass(confidence?: PaperFinding["reasoningConfidence"]) {
  if (confidence === "high") return "bg-emerald-100 text-emerald-700"
  if (confidence === "moderate") return "bg-amber-100 text-amber-700"
  return "bg-slate-100 text-slate-600"
}

function getCausalLanguageLabel(causalLanguage?: PaperFinding["causalLanguage"]) {
  if (causalLanguage === "causal") return "Causal wording"
  if (causalLanguage === "correlational") return "Correlational wording"
  return "Causality unclear"
}

function buildPaperFindingKey(finding: PaperFinding, index: number) {
  const fingerprintSource = [finding.paperId, finding.effectDirection, finding.title, finding.summary, finding.reason]
    .map((value) => value.trim().toLowerCase())
    .join("|")

  const fingerprint = fingerprintSource
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96)

  return fingerprint ? `${fingerprint}-${index}` : `${finding.paperId}-${finding.effectDirection}-${index}`
}

function getQualityCheckSeverityLabel(severity: QualityCheckNote["severity"]) {
  if (severity === "high") return "High risk"
  if (severity === "medium") return "Medium risk"
  return "Low risk"
}

function getQualityCheckSeverityBadgeClass(severity: QualityCheckNote["severity"]) {
  if (severity === "high") return "bg-rose-100 text-rose-700"
  if (severity === "medium") return "bg-amber-100 text-amber-700"
  return "bg-slate-100 text-slate-600"
}

function getPrimaryQualityNotice(
  qualityChecks: QualityCheckNote[],
  synthesisConfidence: SynthesisConfidence,
  sourceCount: number
) {
  const highestSeverity = qualityChecks.some((check) => check.severity === "high")
    ? "high"
    : qualityChecks.some((check) => check.severity === "medium")
      ? "medium"
      : qualityChecks.some((check) => check.severity === "low")
        ? "low"
        : null

  if (highestSeverity === "high") {
    return "This draft has major evidence or match issues and should be reviewed carefully before final use."
  }

  if (synthesisConfidence === "low" || sourceCount <= 2) {
    return "This draft is based on limited or mixed evidence, so it should be reviewed before final submission."
  }

  if (highestSeverity === "medium") {
    return "Some evidence cautions were detected, so review the wording before finalizing the draft."
  }

  return ""
}

function getPopulationFitLabel(populationFit?: string) {
  if (populationFit === "matched") return "Population match"
  if (populationFit === "broader") return "Related population"
  if (populationFit === "mismatch") return "Population mismatch"
  return "Population unclear"
}

function getPopulationFitBadgeClass(populationFit?: string) {
  if (populationFit === "matched") return "bg-emerald-100 text-emerald-700"
  if (populationFit === "broader") return "bg-amber-100 text-amber-700"
  if (populationFit === "mismatch") return "bg-rose-100 text-rose-700"
  return "bg-slate-100 text-slate-600"
}

function getRelationshipStrengthLabel(relationshipStrength?: string) {
  if (relationshipStrength === "direct") return "Direct relationship"
  if (relationshipStrength === "indirect") return "Indirect relationship"
  return "Contextual evidence"
}

function getEvidenceDepthLabel(evidenceDepth?: string) {
  if (evidenceDepth === "title-abstract") return "Title + abstract"
  if (evidenceDepth === "title-only") return "Title only"
  return "Metadata only"
}

function getEffectSignalLabel(paper: Paper) {
  const direction = paper.insight?.effectSignal?.direction
  const confidence = paper.insight?.effectSignal?.confidence

  if (!direction || direction === "unclear") {
    return confidence === "low" ? "Effect unclear" : "Effect signal unclear"
  }

  return `${getEffectDirectionLabel(direction as EffectDirection)} effect (${confidence || "low"})`
}

function getLocalContextLabel(isLocalContext: boolean | null) {
  if (isLocalContext === true) {
    return "Local context"
  }

  if (isLocalContext === false) {
    return "Foreign/broader context"
  }

  return "Context unclear"
}

function getLocalContextBadgeClass(isLocalContext: boolean | null) {
  if (isLocalContext === true) {
    return "bg-blue-100 text-blue-700"
  }

  if (isLocalContext === false) {
    return "bg-slate-200 text-slate-700"
  }

  return "bg-slate-100 text-slate-600"
}

function getLocalCoverageLabel(localCoverage: SynthesisCluster["localCoverage"]) {
  switch (localCoverage) {
    case "local":
      return "Mostly local"
    case "foreign":
      return "Mostly foreign"
    case "mixed":
      return "Local + foreign"
    case "unclear":
    default:
      return "Coverage unclear"
  }
}

function hasAdvancedAnalysisContent(args: {
  researchMap: ResearchMap | null
  synthesisClusters: SynthesisCluster[]
  paperFindings: PaperFinding[]
  qualityChecks: QualityCheckNote[]
  suggestedThemes: string[]
  nextStep: string
}) {
  return Boolean(
    args.researchMap ||
      args.synthesisClusters.length > 0 ||
      args.paperFindings.length > 0 ||
      args.qualityChecks.length > 0 ||
      args.suggestedThemes.length > 0 ||
      args.nextStep.trim()
  )
}

function createMessageId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function fallbackAssistantText(message: string) {
  return `I'm ready to help with "${message}". Tell me a bit more about the angle you want to study, and I can guide the next step.`
}

function isGreetingLikeTitle(value: string) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()

  return [
    "hi",
    "hi there",
    "hello",
    "hello there",
    "hey",
    "hey there",
    "good morning",
    "good afternoon",
    "good evening",
  ].includes(normalized)
}

function truncateThreadTitle(value: string) {
  const trimmed = value.trim()
  if (!trimmed) {
    return "New chat"
  }

  return trimmed.length > 80 ? `${trimmed.slice(0, 77)}...` : trimmed
}

function deriveThreadTitle(
  conversation: ConversationMessage[],
  query: string,
  researchState: ResearchState | null
) {
  const detectedTopic = researchState?.topic?.trim()
  if (detectedTopic) {
    return truncateThreadTitle(detectedTopic)
  }

  const latestMeaningfulUserMessage =
    [...conversation]
      .reverse()
      .find((entry) => entry.role === "user" && entry.content.trim() && !isGreetingLikeTitle(entry.content))?.content?.trim() || ""

  const preferredTitle =
    query.trim() && !isGreetingLikeTitle(query)
      ? formatTopicLabel(query, query).trim()
      : latestMeaningfulUserMessage ||
        conversation.find((entry) => entry.role === "user")?.content?.trim() ||
        "New chat"

  return truncateThreadTitle(preferredTitle)
}

export default function SearchPageWrapper() {
  return (
    <Suspense fallback={<SearchLoading />}>
      <SearchPage />
    </Suspense>
  )
}

function SearchPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialThreadId = searchParams.get("thread") || ""
  const initialQuery = searchParams.get("q") || ""
  const initialMode = searchParams.get("mode") || ""
  const initialLookup = searchParams.get("lookup") || ""
  const initialYearFrom = searchParams.get("yearFrom") || ""
  const initialYearTo = searchParams.get("yearTo") || ""
  const initialNew = searchParams.get("new") === "1"

  const [threadId, setThreadId] = useState(initialThreadId)
  const [query, setQuery] = useState(initialQuery)
  const [inputValue, setInputValue] = useState("")
  const [yearFrom, setYearFrom] = useState(initialYearFrom)
  const [yearTo, setYearTo] = useState(initialYearTo)
  const [papers, setPapers] = useState<Paper[]>([])
  const [buckets, setBuckets] = useState<SearchBuckets>(createEmptySearchBuckets())
  const [conversation, setConversation] = useState<ConversationMessage[]>([])
  const [databaseMatchesTotal, setDatabaseMatchesTotal] = useState(0)
  const [relevantTotal, setRelevantTotal] = useState(0)
  const [displayedTotal, setDisplayedTotal] = useState(0)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [rrl, setRrl] = useState("")
  const [references, setReferences] = useState<string[]>([])
  const [assistantMessage, setAssistantMessage] = useState("")
  const [suggestedThemes, setSuggestedThemes] = useState<string[]>([])
  const [researchGaps, setResearchGaps] = useState<string[]>([])
  const [qualityChecks, setQualityChecks] = useState<QualityCheckNote[]>([])
  const [nextStep, setNextStep] = useState("")
  const [usedAI, setUsedAI] = useState(false)
  const [researchState, setResearchState] = useState<ResearchState | null>(null)
  const [writingMode, setWritingMode] = useState<Chapter2WritingMode>("thematic")
  const [researchMap, setResearchMap] = useState<ResearchMap | null>(null)
  const [paperFindings, setPaperFindings] = useState<PaperFinding[]>([])
  const [synthesisClusters, setSynthesisClusters] = useState<SynthesisCluster[]>([])
  const [synthesisConfidence, setSynthesisConfidence] = useState<SynthesisConfidence>("low")
  const [loading, setLoading] = useState(false)
  const [chatLoading, setChatLoading] = useState(false)
  const [rrlLoading, setRrlLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const requestSequenceRef = useRef(0)
  const pendingThreadSaveRef = useRef<StoredChatThread | null>(null)

  const resetComposerState = useCallback(() => {
    requestSequenceRef.current += 1
    setThreadId("")
    setQuery("")
    setInputValue("")
    setConversation([])
    setPapers([])
    setBuckets(createEmptySearchBuckets())
    setDatabaseMatchesTotal(0)
    setRelevantTotal(0)
    setDisplayedTotal(0)
    setSelectedIds(new Set())
    setExpandedIds(new Set())
    setRrl("")
    setReferences([])
    setAssistantMessage("")
    setSuggestedThemes([])
    setResearchGaps([])
    setQualityChecks([])
    setNextStep("")
    setUsedAI(false)
    setResearchState(null)
    setWritingMode("thematic")
    setResearchMap(null)
    setPaperFindings([])
    setSynthesisClusters([])
    setSynthesisConfidence("low")
    setLoading(false)
    setChatLoading(false)
    setRrlLoading(false)
    setSaving(false)
    setSavedId(null)
  }, [])

  const appendConversationMessage = useCallback((message: ConversationMessage) => {
    setConversation((prev) => [...prev, message])
  }, [])

  const doSearch = useCallback(async (
    topic: string,
    options?: { yearFrom?: string; yearTo?: string; bypassResearchState?: boolean; lookupMode?: "title" | "url" | null }
  ) => {
    if (!topic.trim()) {
      return
    }

    const requestId = ++requestSequenceRef.current

    setLoading(true)
    setPapers([])
    setBuckets(createEmptySearchBuckets())
    setDatabaseMatchesTotal(0)
    setRelevantTotal(0)
    setDisplayedTotal(0)
    setRrl("")
    setReferences([])
    setAssistantMessage("")
    setSuggestedThemes([])
    setResearchGaps([])
    setQualityChecks([])
    setNextStep("")
    setUsedAI(false)
    setResearchMap(null)
    setPaperFindings([])
    setSynthesisClusters([])
    setSynthesisConfidence("low")
    setSelectedIds(new Set())
    setSavedId(null)

    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          q: topic,
          limit: 96,
          yearFrom: options?.yearFrom?.trim() || "",
          yearTo: options?.yearTo?.trim() || "",
          researchState: options?.bypassResearchState ? null : researchState,
          lookupMode: options?.lookupMode || "",
        }),
      })
      const data = await res.json() as SearchResponse & { error?: string }

      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Search failed.")
      }

      if (requestId !== requestSequenceRef.current) {
        return
      }
      setPapers(data.papers || [])
      setBuckets(data.buckets || deriveBucketsFromPapers(data.papers || []))
      setDatabaseMatchesTotal(data.databaseMatchesTotal || 0)
      setRelevantTotal(data.relevantTotal || data.papers?.length || 0)
      setDisplayedTotal(data.displayedTotal || data.papers?.length || 0)
      setSelectedIds(chooseAutoSelectedPaperIds(data.papers || [], researchState))
      const searchDisplayTopic = buildDisplayTopicLabel(topic, researchState)
      const searchMode =
        data.searchMode === "doi" || data.searchMode === "title" || data.searchMode === "url"
          ? data.searchMode
          : "topic"
      appendConversationMessage({
        id: createMessageId(),
        role: "assistant",
        content: data.assistantMessage || `I found ${data.papers?.length || 0} relevant papers for "${topic}".`,
        searchMode,
        exactPaperDoi: data.exactPaperDoi || "",
        sourceSummary: searchMode === "topic" ? data.sources || null : null,
        sourceAlerts: searchMode === "topic" ? data.sourceAlerts || null : null,
        searchMeta: searchMode === "topic"
          ? {
              query: searchDisplayTopic,
              databaseMatchesTotal: data.databaseMatchesTotal || 0,
              relevantTotal: data.relevantTotal || data.papers?.length || 0,
              displayedTotal: data.displayedTotal || data.papers?.length || 0,
            }
          : undefined,
      })
    } catch {
      if (requestId !== requestSequenceRef.current) {
        return
      }
      toast.error("Search failed. Please try again.")
    } finally {
      if (requestId === requestSequenceRef.current) {
        setLoading(false)
      }
    }
  }, [appendConversationMessage, researchState])

  const askAssistant = useCallback(async (message: string, history: ConversationMessage[]) => {
    const requestId = ++requestSequenceRef.current

    setChatLoading(true)
    setPapers([])
    setDatabaseMatchesTotal(0)
    setRelevantTotal(0)
    setDisplayedTotal(0)
    setRrl("")
    setReferences([])
    setAssistantMessage("")
    setSuggestedThemes([])
    setResearchGaps([])
    setQualityChecks([])
    setNextStep("")
    setUsedAI(false)
    setResearchMap(null)
    setPaperFindings([])
    setSynthesisClusters([])
    setSynthesisConfidence("low")
    setSelectedIds(new Set())
    setSavedId(null)

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          yearFrom,
          yearTo,
          researchState,
          history: history
            .slice(-8)
            .map((entry) => ({
              role: entry.role,
              content: entry.content,
            })),
        }),
      })

      const data: ChatAssistantResponse = await res.json()
      if (requestId !== requestSequenceRef.current) {
        return
      }
      appendConversationMessage({
        id: createMessageId(),
        role: "assistant",
        content: data.message || fallbackAssistantText(message),
        suggestions: data.suggestions || [],
        pendingSearchQuery: data.shouldSearch ? (data.refinedQuery?.trim() || message.trim()) : "",
      })
      setResearchState(data.researchState || null)
    } catch {
      if (requestId !== requestSequenceRef.current) {
        return
      }
      toast.error("Assistant reply failed. Please try again.")
    } finally {
      if (requestId === requestSequenceRef.current) {
        setChatLoading(false)
      }
    }
  }, [appendConversationMessage, researchState, yearFrom, yearTo])

  useEffect(() => {
    if (initialThreadId && conversation.length === 0) {
      void (async () => {
        const storedThread = await getStoredThread(initialThreadId)

        if (!storedThread) {
          setThreadId("")
          router.replace("/search")
          return
        }

        setThreadId(storedThread.id)
        setQuery(storedThread.query)
        setInputValue("")
        setYearFrom(storedThread.yearFrom)
        setYearTo(storedThread.yearTo)
        setConversation(storedThread.conversation)
        setPapers(storedThread.papers)
        setBuckets(deriveBucketsFromPapers(storedThread.papers))
        setSelectedIds(
          storedThread.selectedIds.length > 0
            ? new Set(storedThread.selectedIds)
            : chooseAutoSelectedPaperIds(storedThread.papers, storedThread.researchState)
        )
        setRrl(storedThread.rrl)
        setReferences(storedThread.references)
        setAssistantMessage(storedThread.assistantMessage)
        setSuggestedThemes(storedThread.suggestedThemes)
        setResearchGaps(storedThread.researchGaps)
        setQualityChecks(storedThread.qualityChecks)
        setNextStep(storedThread.nextStep)
        setUsedAI(storedThread.usedAI)
        setResearchState(storedThread.researchState)
        setWritingMode(storedThread.writingMode)
        setResearchMap(storedThread.researchMap)
        setPaperFindings(storedThread.paperFindings)
        setSynthesisClusters(storedThread.synthesisClusters)
        setSynthesisConfidence(storedThread.synthesisConfidence)
      })()
      return
    }

    if (initialQuery && conversation.length === 0) {
      const initialTitleLookup = initialLookup === "title"

      const initialUrlLookup = initialLookup === "url" || isPaperUrlInput(initialQuery)

      if (initialMode === "search" || isDoiInput(initialQuery) || initialTitleLookup || initialUrlLookup) {
        setThreadId(initialThreadId || createThreadId())
        setConversation([
          {
            id: createMessageId(),
            role: "user",
            content: initialQuery,
            yearFrom: initialYearFrom,
            yearTo: initialYearTo,
          },
        ])
        void doSearch(initialQuery, {
          yearFrom: initialYearFrom,
          yearTo: initialYearTo,
          lookupMode: initialTitleLookup ? "title" : initialUrlLookup ? "url" : null,
        })
      } else {
        setThreadId(initialThreadId || createThreadId())
        const initialConversation: ConversationMessage[] = [
          {
            id: createMessageId(),
            role: "user",
            content: initialQuery,
            yearFrom: initialYearFrom,
            yearTo: initialYearTo,
          },
        ]
        setConversation(initialConversation)
        void askAssistant(initialQuery, initialConversation)
      }
    }
  }, [askAssistant, conversation.length, doSearch, initialLookup, initialMode, initialQuery, initialThreadId, initialYearFrom, initialYearTo, router])

  useEffect(() => {
    if (!initialNew) {
      return
    }

    if (pendingThreadSaveRef.current) {
      void saveStoredThread(pendingThreadSaveRef.current)
      pendingThreadSaveRef.current = null
    }

    resetComposerState()
    router.replace("/search")
  }, [initialNew, resetComposerState, router])

  useEffect(() => {
    if (!initialQuery && !initialMode && !initialThreadId && !threadId && conversation.length > 0) {
      resetComposerState()
    }
  }, [conversation.length, initialMode, initialQuery, initialThreadId, resetComposerState, threadId])

  useEffect(() => {
    if (!threadId || conversation.length === 0) {
      pendingThreadSaveRef.current = null
      return
    }

    const threadSnapshot: StoredChatThread = {
      id: threadId,
      title: deriveThreadTitle(conversation, query, researchState),
      updatedAt: new Date().toISOString(),
      query,
      yearFrom,
      yearTo,
      conversation,
      papers,
      selectedIds: Array.from(selectedIds),
      rrl,
      references,
      assistantMessage,
      suggestedThemes,
      researchGaps,
      qualityChecks,
      nextStep,
      usedAI,
      researchState,
      writingMode,
      researchMap,
      paperFindings,
      synthesisClusters,
      synthesisConfidence,
    }

    pendingThreadSaveRef.current = threadSnapshot

    const timeoutId = window.setTimeout(() => {
      void saveStoredThread(threadSnapshot)
      pendingThreadSaveRef.current = null
    }, 350)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [assistantMessage, conversation, nextStep, paperFindings, papers, qualityChecks, query, references, researchGaps, researchMap, researchState, rrl, selectedIds, suggestedThemes, synthesisClusters, synthesisConfidence, threadId, usedAI, writingMode, yearFrom, yearTo])

  useEffect(() => {
    return () => {
      if (pendingThreadSaveRef.current) {
        void saveStoredThread(pendingThreadSaveRef.current)
      }
    }
  }, [])

  useEffect(() => {
    const handleThreadDeleted = (event: Event) => {
      const deletedThreadId = (event as CustomEvent<{ threadId?: string }>).detail?.threadId

      if (!deletedThreadId || deletedThreadId !== threadId) {
        return
      }

      pendingThreadSaveRef.current = null
      resetComposerState()
      router.replace("/search")
    }

    window.addEventListener(THREAD_DELETED_EVENT, handleThreadDeleted as EventListener)

    return () => {
      window.removeEventListener(THREAD_DELETED_EVENT, handleThreadDeleted as EventListener)
    }
  }, [resetComposerState, router, threadId])

  const submitPrompt = useCallback((prompt: string, mode: "chat" | "search" = "chat") => {
    const trimmedPrompt = prompt.trim()

    if (!trimmedPrompt) {
      return
    }

    const activeThreadId = threadId || createThreadId()

    const nextUserMessage: ConversationMessage = {
      id: createMessageId(),
      role: "user",
      content: trimmedPrompt,
      yearFrom,
      yearTo,
    }
    const nextConversation = [...conversation, nextUserMessage]

    setThreadId(activeThreadId)
    appendConversationMessage(nextUserMessage)
    setInputValue("")
    setQuery(trimmedPrompt)

    const exactUrlLookup = extractPaperUrlCandidate(trimmedPrompt)
    const exactTitleLookup = extractExactPaperTitleCandidate(trimmedPrompt)
    const shouldUseSearch =
      mode === "search" || isDoiInput(trimmedPrompt) || Boolean(exactUrlLookup) || Boolean(exactTitleLookup)
    const searchQuery = exactUrlLookup || exactTitleLookup || trimmedPrompt

    if (shouldUseSearch) {
      const params = new URLSearchParams({ q: searchQuery, thread: activeThreadId, mode: "search" })
      if (exactUrlLookup) {
        params.set("lookup", "url")
      }
      if (exactTitleLookup) {
        params.set("lookup", "title")
      }
      if (yearFrom.trim()) {
        params.set("yearFrom", yearFrom.trim())
      }
      if (yearTo.trim()) {
        params.set("yearTo", yearTo.trim())
      }

      router.push(`/search?${params.toString()}`)
      void doSearch(searchQuery, {
        yearFrom,
        yearTo,
        lookupMode: exactUrlLookup ? "url" : exactTitleLookup ? "title" : null,
      })
      return
    }

    router.push(`/search?thread=${encodeURIComponent(activeThreadId)}`)
    void askAssistant(trimmedPrompt, nextConversation)
  }, [appendConversationMessage, askAssistant, conversation, doSearch, router, threadId, yearFrom, yearTo])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!inputValue.trim()) {
      return
    }

    submitPrompt(inputValue, "chat")
  }

  const selectedPapers = useMemo(
    () => papers.filter((paper) => selectedIds.has(paper.id)),
    [papers, selectedIds]
  )
  const strictValidatedSelectedCount = useMemo(
    () => selectedPapers.filter((paper) => paperPassesStrictValidation(paper, researchState)).length,
    [researchState, selectedPapers]
  )

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const generateRRL = async () => {
    if (strictValidatedSelectedCount < MIN_RRL_READY_SOURCES) {
      toast.error(
        `You need at least ${MIN_RRL_READY_SOURCES} validated anchor papers before generating. All selected papers can still be included in the draft, but only ${strictValidatedSelectedCount} selected paper${strictValidatedSelectedCount === 1 ? " is" : "s are"} currently strong enough to satisfy the minimum validation gate.`
      )
      return
    }

    setRrlLoading(true)

    try {
      const topicLabel = buildDisplayTopicLabel(query, researchState)
      const res = await fetch("/api/generate-rrl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          papers: selectedPapers,
          topic: topicLabel,
          writingMode,
          researchState,
          yearFrom,
          yearTo,
        }),
      })
      const data = await res.json() as GenerationResponse & {
        error?: string
        strictValidatedCount?: number
        selectedCount?: number
      }

      if (!res.ok) {
        const strictValidationMessage =
          typeof data.strictValidatedCount === "number" && typeof data.selectedCount === "number"
            ? ` Only ${data.strictValidatedCount} of ${data.selectedCount} selected papers passed strict validation.`
            : ""
        throw new Error((data.error || "RRL generation failed.") + strictValidationMessage)
      }

      setAssistantMessage(data.assistantMessage || "")
      setResearchMap(data.researchMap || null)
      setPaperFindings(data.paperFindings || [])
      setSynthesisClusters(data.synthesisClusters || [])
      setSynthesisConfidence(data.synthesisConfidence || "low")
      setRrl(data.rrl || "")
      setReferences(data.references || [])
      setSuggestedThemes(data.suggestedThemes || [])
      setResearchGaps(data.researchGaps || [])
      setQualityChecks(data.qualityChecks || [])
      setNextStep(data.nextStep || "")
      setUsedAI(Boolean(data.usedAI))
      setTimeout(() => {
        document.getElementById("rrl-output")?.scrollIntoView({ behavior: "smooth" })
      }, 200)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "RRL generation failed. Please try again.")
    } finally {
      setRrlLoading(false)
    }
  }

  const saveRRL = async () => {
    setSaving(true)

    try {
      const res = await fetch("/api/save-rrl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: formatTopicLabel(query, query),
          rrl_text: rrl,
          reference_list: references,
          used_ai: usedAI,
          papers: selectedPapers,
        }),
      })

      if (res.status === 401) {
        toast.error("Sign in to save your work.")
        return
      }

      const data = await res.json()
      if (data.error) throw new Error(data.error)

      setSavedId(data.id)
      toast.success("Work saved to your workspace.")
    } catch {
      toast.error("Failed to save. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  const copyRRL = async () => {
    const fullText = `${rrl}\n\nReferences:\n${references.join("\n")}`
    await navigator.clipboard.writeText(fullText)
    setCopied(true)
    toast.success("Copied to clipboard.")
    setTimeout(() => setCopied(false), 2000)
  }

  return <SearchView
    threadId={threadId}
    query={query}
    setQuery={setQuery}
    inputValue={inputValue}
    setInputValue={setInputValue}
    yearFrom={yearFrom}
    yearTo={yearTo}
    setYearFrom={setYearFrom}
    setYearTo={setYearTo}
    loading={loading}
    chatLoading={chatLoading}
    papers={papers}
    buckets={buckets}
    conversation={conversation}
    databaseMatchesTotal={databaseMatchesTotal}
    relevantTotal={relevantTotal}
    displayedTotal={displayedTotal}
    selectedIds={selectedIds}
    expandedIds={expandedIds}
    rrl={rrl}
    references={references}
    assistantMessage={assistantMessage}
    suggestedThemes={suggestedThemes}
    researchGaps={researchGaps}
    qualityChecks={qualityChecks}
    nextStep={nextStep}
    usedAI={usedAI}
    researchState={researchState}
    writingMode={writingMode}
    setWritingMode={setWritingMode}
    researchMap={researchMap}
    paperFindings={paperFindings}
    synthesisClusters={synthesisClusters}
    synthesisConfidence={synthesisConfidence}
    rrlLoading={rrlLoading}
    saving={saving}
    savedId={savedId}
    copied={copied}
    router={router}
    handleSubmit={handleSubmit}
    submitPrompt={submitPrompt}
    doSearch={doSearch}
    toggleSelect={toggleSelect}
    toggleExpand={toggleExpand}
    generateRRL={generateRRL}
    saveRRL={saveRRL}
    copyRRL={copyRRL}
  />
}

type SearchViewProps = {
  threadId: string
  query: string
  setQuery: (value: string) => void
  inputValue: string
  setInputValue: (value: string) => void
  yearFrom: string
  yearTo: string
  setYearFrom: (value: string) => void
  setYearTo: (value: string) => void
  loading: boolean
  chatLoading: boolean
  papers: Paper[]
  buckets: SearchBuckets
  conversation: ConversationMessage[]
  databaseMatchesTotal: number
  relevantTotal: number
  displayedTotal: number
  selectedIds: Set<string>
  expandedIds: Set<string>
  rrl: string
  references: string[]
  assistantMessage: string
  suggestedThemes: string[]
  researchGaps: string[]
  qualityChecks: QualityCheckNote[]
  nextStep: string
  usedAI: boolean
  researchState: ResearchState | null
  writingMode: Chapter2WritingMode
  setWritingMode: (value: Chapter2WritingMode) => void
  researchMap: ResearchMap | null
  paperFindings: PaperFinding[]
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
  rrlLoading: boolean
  saving: boolean
  savedId: string | null
  copied: boolean
  router: ReturnType<typeof useRouter>
  handleSubmit: (e: React.FormEvent) => void
  submitPrompt: (prompt: string, mode?: "chat" | "search") => void
  doSearch: (
    topic: string,
    options?: { yearFrom?: string; yearTo?: string; bypassResearchState?: boolean; lookupMode?: "title" | "url" | null }
  ) => Promise<void>
  toggleSelect: (id: string) => void
  toggleExpand: (id: string) => void
  generateRRL: () => Promise<void>
  saveRRL: () => Promise<void>
  copyRRL: () => Promise<void>
}

function SearchView({
  threadId,
  query,
  setQuery,
  inputValue,
  setInputValue,
  yearFrom,
  yearTo,
  setYearFrom,
  setYearTo,
  loading,
  chatLoading,
  papers,
  buckets,
  conversation,
  databaseMatchesTotal,
  relevantTotal,
  displayedTotal,
  selectedIds,
  expandedIds,
  rrl,
  references,
  assistantMessage,
  suggestedThemes,
  researchGaps,
  qualityChecks,
  nextStep,
  usedAI,
  writingMode,
  setWritingMode,
  researchMap,
  paperFindings,
  synthesisClusters,
  synthesisConfidence,
  rrlLoading,
  saving,
  savedId,
  copied,
  router,
  handleSubmit,
  submitPrompt,
  doSearch,
  toggleSelect,
  toggleExpand,
  generateRRL,
  saveRRL,
  copyRRL,
  researchState,
}: SearchViewProps) {
  const latestSearchEntry = [...conversation]
    .reverse()
    .find((entry) => entry.role === "assistant" && entry.searchMode)
  const exactLookupKind =
    latestSearchEntry?.searchMode === "doi" || latestSearchEntry?.searchMode === "title" || latestSearchEntry?.searchMode === "url"
      ? latestSearchEntry.searchMode
      : null
  const isExactLookupMode = Boolean(exactLookupKind) && papers.length === 1
  const exactPaper = isExactLookupMode ? papers[0] || null : null
  const [sourceFilterMode, setSourceFilterMode] = useState<SourceFilterMode>("current")
  const [selectedSourceFilter, setSelectedSourceFilter] = useState<ResearchSourceKey | "all">("all")
  const canGenerateRRL = papers.length > 0 && !isExactLookupMode
  const selectedCount = selectedIds.size
  const readySelectedCount = papers.filter(
    (paper) => selectedIds.has(paper.id) && paperPassesStrictValidation(paper, researchState)
  ).length
  const displayQuery = buildDisplayTopicLabel(query, researchState)
  const sourceEntries = getResearchSourceEntries(papers)
  const visibleSourceEntries =
    sourceFilterMode === "all" ? sourceEntries : sourceEntries.filter((source) => source.isCurrent)
  const selectedSourceEntry =
    selectedSourceFilter === "all"
      ? null
      : sourceEntries.find((source) => source.key === selectedSourceFilter) || null
  const effectiveSourceFilter =
    selectedSourceFilter !== "all" &&
    sourceFilterMode === "current" &&
    !sourceEntries.some((source) => source.key === selectedSourceFilter && source.isCurrent)
      ? "all"
      : selectedSourceFilter
  const primaryQualityNotice = getPrimaryQualityNotice(qualityChecks, synthesisConfidence, selectedCount)
  const derivedBuckets = deriveBucketsFromPapers(papers)
  const visibleBuckets = useMemo(
    () => ({
      direct: sortPapersForDisplay(
        (buckets.direct.length > 0 ? buckets.direct : derivedBuckets.direct).filter((paper) =>
          paperMatchesSourceFilter(paper, effectiveSourceFilter)
        ),
        selectedIds,
        researchState
      ),
      supporting: sortPapersForDisplay(
        (buckets.supporting.length > 0 ? buckets.supporting : derivedBuckets.supporting).filter((paper) =>
          paperMatchesSourceFilter(paper, effectiveSourceFilter)
        ),
        selectedIds,
        researchState
      ),
      background: sortPapersForDisplay(
        (buckets.background.length > 0 ? buckets.background : derivedBuckets.background).filter((paper) =>
          paperMatchesSourceFilter(paper, effectiveSourceFilter)
        ),
        selectedIds,
        researchState
      ),
    }),
    [buckets.background, buckets.direct, buckets.supporting, derivedBuckets.background, derivedBuckets.direct, derivedBuckets.supporting, effectiveSourceFilter, researchState, selectedIds]
  )
  const visiblePaperCount =
    visibleBuckets.direct.length + visibleBuckets.supporting.length + visibleBuckets.background.length

  return (
    <ChatLayout activePage="search">
      <div className="flex min-h-full flex-col">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-8 sm:px-6">
          <div className={`flex-1 space-y-6 ${query ? "pb-36 md:pb-44" : ""}`}>
            {conversation.length === 0 && !loading && !chatLoading ? (
              <div className="mx-auto flex min-h-[calc(100vh-7rem)] w-full max-w-[980px] flex-col items-center justify-between gap-8 pt-8 sm:pt-12">
                <div className="flex w-full flex-1 flex-col items-center justify-center text-center">
                  <div className="mb-10 max-w-3xl">
                    <h1 className="text-balance text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
                      Let&apos;s build your Chapter 2 step by step
                    </h1>
                    <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-500">
                      Start with your topic or working title. RRL Finder will guide the study, ask the right follow-up questions, search related literature, and help you build a stronger Chapter 2 draft.
                    </p>
                  </div>

                  <div className="mb-6 flex w-full max-w-[820px] justify-center">
                    <div className="max-w-2xl rounded-[28px] border border-slate-200 bg-white px-5 py-4 text-center text-sm leading-7 text-slate-700 shadow-[0_10px_24px_rgba(15,23,42,0.05)]">
                      What is your research topic or working title?
                    </div>
                  </div>
                </div>

                <div className="w-full max-w-[820px] self-center pb-2">
                  <SearchComposer
                    value={inputValue}
                    onChange={setInputValue}
                    yearFrom={yearFrom}
                    yearTo={yearTo}
                    onYearFromChange={setYearFrom}
                    onYearToChange={setYearTo}
                    onSubmit={handleSubmit}
                    loading={loading || chatLoading}
                    showGenerateRRL={canGenerateRRL}
                    selectedCount={selectedCount}
                    readyCount={readySelectedCount}
                    onGenerateRRL={generateRRL}
                    rrlLoading={rrlLoading}
                    writingMode={writingMode}
                    onWritingModeChange={setWritingMode}
                  />
                </div>
              </div>
            ) : (
              <>
                {conversation.map((entry) => (
                  <ConversationBubble
                    key={entry.id}
                    entry={entry}
                    onSuggestionClick={(suggestion) => submitPrompt(suggestion, "chat")}
                    onSearchClick={(topic) => {
                      setInputValue("")
                      setQuery(topic)
                      const params = new URLSearchParams({ q: topic, mode: "search" })
                      if (threadId) params.set("thread", threadId)
                      if (yearFrom.trim()) params.set("yearFrom", yearFrom.trim())
                      if (yearTo.trim()) params.set("yearTo", yearTo.trim())
                      router.push(`/search?${params.toString()}`)
                      void doSearch(topic, { yearFrom, yearTo })
                    }}
                  />
                ))}

                {loading || chatLoading ? (
                  <MessageBubble role="assistant" loading>
                    {loading
                      ? "Searching multiple academic databases for relevant RRL sources. This can take a little longer because RRL Finder is checking several research APIs at once."
                      : "Thinking about your topic. This can take a little longer because the assistant is refining your request before searching."}
                  </MessageBubble>
                ) : null}

                {!loading && papers.length > 0 ? (
                  <div className="space-y-3">
                    {isExactLookupMode && exactPaper ? (
                      <ExactPaperResultPanel
                        paper={exactPaper}
                        lookupKind={exactLookupKind || "title"}
                        lookupValue={
                          exactLookupKind === "doi"
                            ? latestSearchEntry?.exactPaperDoi || exactPaper.doi || query
                            : query
                        }
                        selected={selectedIds.has(exactPaper.id)}
                        expanded={expandedIds.has(exactPaper.id)}
                        onToggleSelect={() => toggleSelect(exactPaper.id)}
                        onToggleExpand={() => toggleExpand(exactPaper.id)}
                        onFindRelated={() => {
                          const relatedQuery = exactPaper.title.trim()
                          if (!relatedQuery) {
                            return
                          }

                          setInputValue("")
                          setQuery(relatedQuery)
                          const params = new URLSearchParams({ q: relatedQuery, mode: "search" })
                          if (threadId) params.set("thread", threadId)
                          if (yearFrom.trim()) params.set("yearFrom", yearFrom.trim())
                          if (yearTo.trim()) params.set("yearTo", yearTo.trim())
                          router.push(`/search?${params.toString()}`)
                          void doSearch(relatedQuery, { yearFrom, yearTo, bypassResearchState: true })
                        }}
                        onSummarize={() =>
                          submitPrompt(
                            `Summarize this paper: ${exactPaper.title}${exactPaper.doi ? ` (DOI: ${exactPaper.doi})` : ""}`,
                            "chat"
                          )
                        }
                        onAnalyze={() =>
                          submitPrompt(
                            `Analyze this paper for my RRL: ${exactPaper.title}${exactPaper.doi ? ` (DOI: ${exactPaper.doi})` : ""}`,
                            "chat"
                          )
                        }
                      />
                    ) : (
                      <>
                        <div className="rounded-[28px] border border-slate-200 bg-white/95 p-5 shadow-[0_12px_28px_rgba(15,23,42,0.05)]">
                          <div className="flex flex-col gap-4">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                                  Results for <span className="text-slate-500">&ldquo;{displayQuery}&rdquo;</span>
                                </p>
                                <p className="mt-2 text-sm leading-7 text-slate-600">
                                  Showing {displayedTotal || papers.length} unique papers from {relevantTotal || papers.length} relevant results and {databaseMatchesTotal || papers.length} topic-matched database hits.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge className="bg-slate-100 text-slate-700">{selectedIds.size} selected</Badge>
                                <Badge className="bg-emerald-50 text-emerald-700">{readySelectedCount} validated</Badge>
                              </div>
                            </div>

                            <div className="rounded-[22px] border border-slate-200 bg-slate-50/85 p-4">
                              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                <div>
                                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                                    Research sources
                                  </p>
                                  <p className="mt-1 text-sm text-slate-500">
                                    Filter the currently shown papers by source, or switch to the full source list.
                                  </p>
                                </div>
                                <div className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-white p-1 shadow-sm">
                                  <button
                                    type="button"
                                    onClick={() => setSourceFilterMode("current")}
                                    className={
                                      sourceFilterMode === "current"
                                        ? "rounded-full bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                                        : "rounded-full px-3 py-1.5 text-xs font-medium text-slate-600"
                                    }
                                  >
                                    Current sources
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSourceFilterMode("all")}
                                    className={
                                      sourceFilterMode === "all"
                                        ? "rounded-full bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                                        : "rounded-full px-3 py-1.5 text-xs font-medium text-slate-600"
                                    }
                                  >
                                    All sources
                                  </button>
                                </div>
                              </div>

                              <div className="mt-4 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedSourceFilter("all")}
                                  className={
                                    effectiveSourceFilter === "all"
                                      ? "rounded-full border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-sm"
                                      : "rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600"
                                  }
                                >
                                  All papers
                                </button>
                                {visibleSourceEntries.map((source) => (
                                  <button
                                    key={source.key}
                                    type="button"
                                    onClick={() => setSelectedSourceFilter(source.key)}
                                    className={
                                      effectiveSourceFilter === source.key
                                        ? "rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 shadow-sm"
                                        : "rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600"
                                    }
                                  >
                                    {source.label}: {formatSourceCount(typeof source.count === "number" ? source.count : 0)}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <p className="text-sm leading-7 text-slate-500">
                              RRL Finder auto-selected the strongest sources first. You can adjust them, but RRL drafting needs at least {MIN_RRL_READY_SOURCES} validated anchor papers, while {RECOMMENDED_RRL_SOURCES}+ selected sources is still better for a stronger Chapter 2 draft.
                            </p>

                            {readySelectedCount < MIN_RRL_READY_SOURCES ? (
                              <div className="rounded-[20px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-7 text-amber-900">
                                The current default selection is not enough for drafting yet. You need at least {MIN_RRL_READY_SOURCES} validated anchor papers, and only {readySelectedCount} selected paper{readySelectedCount === 1 ? " is" : "s are"} currently strong enough to satisfy that minimum gate. The rest can still be included once the minimum is met.
                              </div>
                            ) : null}

                            {effectiveSourceFilter !== "all" && visiblePaperCount === 0 && selectedSourceEntry ? (
                              <div className="rounded-[20px] border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-7 text-slate-600">
                                No papers from {selectedSourceEntry.label} are included in the current result set.
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {visibleBuckets.direct.length > 0 ? (
                          <PaperBucketSection
                            title="Direct Evidence"
                            description="These studies most closely match the core relationship in your topic."
                            papers={visibleBuckets.direct}
                            selectedIds={selectedIds}
                            expandedIds={expandedIds}
                            startIndex={0}
                            onToggleSelect={toggleSelect}
                            onToggleExpand={toggleExpand}
                          />
                        ) : null}

                        {visibleBuckets.supporting.length > 0 ? (
                          <PaperBucketSection
                            title="Supporting Studies"
                            description="These papers overlap with the same topic or outcome, but the relationship is broader."
                            papers={visibleBuckets.supporting}
                            selectedIds={selectedIds}
                            expandedIds={expandedIds}
                            startIndex={visibleBuckets.direct.length}
                            onToggleSelect={toggleSelect}
                            onToggleExpand={toggleExpand}
                          />
                        ) : null}

                        {visibleBuckets.background.length > 0 ? (
                          <PaperBucketSection
                            title="Background Context"
                            description="These sources are useful for framing, definitions, or wider discussion."
                            papers={visibleBuckets.background}
                            selectedIds={selectedIds}
                            expandedIds={expandedIds}
                            startIndex={visibleBuckets.direct.length + visibleBuckets.supporting.length}
                            onToggleSelect={toggleSelect}
                            onToggleExpand={toggleExpand}
                          />
                        ) : null}
                      </>
                    )}
                  </div>
                ) : null}

                {rrl ? (
                  <div id="rrl-output" className="space-y-4">
                    <MessageBubble role="assistant">
                      {assistantMessage || "Here is your generated RRL draft with APA references."}
                    </MessageBubble>

                    <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
                      <div className="mb-5">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                          Generated output
                        </p>
                        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                          Chapter 2 draft
                        </h2>
                      </div>

                      <div className="mb-4 flex flex-wrap items-center gap-2">
                        <Badge className="bg-blue-100 text-blue-700">{usedAI ? "AI RRL Draft" : "RRL Draft"}</Badge>
                        <Badge className="bg-slate-100 text-slate-600">{selectedIds.size} sources</Badge>
                        <Badge className="bg-slate-100 text-slate-600">{getWritingModeLabel(writingMode)}</Badge>
                      </div>

                      {primaryQualityNotice ? (
                        <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-7 text-amber-900">
                          {primaryQualityNotice}
                        </div>
                      ) : null}

                      <p className="whitespace-pre-line text-sm leading-8 text-slate-700">{rrl}</p>

                      {researchGaps.length > 0 ? (
                        <div className="mt-8 space-y-5 rounded-[24px] border border-slate-200 bg-slate-50 p-5">
                          <div>
                            <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                              Possible research gaps
                            </h2>
                            <ul className="space-y-2 text-sm leading-7 text-slate-700">
                              {researchGaps.map((gap) => (
                                <li key={gap}>- {gap}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      ) : null}

                      {references.length > 0 ? (
                        <div className="mt-8">
                          <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                            References (APA)
                          </h2>
                          <ol className="space-y-3">
                            {references.map((reference, index) => (
                              <li
                                key={`${reference}-${index}`}
                                className="rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-7 text-slate-700"
                              >
                                {reference}
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : null}

                      <div className="mt-6 flex flex-wrap gap-2">
                        <Button variant="outline" className="rounded-full" onClick={() => void copyRRL()}>
                          {copied ? (
                            <>
                              <Check className="h-4 w-4 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-4 w-4" />
                              Copy
                            </>
                          )}
                        </Button>
                        <Button
                          className="rounded-full"
                          onClick={() => void saveRRL()}
                          disabled={saving || !!savedId}
                        >
                          {saving ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Saving...
                            </>
                          ) : savedId ? (
                            <>
                              <Check className="h-4 w-4" />
                              Saved
                            </>
                          ) : (
                            "Save work"
                          )}
                        </Button>
                      </div>

                      <AdvancedAnalysisPanel
                        researchMap={researchMap}
                        synthesisClusters={synthesisClusters}
                        synthesisConfidence={synthesisConfidence}
                        paperFindings={paperFindings}
                        qualityChecks={qualityChecks}
                        suggestedThemes={suggestedThemes}
                        nextStep={nextStep}
                      />
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>

          {query ? (
            <div className="sticky bottom-3 z-20 mt-6 bg-gradient-to-t from-background via-background/90 to-transparent pt-4">
              <div className="mx-auto w-full max-w-3xl">
                <SearchComposer
                  value={inputValue}
                  onChange={setInputValue}
                  yearFrom={yearFrom}
                  yearTo={yearTo}
                  onYearFromChange={setYearFrom}
                  onYearToChange={setYearTo}
                  onSubmit={handleSubmit}
                  loading={loading || chatLoading}
                  showGenerateRRL={canGenerateRRL}
                  selectedCount={selectedCount}
                  readyCount={readySelectedCount}
                  onGenerateRRL={generateRRL}
                  rrlLoading={rrlLoading}
                  writingMode={writingMode}
                  onWritingModeChange={setWritingMode}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </ChatLayout>
  )
}

function SearchComposer({
  value,
  onChange,
  yearFrom,
  yearTo,
  onYearFromChange,
  onYearToChange,
  onSubmit,
  loading,
  showGenerateRRL,
  selectedCount,
  readyCount,
  onGenerateRRL,
  rrlLoading,
  writingMode,
  onWritingModeChange,
}: {
  value: string
  onChange: (value: string) => void
  yearFrom: string
  yearTo: string
  onYearFromChange: (value: string) => void
  onYearToChange: (value: string) => void
  onSubmit: (e: React.FormEvent) => void
  loading: boolean
  showGenerateRRL: boolean
  selectedCount: number
  readyCount: number
  onGenerateRRL: () => void
  rrlLoading: boolean
  writingMode: Chapter2WritingMode
  onWritingModeChange: (value: Chapter2WritingMode) => void
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [showOptions, setShowOptions] = useState(false)
  const needsMoreReadyPapers = showGenerateRRL && readyCount < MIN_RRL_READY_SOURCES

  useEffect(() => {
    const textarea = textareaRef.current

    if (!textarea) {
      return
    }

    textarea.style.height = "0px"
    textarea.style.height = `${Math.min(textarea.scrollHeight, 132)}px`
  }, [value])

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-[28px] border border-slate-200 bg-white/95 p-3 shadow-[0_16px_38px_rgba(15,23,42,0.08)] backdrop-blur"
    >
      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
          rows={1}
          placeholder="Ask a follow-up or refine your topic..."
          className="min-h-[46px] max-h-[132px] w-full resize-none border-0 bg-transparent px-3 py-3 text-sm leading-6 text-slate-900 shadow-none outline-none placeholder:text-slate-400"
        />
        {showGenerateRRL ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 rounded-full px-4"
            onClick={onGenerateRRL}
            disabled={readyCount < MIN_RRL_READY_SOURCES || rrlLoading}
          >
            {rrlLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Drafting...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate RRL
              </>
            )}
          </Button>
        ) : null}
        <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={loading}>
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" />}
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="text-xs leading-5 text-slate-500">
          {showGenerateRRL
            ? needsMoreReadyPapers
              ? `${selectedCount} selected, but only ${readyCount} validated anchor paper${readyCount === 1 ? "" : "s"}. You need at least ${MIN_RRL_READY_SOURCES} to unlock drafting, and all selected papers can still be included once that minimum is met.`
              : `${selectedCount} sources selected, with ${readyCount} validated anchor papers meeting the drafting minimum.`
            : "Press Enter to send. Shift+Enter adds a new line."}
        </div>
        <button
          type="button"
          onClick={() => setShowOptions((current) => !current)}
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100"
        >
          Filters & mode
          {showOptions ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>
      {showOptions ? (
        <div className="mt-3 space-y-3 rounded-[20px] border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap justify-center gap-2">
            <Input
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={yearFrom}
              onChange={(e) => onYearFromChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="From year"
              className="h-10 w-[126px] rounded-full border-slate-200 bg-white px-4 text-sm shadow-none focus-visible:ring-1"
            />
            <Input
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={yearTo}
              onChange={(e) => onYearToChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="To year"
              className="h-10 w-[126px] rounded-full border-slate-200 bg-white px-4 text-sm shadow-none focus-visible:ring-1"
            />
          </div>
          {showGenerateRRL ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {WRITING_MODE_OPTIONS.map((option) => {
                const active = option.value === writingMode

                return (
                  <Button
                    key={option.value}
                    type="button"
                    variant={active ? "default" : "outline"}
                    className="h-8 rounded-full px-3 text-xs"
                    onClick={() => onWritingModeChange(option.value)}
                  >
                    {option.label}
                  </Button>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </form>
  )
}

function ResearchMapPanel({ researchMap }: { researchMap: ResearchMap }) {
  return (
    <div className="mb-6 rounded-[24px] border border-slate-200 bg-slate-50 p-5">
      <div className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
          Research map
        </p>
        <h3 className="mt-2 text-lg font-semibold text-slate-900">
          Chapter 2 planning view
        </h3>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Independent variable</p>
          <p className="mt-2 text-sm leading-7 text-slate-700">{researchMap.independentVariable}</p>
        </div>
        <div className="rounded-2xl bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Dependent variable</p>
          <p className="mt-2 text-sm leading-7 text-slate-700">{researchMap.dependentVariable}</p>
        </div>
        <div className="rounded-2xl bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Population</p>
          <p className="mt-2 text-sm leading-7 text-slate-700">{researchMap.population}</p>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        <ResearchMapList title="Key themes" items={researchMap.keyThemes} />
        <ResearchMapList title="Likely subtopics" items={researchMap.likelySubtopics} />
        <ResearchMapList title="Expected research gaps" items={researchMap.expectedResearchGaps} />
        {researchMap.conflictingFindings.length > 0 ? (
          <ResearchMapList title="Conflicting findings" items={researchMap.conflictingFindings} />
        ) : null}
      </div>
    </div>
  )
}

function ResearchMapList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null
  }

  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">{title}</h3>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <Badge key={item} className="bg-white text-slate-700">
            {item}
          </Badge>
        ))}
      </div>
    </div>
  )
}

function SynthesisClustersPanel({
  synthesisClusters,
  synthesisConfidence,
}: {
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
}) {
  return (
    <div className="mb-6 rounded-[24px] border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
            Synthesis clusters
          </p>
          <h3 className="mt-2 text-lg font-semibold text-slate-900">
            Cross-paper reasoning view
          </h3>
        </div>
        <Badge className={getSynthesisConfidenceBadgeClass(synthesisConfidence)}>
          {getSynthesisConfidenceLabel(synthesisConfidence)}
        </Badge>
      </div>

      <div className="space-y-3">
        {synthesisClusters.map((cluster) => (
          <div key={`${cluster.theme}-${cluster.paperIds.join("-")}`} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{cluster.theme}</p>
                <p className="mt-2 text-sm leading-7 text-slate-700">{cluster.explanation}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {cluster.paperTitles.slice(0, 3).map((title) => (
                    <Badge key={title} className="bg-white text-slate-700">
                      {title}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge className={getEffectDirectionBadgeClass(cluster.consensus)}>
                  {getEffectDirectionLabel(cluster.consensus)}
                </Badge>
                <Badge className="bg-slate-100 text-slate-700">
                  Weight {cluster.averageWeight}
                </Badge>
                <Badge className="bg-slate-100 text-slate-700">
                  {getLocalCoverageLabel(cluster.localCoverage)}
                </Badge>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function PaperFindingsPanel({ paperFindings }: { paperFindings: PaperFinding[] }) {
  return (
    <div className="mb-6 rounded-[24px] border border-slate-200 bg-white p-5">
      <div className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
          Evidence signals
        </p>
        <h3 className="mt-2 text-lg font-semibold text-slate-900">
          How the selected papers lean
        </h3>
      </div>

      <div className="space-y-3">
        {paperFindings.map((finding, index) => (
          <div key={buildPaperFindingKey(finding, index)} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{finding.title}</p>
                <p className="mt-2 text-sm leading-7 text-slate-700">{finding.summary}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge className="bg-white text-slate-700">Weight {finding.evidenceWeight}</Badge>
                  <Badge className={getLocalContextBadgeClass(finding.isLocalContext)}>
                    {getLocalContextLabel(finding.isLocalContext)}
                  </Badge>
                  <Badge className={getFindingConfidenceBadgeClass(finding.reasoningConfidence)}>
                    {getFindingConfidenceLabel(finding.reasoningConfidence)}
                  </Badge>
                  <Badge className="bg-slate-100 text-slate-700">
                    {getCausalLanguageLabel(finding.causalLanguage)}
                  </Badge>
                </div>
                <p className="mt-2 text-xs leading-6 text-slate-500">{finding.reason}</p>
                <p className="mt-1 text-xs leading-6 text-slate-500">{finding.weightReason}</p>
                {finding.moderators && finding.moderators.length > 0 ? (
                  <p className="mt-1 text-xs leading-6 text-slate-500">
                    Moderators: {finding.moderators.join(", ")}
                  </p>
                ) : null}
                {finding.limitations && finding.limitations.length > 0 ? (
                  <p className="mt-1 text-xs leading-6 text-rose-600">
                    Limits: {finding.limitations.slice(0, 2).join("; ")}
                  </p>
                ) : null}
              </div>
              <Badge className={getEffectDirectionBadgeClass(finding.effectDirection)}>
                {getEffectDirectionLabel(finding.effectDirection)}
              </Badge>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function QualityChecksPanel({ qualityChecks }: { qualityChecks: QualityCheckNote[] }) {
  return (
    <div className="mb-6 rounded-[24px] border border-amber-200 bg-amber-50/70 p-5">
      <div className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
          Self-check review
        </p>
        <h3 className="mt-2 text-lg font-semibold text-slate-900">
          Final caution and quality checks
        </h3>
      </div>

      <div className="space-y-3">
        {qualityChecks.map((check) => (
          <div key={`${check.issue}-${check.recommendation}`} className="rounded-2xl border border-amber-200 bg-white/80 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{check.issue}</p>
                <p className="mt-2 text-sm leading-7 text-slate-700">{check.recommendation}</p>
              </div>
              <Badge className={getQualityCheckSeverityBadgeClass(check.severity)}>
                {getQualityCheckSeverityLabel(check.severity)}
              </Badge>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function AdvancedAnalysisPanel({
  researchMap,
  synthesisClusters,
  synthesisConfidence,
  paperFindings,
  qualityChecks,
  suggestedThemes,
  nextStep,
}: {
  researchMap: ResearchMap | null
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
  paperFindings: PaperFinding[]
  qualityChecks: QualityCheckNote[]
  suggestedThemes: string[]
  nextStep: string
}) {
  if (
    !hasAdvancedAnalysisContent({
      researchMap,
      synthesisClusters,
      paperFindings,
      qualityChecks,
      suggestedThemes,
      nextStep,
    })
  ) {
    return null
  }

  return (
    <details className="mt-8 rounded-[24px] border border-slate-200 bg-slate-50 p-5">
      <summary className="cursor-pointer list-none">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              Advanced analysis
            </p>
            <h2 className="mt-2 text-lg font-semibold text-slate-900">
              Planning, evidence, and review details
            </h2>
          </div>
          <Badge className="bg-white text-slate-700">Optional</Badge>
        </div>
      </summary>

      <div className="mt-5 space-y-5">
        {suggestedThemes.length > 0 ? (
          <div className="rounded-[20px] border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
              Suggested themes
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {suggestedThemes.map((theme) => (
                <Badge key={theme} className="bg-slate-100 text-slate-700">
                  {theme}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        {nextStep ? (
          <div className="rounded-[20px] border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
              Suggested next step
            </h3>
            <p className="mt-3 text-sm leading-7 text-slate-700">{nextStep}</p>
          </div>
        ) : null}

        {researchMap ? <ResearchMapPanel researchMap={researchMap} /> : null}
        {synthesisClusters.length > 0 ? (
          <SynthesisClustersPanel
            synthesisClusters={synthesisClusters}
            synthesisConfidence={synthesisConfidence}
          />
        ) : null}
        {paperFindings.length > 0 ? <PaperFindingsPanel paperFindings={paperFindings} /> : null}
        {qualityChecks.length > 0 ? <QualityChecksPanel qualityChecks={qualityChecks} /> : null}
      </div>
    </details>
  )
}

function MessageBubble({
  role,
  loading = false,
  children,
}: {
  role: "user" | "assistant"
  loading?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={role === "user" ? "flex justify-end" : "flex justify-start"}>
      <div
        className={
          role === "user"
            ? "max-w-3xl rounded-[28px] border border-[#e7e7e7] bg-[#ececec] px-5 py-4 text-sm leading-7 text-slate-900 shadow-none"
            : "max-w-3xl rounded-[28px] border border-slate-200 bg-white px-5 py-4 text-sm leading-7 text-slate-700 shadow-[0_10px_24px_rgba(15,23,42,0.05)]"
        }
      >
        <div className="flex items-center gap-3">
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : null}
          <div>{children}</div>
        </div>
      </div>
    </div>
  )
}

function looksLikeInternalSearchQueryText(content: string, pendingSearchQuery = "") {
  const trimmed = content.trim()
  const query = pendingSearchQuery.trim()

  if (!trimmed) {
    return false
  }

  if (query && trimmed === query) {
    return true
  }

  return looksLikeStructuredSearchQuery(trimmed)
}

function ConversationBubble({
  entry,
  onSuggestionClick,
  onSearchClick,
}: {
  entry: ConversationMessage
  onSuggestionClick: (suggestion: string) => void
  onSearchClick: (topic: string) => void
}) {
  const displayContent =
    entry.role === "assistant" && looksLikeInternalSearchQueryText(entry.content, entry.pendingSearchQuery || "")
      ? "I have enough information to start the RRL search for your topic."
      : entry.content
  const displayTopic = formatTopicLabel(entry.searchMeta?.query || "", "this topic")

  return (
    <MessageBubble role={entry.role}>
      <div className="space-y-3">
        <p>{displayContent}</p>

        {entry.role === "assistant" && (entry.searchMode === "doi" || entry.searchMode === "title" || entry.searchMode === "url") ? (
          <div className="flex flex-wrap gap-2">
            <Badge className="bg-emerald-100 text-emerald-700">
              {entry.searchMode === "doi" ? "Exact DOI match" : entry.searchMode === "url" ? "Exact paper URL match" : "Exact title match"}
            </Badge>
            {entry.searchMode === "doi" && entry.exactPaperDoi ? (
              <Badge className="bg-slate-100 text-slate-700">DOI: {entry.exactPaperDoi}</Badge>
            ) : null}
          </div>
        ) : null}

        {entry.role === "user" && (entry.yearFrom || entry.yearTo) ? (
          <div className="flex flex-wrap gap-2">
            <Badge className="bg-[#dddddd] text-slate-700">
              Year range: {entry.yearFrom || "Any"} - {entry.yearTo || "Any"}
            </Badge>
          </div>
        ) : null}

        {entry.role === "assistant" && !entry.searchMode && entry.sourceSummary ? (
          <div className="space-y-3">
            <div>
              <p className="font-medium text-slate-900">
                Topic-matched database hits for <span className="font-semibold text-slate-950">{displayTopic}</span>
              </p>
              <p className="mt-1 text-sm text-slate-500">
                These counts are database matches connected to your topic before duplicate papers are merged.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge className="bg-slate-100 text-slate-700">Semantic Scholar: {formatSourceCount(entry.sourceSummary.semanticScholar)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">OpenAlex: {formatSourceCount(entry.sourceSummary.openAlex)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">Crossref: {formatSourceCount(entry.sourceSummary.crossref)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">arXiv: {formatSourceCount(entry.sourceSummary.arxiv)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">CORE: {formatSourceCount(entry.sourceSummary.core)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">DOAJ: {formatSourceCount(entry.sourceSummary.doaj)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">PubMed: {formatSourceCount(entry.sourceSummary.pubmed)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">Europe PMC: {formatSourceCount(entry.sourceSummary.europePmc)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">Zenodo: {formatSourceCount(entry.sourceSummary.zenodo)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">Figshare: {formatSourceCount(entry.sourceSummary.figshare)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">HAL: {formatSourceCount(entry.sourceSummary.hal)}</Badge>
              <Badge className="bg-slate-100 text-slate-700">OSF: {formatSourceCount(entry.sourceSummary.osf)}</Badge>
            </div>
          </div>
        ) : null}

        {entry.role === "assistant" && entry.pendingSearchQuery ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="rounded-full" onClick={() => onSearchClick(entry.pendingSearchQuery || "")}>
              Start RRL search
            </Button>
          </div>
        ) : null}

        {entry.role === "assistant" && !entry.pendingSearchQuery && entry.suggestions && entry.suggestions.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {entry.suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => onSuggestionClick(suggestion)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
              >
                {suggestion}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </MessageBubble>
  )
}

function getSourceLabel(source: Paper["source"]) {
  if (source === "semantic_scholar") return "Semantic Scholar"
  if (source === "openalex") return "OpenAlex"
  if (source === "core") return "CORE"
  if (source === "doaj") return "DOAJ"
  if (source === "pubmed") return "PubMed"
  if (source === "europe_pmc") return "Europe PMC"
  if (source === "zenodo") return "Zenodo"
  if (source === "figshare") return "Figshare"
  if (source === "hal") return "HAL"
  if (source === "osf") return "OSF"
  if (source === "external_lookup") return "Direct link"
  if (source === "crossref") return "Crossref"
  return "arXiv"
}

function ExactPaperResultPanel({
  paper,
  lookupKind,
  lookupValue,
  selected,
  expanded,
  onToggleSelect,
  onToggleExpand,
  onFindRelated,
  onSummarize,
  onAnalyze,
}: {
  paper: Paper
  lookupKind: "doi" | "title" | "url"
  lookupValue: string
  selected: boolean
  expanded: boolean
  onToggleSelect: () => void
  onToggleExpand: () => void
  onFindRelated: () => void
  onSummarize: () => void
  onAnalyze: () => void
}) {
  const lookupLabel =
    lookupKind === "doi" ? "DOI" : lookupKind === "url" ? "paper link" : "title"
  const modeLabel =
    lookupKind === "doi" ? "DOI mode" : lookupKind === "url" ? "Link mode" : "Title mode"
  const displayAbstract = sanitizeDisplayText(paper.abstract)

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4 px-1">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Exact paper match</p>
          <p className="mt-1 text-sm text-slate-500">
            Retrieved directly from {lookupLabel}{lookupValue ? ` ${lookupValue}` : ""}. This is an exact paper lookup, not a topic search.
          </p>
        </div>
        <Badge className="bg-emerald-100 text-emerald-700">{modeLabel}</Badge>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_24px_rgba(15,23,42,0.05)]"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge className="bg-slate-100 text-slate-700">{getSourceLabel(paper.source)}</Badge>
              {paper.openAccess ? <Badge className="bg-cyan-100 text-cyan-700">Open access</Badge> : null}
              {paper.year ? <Badge className="bg-slate-100 text-slate-700">{paper.year}</Badge> : null}
            </div>

            <h3 className="text-lg font-semibold leading-8 text-slate-950">{paper.title}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {paper.authors.length > 0 ? `${paper.authors.slice(0, 5).join(", ")}${paper.authors.length > 5 ? " et al." : ""}` : "Author details unavailable"}
            </p>

            {paper.journal ? (
              <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">{paper.journal}</p>
            ) : null}

            {displayAbstract ? (
              <div className="mt-4">
                <p className={expanded ? "text-sm leading-7 text-slate-600" : "line-clamp-6 text-sm leading-7 text-slate-600"}>
                  {displayAbstract}
                </p>
                <button
                  type="button"
                  onClick={onToggleExpand}
                  className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900"
                >
                  {expanded ? (
                    <>
                      <ChevronUp className="h-4 w-4" />
                      Show less
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-4 w-4" />
                      Read abstract
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>

          {paper.url ? (
            <a
              href={paper.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 sm:w-auto sm:shrink-0"
            >
              <ExternalLink className="h-4 w-4" />
              Open paper
            </a>
          ) : null}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" variant={selected ? "default" : "outline"} className="rounded-full" onClick={onToggleSelect}>
            {selected ? "Added to RRL list" : "Add to RRL list"}
          </Button>
          <Button type="button" variant="outline" className="rounded-full" onClick={onFindRelated}>
            Find related studies
          </Button>
          <Button type="button" variant="outline" className="rounded-full" onClick={onSummarize}>
            Summarize
          </Button>
          <Button type="button" variant="outline" className="rounded-full" onClick={onAnalyze}>
            Analyze
          </Button>
        </div>
      </motion.div>
    </div>
  )
}

function getMatchTypeLabel(matchType: MatchType | undefined) {
  if (matchType === "direct") return "Direct"
  if (matchType === "background") return "Background"
  return "Supporting"
}

function getMatchTypeBadgeClass(matchType: MatchType | undefined) {
  if (matchType === "direct") return "bg-emerald-100 text-emerald-700"
  if (matchType === "background") return "bg-amber-100 text-amber-700"
  return "bg-violet-100 text-violet-700"
}

function PaperBucketSection({
  title,
  description,
  papers,
  selectedIds,
  expandedIds,
  startIndex,
  onToggleSelect,
  onToggleExpand,
}: {
  title: string
  description: string
  papers: Paper[]
  selectedIds: Set<string>
  expandedIds: Set<string>
  startIndex: number
  onToggleSelect: (id: string) => void
  onToggleExpand: (id: string) => void
}) {
  return (
    <div className="space-y-3">
      <div className="px-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{title}</p>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>

      {papers.map((paper, index) => (
        <PaperCard
          key={paper.id}
          paper={paper}
          index={startIndex + index}
          selected={selectedIds.has(paper.id)}
          expanded={expandedIds.has(paper.id)}
          onToggleSelect={() => onToggleSelect(paper.id)}
          onToggleExpand={() => onToggleExpand(paper.id)}
        />
      ))}
    </div>
  )
}

function PaperCard({
  paper,
  index,
  selected,
  expanded,
  onToggleSelect,
  onToggleExpand,
}: {
  paper: Paper
  index: number
  selected: boolean
  expanded: boolean
  onToggleSelect: () => void
  onToggleExpand: () => void
}) {
  const displayAbstract = sanitizeDisplayText(paper.abstract)

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: index * 0.03 }}
      className={
        selected
          ? "rounded-[24px] border border-blue-200 bg-blue-50 p-5 shadow-[0_12px_28px_rgba(37,99,235,0.08)]"
          : "rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_24px_rgba(15,23,42,0.05)]"
      }
    >
      <div className="flex items-start gap-3 sm:gap-4">
        <button
          onClick={onToggleSelect}
          className={
            selected
              ? "mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white"
              : "mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-transparent"
          }
          aria-label={selected ? "Deselect source" : "Select source"}
        >
          <Check className="h-4 w-4" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {paper.openAccess ? (
                  <Badge className="bg-cyan-100 text-cyan-700">Open Access</Badge>
                ) : null}
                <Badge className={getMatchTypeBadgeClass(paper.insight?.matchType)}>
                  {getMatchTypeLabel(paper.insight?.matchType)}
                </Badge>
                <Badge className="bg-slate-100 text-slate-600">{getSourceLabel(paper.source)}</Badge>
              </div>

              <h3 className="text-base font-semibold leading-7 text-slate-950">{paper.title}</h3>
              <p className="mt-1 text-sm text-slate-500">
                {paper.authors.slice(0, 4).join(", ")}
                {paper.authors.length > 4 ? " et al." : ""}
                {paper.year ? ` - ${paper.year}` : ""}
              </p>

              {paper.journal ? (
                <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                  {paper.journal}
                </p>
              ) : null}

              {paper.insight?.whyIncluded ? (
                <p className="mt-3 text-sm leading-6 text-slate-700">
                  {paper.insight.whyIncluded}
                </p>
              ) : null}

              {paper.insight?.whyRanked ? (
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Why it ranked here: {paper.insight.whyRanked}
                </p>
              ) : null}

              {paper.insight?.validation ? (
                <div className="mt-3 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge className={getPopulationFitBadgeClass(paper.insight.validation.populationFit)}>
                      {getPopulationFitLabel(paper.insight.validation.populationFit)}
                    </Badge>
                    <Badge className="bg-slate-100 text-slate-700">
                      {getRelationshipStrengthLabel(paper.insight.validation.relationshipStrength)}
                    </Badge>
                    <Badge className="bg-slate-100 text-slate-700">
                      {getEvidenceDepthLabel(paper.insight.validation.evidenceDepth)}
                    </Badge>
                    <Badge className={getEffectDirectionBadgeClass((paper.insight.effectSignal?.direction || "unclear") as EffectDirection)}>
                      {getEffectSignalLabel(paper)}
                    </Badge>
                  </div>
                  <p className="text-xs leading-5 text-slate-500">
                    {paper.insight.validation.validationSummary}
                  </p>
                  {paper.insight.validation.cautionNotes.length > 0 ? (
                    <div className="space-y-1">
                      {paper.insight.validation.cautionNotes.slice(0, 2).map((note) => (
                        <p key={note} className="text-xs leading-5 text-rose-600">
                          {note}
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {paper.url ? (
              <a
                href={paper.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 sm:w-auto sm:shrink-0"
              >
                <ExternalLink className="h-4 w-4" />
                Open paper
              </a>
            ) : null}
          </div>

          {displayAbstract ? (
            <div className="mt-3">
              <p className={expanded ? "text-sm leading-7 text-slate-600" : "line-clamp-6 text-sm leading-7 text-slate-600"}>
                {displayAbstract}
              </p>
              <button
                onClick={onToggleExpand}
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900"
              >
                {expanded ? (
                  <>
                    <ChevronUp className="h-4 w-4" />
                    Show less
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4" />
                    Read more
                  </>
                )}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </motion.div>
  )
}

function SearchLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="h-8 w-8 animate-spin text-slate-700" />
    </div>
  )
}
