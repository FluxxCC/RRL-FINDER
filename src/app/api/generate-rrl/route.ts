import { NextRequest, NextResponse } from "next/server"
import {
  CAUSAL_LANGUAGE_LEVELS,
  CHAPTER2_WRITING_MODES,
  EVIDENCE_SOURCE_LEVELS,
  FINDING_CONFIDENCE_LEVELS,
  QUALITY_CHECK_SEVERITIES,
  type Chapter2WritingMode,
  type CausalLanguage,
  type EvidenceSource,
  type EffectDirection,
  type FindingConfidence,
  type LocalCoverage,
  type PaperFinding,
  type QualityCheckNote,
  type QualityCheckSeverity,
  type ResearchMap,
  type SynthesisCluster,
  type SynthesisConfidence,
} from "@/types/chapter2"
import { type Paper } from "@/types/paper"
import { type ResearchState } from "@/types/research-state"
import { createTextCompletion } from "@/lib/ai/provider"
import { fetchFullTextEvidenceForPapers } from "@/lib/full-text-evidence"
import { formatTopicLabel, replaceTopicLabelInText } from "@/lib/topic-label"

type GenerationRequest = {
  papers: Paper[]
  topic: string
  writingMode?: Chapter2WritingMode
  researchState?: ResearchState | null
  yearFrom?: string
  yearTo?: string
}

type GenerationResult = {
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

type PartialGenerationResult = Partial<Omit<GenerationResult, "usedAI" | "references">>

type InterpretedPaperFinding = {
  paperId: string
  title: string
  effectDirection: EffectDirection
  reasoningConfidence: FindingConfidence
  evidenceSource: "full-text" | "abstract"
  causalLanguage: CausalLanguage
  summary: string
  reason: string
  moderators: string[]
  limitations: string[]
}

type PaperInterpretationResponse = {
  findings: InterpretedPaperFinding[]
  synthesisNotes: string[]
}

type EvidenceSynthesisStage = {
  assistantSummary: string
  suggestedThemes: string[]
  researchGaps: string[]
  conflictingFindings: string[]
  synthesisConfidence: SynthesisConfidence
  synthesisClusters: SynthesisCluster[]
}

type SelfCheckStage = {
  assistantSummary: string
  revisedConfidence: SynthesisConfidence
  qualityChecks: QualityCheckNote[]
  nextStep: string
}

type WriterStageInput = {
  papers: Paper[]
  topic: string
  writingMode: Chapter2WritingMode
  researchState?: ResearchState | null
  researchMap: ResearchMap
  paperFindings: PaperFinding[]
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
  qualityChecks: QualityCheckNote[]
  researchGaps: string[]
  assistantSummary: string
  fallbackDraft: string
}

type FinalizeGenerationInput = {
  papers: Paper[]
  topic: string
  displayTopic: string
  writingMode: Chapter2WritingMode
  researchState?: ResearchState | null
  researchMap: ResearchMap
  paperFindings: PaperFinding[]
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
  qualityChecks?: QualityCheckNote[]
  assistantSummaryCandidates: string[]
  fallbackDraft: string
  suggestedThemes: string[]
  researchGaps: string[]
  nextStepCandidates: string[]
  usedAI: boolean
}

type RelationshipVariables = {
  independentVariable: string
  dependentVariable: string
  population: string
}

type ThemeDefinition = {
  theme: string
  keywords: string[]
}

type CanonicalFindingInput = Partial<
  Pick<
    PaperFinding,
    "effectDirection" | "summary" | "reason" | "reasoningConfidence" | "evidenceSource" | "causalLanguage" | "moderators" | "limitations"
  >
>

type CanonicalFindingEvidence = {
  effectDirection: EffectDirection
  summary: string
  reason: string
  reasoningConfidence: FindingConfidence
  evidenceSource: EvidenceSource
  causalLanguage: CausalLanguage
  moderators: string[]
  limitations: string[]
}

const EMPTY_INTERPRETATION_RESPONSE: PaperInterpretationResponse = {
  findings: [],
  synthesisNotes: [],
}

const EMPTY_SYNTHESIS_STAGE: EvidenceSynthesisStage = {
  assistantSummary: "",
  suggestedThemes: [],
  researchGaps: [],
  conflictingFindings: [],
  synthesisConfidence: "low",
  synthesisClusters: [],
}

const EMERGENCY_THEME_CATALOG: ThemeDefinition[] = [
  {
    theme: "Core effects and outcomes",
    keywords: ["effect", "impact", "outcome", "result", "performance", "function", "response", "change"],
  },
  {
    theme: "Mechanisms and pathways",
    keywords: ["mechanism", "pathway", "process", "inflammation", "toxicity", "mediator", "biological", "causal"],
  },
  {
    theme: "Behavior, use patterns, and exposure",
    keywords: ["behavior", "usage", "exposure", "adoption", "frequency", "intensity", "habit", "experience"],
  },
  {
    theme: "Health, safety, and risk factors",
    keywords: ["health", "safety", "risk", "harm", "injury", "disease", "symptom", "well-being"],
  },
  {
    theme: "Design, implementation, and intervention context",
    keywords: ["design", "implementation", "intervention", "system", "monitoring", "support", "program", "strategy"],
  },
  {
    theme: "Population, setting, and contextual differences",
    keywords: ["population", "setting", "context", "environment", "community", "clinical", "school", "workplace"],
  },
]

const LOCATION_STOPWORDS = new Set([
  "effects",
  "effect",
  "impact",
  "influence",
  "mobile",
  "gaming",
  "academic",
  "performance",
  "students",
  "student",
  "senior",
  "high",
  "school",
  "grade",
  "public",
  "private",
  "study",
  "studies",
  "research",
  "learning",
  "achievement",
  "context",
  "topic",
  "chapter",
  "related",
  "literature",
  "review",
  "evidence",
  "variable",
  "relationship",
  "relationships",
  "association",
  "associations",
  "outcome",
  "outcomes",
  "result",
  "results",
])

const THEME_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "among",
  "between",
  "exploring",
  "for",
  "from",
  "how",
  "in",
  "into",
  "its",
  "of",
  "on",
  "or",
  "through",
  "the",
  "to",
  "using",
  "via",
  "with",
]) as Set<string>

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

function normalizeText(value: string | null | undefined) {
  return (value || "").toLowerCase().replace(/\s+/g, " ").trim()
}

function hasMeaningfulPopulationConstraint(researchState?: ResearchState | null) {
  const combined = normalizeText(`${researchState?.population || ""} ${researchState?.context || ""}`)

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

function sanitizeThemePhrase(value: string, maxWords = 6) {
  const tokens = normalizeText(value)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(" ")
    .filter(Boolean)
    .filter(
      (word) =>
        word.length > 2 &&
        !THEME_STOPWORDS.has(word) &&
        !LOCATION_STOPWORDS.has(word)
    )

  if (tokens.length < 2) {
    return ""
  }

  return tokens.slice(0, maxWords).join(" ").trim()
}

function extractThemeCandidatesFromText(text: string | null | undefined, limit = 3) {
  if (!text) {
    return [] as string[]
  }

  const segmented = text
    .split(/[:;()\-–—]+/)
    .map((segment) => sanitizeThemePhrase(segment))
    .filter(Boolean)

  if (segmented.length > 0) {
    return dedupeStrings(segmented, limit)
  }

  const fallback = sanitizeThemePhrase(text)
  return fallback ? [fallback] : []
}

function cleanupRelationshipVariable(value: string) {
  return normalizeText(value)
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(
      /\b(?:among|amongst|for|within|in|at|from|of)\s+(?:the\s+)?(?:(?:[a-z0-9-]+\s+){0,6})?(?:students?|teachers?|employees?|workers?|patients?|participants?|respondents?|faculty|staff|grade\s+\d+|senior high school students?|junior high school students?|high school students?|college students?|university students?|undergraduate students?|graduate students?|learners?|adolescents?|teenagers?|children|adults)\b.*$/i,
      ""
    )
    .replace(/\s+/g, " ")
    .trim()
}

function collectEvidenceDrivenThemeCandidates(paper: Paper, researchMap: ResearchMap) {
  const paperText = normalizeText(
    [
      paper.title,
      paper.abstract,
      ...(paper.insight?.matchedSubject || []),
      ...(paper.insight?.matchedVariable || []),
      paper.insight?.whyIncluded,
    ]
      .filter(Boolean)
      .join(" ")
  )

  return dedupeStrings(
    [
      ...(paper.insight?.matchedVariable || []),
      ...(paper.insight?.matchedSubject || []),
      ...extractThemeCandidatesFromText(paper.title, 2),
      ...researchMap.likelySubtopics.filter((candidate) =>
        paperText.includes(normalizeText(candidate))
      ),
      ...researchMap.keyThemes.filter((candidate) =>
        paperText.includes(normalizeText(candidate))
      ),
    ],
    6
  )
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

function clampNumber(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function roundToWholeNumber(value: number) {
  return Math.round(value)
}

function sanitizeWritingMode(value: unknown): Chapter2WritingMode {
  return typeof value === "string" && CHAPTER2_WRITING_MODES.includes(value as Chapter2WritingMode)
    ? (value as Chapter2WritingMode)
    : "thematic"
}

function sanitizeEffectDirection(value: unknown): EffectDirection | null {
  return typeof value === "string" &&
    ["positive", "negative", "mixed", "insignificant", "unclear"].includes(value)
    ? (value as EffectDirection)
    : null
}

function sanitizeFindingConfidence(value: unknown): FindingConfidence | null {
  return typeof value === "string" && FINDING_CONFIDENCE_LEVELS.includes(value as FindingConfidence)
    ? (value as FindingConfidence)
    : null
}

function sanitizeEvidenceSource(value: unknown): EvidenceSource | null {
  return typeof value === "string" && EVIDENCE_SOURCE_LEVELS.includes(value as EvidenceSource)
    ? (value as EvidenceSource)
    : null
}

function sanitizeCausalLanguage(value: unknown): CausalLanguage | null {
  return typeof value === "string" && CAUSAL_LANGUAGE_LEVELS.includes(value as CausalLanguage)
    ? (value as CausalLanguage)
    : null
}

function sanitizeQualityCheckSeverity(value: unknown): QualityCheckSeverity | null {
  return typeof value === "string" && QUALITY_CHECK_SEVERITIES.includes(value as QualityCheckSeverity)
    ? (value as QualityCheckSeverity)
    : null
}

function sanitizeSynthesisConfidence(value: unknown, fallback: SynthesisConfidence): SynthesisConfidence {
  return typeof value === "string" && ["high", "moderate", "low"].includes(value)
    ? (value as SynthesisConfidence)
    : fallback
}

function sanitizeLocalCoverage(value: unknown): LocalCoverage | null {
  return typeof value === "string" && ["local", "foreign", "mixed", "unclear"].includes(value)
    ? (value as LocalCoverage)
    : null
}

function formatAuthorsAPA(authors: string[]): string {
  if (authors.length === 0) return "Unknown Author"
  if (authors.length === 1) return authors[0]
  if (authors.length === 2) return `${authors[0]} & ${authors[1]}`
  if (authors.length <= 20) {
    return authors.slice(0, -1).join(", ") + ", & " + authors[authors.length - 1]
  }
  return authors.slice(0, 19).join(", ") + ", ... & " + authors[authors.length - 1]
}

function formatInTextCitation(paper: Paper): string {
  const firstAuthor = paper.authors[0]?.split(" ").pop() || "Unknown"
  const etAl = paper.authors.length > 2 ? " et al." : ""
  const coauthor = paper.authors.length === 2 ? ` & ${paper.authors[1].split(" ").pop()}` : ""
  return `(${firstAuthor}${coauthor}${etAl}, ${paper.year || "n.d."})`
}

function formatAPAReference(paper: Paper): string {
  const authors = formatAuthorsAPA(paper.authors)
  const year = paper.year ? `(${paper.year})` : "(n.d.)"
  const title = paper.title
  const journal = paper.journal ? `. *${paper.journal}*` : ""
  const doi = paper.doi ? `. https://doi.org/${paper.doi}` : paper.url ? `. ${paper.url}` : ""
  return `${authors} ${year}. ${title}${journal}${doi}`
}

function dedupeStrings(values: string[], limit = values.length) {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter(Boolean)
    )
  ).slice(0, limit)
}

function sanitizeStringArray(value: unknown, limit = 5) {
  return Array.isArray(value)
    ? dedupeStrings(
        value.filter((item): item is string => typeof item === "string"),
        limit
      )
    : []
}

function sanitizeQualityChecks(value: unknown, limit = 4) {
  if (!Array.isArray(value)) {
    return [] as QualityCheckNote[]
  }

  return value
    .map((entry) => {
      if (!entry || typeof entry !== "object") {
        return null
      }

      const note = entry as Partial<QualityCheckNote>
      const issue = isNonEmptyString(note.issue) ? note.issue : ""
      const recommendation = isNonEmptyString(note.recommendation) ? note.recommendation : ""

      if (!issue || !recommendation) {
        return null
      }

      return {
        issue,
        severity: sanitizeQualityCheckSeverity(note.severity) || "low",
        recommendation,
      } satisfies QualityCheckNote
    })
    .filter((note): note is QualityCheckNote => Boolean(note))
    .slice(0, limit)
}

function parseJsonObject(text: string) {
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    const match = text.match(/\{[\s\S]*\}/)

    if (!match) {
      throw new Error("No JSON object found in AI response.")
    }

    return JSON.parse(match[0]) as Record<string, unknown>
  }
}

function sanitizeWrittenChapter2(text: string, fallback: string) {
  const cleaned = text
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/```/g, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()

  if (!cleaned || cleaned.length < 280) {
    return fallback
  }

  return cleaned
}

function fallbackThemes(topic: string, papers: Paper[]) {
  const relationshipVariables = extractRelationshipVariables(topic)
  const evidenceDrivenThemes = dedupeStrings(
    [
      relationshipVariables.independentVariable,
      relationshipVariables.dependentVariable,
      ...papers.flatMap((paper) => paper.insight?.matchedVariable || []),
      ...papers.flatMap((paper) => paper.insight?.matchedSubject || []),
      ...extractThemeCandidatesFromText(topic, 2),
      ...papers.flatMap((paper) => extractThemeCandidatesFromText(paper.title, 1)),
    ],
    4
  )

  if (evidenceDrivenThemes.length > 0) {
    return evidenceDrivenThemes
  }

  return extractThemeCandidatesFromText(topic, 3)
}

function extractRelationshipVariables(topic: string, researchState?: ResearchState | null): RelationshipVariables {
  const variables = Array.isArray(researchState?.variables)
    ? researchState.variables.filter((value) => value.trim().length > 0)
    : []

  let independentVariable = variables[0] || researchState?.topic || ""
  let dependentVariable = researchState?.chosenVariable || variables[1] || ""

  const normalizedTopic = topic.trim().replace(/^["']|["']$/g, "")
  const relationshipPatterns = [
    /(?:effects?|impact|influence|role)\s+of\s+(.+?)\s+(?:on|toward|towards)\s+(.+)/i,
    /(?:relationship|association)\s+between\s+(.+?)\s+and\s+(.+)/i,
    /how\s+(.+?)\s+affects?\s+(.+)/i,
  ]

  for (const pattern of relationshipPatterns) {
    const match = normalizedTopic.match(pattern)

    if (match) {
      independentVariable = independentVariable || cleanupRelationshipVariable(match[1].trim())
      dependentVariable = dependentVariable || cleanupRelationshipVariable(match[2].trim())
      break
    }
  }

  const fallbackPopulation =
    researchState?.population || researchState?.context || "the target population or context described in the topic"

  return {
    independentVariable: independentVariable || "the main independent variable",
    dependentVariable: dependentVariable || "the main dependent variable",
    population: fallbackPopulation,
  }
}

function extractSnippet(text: string | null | undefined, fallback: string, maxLength = 220) {
  if (!text) {
    return fallback
  }

  const normalized = text.replace(/\s+/g, " ").trim()

  if (!normalized) {
    return fallback
  }

  const clipped = normalized.slice(0, maxLength).trim()
  return clipped.endsWith(".") ? clipped : `${clipped}.`
}

function splitIntoSentences(text: string | null | undefined) {
  if (!text) {
    return [] as string[]
  }

  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

function scoreFindingSentence(sentence: string) {
  const normalized = normalizeText(sentence)
  let score = 0

  const resultSignals = [
    "increase",
    "increased",
    "decrease",
    "decreased",
    "reduction",
    "reduced",
    "higher",
    "lower",
    "risk",
    "associated",
    "association",
    "linked",
    "improved",
    "worsened",
    "harm",
    "injury",
    "inflammation",
    "decline",
    "significant",
    "significantly",
    "observed",
    "found",
    "reported",
    "evidence",
    "effect",
    "outcome",
    "function",
    "disease",
    "symptom",
    "odds",
    "rate",
    "fev",
    "fvc",
  ]

  const backgroundSignals = [
    "background",
    "introduction",
    "objective",
    "aim",
    "methods",
    "we conducted",
    "we reviewed",
    "this study aimed",
    "participants were",
  ]

  for (const signal of resultSignals) {
    if (normalized.includes(signal)) {
      score += 2
    }
  }

  for (const signal of backgroundSignals) {
    if (normalized.includes(signal)) {
      score -= 2
    }
  }

  if (/\d/.test(sentence)) {
    score += 2
  }

  if (sentence.length > 240) {
    score -= 1
  }

  return score
}

function extractFindingSentenceFromAbstract(
  abstract: string | null | undefined,
  fallback = "",
  maxLength = 220
) {
  const sentences = splitIntoSentences(abstract)

  if (sentences.length === 0) {
    return fallback
  }

  const bestSentence =
    sentences
      .map((sentence) => ({ sentence, score: scoreFindingSentence(sentence) }))
      .sort((left, right) => right.score - left.score)[0]?.sentence || ""

  if (!bestSentence) {
    return fallback
  }

  return extractSnippet(bestSentence, fallback, maxLength)
}

function extractLocationTokens(value: string | null | undefined) {
  if (!value) {
    return []
  }

  const matches = Array.from(
    value.matchAll(/\b(?:in|from|within|across|at|of)\s+(?:the\s+|a\s+|an\s+)?([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,3})/g)
  )
    .flatMap((match) => (match[1] || "").split(/\s+/))
    .map((token) => token.replace(/[^A-Za-z]/g, "").trim().toLowerCase())
    .filter((token) => token.length > 2 && !LOCATION_STOPWORDS.has(token))

  return dedupeStrings(matches, 10)
}

function detectLocalContext(paper: Paper, topic: string, researchState?: ResearchState | null) {
  const localSignals = dedupeStrings(
    [
      ...extractLocationTokens(topic),
      ...extractLocationTokens(researchState?.context || ""),
      ...extractLocationTokens(researchState?.population || ""),
    ],
    10
  )

  if (localSignals.length === 0) {
    return null
  }

  const paperSignals = new Set(
    extractLocationTokens(`${paper.title || ""} ${paper.abstract || ""} ${paper.journal || ""}`)
  )

  if (paperSignals.size === 0) {
    return null
  }

  return localSignals.some((signal) => paperSignals.has(signal))
}

function mapEffectConfidenceToFindingConfidence(value: unknown): FindingConfidence | null {
  return value === "high" ? "high" : value === "moderate" ? "moderate" : value === "low" ? "low" : null
}

function getSearchInsightDirection(paper: Paper) {
  const direction = sanitizeEffectDirection(paper.insight?.effectSignal?.direction)
  const confidence = paper.insight?.effectSignal?.confidence

  if (!direction || direction === "unclear") {
    return null
  }

  if (confidence === "high" || confidence === "moderate") {
    return direction
  }

  return null
}

function detectEffectDirectionHeuristically(paper: Paper): EffectDirection {
  const text = normalizeText(`${paper.title} ${paper.abstract || ""}`)

  if (
    text.includes("no significant") ||
    text.includes("not significant") ||
    text.includes("insignificant") ||
    text.includes("no clear relationship") ||
    text.includes("little effect")
  ) {
    return "insignificant"
  }

  if (
    text.includes("mixed findings") ||
    text.includes("varied effects") ||
    text.includes("both positive and negative") ||
    text.includes("inconsistent results")
  ) {
    return "mixed"
  }

  if (
    text.includes("negative relationship") ||
    text.includes("reduced") ||
    text.includes("lower") ||
    text.includes("decrease") ||
    text.includes("adverse") ||
    text.includes("detrimental") ||
    text.includes("sleep deprivation") ||
    text.includes("academic disengagement")
  ) {
    return "negative"
  }

  if (
    text.includes("positive relationship") ||
    text.includes("improved") ||
    text.includes("enhanced") ||
    text.includes("higher") ||
    text.includes("better performance") ||
    text.includes("boost")
  ) {
    return "positive"
  }

  return "unclear"
}

function inferCausalLanguageFromPaper(paper: Paper): CausalLanguage {
  const text = normalizeText(`${paper.title} ${paper.abstract || ""}`)

  if (
    text.includes("association") ||
    text.includes("associated with") ||
    text.includes("correlation") ||
    text.includes("relationship between") ||
    text.includes("linked to")
  ) {
    return "correlational"
  }

  if (
    text.includes("effect of") ||
    text.includes("impact of") ||
    text.includes("influence of") ||
    text.includes("causes") ||
    text.includes("causal")
  ) {
    return "causal"
  }

  return "unclear"
}

function buildSearchInsightReason(paper: Paper, fallbackReason?: string) {
  const validation = paper.insight?.validation
  const strengths: string[] = []
  const cautions: string[] = []

  if (paper.insight?.matchType === "direct") {
    strengths.push("it directly matches the core topic")
  } else if (paper.insight?.matchType === "supporting") {
    strengths.push("it contributes close supporting evidence")
  }

  if (validation?.relationshipStrength === "direct") {
    strengths.push("the relationship is stated directly in the available metadata")
  } else if (validation?.relationshipStrength === "indirect") {
    strengths.push("the relationship is present, though somewhat indirect")
  }

  if (validation?.evidenceDepth === "title-abstract") {
    strengths.push("the abstract provides usable evidence")
  }

  if (validation?.populationFit === "broader") {
    cautions.push("the population is related but not an exact match to the requested group")
  } else if (validation?.populationFit === "mismatch") {
    cautions.push("the population does not clearly match the requested group")
  } else if (validation?.populationFit === "unclear") {
    cautions.push("the available metadata does not clearly identify the population")
  }

  if (validation?.outcomeFit === "partial") {
    cautions.push("the measured outcome is only a partial match to the topic")
  } else if (validation?.outcomeFit === "unclear") {
    cautions.push("the exact outcome is not fully specified in the available metadata")
  }

  if (strengths.length > 0) {
    const strengthText = strengths.slice(0, 2).join(" and ")
    const cautionText = cautions[0] ? `, but ${cautions[0]}` : ""
    return `This study matters because ${strengthText}${cautionText}.`
  }

  if (paper.insight?.whyRanked) {
    return paper.insight.whyRanked
  }

  if (paper.insight?.whyIncluded) {
    return paper.insight.whyIncluded
  }

  if (paper.insight?.effectSignal?.rationale) {
    return `The available evidence suggests ${paper.insight.effectSignal.rationale}`
  }

  if (validation?.validationSummary) {
    const leadingCaution = validation.cautionNotes[0]
    return [validation.validationSummary, leadingCaution].filter(Boolean).join(" ")
  }

  if (fallbackReason) {
    return fallbackReason
  }

  return "This paper was selected because it overlaps with the study focus and contributes useful evidence for synthesis."
}

function buildHeuristicFindingSummary(paper: Paper, fallbackSummary?: string) {
  if (fallbackSummary) {
    return fallbackSummary
  }

  return extractFindingSentenceFromAbstract(
    paper.abstract,
    `${paper.title} contributes broader evidence related to the study topic.`,
    180
  )
}

function buildSearchInsightSummary(paper: Paper, fallbackSummary?: string) {
  const validation = paper.insight?.validation
  const effectSignal = paper.insight?.effectSignal
  const abstractFinding = extractFindingSentenceFromAbstract(paper.abstract, "", 220)

  if (abstractFinding) {
    return abstractFinding
  }

  if (effectSignal?.rationale) {
    const lead =
      effectSignal.direction === "negative"
        ? "The available evidence points to harmful or adverse effects."
        : effectSignal.direction === "positive"
          ? "The available evidence points to beneficial or improved outcomes."
          : effectSignal.direction === "mixed"
            ? "The available evidence suggests mixed or conditional effects."
            : "The available evidence suggests limited or non-significant effects."

    return `${lead} ${effectSignal.rationale}`.replace(/\s+/g, " ").trim()
  }

  if (validation?.validationSummary) {
    return validation.validationSummary
  }

  return buildHeuristicFindingSummary(paper, fallbackSummary)
}

function dedupeCleanStrings(values: Array<string | null | undefined>, limit = 5) {
  return Array.from(new Set(values.map((value) => (value || "").trim()).filter(Boolean))).slice(0, limit)
}

function resolveCanonicalFindingEvidence(
  paper: Paper,
  overrides?: CanonicalFindingInput
): CanonicalFindingEvidence {
  const searchInsightDirection = getSearchInsightDirection(paper)
  const heuristicDirection = detectEffectDirectionHeuristically(paper)
  const interpretedSource = sanitizeEvidenceSource(overrides?.evidenceSource)
  const hasInterpretedSignal = Boolean(
    overrides &&
      (
        overrides.effectDirection ||
        overrides.summary ||
        overrides.reason ||
        overrides.reasoningConfidence ||
        overrides.causalLanguage ||
        (Array.isArray(overrides.moderators) && overrides.moderators.length > 0) ||
        (Array.isArray(overrides.limitations) && overrides.limitations.length > 0)
      )
  )
  const evidenceSource: EvidenceSource = hasInterpretedSignal
    ? interpretedSource || "abstract"
    : searchInsightDirection || paper.insight?.validation || paper.insight?.effectSignal
      ? "search-insight"
      : "heuristic"

  const effectDirection =
    (hasInterpretedSignal ? sanitizeEffectDirection(overrides?.effectDirection) : null) ||
    searchInsightDirection ||
    heuristicDirection
  const reasoningConfidence =
    (hasInterpretedSignal ? sanitizeFindingConfidence(overrides?.reasoningConfidence) : null) ||
    mapEffectConfidenceToFindingConfidence(paper.insight?.effectSignal?.confidence) ||
    (evidenceSource === "full-text"
      ? "high"
      : evidenceSource === "abstract"
        ? "moderate"
        : "low")
  const summary =
    (hasInterpretedSignal && isNonEmptyString(overrides?.summary) ? overrides.summary : "") ||
    (evidenceSource === "search-insight" ? buildSearchInsightSummary(paper) : "") ||
    buildSearchInsightSummary(paper)
  const reason =
    (hasInterpretedSignal && isNonEmptyString(overrides?.reason) ? overrides.reason : "") ||
    (evidenceSource === "search-insight" ? buildSearchInsightReason(paper) : "") ||
    buildSearchInsightReason(paper)
  const causalLanguage =
    (hasInterpretedSignal ? sanitizeCausalLanguage(overrides?.causalLanguage) : null) ||
    inferCausalLanguageFromPaper(paper)
  const moderators = dedupeCleanStrings(
    [
      ...(Array.isArray(overrides?.moderators) ? overrides.moderators : []),
      ...(paper.insight?.effectSignal?.moderators || []),
    ],
    4
  )
  const limitations = dedupeCleanStrings(
    [
      ...(Array.isArray(overrides?.limitations) ? overrides.limitations : []),
      ...(paper.insight?.validation?.cautionNotes || []),
      evidenceSource === "abstract" && (!Array.isArray(overrides?.limitations) || overrides.limitations.length === 0)
        ? "This interpretation relies mainly on title and abstract evidence."
        : "",
    ],
    5
  )

  return {
    effectDirection,
    summary,
    reason,
    reasoningConfidence,
    evidenceSource,
    causalLanguage,
    moderators,
    limitations,
  }
}

function detectEffectDirection(paper: Paper, overrides?: CanonicalFindingInput): EffectDirection {
  return resolveCanonicalFindingEvidence(paper, overrides).effectDirection
}

function buildFindingReason(paper: Paper, fallbackReason?: string, overrides?: CanonicalFindingInput) {
  if (fallbackReason && (!overrides || !isNonEmptyString(overrides.reason))) {
    return fallbackReason
  }

  return resolveCanonicalFindingEvidence(paper, {
    ...overrides,
    reason: overrides?.reason || fallbackReason,
  }).reason
}

function computeEvidencePenalty(paper: Paper, canonical: CanonicalFindingEvidence) {
  let penalty = 0
  const penaltyReasons: string[] = []
  const validation = paper.insight?.validation

  if (canonical.evidenceSource === "search-insight") {
    penalty += 2
    penaltyReasons.push("it still relies on search-stage interpretation")
  } else if (canonical.evidenceSource === "heuristic") {
    penalty += 6
    penaltyReasons.push("it falls back to heuristic interpretation")
  }

  if (canonical.reasoningConfidence === "low") {
    penalty += 5
    penaltyReasons.push("the reasoning confidence is low")
  } else if (canonical.reasoningConfidence === "moderate") {
    penalty += 2
  }

  if (canonical.causalLanguage === "unclear") {
    penalty += 2
    penaltyReasons.push("the study design or language does not clearly support causal claims")
  } else if (canonical.causalLanguage === "correlational") {
    penalty += 1
  }

  if (validation?.populationFit === "mismatch") {
    penalty += 10
    penaltyReasons.push("the population does not fully match the requested group")
  }

  if (validation?.outcomeFit === "partial") {
    penalty += 2
    penaltyReasons.push("the measured outcome is only a partial match")
  }

  if (validation?.evidenceDepth === "metadata-only") {
    penalty += 10
    penaltyReasons.push("only metadata-level evidence is available")
  } else if (validation?.evidenceDepth === "title-only") {
    penalty += 6
    penaltyReasons.push("the paper lacks abstract-level evidence")
  }

  if (canonical.limitations.length >= 3) {
    penalty += 3
  }

  return {
    penalty: clampNumber(penalty, 0, 26),
    penaltyReasons: penaltyReasons.slice(0, 3),
  }
}

function computeEvidenceWeight(paper: Paper, overrides?: CanonicalFindingInput) {
  const currentYear = new Date().getFullYear()
  const matchType = paper.insight?.matchType || "supporting"
  const aiScore = typeof paper.insight?.aiScore === "number" ? paper.insight.aiScore : null
  const validation = paper.insight?.validation
  const canonical = resolveCanonicalFindingEvidence(paper, overrides)
  const matchPoints = matchType === "direct" ? 34 : matchType === "supporting" ? 24 : 14
  const aiPoints = aiScore !== null ? roundToWholeNumber(aiScore * 0.22) : 0
  const citationPoints =
    typeof paper.citationCount === "number" && paper.citationCount > 0
      ? Math.min(16, roundToWholeNumber(Math.log10(paper.citationCount + 1) * 8))
      : 0
  const recencyPoints =
    typeof paper.year === "number"
      ? Math.max(0, 12 - clampNumber(currentYear - paper.year, 0, 12))
      : 4
  const abstractPoints = paper.abstract ? 8 : 2
  const openAccessPoints = paper.openAccess ? 4 : 0
  const relationshipPoints =
    validation?.relationshipStrength === "direct"
      ? 10
      : validation?.relationshipStrength === "indirect"
        ? 4
        : -2
  const populationPoints =
    validation?.populationFit === "matched"
      ? 4
      : validation?.populationFit === "broader"
        ? -2
        : validation?.populationFit === "mismatch"
          ? -18
          : -1
  const outcomePoints =
    validation?.outcomeFit === "matched"
      ? 6
      : validation?.outcomeFit === "partial"
        ? -2
        : 0
  const evidenceDepthPoints =
    validation?.evidenceDepth === "title-abstract"
      ? 6
      : validation?.evidenceDepth === "title-only"
        ? -4
        : validation?.evidenceDepth === "metadata-only"
          ? -10
          : 0
  const effectConfidencePoints =
    canonical.reasoningConfidence === "high" ? 6 : canonical.reasoningConfidence === "moderate" ? 3 : 0
  const evidenceSourcePoints =
    canonical.evidenceSource === "full-text"
      ? 8
      : canonical.evidenceSource === "abstract"
        ? 3
        : canonical.evidenceSource === "search-insight"
          ? 0
          : -8
  const { penalty, penaltyReasons } = computeEvidencePenalty(paper, canonical)
  const weight = clampNumber(
    matchPoints +
      aiPoints +
      citationPoints +
      recencyPoints +
      abstractPoints +
      openAccessPoints +
      relationshipPoints +
      populationPoints +
      outcomePoints +
      evidenceDepthPoints +
      effectConfidencePoints +
      evidenceSourcePoints -
      penalty,
    0,
    100
  )

  const reasons = [
    matchType === "direct"
      ? "it is a direct match to the core relationship"
      : matchType === "supporting"
        ? "it is a close supporting match"
        : "it adds broader contextual evidence",
  ]

  if (aiScore !== null && aiScore >= 70) {
    reasons.push(`AI reranking scored it ${aiScore}/100`)
  }

  if (typeof paper.citationCount === "number" && paper.citationCount > 0) {
    reasons.push(`it has ${paper.citationCount} recorded citations`)
  }

  if (typeof paper.year === "number") {
    reasons.push(`it is relatively ${currentYear - paper.year <= 5 ? "recent" : "established"} evidence`)
  }

  if (validation?.populationFit === "broader") {
    reasons.push("its population is related but not an exact match to the requested group")
  } else if (validation?.populationFit === "matched") {
    reasons.push("its population matches the requested group")
  }

  if (validation?.outcomeFit === "matched") {
    reasons.push("it measures the target outcome directly")
  }

  if (canonical.evidenceSource === "full-text") {
    reasons.push("the interpretation is anchored to readable full-text evidence")
  } else if (canonical.evidenceSource === "abstract") {
    reasons.push("the interpretation is based on abstract-level evidence")
  }

  if (penaltyReasons.length > 0) {
    reasons.push(`it was down-weighted because ${penaltyReasons.join(", ")}`)
  }

  return {
    weight,
    reason: `Weighted higher because ${reasons.slice(0, 3).join(", ")}.`,
  }
}

function buildFindingSummary(paper: Paper, fallbackSummary?: string, overrides?: CanonicalFindingInput) {
  if (fallbackSummary && (!overrides || !isNonEmptyString(overrides.summary))) {
    return fallbackSummary
  }

  return resolveCanonicalFindingEvidence(paper, {
    ...overrides,
    summary: overrides?.summary || fallbackSummary,
  }).summary
}

function buildPaperFinding(
  paper: Paper,
  topic: string,
  researchState?: ResearchState | null,
  overrides?: Partial<
    Pick<
      PaperFinding,
      "effectDirection" | "summary" | "reason" | "reasoningConfidence" | "evidenceSource" | "causalLanguage" | "moderators" | "limitations"
    >
  >
): PaperFinding {
  const canonical = resolveCanonicalFindingEvidence(paper, overrides)
  const computedWeight = computeEvidenceWeight(paper, canonical)

  return {
    paperId: paper.id,
    title: paper.title,
    effectDirection: canonical.effectDirection,
    summary: canonical.summary,
    reason: canonical.reason,
    evidenceWeight: computedWeight.weight,
    weightReason: computedWeight.reason,
    isLocalContext: detectLocalContext(paper, topic, researchState),
    reasoningConfidence: canonical.reasoningConfidence,
    evidenceSource: canonical.evidenceSource,
    causalLanguage: canonical.causalLanguage,
    moderators: canonical.moderators,
    limitations: canonical.limitations,
  }
}

function buildFallbackPaperFindings(papers: Paper[], topic: string, researchState?: ResearchState | null) {
  return papers.slice(0, 8).map((paper) => buildPaperFinding(paper, topic, researchState))
}

function buildCanonicalPaperFindings(
  papers: Paper[],
  topic: string,
  researchState: ResearchState | null | undefined,
  interpretedFindings: InterpretedPaperFinding[]
) {
  return interpretedFindings.length > 0
    ? applyInterpretedFindings(papers, topic, researchState, interpretedFindings)
    : buildFallbackPaperFindings(papers, topic, researchState)
}

function applyInterpretedFindings(
  papers: Paper[],
  topic: string,
  researchState: ResearchState | null | undefined,
  interpretedFindings: InterpretedPaperFinding[]
) {
  const interpretedById = new Map(interpretedFindings.map((finding) => [finding.paperId, finding]))

  return papers.slice(0, 8).map((paper) => {
    const interpretation = interpretedById.get(paper.id)

    if (!interpretation) {
      return buildPaperFinding(paper, topic, researchState)
    }

    return buildPaperFinding(paper, topic, researchState, {
      effectDirection: interpretation.effectDirection,
      summary: interpretation.summary,
      reason: interpretation.reason,
      reasoningConfidence: interpretation.reasoningConfidence,
      evidenceSource: interpretation.evidenceSource,
      causalLanguage: interpretation.causalLanguage,
      moderators: interpretation.moderators,
      limitations: interpretation.limitations,
    })
  })
}

async function interpretPapersWithAI(
  papers: Paper[],
  topic: string,
  researchState?: ResearchState | null
): Promise<PaperInterpretationResponse> {
  const candidatePapers = papers.slice(0, 8)

  if (candidatePapers.length === 0) {
    return {
      findings: [],
      synthesisNotes: [],
    }
  }

  const fullTextEvidence = await fetchFullTextEvidenceForPapers(candidatePapers)

  const payload = candidatePapers.map((paper) => {
    const evidence = fullTextEvidence.get(paper.id)

    return {
      paperId: paper.id,
      title: paper.title,
      year: paper.year,
      journal: paper.journal,
      abstract: extractSnippet(paper.abstract, "No abstract available.", 700),
      matchType: paper.insight?.matchType || "supporting",
      matchedSubject: paper.insight?.matchedSubject || [],
      matchedOutcome: paper.insight?.matchedVariable || [],
      matchedPopulation: paper.insight?.matchedPopulation || [],
      validation: paper.insight?.validation || null,
      existingEffectSignal: paper.insight?.effectSignal || null,
      fullTextEvidence: evidence
        ? {
            availability: evidence.availability,
            extractionConfidence: evidence.extractionConfidence,
            sectionSignals: evidence.sectionSignals,
            note: evidence.note,
            snippet: evidence.snippet,
          }
        : null,
    }
  })

  const content = await createTextCompletion({
    temperature: 0.2,
    maxTokens: 2200,
    requireJson: true,
    messages: [
      {
        role: "system",
        content: `You are an academic research reasoning engine.

Return valid JSON only in this shape:
{
  "findings": [
    {
      "paperId": "string",
      "title": "string",
      "effectDirection": "positive | negative | mixed | insignificant | unclear",
      "reasoningConfidence": "high | moderate | low",
      "causalLanguage": "causal | correlational | unclear",
      "summary": "one concise evidence sentence",
      "reason": "one concise sentence explaining why this paper should be trusted or treated cautiously",
      "moderators": ["string"],
      "limitations": ["string"]
    }
  ],
  "synthesisNotes": ["short cross-paper pattern note"]
}

Rules:
- Use only the provided title, abstract, and validation metadata.
- If a full-text snippet is available, use it as stronger evidence than the abstract alone.
- Prioritize the study's substantive finding, measured outcome, or reported pattern before mentioning metadata cautions.
- Distinguish the main study outcome from related but indirect outcomes.
- If the population is broader, mismatched, or unclear, say so in limitations or reason.
- If the abstract is correlational, mark causalLanguage as "correlational", not "causal".
- Do not infer a beneficial or harmful effect from generic phrases like "positive association" unless the actual outcome or finding is clearly stated.
- If the paper supports the topic only indirectly, effectDirection may be "unclear", but do not call it unclear when the abstract states a concrete outcome or result.
- Use moderators when the effect appears conditional on population, setting, exposure level, intervention type, duration, device, material, behavior, or context.
- Mention when the judgment depends only on title/abstract because no readable full text was extracted.
- Keep summaries factual and conservative.
- Avoid parroting validation labels such as "outcome unclear" or "population unclear" inside the summary unless that uncertainty truly dominates the paper.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          topic,
          userScope: {
            summary: researchState?.cleanSummary || topic,
            population: researchState?.population || researchState?.context || "",
            chosenVariable: researchState?.chosenVariable || researchState?.chosenScope || "",
          },
          papers: payload,
        }),
      },
    ],
  })

  const parsed = parseJsonObject(content)
  const findings = Array.isArray(parsed.findings)
    ? parsed.findings
        .map((entry) => {
          if (!entry || typeof entry !== "object") {
            return null
          }

          const finding = entry as Partial<InterpretedPaperFinding>
          const paperId = isNonEmptyString(finding.paperId) ? finding.paperId : ""
          const matchedPaper = candidatePapers.find((paper) => paper.id === paperId)

          if (!matchedPaper) {
            return null
          }

          const extractedEvidence = fullTextEvidence.get(paperId)
          const evidenceSource: EvidenceSource =
            extractedEvidence?.availability === "fulltext" ? "full-text" : "abstract"

          return {
            paperId,
            title: isNonEmptyString(finding.title) ? finding.title : matchedPaper.title,
            effectDirection:
              sanitizeEffectDirection(finding.effectDirection) ||
              detectEffectDirection(matchedPaper, {
                evidenceSource,
              }),
            reasoningConfidence: sanitizeFindingConfidence(finding.reasoningConfidence) || "low",
            evidenceSource,
            causalLanguage: sanitizeCausalLanguage(finding.causalLanguage) || "unclear",
            summary:
              isNonEmptyString(finding.summary)
                ? finding.summary
                : buildFindingSummary(matchedPaper, undefined, { evidenceSource }),
            reason:
              isNonEmptyString(finding.reason)
                ? finding.reason
                : buildFindingReason(matchedPaper, undefined, { evidenceSource }),
            moderators: sanitizeStringArray(finding.moderators, 4),
            limitations: sanitizeStringArray(finding.limitations, 4),
          } satisfies InterpretedPaperFinding
        })
        .filter((finding): finding is InterpretedPaperFinding => Boolean(finding))
    : []

  return {
    findings,
    synthesisNotes: sanitizeStringArray(parsed.synthesisNotes, 5),
  }
}

async function synthesizeFindingsWithAI(
  papers: Paper[],
  paperFindings: PaperFinding[],
  topic: string,
  writingMode: Chapter2WritingMode,
  researchState?: ResearchState | null
): Promise<EvidenceSynthesisStage> {
  if (paperFindings.length < 2) {
    return {
      assistantSummary: "",
      suggestedThemes: [],
      researchGaps: [],
      conflictingFindings: [],
      synthesisConfidence: "low",
      synthesisClusters: [],
    }
  }

  const findingsById = new Map(paperFindings.map((finding) => [finding.paperId, finding]))
  const papersById = new Map(papers.map((paper) => [paper.id, paper]))
  const payload = paperFindings.map((finding) => {
    const paper = papersById.get(finding.paperId)

    return {
      paperId: finding.paperId,
      title: finding.title,
      effectDirection: finding.effectDirection,
      reasoningConfidence: finding.reasoningConfidence || "low",
      evidenceSource: finding.evidenceSource || "heuristic",
      causalLanguage: finding.causalLanguage || "unclear",
      summary: finding.summary,
      moderators: finding.moderators || [],
      limitations: finding.limitations || [],
      evidenceWeight: finding.evidenceWeight,
      isLocalContext: finding.isLocalContext,
      matchType: paper?.insight?.matchType || "supporting",
      validation: paper?.insight?.validation || null,
    }
  })

  const content = await createTextCompletion({
    temperature: 0.25,
    maxTokens: 1800,
    requireJson: true,
    messages: [
      {
        role: "system",
        content: `You are an academic synthesis engine that compares studies across papers.

Return valid JSON only in this shape:
{
  "assistantSummary": "short cross-paper synthesis summary",
  "suggestedThemes": ["theme 1", "theme 2", "theme 3"],
  "researchGaps": ["gap 1", "gap 2"],
  "conflictingFindings": ["conflict 1"],
  "synthesisConfidence": "high | moderate | low",
  "synthesisClusters": [
    {
      "theme": "cluster theme",
      "paperIds": ["paper-id-1", "paper-id-2"],
      "consensus": "positive | negative | mixed | insignificant | unclear",
      "explanation": "compare the papers and explain the pattern or condition"
    }
  ]
}

Rules:
- Synthesize across papers instead of restating single-paper summaries.
- Prioritize actual findings, measured outcomes, and reported patterns over metadata warnings.
- Highlight conditional patterns when findings differ by population, context, exposure level, intervention type, duration, device, material, behavior, or other moderators present in the evidence.
- If findings differ, explain why they might differ and name the moderator, evidence-depth gap, or population difference causing the split.
- Do not claim causality when the evidence is correlational.
- Treat broader, unclear, or mismatched populations as weaker evidence for the requested population.
- Keep clusters pattern-based, not journal-based or paper-by-paper.
- Each cluster explanation should read like a research insight, not a label. Explain when the pattern appears, what weakens it, and how strong the evidence is.
- Avoid repetitive claims that "everything is unclear" when several papers report concrete harms, benefits, measurements, or mechanisms. Keep uncertainty proportional to the actual evidence.
- Prefer 2 to 4 clusters when possible.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          topic,
          writingMode,
          userScope: {
            summary: researchState?.cleanSummary || topic,
            population: researchState?.population || researchState?.context || "",
            chosenVariable: researchState?.chosenVariable || researchState?.chosenScope || "",
          },
          findings: payload,
        }),
      },
    ],
  })

  const parsed = parseJsonObject(content)
  const synthesisClusters = Array.isArray(parsed.synthesisClusters)
    ? parsed.synthesisClusters
        .map((entry) => {
          if (!entry || typeof entry !== "object") {
            return null
          }

          const cluster = entry as Partial<SynthesisCluster>
          const paperIds = Array.isArray(cluster.paperIds)
            ? cluster.paperIds.filter((paperId): paperId is string => typeof paperId === "string" && findingsById.has(paperId))
            : []

          if (paperIds.length === 0) {
            return null
          }

          const clusterFindings = paperIds
            .map((paperId) => findingsById.get(paperId))
            .filter((finding): finding is PaperFinding => Boolean(finding))
          const localCoverage = deriveLocalCoverage(clusterFindings)

          return {
            theme: isNonEmptyString(cluster.theme) ? cluster.theme : "Cross-paper pattern",
            paperIds,
            paperTitles: paperIds
              .map((paperId) => papersById.get(paperId)?.title || findingsById.get(paperId)?.title || "")
              .filter(Boolean),
            consensus: sanitizeEffectDirection(cluster.consensus) || deriveConsensus(clusterFindings),
            explanation: isNonEmptyString(cluster.explanation)
              ? cluster.explanation
              : buildClusterExplanation(
                  isNonEmptyString(cluster.theme) ? cluster.theme : "Cross-paper pattern",
                  clusterFindings,
                  localCoverage
                ),
            averageWeight: roundToWholeNumber(
              clusterFindings.reduce((total, finding) => total + finding.evidenceWeight, 0) / clusterFindings.length
            ),
            localCoverage,
          } satisfies SynthesisCluster
        })
        .filter((cluster): cluster is SynthesisCluster => Boolean(cluster))
    : []

  return {
    assistantSummary:
      typeof parsed.assistantSummary === "string" ? parsed.assistantSummary.trim() : "",
    suggestedThemes: sanitizeStringArray(parsed.suggestedThemes, 4),
    researchGaps: sanitizeStringArray(parsed.researchGaps, 4),
    conflictingFindings: sanitizeStringArray(parsed.conflictingFindings, 3),
    synthesisConfidence: sanitizeSynthesisConfidence(parsed.synthesisConfidence, "low"),
    synthesisClusters,
  }
}

async function selfCheckSynthesisWithAI(input: {
  papers: Paper[]
  topic: string
  researchState?: ResearchState | null
  assistantSummary: string
  paperFindings: PaperFinding[]
  researchMap: ResearchMap
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
  rrl?: string
}) {
  const { papers, topic, researchState, assistantSummary, paperFindings, researchMap, synthesisClusters, synthesisConfidence, rrl } = input

  if (paperFindings.length === 0) {
    return {
      assistantSummary: "",
      revisedConfidence: synthesisConfidence,
      qualityChecks: [] as QualityCheckNote[],
      nextStep: "",
    } satisfies SelfCheckStage
  }

  const papersById = new Map(papers.map((paper) => [paper.id, paper]))
  const content = await createTextCompletion({
    temperature: 0.1,
    maxTokens: 1400,
    requireJson: true,
    messages: [
      {
        role: "system",
        content: `You are a cautious academic reviewer performing a final self-check on an AI-generated literature synthesis.

Return valid JSON only in this shape:
{
  "assistantSummary": "short corrected summary if needed",
  "revisedConfidence": "high | moderate | low",
  "qualityChecks": [
    {
      "issue": "brief issue",
      "severity": "high | medium | low",
      "recommendation": "brief fix or caution"
    }
  ],
  "nextStep": "one concise recommendation"
}

Rules:
- Focus on overclaims, causal overstatement, population mismatch, weak evidence depth, and unsupported certainty.
- Flag wording that treats individual papers as directly supporting or contradicting the user's study instead of synthesizing the literature first.
- Flag thesis wording that sounds too definitive for abstract-only, metadata-only, search-insight, or heuristic evidence.
- Treat verbs such as "proves", "confirms", "establishes", "demonstrates conclusively", or similar certainty language as a problem unless the evidence is clearly strong, direct, and full-text supported.
- Prefer recommendations that shift wording toward "suggests", "indicates", "appears", or "based on the available abstract/full-text evidence".
- Downgrade confidence if the synthesis overstates conclusions relative to the evidence.
- If the current summary is acceptable, you may return it with no or few quality checks.
- Keep quality checks specific and actionable.
- Do not invent missing studies or new evidence.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          topic,
          userScope: {
            summary: researchState?.cleanSummary || topic,
            population: researchState?.population || researchState?.context || "",
          },
          assistantSummary,
          researchMap,
          synthesisConfidence,
          synthesisClusters,
          paperFindings: paperFindings.map((finding) => ({
            ...finding,
            validation: papersById.get(finding.paperId)?.insight?.validation || null,
            matchType: papersById.get(finding.paperId)?.insight?.matchType || "supporting",
          })),
          rrlPreview: (rrl || "").slice(0, 1400),
        }),
      },
    ],
  })

  const parsed = parseJsonObject(content)

  return {
    assistantSummary: isNonEmptyString(parsed.assistantSummary) ? parsed.assistantSummary : "",
    revisedConfidence: sanitizeSynthesisConfidence(parsed.revisedConfidence, synthesisConfidence),
    qualityChecks: sanitizeQualityChecks(parsed.qualityChecks, 4),
    nextStep: isNonEmptyString(parsed.nextStep) ? parsed.nextStep : "",
  } satisfies SelfCheckStage
}

function deriveConsensus(findings: PaperFinding[]): EffectDirection {
  if (findings.length === 0) {
    return "unclear"
  }

  const totals = new Map<EffectDirection, number>([
    ["positive", 0],
    ["negative", 0],
    ["mixed", 0],
    ["insignificant", 0],
    ["unclear", 0],
  ])

  for (const finding of findings) {
    totals.set(finding.effectDirection, (totals.get(finding.effectDirection) || 0) + finding.evidenceWeight)
  }

  const positive = totals.get("positive") || 0
  const negative = totals.get("negative") || 0
  const mixed = totals.get("mixed") || 0
  const insignificant = totals.get("insignificant") || 0
  const maxEntry = Array.from(totals.entries()).sort((left, right) => right[1] - left[1])[0]

  if (
    (positive > 0 && negative > 0 && Math.min(positive, negative) >= Math.max(positive, negative) * 0.65) ||
    mixed >= maxEntry[1] * 0.8
  ) {
    return "mixed"
  }

  if (insignificant >= maxEntry[1] * 0.9 && insignificant > 0) {
    return "insignificant"
  }

  return maxEntry?.[0] || "unclear"
}

function computeQualityCheckPenalty(qualityChecks: QualityCheckNote[]) {
  return clampNumber(
    qualityChecks.reduce((total, note) => {
      if (note.severity === "high") return total + 12
      if (note.severity === "medium") return total + 7
      return total + 3
    }, 0),
    0,
    24
  )
}

function lowerSynthesisConfidence(
  confidence: SynthesisConfidence,
  qualityChecks: QualityCheckNote[]
): SynthesisConfidence {
  const penalty = computeQualityCheckPenalty(qualityChecks)

  if (penalty >= 14) {
    return "low"
  }

  if (penalty >= 6) {
    return confidence === "high" ? "moderate" : "low"
  }

  return confidence
}

function applyQualityFeedback(
  paperFindings: PaperFinding[],
  synthesisClusters: SynthesisCluster[],
  synthesisConfidence: SynthesisConfidence,
  qualityChecks: QualityCheckNote[]
) {
  if (qualityChecks.length === 0) {
    return {
      paperFindings,
      synthesisClusters,
      synthesisConfidence,
    }
  }

  const penalty = computeQualityCheckPenalty(qualityChecks)
  const strongestIssue = qualityChecks
    .slice()
    .sort((left, right) => {
      const severityRank = { high: 3, medium: 2, low: 1 }
      return severityRank[right.severity] - severityRank[left.severity]
    })[0]
  const note = strongestIssue ? `${strongestIssue.issue.toLowerCase()}` : "the final self-check found cautionary issues"
  const adjustedFindings = paperFindings.map((finding) => ({
    ...finding,
    evidenceWeight: clampNumber(finding.evidenceWeight - penalty, 0, 100),
    weightReason: `${finding.weightReason} Final self-check lowered the displayed weight because ${note}.`.replace(/\s+/g, " ").trim(),
  }))
  const adjustedFindingMap = new Map(adjustedFindings.map((finding) => [finding.paperId, finding]))
  const adjustedClusters = synthesisClusters.map((cluster) => {
    const clusterFindings = cluster.paperIds
      .map((paperId) => adjustedFindingMap.get(paperId))
      .filter((finding): finding is PaperFinding => Boolean(finding))

    return {
      ...cluster,
      averageWeight:
        clusterFindings.length > 0
          ? roundToWholeNumber(
              clusterFindings.reduce((total, finding) => total + finding.evidenceWeight, 0) / clusterFindings.length
            )
          : cluster.averageWeight,
      explanation: cluster.explanation,
    }
  })

  return {
    paperFindings: adjustedFindings,
    synthesisClusters: adjustedClusters,
    synthesisConfidence: lowerSynthesisConfidence(synthesisConfidence, qualityChecks),
  }
}

function deriveLocalCoverage(findings: PaperFinding[]): LocalCoverage {
  const localCount = findings.filter((finding) => finding.isLocalContext === true).length
  const foreignCount = findings.filter((finding) => finding.isLocalContext === false).length

  if (localCount > 0 && foreignCount > 0) {
    return "mixed"
  }

  if (localCount > 0) {
    return "local"
  }

  if (foreignCount > 0) {
    return "foreign"
  }

  return "unclear"
}

function describeContradictions(findings: PaperFinding[], synthesisClusters: SynthesisCluster[] = []) {
  const directions = new Set(findings.map((finding) => finding.effectDirection))
  const contradictionNotes: string[] = []

  if (directions.has("positive") && directions.has("negative")) {
    contradictionNotes.push(
      "The selected studies do not point in a single direction, so the review should compare positive and negative findings carefully."
    )
  } else if (directions.has("mixed") || directions.has("insignificant")) {
    contradictionNotes.push(
      "Several studies suggest that the relationship may depend on intensity, context, or other moderating factors rather than showing a uniform effect."
    )
  }

  if (synthesisClusters.some((cluster) => cluster.localCoverage === "mixed")) {
    contradictionNotes.push(
      "Local and foreign context coverage is mixed across the selected evidence, which may help explain why some findings differ."
    )
  }

  return dedupeStrings(contradictionNotes, 3)
}

function inferThemeForPaper(paper: Paper, researchMap: ResearchMap) {
  const text = normalizeText(
    [
      paper.title,
      paper.abstract,
      paper.insight?.matchedSubject?.join(" "),
      paper.insight?.matchedVariable?.join(" "),
      paper.insight?.whyIncluded,
    ]
      .filter(Boolean)
      .join(" ")
  )

  const evidenceDrivenCandidates = collectEvidenceDrivenThemeCandidates(paper, researchMap)

  if (evidenceDrivenCandidates.length > 0) {
    return evidenceDrivenCandidates[0]
  }

  let bestMatch: { theme: string; score: number } | null = null

  for (const definition of EMERGENCY_THEME_CATALOG) {
    const score = definition.keywords.reduce(
      (total, keyword) => total + (text.includes(keyword.toLowerCase()) ? 1 : 0),
      0
    )

    if (score > 0 && (!bestMatch || score > bestMatch.score)) {
      bestMatch = { theme: definition.theme, score }
    }
  }

  if (bestMatch) {
    return bestMatch.theme
  }

  return researchMap.keyThemes[0] || "Core relationship evidence"
}

function summarizeFrequentSignals(values: string[], limit = 3) {
  const counts = new Map<string, number>()

  for (const value of values.map((entry) => entry.trim()).filter(Boolean)) {
    counts.set(value, (counts.get(value) || 0) + 1)
  }

  return Array.from(counts.entries())
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([value]) => value)
}

function buildClusterExplanation(theme: string, findings: PaperFinding[], localCoverage: LocalCoverage) {
  const consensus = deriveConsensus(findings)
  const count = findings.length
  const directionPhrase =
    consensus === "positive"
      ? "leans toward a positive relationship"
      : consensus === "negative"
        ? "leans toward a negative relationship"
        : consensus === "mixed"
          ? "shows conditional or mixed findings across papers"
          : consensus === "insignificant"
            ? "suggests limited or insignificant effects"
            : "remains difficult to interpret clearly"
  const localPhrase =
    localCoverage === "local"
      ? "Most of this evidence comes from context-near studies."
      : localCoverage === "foreign"
        ? "Most of this evidence comes from broader or foreign contexts."
        : localCoverage === "mixed"
        ? "This cluster combines local and foreign context evidence."
        : "The context mix is not clearly identified in the selected studies."
  const commonModerators = summarizeFrequentSignals(findings.flatMap((finding) => finding.moderators || []), 3)
  const commonLimitations = summarizeFrequentSignals(findings.flatMap((finding) => finding.limitations || []), 2)
  const confidenceMix = summarizeFrequentSignals(findings.map((finding) => finding.reasoningConfidence || "low"), 2)
  const evidenceSources = summarizeFrequentSignals(findings.map((finding) => finding.evidenceSource || "heuristic"), 2)
  const moderatorPhrase =
    commonModerators.length > 0
      ? `Across these papers, the pattern is most often tied to ${commonModerators.join(", ")}.`
      : "The selected studies focus on the same theme, but they do not share one dominant moderator."
  const limitationPhrase =
    commonLimitations.length > 0
      ? `A recurring caution is that ${commonLimitations.join("; ")}.`
      : "The main cautions come from variation in design, population, and evidence depth."
  const confidencePhrase =
    evidenceSources.includes("full-text")
      ? `This cluster includes ${confidenceMix.join(" and ")}-confidence interpretations, with at least some findings grounded in full-text evidence.`
      : `This cluster is supported mainly by ${evidenceSources.join(" and ")} evidence, so the interpretation should stay cautious.`

  return `${count} selected ${count === 1 ? "paper" : "papers"} around ${theme}, and the weighted evidence ${directionPhrase}. ${moderatorPhrase} ${localPhrase} ${confidencePhrase} ${limitationPhrase}`.replace(/\s+/g, " ").trim()
}

function buildFallbackSynthesisClusters(
  papers: Paper[],
  paperFindings: PaperFinding[],
  researchMap: ResearchMap
) {
  const papersById = new Map(papers.map((paper) => [paper.id, paper]))
  const groups = new Map<string, PaperFinding[]>()

  for (const finding of paperFindings) {
    const paper = papersById.get(finding.paperId)

    if (!paper) {
      continue
    }

    const theme = inferThemeForPaper(paper, researchMap)
    const existing = groups.get(theme) || []
    existing.push(finding)
    groups.set(theme, existing)
  }

  return Array.from(groups.entries())
    .map(([theme, findings]) => {
      const clusterPapers = findings
        .map((finding) => papersById.get(finding.paperId))
        .filter((paper): paper is Paper => Boolean(paper))
      const localCoverage = deriveLocalCoverage(findings)

      return {
        theme,
        paperIds: findings.map((finding) => finding.paperId),
        paperTitles: clusterPapers.map((paper) => paper.title),
        consensus: deriveConsensus(findings),
        explanation: buildClusterExplanation(theme, findings, localCoverage),
        averageWeight: roundToWholeNumber(
          findings.reduce((total, finding) => total + finding.evidenceWeight, 0) / findings.length
        ),
        localCoverage,
      } satisfies SynthesisCluster
    })
    .sort((left, right) => {
      if (left.averageWeight !== right.averageWeight) {
        return right.averageWeight - left.averageWeight
      }

      return right.paperIds.length - left.paperIds.length
    })
    .slice(0, 4)
}

function buildSynthesisStagePromptSummary(stage: EvidenceSynthesisStage) {
  if (
    !stage.assistantSummary &&
    stage.suggestedThemes.length === 0 &&
    stage.synthesisClusters.length === 0 &&
    stage.researchGaps.length === 0 &&
    stage.conflictingFindings.length === 0
  ) {
    return "No synthesis-stage summary available."
  }

  const clusterLines =
    stage.synthesisClusters.length > 0
      ? stage.synthesisClusters
          .map(
            (cluster, index) =>
              `${index + 1}. ${cluster.theme}: ${cluster.explanation} (consensus: ${cluster.consensus})`
          )
          .join("\n")
      : "No synthesis clusters available."

  return [
    stage.assistantSummary ? `Summary: ${stage.assistantSummary}` : "",
    stage.suggestedThemes.length > 0 ? `Themes: ${stage.suggestedThemes.join(", ")}` : "",
    `Confidence: ${stage.synthesisConfidence}`,
    `Clusters:\n${clusterLines}`,
    stage.researchGaps.length > 0 ? `Research gaps: ${stage.researchGaps.join(" | ")}` : "",
    stage.conflictingFindings.length > 0 ? `Conflicts: ${stage.conflictingFindings.join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("\n")
}

async function writeRRLWithAI(input: WriterStageInput) {
  const {
    papers,
    topic,
    writingMode,
    researchState,
    researchMap,
    paperFindings,
    synthesisClusters,
    synthesisConfidence,
    qualityChecks,
    researchGaps,
    assistantSummary,
    fallbackDraft,
  } = input

  if (paperFindings.length === 0 || papers.length === 0) {
    return fallbackDraft
  }

  const papersById = new Map(papers.map((paper) => [paper.id, paper]))
  const evidenceProfile = {
    fullTextHighConfidenceCount: paperFindings.filter(
      (finding) => finding.evidenceSource === "full-text" && finding.reasoningConfidence === "high"
    ).length,
    abstractLevelCount: paperFindings.filter((finding) => finding.evidenceSource === "abstract").length,
    limitedEvidenceCount: paperFindings.filter((finding) =>
      ["search-insight", "heuristic"].includes(finding.evidenceSource)
    ).length,
    lowConfidenceCount: paperFindings.filter((finding) => finding.reasoningConfidence === "low").length,
    correlationalCount: paperFindings.filter((finding) => finding.causalLanguage === "correlational").length,
  }
  const evidencePackets = paperFindings
    .map((finding) => {
      const paper = papersById.get(finding.paperId)

      if (!paper) {
        return null
      }

      return {
        paperId: finding.paperId,
        citation: formatInTextCitation(paper),
        authors: paper.authors.join(", ") || "Unknown authors",
        year: paper.year || "n.d.",
        title: paper.title,
        effectDirection: finding.effectDirection,
        summary: finding.summary,
        reason: finding.reason,
        evidenceWeight: finding.evidenceWeight,
        reasoningConfidence: finding.reasoningConfidence || "low",
        evidenceSource: finding.evidenceSource || "heuristic",
        causalLanguage: finding.causalLanguage || "unclear",
        moderators: finding.moderators || [],
        limitations: finding.limitations || [],
      }
    })
    .filter(Boolean)

  const clusterPackets = synthesisClusters.map((cluster) => ({
    theme: cluster.theme,
    consensus: cluster.consensus,
    explanation: cluster.explanation,
    averageWeight: cluster.averageWeight,
    localCoverage: cluster.localCoverage,
    citations: cluster.paperIds
      .map((paperId) => {
        const paper = papersById.get(paperId)
        return paper ? formatInTextCitation(paper) : ""
      })
      .filter(Boolean),
  }))

  const content = await createTextCompletion({
    temperature: 0.35,
    maxTokens: 1800,
    messages: [
      {
        role: "system",
        content: `You are writing a formal Chapter 2 Review of Related Literature for a research paper.

Write like a researcher, not like a dashboard or note-taking tool.

Rules:
- Write in paragraph form only. No bullets, numbered lists, labels, or JSON.
- Produce a coherent Chapter 2 style literature review of about 550 to 850 words.
- Aim for 4 to 6 substantial paragraphs with clear topic sentences and smooth transitions.
- Integrate multiple studies within each paragraph instead of listing papers one by one.
- When possible, discuss at least two studies together in a paragraph to show comparison or reinforcement.
- Use academic tone with smooth transitions between paragraphs.
- Use APA-style in-text citations with the citation strings already provided in the evidence packets.
- Explain cross-paper patterns, contradictions, moderators, and research gaps.
- Keep the body literature-centered: describe what studies collectively show before connecting those patterns to the user's study.
- Prioritize actual findings and measured outcomes over validation labels; if a study reports a concrete result, state that result first and mention any caution second.
- Use limitations only when they materially change how the finding should be interpreted, not as the main content of the paragraph.
- Do not say that a paper "supports", "proves", or "contradicts" the user's research directly.
- Connect to the user's study subtly and only near the end through gap/justification language such as "these findings suggest", "this indicates", or "this highlights the need".
- Treat broader, unclear, or mismatched populations as weaker evidence for the requested population.
- Do not overstate causality when the evidence is correlational or unclear.
- Let evidence strength affect wording: strong evidence may be stated directly, but low-confidence or abstract-only evidence must be phrased cautiously.
- Never use proof-like claims such as "proves", "confirms", "establishes", or "demonstrates conclusively" unless the evidence is unmistakably strong and directly supports that wording. In most cases, avoid those verbs entirely.
- For abstract-only evidence, prefer phrasing such as "the abstract suggests", "the findings indicate", "based on the available abstract", or "the study appears to".
- For search-insight or heuristic evidence, be even more cautious and signal that the claim is based on limited available metadata or indirect evidence.
- For full-text, high-confidence evidence, you may use firmer academic verbs like "reported", "found", or "showed", but still avoid exaggerated certainty.
- If the evidence base is mixed, indirect, or limited, say that plainly and let the prose sound measured rather than conclusive.
- Do not repeatedly write phrases like "the outcome is unclear", "the relationship is unclear", or "more research is needed" unless the selected evidence genuinely leaves the claim unresolved after synthesis.
- When a paper reports a concrete effect such as a measured change, outbreak, mechanism, or clinical observation, use that finding in the synthesis instead of reducing the paper to its metadata caveat.
- Do not organize paragraphs around caution labels like population fit, outcome fit, or evidence depth. Use them only to calibrate wording.
- Avoid repeating full paper titles unless truly necessary.
- Do not mention internal pipeline terms like "cluster", "quality check", "evidence weight", "heuristic", or "reasoning layer".
- End with a brief synthesis-oriented closing that naturally leads toward the study gap or need for further research.`
      },
      {
        role: "user",
        content: JSON.stringify({
          topic,
          writingMode,
          studyScope: {
            summary: researchState?.cleanSummary || topic,
            chosenVariable: researchState?.chosenVariable || researchState?.chosenScope || "",
            population: researchState?.population || "",
            context: researchState?.context || "",
          },
          assistantSummary,
          synthesisConfidence,
          evidenceProfile,
          researchMap,
          researchGaps,
          qualityChecks,
          synthesisClusters: clusterPackets,
          evidence: evidencePackets,
          fallbackDraft,
        }),
      },
    ],
  })

  return sanitizeWrittenChapter2(content, fallbackDraft)
}

function buildComputedResearchGaps(
  papers: Paper[],
  paperFindings: PaperFinding[],
  researchMap: ResearchMap,
  writingMode: Chapter2WritingMode
) {
  const currentYear = new Date().getFullYear()
  const directCount = papers.filter((paper) => paper.insight?.matchType === "direct").length
  const recentCount = papers.filter((paper) => typeof paper.year === "number" && paper.year >= currentYear - 5).length
  const localCount = paperFindings.filter((finding) => finding.isLocalContext === true).length
  const foreignCount = paperFindings.filter((finding) => finding.isLocalContext === false).length
  const populationMatchedCount = papers.filter((paper) => (paper.insight?.matchedPopulation?.length || 0) > 0).length
  const hasMixedSignals = paperFindings.some((finding) =>
    ["mixed", "insignificant", "unclear"].includes(finding.effectDirection)
  )

  const gaps: string[] = []

  if (directCount < Math.max(2, Math.ceil(papers.length / 3))) {
    gaps.push(
      `Direct studies linking ${researchMap.independentVariable} and ${researchMap.dependentVariable} are still limited.`
    )
  }

  if (recentCount < 2) {
    gaps.push("Recent studies remain limited, so newer evidence may still be needed.")
  }

  if (populationMatchedCount < Math.max(1, Math.ceil(papers.length / 3))) {
    gaps.push(`Evidence focused specifically on ${researchMap.population} appears thin.`)
  }

  if (writingMode === "local-vs-foreign") {
    if (localCount === 0) {
      gaps.push("Local-context studies are still limited for a strong local-versus-foreign comparison.")
    }

    if (foreignCount === 0) {
      gaps.push("Foreign or broader comparative studies are still limited for a strong local-versus-foreign comparison.")
    }
  } else if (localCount === 0) {
    gaps.push("Context-near or locally aligned evidence appears limited in the selected literature.")
  }

  if (hasMixedSignals) {
    gaps.push("The literature does not yet fully explain why findings differ across settings, exposure levels, or subgroups.")
  }

  return dedupeStrings(gaps, 4)
}

function buildFallbackResearchMap(
  topic: string,
  papers: Paper[],
  paperFindings: PaperFinding[],
  writingMode: Chapter2WritingMode,
  researchState?: ResearchState | null
) {
  const variables = extractRelationshipVariables(topic, researchState)
  const keyThemes = fallbackThemes(topic, papers)
  const likelySubtopics = dedupeStrings(
    [
      ...papers.flatMap((paper) => paper.insight?.matchedVariable || []),
      ...papers.flatMap((paper) => paper.insight?.matchedSubject || []),
      researchState?.chosenScope || "",
      researchState?.studyType || "",
    ],
    5
  )

  const baseResearchMap = {
    independentVariable: variables.independentVariable,
    dependentVariable: variables.dependentVariable,
    population: variables.population,
    keyThemes,
    likelySubtopics:
      likelySubtopics.length > 0
        ? likelySubtopics
        : [
            "core relationship between the main variables",
            "patterns of behavior, response, or use",
            "context-specific evidence",
          ],
    expectedResearchGaps: [],
    conflictingFindings: [],
    writingMode,
  } satisfies ResearchMap

  const synthesisClusters = buildFallbackSynthesisClusters(papers, paperFindings, baseResearchMap)

  return {
    ...baseResearchMap,
    expectedResearchGaps:
      researchState?.gapsOrConflicts?.length
        ? dedupeStrings(
            [...researchState.gapsOrConflicts, ...buildComputedResearchGaps(papers, paperFindings, baseResearchMap, writingMode)],
            4
          )
        : buildComputedResearchGaps(papers, paperFindings, baseResearchMap, writingMode),
    conflictingFindings: describeContradictions(paperFindings, synthesisClusters),
  } satisfies ResearchMap
}

function mergeResearchMapWithSynthesis(
  baseResearchMap: ResearchMap,
  synthesisStage: EvidenceSynthesisStage,
  extraGaps: string[] = [],
  extraConflicts: string[] = []
) {
  return {
    ...baseResearchMap,
    keyThemes:
      synthesisStage.suggestedThemes.length > 0
        ? dedupeStrings([...synthesisStage.suggestedThemes, ...baseResearchMap.keyThemes], 5)
        : baseResearchMap.keyThemes,
    expectedResearchGaps: dedupeStrings(
      [...synthesisStage.researchGaps, ...baseResearchMap.expectedResearchGaps, ...extraGaps],
      4
    ),
    conflictingFindings: dedupeStrings(
      [...synthesisStage.conflictingFindings, ...baseResearchMap.conflictingFindings, ...extraConflicts],
      3
    ),
  } satisfies ResearchMap
}

function buildFallbackDraftFromSynthesis(
  papers: Paper[],
  topic: string,
  writingMode: Chapter2WritingMode,
  synthesisClusters: SynthesisCluster[],
  synthesisConfidence: SynthesisConfidence
) {
  const papersById = new Map(papers.map((paper) => [paper.id, paper]))
  const introParagraph = `A review of existing literature on ${topic} suggests that the topic has been examined from several related angles, although the strength and directness of the available evidence still vary. ${writingModeGuidance(writingMode)}`
  const clusterParagraphs = synthesisClusters.slice(0, 3).map((cluster, index) =>
    buildClusterParagraph(cluster, papersById, index)
  )

  return [
    introParagraph,
    ...clusterParagraphs,
    `${buildFallbackConfidenceSentence(synthesisConfidence)} Taken together, the available literature suggests that ${topic} remains an important area of inquiry, but the depth, directness, and consistency of available evidence still vary across themes and contexts.`,
  ].join("\n\n")
}

async function finalizeGenerationResult(input: FinalizeGenerationInput): Promise<GenerationResult> {
  const {
    papers,
    topic,
    displayTopic,
    writingMode,
    researchState,
    researchMap,
    paperFindings,
    synthesisClusters,
    synthesisConfidence,
    qualityChecks = [],
    assistantSummaryCandidates,
    fallbackDraft,
    suggestedThemes,
    researchGaps,
    nextStepCandidates,
    usedAI,
  } = input
  const strongestAssistantSummary =
    assistantSummaryCandidates.map((value) => value.trim()).find(Boolean) ||
    `I reviewed ${papers.length} sources and prepared a Chapter 2 synthesis for "${displayTopic}".`
  const qualityAdjusted = applyQualityFeedback(
    paperFindings,
    synthesisClusters,
    synthesisConfidence,
    qualityChecks
  )
  let writtenRrl = fallbackDraft

  try {
    writtenRrl = await writeRRLWithAI({
      papers,
      topic: displayTopic,
      writingMode,
      researchState,
      researchMap,
      paperFindings: qualityAdjusted.paperFindings,
      synthesisClusters: qualityAdjusted.synthesisClusters,
      synthesisConfidence: qualityAdjusted.synthesisConfidence,
      qualityChecks,
      researchGaps,
      assistantSummary: strongestAssistantSummary,
      fallbackDraft,
    })
  } catch {
    writtenRrl = fallbackDraft
  }

  return {
    assistantMessage: replaceTopicLabelInText(strongestAssistantSummary, topic, displayTopic),
    researchMap,
    paperFindings: qualityAdjusted.paperFindings,
    synthesisClusters: qualityAdjusted.synthesisClusters,
    synthesisConfidence: qualityAdjusted.synthesisConfidence,
    rrl: writtenRrl,
    references: papers.map((paper) => formatAPAReference(paper)),
    suggestedThemes: dedupeStrings(suggestedThemes, 4),
    researchGaps: dedupeStrings(researchGaps, 4),
    qualityChecks,
    nextStep:
      nextStepCandidates.map((value) => value.trim()).find(Boolean) ||
      "Review the synthesis and refine any low-confidence claims before finalizing your Chapter 2.",
    usedAI,
  }
}

function normalizeResearchMap(
  value: unknown,
  fallbackResearchMap: ResearchMap,
  writingMode: Chapter2WritingMode
) {
  if (!value || typeof value !== "object") {
    return fallbackResearchMap
  }

  const researchMap = value as Partial<ResearchMap>
  const keyThemes = sanitizeStringArray(researchMap.keyThemes, 5)
  const likelySubtopics = sanitizeStringArray(researchMap.likelySubtopics, 5)
  const expectedResearchGaps = sanitizeStringArray(researchMap.expectedResearchGaps, 4)
  const conflictingFindings = sanitizeStringArray(researchMap.conflictingFindings, 3)

  return {
    independentVariable:
      isNonEmptyString(researchMap.independentVariable)
        ? researchMap.independentVariable
        : fallbackResearchMap.independentVariable,
    dependentVariable:
      isNonEmptyString(researchMap.dependentVariable)
        ? researchMap.dependentVariable
        : fallbackResearchMap.dependentVariable,
    population:
      isNonEmptyString(researchMap.population) ? researchMap.population : fallbackResearchMap.population,
    keyThemes: keyThemes.length > 0 ? keyThemes : fallbackResearchMap.keyThemes,
    likelySubtopics: likelySubtopics.length > 0 ? likelySubtopics : fallbackResearchMap.likelySubtopics,
    expectedResearchGaps:
      expectedResearchGaps.length > 0 ? expectedResearchGaps : fallbackResearchMap.expectedResearchGaps,
    conflictingFindings:
      conflictingFindings.length > 0 ? conflictingFindings : fallbackResearchMap.conflictingFindings,
    writingMode: sanitizeWritingMode(researchMap.writingMode || writingMode),
  }
}

function normalizePaperFindings(
  value: unknown,
  papers: Paper[],
  topic: string,
  researchState?: ResearchState | null,
  fallbackFindings?: PaperFinding[]
) {
  const byId = new Map(papers.map((paper) => [paper.id, paper]))
  const baselineFindings = fallbackFindings || buildFallbackPaperFindings(papers, topic, researchState)

  if (!Array.isArray(value)) {
    return baselineFindings
  }

  const findings = value
    .map((entry) => {
      if (!entry || typeof entry !== "object") {
        return null
      }

      const finding = entry as Partial<PaperFinding>
      const paperId = isNonEmptyString(finding.paperId) ? finding.paperId : ""
      const matchedPaper = byId.get(paperId)

      if (!matchedPaper) {
        return null
      }

      return buildPaperFinding(matchedPaper, topic, researchState, {
        effectDirection: sanitizeEffectDirection(finding.effectDirection) || undefined,
        summary: isNonEmptyString(finding.summary) ? finding.summary : undefined,
        reason: isNonEmptyString(finding.reason) ? finding.reason : undefined,
        reasoningConfidence: sanitizeFindingConfidence(finding.reasoningConfidence) || undefined,
        evidenceSource: sanitizeEvidenceSource(finding.evidenceSource) || undefined,
        causalLanguage: sanitizeCausalLanguage(finding.causalLanguage) || undefined,
        moderators: sanitizeStringArray(finding.moderators, 4),
        limitations: sanitizeStringArray(finding.limitations, 4),
      })
    })
    .filter((entry): entry is PaperFinding => Boolean(entry))

  return findings.length > 0 ? findings.slice(0, 8) : baselineFindings
}

function normalizeSynthesisClusters(
  value: unknown,
  papers: Paper[],
  paperFindings: PaperFinding[],
  researchMap: ResearchMap,
  fallbackClusters?: SynthesisCluster[]
) {
  const findingsById = new Map(paperFindings.map((finding) => [finding.paperId, finding]))
  const papersById = new Map(papers.map((paper) => [paper.id, paper]))
  const baselineClusters = fallbackClusters || buildFallbackSynthesisClusters(papers, paperFindings, researchMap)

  if (!Array.isArray(value)) {
    return baselineClusters
  }

  const clusters = value
    .map((entry) => {
      if (!entry || typeof entry !== "object") {
        return null
      }

      const cluster = entry as Partial<SynthesisCluster>
      const paperIds = Array.isArray(cluster.paperIds)
        ? cluster.paperIds.filter((id): id is string => typeof id === "string" && findingsById.has(id))
        : []

      if (paperIds.length === 0) {
        return null
      }

      const clusterFindings = paperIds
        .map((paperId) => findingsById.get(paperId))
        .filter((finding): finding is PaperFinding => Boolean(finding))

      const clusterPapers = paperIds
        .map((paperId) => papersById.get(paperId))
        .filter((paper): paper is Paper => Boolean(paper))

      const theme = isNonEmptyString(cluster.theme) ? cluster.theme : inferThemeForPaper(clusterPapers[0], researchMap)
      const localCoverage = sanitizeLocalCoverage(cluster.localCoverage) || deriveLocalCoverage(clusterFindings)

      return {
        theme,
        paperIds,
        paperTitles:
          Array.isArray(cluster.paperTitles) && cluster.paperTitles.every((title) => typeof title === "string")
            ? dedupeStrings(cluster.paperTitles as string[], 6)
            : clusterPapers.map((paper) => paper.title),
        consensus: sanitizeEffectDirection(cluster.consensus) || deriveConsensus(clusterFindings),
        explanation:
          isNonEmptyString(cluster.explanation)
            ? cluster.explanation
            : buildClusterExplanation(theme, clusterFindings, localCoverage),
        averageWeight:
          typeof cluster.averageWeight === "number"
            ? clampNumber(roundToWholeNumber(cluster.averageWeight), 0, 100)
            : roundToWholeNumber(
                clusterFindings.reduce((total, finding) => total + finding.evidenceWeight, 0) / clusterFindings.length
              ),
        localCoverage,
      } satisfies SynthesisCluster
    })
    .filter((entry): entry is SynthesisCluster => Boolean(entry))

  return clusters.length > 0 ? clusters.slice(0, 4) : baselineClusters
}

function computeSynthesisConfidence(
  papers: Paper[],
  paperFindings: PaperFinding[],
  synthesisClusters: SynthesisCluster[]
): SynthesisConfidence {
  if (papers.length === 0 || paperFindings.length === 0) {
    return "low"
  }

  const directCount = papers.filter((paper) => paper.insight?.matchType === "direct").length
  const averageWeight =
    paperFindings.reduce((total, finding) => total + finding.evidenceWeight, 0) / paperFindings.length
  const highConfidenceCount = paperFindings.filter((finding) => finding.reasoningConfidence === "high").length
  const moderateOrHighConfidenceCount = paperFindings.filter((finding) =>
    finding.reasoningConfidence === "high" || finding.reasoningConfidence === "moderate"
  ).length
  const fullTextCount = paperFindings.filter((finding) => finding.evidenceSource === "full-text").length
  const heuristicCount = paperFindings.filter((finding) => finding.evidenceSource === "heuristic").length
  const unclearOrCorrelationalCount = paperFindings.filter((finding) =>
    finding.causalLanguage === "unclear" || finding.causalLanguage === "correlational"
  ).length
  const mismatchCount = papers.filter((paper) => paper.insight?.validation?.populationFit === "mismatch").length
  const totals = new Map<EffectDirection, number>([
    ["positive", 0],
    ["negative", 0],
    ["mixed", 0],
    ["insignificant", 0],
    ["unclear", 0],
  ])

  for (const finding of paperFindings) {
    totals.set(finding.effectDirection, (totals.get(finding.effectDirection) || 0) + finding.evidenceWeight)
  }

  const totalWeight = Array.from(totals.values()).reduce((sum, value) => sum + value, 0)
  const strongestDirection = Math.max(...Array.from(totals.values()))
  const agreementRatio = totalWeight > 0 ? strongestDirection / totalWeight : 0

  if (
    papers.length >= 6 &&
    directCount >= 2 &&
    averageWeight >= 58 &&
    highConfidenceCount >= 2 &&
    agreementRatio >= 0.5 &&
    synthesisClusters.length >= 2 &&
    mismatchCount === 0 &&
    fullTextCount >= 1 &&
    heuristicCount === 0
  ) {
    return "high"
  }

  if (
    papers.length >= 3 &&
    averageWeight >= 42 &&
    moderateOrHighConfidenceCount >= 2 &&
    heuristicCount < Math.ceil(paperFindings.length / 2) &&
    unclearOrCorrelationalCount < paperFindings.length
  ) {
    return "moderate"
  }

  return "low"
}

function writingModeGuidance(writingMode: Chapter2WritingMode) {
  switch (writingMode) {
    case "chronological":
      return "Organize the review from earlier studies to more recent ones, while still synthesizing instead of listing."
    case "variable-based":
      return "Organize the review around the independent and dependent variables, then discuss how the literature connects them."
    case "local-vs-foreign":
      return "Compare local or context-near studies with foreign or broader international studies. If local coverage is thin, say so naturally."
    case "gap-focused":
      return "Emphasize what the literature still leaves unanswered and use the draft to set up the study's justification."
    case "thematic":
    default:
      return "Group the literature into clear themes and synthesize the strongest patterns under each one."
  }
}

function buildFallbackConfidenceSentence(confidence: SynthesisConfidence) {
  switch (confidence) {
    case "high":
      return "Overall confidence in this synthesis is relatively high because the selected evidence is fairly direct and reasonably consistent."
    case "moderate":
      return "Overall confidence in this synthesis is moderate because the evidence is usable, but some findings, contexts, or evidence depths still vary."
    case "low":
    default:
      return "Overall confidence in this synthesis is low because the available evidence is limited, indirect, abstract-driven, or inconsistent."
  }
}

function buildClusterParagraph(cluster: SynthesisCluster, papersById: Map<string, Paper>, index: number) {
  const transition =
    index === 0
      ? ""
      : index === 1
        ? "A second recurring theme in the literature concerns "
        : index === 2
          ? "A further strand of evidence focuses on "
          : "Another useful perspective in the literature relates to "
  const citedPapers = cluster.paperIds
    .slice(0, 3)
    .map((paperId) => papersById.get(paperId))
    .filter((paper): paper is Paper => Boolean(paper))

  const citations = citedPapers.map((paper) => formatInTextCitation(paper)).join("; ")
  const lead =
    transition === ""
      ? `The available literature suggests that ${cluster.theme.toLowerCase()} is an important recurring theme.`
      : `${transition}${cluster.theme.toLowerCase()}.`

  return `${lead} ${cluster.explanation} ${citations ? `This pattern can be seen across studies such as ${citations}.` : ""}`.trim()
}

async function generateWithOpenAI(
  papers: Paper[],
  topic: string,
  writingMode: Chapter2WritingMode,
  researchState?: ResearchState | null,
  yearFrom?: string,
  yearTo?: string
): Promise<GenerationResult> {
  const displayTopic = formatTopicLabel(topic, topic)
  let interpretedEvidence: PaperInterpretationResponse = EMPTY_INTERPRETATION_RESPONSE
  let synthesisStage: EvidenceSynthesisStage = EMPTY_SYNTHESIS_STAGE

  try {
    interpretedEvidence = await interpretPapersWithAI(papers, displayTopic, researchState)
  } catch {
    interpretedEvidence = EMPTY_INTERPRETATION_RESPONSE
  }

  const canonicalPaperFindings = buildCanonicalPaperFindings(
    papers,
    displayTopic,
    researchState,
    interpretedEvidence.findings
  )
  try {
    synthesisStage = await synthesizeFindingsWithAI(
      papers,
      canonicalPaperFindings,
      displayTopic,
      writingMode,
      researchState
    )
  } catch {
    synthesisStage = EMPTY_SYNTHESIS_STAGE
  }

  const baseFallbackResearchMap = buildFallbackResearchMap(
    displayTopic,
    papers,
    canonicalPaperFindings,
    writingMode,
    researchState
  )
  const fallbackResearchMap = mergeResearchMapWithSynthesis(baseFallbackResearchMap, synthesisStage)
  const fallbackSynthesisClusters =
    synthesisStage.synthesisClusters.length > 0
      ? synthesisStage.synthesisClusters
      : buildFallbackSynthesisClusters(papers, canonicalPaperFindings, fallbackResearchMap)
  const yearRange =
    yearFrom || yearTo ? `${yearFrom?.trim() || "Any"} to ${yearTo?.trim() || "Any"}` : "No year range specified"
  const crossPaperInterpretationNotes =
    interpretedEvidence.synthesisNotes.length > 0
      ? interpretedEvidence.synthesisNotes.map((note, index) => `${index + 1}. ${note}`).join("\n")
      : "No additional cross-paper notes were generated."
  const synthesisStageSummary = buildSynthesisStagePromptSummary(synthesisStage)
  const paperSummaries = papers
    .slice(0, 10)
    .map((paper, index) => {
      const citation = formatInTextCitation(paper)
      const insight = paper.insight
      const finding = canonicalPaperFindings.find((entry) => entry.paperId === paper.id)

      return [
        `[${index + 1}]`,
        `paperId: ${paper.id}`,
        `Title: ${paper.title}`,
        `Citation: ${citation}`,
        `Authors: ${paper.authors.join(", ") || "Unknown authors"}`,
        `Year: ${paper.year || "n.d."}`,
        `Source: ${paper.source}`,
        `Match type: ${insight?.matchType || "supporting"}`,
        `Matched subject: ${insight?.matchedSubject?.join(", ") || "Not specified"}`,
        `Matched outcome: ${insight?.matchedVariable?.join(", ") || "Not specified"}`,
        `Matched population: ${insight?.matchedPopulation?.join(", ") || "Not specified"}`,
        `Why included: ${insight?.whyIncluded || "General topic overlap"}`,
        `Why ranked: ${insight?.whyRanked || "Strong topic evidence"}`,
        `Validation summary: ${insight?.validation?.validationSummary || "No structured validation summary."}`,
        `Population fit: ${insight?.validation?.populationFit || "unclear"}`,
        `Outcome fit: ${insight?.validation?.outcomeFit || "unclear"}`,
        `Relationship strength: ${insight?.validation?.relationshipStrength || "contextual"}`,
        `Evidence depth: ${insight?.validation?.evidenceDepth || "metadata-only"}`,
        `Cautions: ${insight?.validation?.cautionNotes?.join(" | ") || "None"}`,
        `Structured effect direction: ${insight?.effectSignal?.direction || "unclear"}`,
        `Structured effect confidence: ${insight?.effectSignal?.confidence || "low"}`,
        `Structured effect rationale: ${insight?.effectSignal?.rationale || "No structured effect rationale."}`,
        `Moderators: ${insight?.effectSignal?.moderators?.join(", ") || "None identified"}`,
        `Canonical effect direction: ${finding?.effectDirection || "unclear"}`,
        `Canonical evidence weight: ${finding?.evidenceWeight ?? 0}`,
        `Canonical evidence source: ${finding?.evidenceSource || "heuristic"}`,
        `Canonical reasoning confidence: ${finding?.reasoningConfidence || "low"}`,
        `Canonical causal language: ${finding?.causalLanguage || "unclear"}`,
        `Canonical limitations: ${finding?.limitations?.join(" | ") || "None noted"}`,
        `Canonical local context: ${finding?.isLocalContext === true ? "local" : finding?.isLocalContext === false ? "foreign" : "unclear"}`,
        `Abstract: ${paper.abstract?.slice(0, 700) || "No abstract available."}`,
      ].join("\n")
    })
    .join("\n\n")

  const prompt = `You are RRL Finder, an AI academic research assistant helping the user build a strong Chapter 2 synthesis.

The study topic is:
"${displayTopic}"

Preferred writing mode:
"${writingMode}"

Writing guidance:
${writingModeGuidance(writingMode)}

Known study scope:
- User summary: ${researchState?.cleanSummary || displayTopic}
- Chosen variable/focus: ${researchState?.chosenVariable || researchState?.chosenScope || "Not specified"}
- Population/context: ${researchState?.population || researchState?.context || "Not specified"}
- Year range: ${yearRange}

Cross-paper interpretation notes from the reasoning layer:
${crossPaperInterpretationNotes}

Synthesis-stage cross-paper reasoning:
${synthesisStageSummary}

Use ONLY the studies below. Do not invent evidence.

Return valid JSON with this exact shape:
{
  "assistantMessage": "short natural message explaining the strongest literature pattern and what the Chapter 2 draft emphasizes",
  "researchMap": {
    "independentVariable": "string",
    "dependentVariable": "string",
    "population": "string",
    "keyThemes": ["theme 1", "theme 2", "theme 3"],
    "likelySubtopics": ["subtopic 1", "subtopic 2"],
    "expectedResearchGaps": ["gap 1", "gap 2"],
    "conflictingFindings": ["conflict 1"],
    "writingMode": "${writingMode}"
  },
  "paperFindings": [
    {
      "paperId": "must exactly match a provided paperId",
      "title": "paper title",
      "effectDirection": "positive | negative | mixed | insignificant | unclear",
      "reasoningConfidence": "high | moderate | low",
      "causalLanguage": "causal | correlational | unclear",
      "summary": "one-sentence evidence summary",
      "reason": "short reason why it matters in the synthesis",
      "moderators": ["moderator 1"],
      "limitations": ["limitation 1"]
    }
  ],
  "synthesisClusters": [
    {
      "theme": "cluster theme",
      "paperIds": ["paper-id-1", "paper-id-2"],
      "paperTitles": ["paper title 1", "paper title 2"],
      "consensus": "positive | negative | mixed | insignificant | unclear",
      "explanation": "how the selected papers compare within this theme",
      "averageWeight": 0,
      "localCoverage": "local | foreign | mixed | unclear"
    }
  ],
  "synthesisConfidence": "high | moderate | low",
  "rrl": "a coherent 550-850 word Chapter 2 style literature review with APA in-text citations, clear thematic transitions, and cross-paper synthesis",
  "suggestedThemes": ["theme 1", "theme 2", "theme 3"],
  "researchGaps": ["gap 1", "gap 2"],
  "nextStep": "one concise next recommendation for the user"
}

Rules:
- The rrl must synthesize by pattern, not list paper after paper.
- Build 2 to 4 synthesis clusters that compare papers against each other.
- Use APA-style in-text citations.
- Keep assistantMessage natural and helpful.
- Mention contradictions, mixed findings, or local-vs-foreign differences when supported.
- Prioritize concrete findings, measured outcomes, mechanisms, and reported patterns over metadata labels.
- Do not call a paper a population match unless its population fit is "matched".
- Treat "broader" or "unclear" population fits as partial evidence, not exact evidence for the requested group.
- Treat "mismatch" population fits as supporting/contextual evidence only.
- Use this evidence precedence consistently: interpreted full-text finding, interpreted abstract finding, search-stage effect signal, then heuristic fallback.
- If a paper's effect direction is unclear or low-confidence, say so instead of forcing a positive or negative claim, but do not flatten concrete findings into generic uncertainty.
- Use moderators such as population, setting, exposure level, intervention type, duration, device, material, behavior, or context when they help explain why findings differ.
- Never infer a beneficial or harmful effect just because a paper uses phrases like "positive association" unless the outcome itself clearly supports that interpretation.
- Prefer the reasoning-layer notes when they are more specific than the fallback heuristics.
- Build synthesis around patterns across papers, not just weighted totals.
- Let evidence source, causal language, and caution notes affect how strongly you word each claim.
- Avoid repetitive filler such as "effects are complex and multifaceted" unless you immediately explain what differs and why.
- The researchMap should feel like a planning guide before full writing.
- The paperFindings list should cover the strongest and most useful papers, up to 8 entries.
- The synthesisConfidence should reflect the number, directness, quality, and agreement level of the selected studies.
- Do not include markdown code fences.

Studies:
${paperSummaries}`

  const content = await createTextCompletion({
    messages: [
      {
        role: "system",
        content: "You are a careful academic research assistant. Return only valid JSON.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
    temperature: 0.4,
    maxTokens: 2600,
    requireJson: true,
  })

  const parsed = parseJsonObject(content) as PartialGenerationResult
  const paperFindings = normalizePaperFindings(
    parsed.paperFindings,
    papers,
    displayTopic,
    researchState,
    canonicalPaperFindings
  )
  const normalizedResearchMap = normalizeResearchMap(parsed.researchMap, fallbackResearchMap, writingMode)
  const synthesisClusters = normalizeSynthesisClusters(
    parsed.synthesisClusters,
    papers,
    paperFindings,
    normalizedResearchMap,
    fallbackSynthesisClusters
  )
  const synthesisConfidence = sanitizeSynthesisConfidence(
    parsed.synthesisConfidence,
    synthesisStage.synthesisConfidence !== "low"
      ? synthesisStage.synthesisConfidence
      : computeSynthesisConfidence(papers, paperFindings, synthesisClusters)
  )
  const computedResearchGaps = buildComputedResearchGaps(papers, paperFindings, normalizedResearchMap, writingMode)
  const normalizedConflictNotes = describeContradictions(paperFindings, synthesisClusters)
  const researchMap = {
    ...normalizedResearchMap,
    expectedResearchGaps: dedupeStrings(
      [...synthesisStage.researchGaps, ...normalizedResearchMap.expectedResearchGaps, ...computedResearchGaps],
      4
    ),
    conflictingFindings: dedupeStrings(
      [
        ...synthesisStage.conflictingFindings,
        ...normalizedResearchMap.conflictingFindings,
        ...normalizedConflictNotes,
        ...interpretedEvidence.synthesisNotes,
      ],
      3
    ),
  } satisfies ResearchMap
  const suggestedThemes = dedupeStrings(
    [
      ...synthesisStage.suggestedThemes,
      ...sanitizeStringArray(parsed.suggestedThemes, 4),
      ...synthesisClusters.map((cluster) => cluster.theme),
      ...researchMap.keyThemes,
    ],
    4
  )
  const researchGaps = dedupeStrings(
    [...synthesisStage.researchGaps, ...sanitizeStringArray(parsed.researchGaps, 4), ...researchMap.expectedResearchGaps],
    4
  )
  let selfCheckStage: SelfCheckStage = {
    assistantSummary: "",
    revisedConfidence: synthesisConfidence,
    qualityChecks: [],
    nextStep: "",
  }

  try {
    selfCheckStage = await selfCheckSynthesisWithAI({
      papers,
      topic: displayTopic,
      researchState,
      assistantSummary:
        parsed.assistantMessage ||
        synthesisStage.assistantSummary ||
      `I reviewed ${papers.length} sources and prepared a weighted, theme-based Chapter 2 synthesis for "${displayTopic}".`,
      paperFindings,
      researchMap,
      synthesisClusters,
      synthesisConfidence,
      rrl: replaceTopicLabelInText(parsed.rrl || "", topic, displayTopic),
    })
  } catch {
    selfCheckStage = {
      assistantSummary: "",
      revisedConfidence: synthesisConfidence,
      qualityChecks: [],
      nextStep: "",
    }
  }

  const fallbackDraft = replaceTopicLabelInText(parsed.rrl || "", topic, displayTopic)

  return finalizeGenerationResult({
    papers,
    topic,
    displayTopic,
    writingMode,
    researchState,
    researchMap,
    paperFindings,
    synthesisClusters,
    synthesisConfidence: selfCheckStage.revisedConfidence,
    qualityChecks: selfCheckStage.qualityChecks,
    assistantSummaryCandidates: [
      selfCheckStage.assistantSummary,
      typeof parsed.assistantMessage === "string" ? parsed.assistantMessage : "",
      synthesisStage.assistantSummary,
      `I reviewed ${papers.length} sources and prepared a weighted, theme-based Chapter 2 synthesis for "${displayTopic}".`,
    ],
    fallbackDraft,
    suggestedThemes,
    researchGaps,
    nextStepCandidates: [
      selfCheckStage.nextStep,
      typeof parsed.nextStep === "string" ? parsed.nextStep : "",
      "Review the synthesis clusters first, then refine any weak or low-confidence sections before finalizing your Chapter 2.",
    ],
    usedAI: true,
  })
}

async function generateFallbackRRL(
  papers: Paper[],
  topic: string,
  writingMode: Chapter2WritingMode,
  researchState?: ResearchState | null
): Promise<GenerationResult> {
  const displayTopic = formatTopicLabel(topic, topic)

  if (papers.length === 0) {
    return {
      assistantMessage: "I could not generate a Chapter 2 draft because no papers were provided.",
      researchMap: null,
      paperFindings: [],
      synthesisClusters: [],
      synthesisConfidence: "low",
      rrl: "No papers were provided to generate a Chapter 2 draft.",
      references: [],
      suggestedThemes: [],
      researchGaps: [],
      qualityChecks: [],
      nextStep: "Try another search and select at least two sources.",
      usedAI: false,
    }
  }

  let interpretedEvidence: PaperInterpretationResponse = EMPTY_INTERPRETATION_RESPONSE
  let synthesisStage: EvidenceSynthesisStage = EMPTY_SYNTHESIS_STAGE

  try {
    interpretedEvidence = await interpretPapersWithAI(papers, displayTopic, researchState)
  } catch {
    interpretedEvidence = EMPTY_INTERPRETATION_RESPONSE
  }

  const paperFindings = buildCanonicalPaperFindings(papers, displayTopic, researchState, interpretedEvidence.findings)
  try {
    synthesisStage = await synthesizeFindingsWithAI(papers, paperFindings, displayTopic, writingMode, researchState)
  } catch {
    synthesisStage = EMPTY_SYNTHESIS_STAGE
  }
  const baseResearchMap = buildFallbackResearchMap(displayTopic, papers, paperFindings, writingMode, researchState)
  const researchMap = mergeResearchMapWithSynthesis(baseResearchMap, synthesisStage)
  const synthesisClusters =
    synthesisStage.synthesisClusters.length > 0
      ? synthesisStage.synthesisClusters
      : buildFallbackSynthesisClusters(papers, paperFindings, researchMap)
  const synthesisConfidence =
    synthesisStage.synthesisConfidence !== "low"
      ? synthesisStage.synthesisConfidence
      : computeSynthesisConfidence(papers, paperFindings, synthesisClusters)
  const draftRrl = buildFallbackDraftFromSynthesis(
    papers,
    displayTopic,
    writingMode,
    synthesisClusters,
    synthesisConfidence
  )
  let selfCheckStage: SelfCheckStage = {
    assistantSummary: "",
    revisedConfidence: synthesisConfidence,
    qualityChecks: [],
    nextStep: "",
  }

  try {
    selfCheckStage = await selfCheckSynthesisWithAI({
      papers,
      topic: displayTopic,
      researchState,
      assistantSummary:
        synthesisStage.assistantSummary ||
        `I found ${papers.length} usable sources and built a stronger synthesis view with weighted themes, paper comparisons, and a fallback Chapter 2 draft.`,
      paperFindings,
      researchMap,
      synthesisClusters,
      synthesisConfidence,
      rrl: draftRrl,
    })
  } catch {
    selfCheckStage = {
      assistantSummary: "",
      revisedConfidence: synthesisConfidence,
      qualityChecks: [],
      nextStep: "",
    }
  }

  return finalizeGenerationResult({
    papers,
    topic,
    displayTopic,
    writingMode,
    researchState,
    researchMap,
    paperFindings,
    synthesisClusters,
    synthesisConfidence: selfCheckStage.revisedConfidence,
    qualityChecks: selfCheckStage.qualityChecks,
    assistantSummaryCandidates: [
      selfCheckStage.assistantSummary,
      synthesisStage.assistantSummary,
      `I found ${papers.length} usable sources and built a stronger synthesis view with weighted themes, paper comparisons, and a fallback Chapter 2 draft.`,
    ],
    fallbackDraft: draftRrl,
    suggestedThemes: [
      ...synthesisStage.suggestedThemes,
      ...synthesisClusters.map((cluster) => cluster.theme),
      ...researchMap.keyThemes,
    ],
    researchGaps: [
      ...synthesisStage.researchGaps,
      ...researchMap.expectedResearchGaps,
      ...interpretedEvidence.synthesisNotes,
    ],
    nextStepCandidates: [
      selfCheckStage.nextStep,
      "Review the synthesis clusters and confidence level, then add stronger direct studies if you want a tighter Chapter 2 draft.",
    ],
    usedAI: interpretedEvidence.findings.length > 0,
  })
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as GenerationRequest
    const { papers, topic, researchState, yearFrom, yearTo } = body
    const writingMode = sanitizeWritingMode(body.writingMode)
    const cleanTopic = formatTopicLabel(topic, topic)

    if (!papers || papers.length === 0 || !cleanTopic) {
      return NextResponse.json({ error: "Missing papers or topic" }, { status: 400 })
    }

    const strictValidatedPapers = papers.filter((paper) => paperPassesStrictValidation(paper, researchState))

    if (strictValidatedPapers.length < 2) {
      return NextResponse.json(
        {
          error:
            "Not enough selected papers passed strict validation for RRL generation. Choose at least 2 papers with direct or supporting evidence, non-mismatched populations, abstract-level evidence, and non-contextual relationship strength.",
          strictValidatedCount: strictValidatedPapers.length,
          selectedCount: papers.length,
        },
        { status: 400 }
      )
    }

    let result: GenerationResult

    try {
      result = await generateWithOpenAI(
        papers,
        cleanTopic,
        writingMode,
        researchState,
        yearFrom,
        yearTo
      )
    } catch {
      result = await generateFallbackRRL(papers, cleanTopic, writingMode, researchState)
    }

    return NextResponse.json(result)
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
