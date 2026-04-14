import { NextRequest, NextResponse } from "next/server"
import { createTextCompletion } from "@/lib/ai/provider"

export const runtime = "nodejs"

const MIN_STUDY_TEXT_LENGTH = 80
const MIN_CORPUS_TEXT_LENGTH = 180
const MAX_STUDY_CHARS = 8000
const MAX_CORPUS_CHARS = 120000
const MAX_SPLIT_RRL_ENTRIES = 24
const MAX_AI_RRL_ENTRIES = 12
const MAX_ENTRY_CHARS_FOR_AI = 1400
const DEBUG_LOG_PREVIEW_CHARS = 4000
const GAP_FINDER_JSON_MAX_TOKENS = 1800
const GAP_FINDER_TAGGED_MAX_TOKENS = 1400
const GAP_FINDER_AI_TIMEOUT_MS = 12000
const GAP_FINDER_FAST_MODE_ENTRY_THRESHOLD = 10
const GAP_FINDER_FAST_MODE_CORPUS_THRESHOLD = 18000

type PaperType =
  | "conceptual/background paper"
  | "system/application paper"
  | "evaluation/experimental paper"
  | "review/survey paper"
type RelevanceLevel = "direct" | "indirect/supporting" | "background only"
type EvidenceStrength = "strong" | "moderate" | "weak"
type GapType =
  | "population gap"
  | "domain gap"
  | "application gap"
  | "feature gap"
  | "context gap"
  | "evaluation gap"
  | "deployment gap"
  | "data gap"
  | "integration gap"
  | "user/setting gap"

type StructuredStudy = {
  studyFocus: string
  problemAddressed: string
  systemApplication: string
  interventionTechnology: string
  keyFeatures: string[]
  targetSetting: string
  intendedOutcomes: string[]
  evaluationMethod: string
  contextDomain: string
}

type RrlEntry = {
  id: string
  label: string
  rawText: string
  title: string
  authorsYear: string
  paperType: PaperType
  relevanceLevel: RelevanceLevel
  paperFocus: string
  problemAddressed: string
  topicApplication: string
  actualContribution: string
  proposedApproach: string
  systemMethodUsed: string
  variablesFocus: string[]
  targetSetting: string
  contextDomain: string
  evaluatedOutcome: string
  findings: string
  limitations: string
  futureDirections: string
  evaluationMethod: string
  evidenceStrength: EvidenceStrength
}

type CrossPaperSynthesis = {
  consistentlySupported: string[]
  conceptuallySuggested: string[]
  missingForProposedStudy: string[]
}

type RrlComparison = {
  rrlId: string
  rrlLabel: string
  relevanceLevel: RelevanceLevel
  alignment: string
  supports: string[]
  doesNotYetSupport: string[]
  differences: string[]
  potentialGapSignals: string[]
}

type DetectedGap = {
  type: GapType
  title: string
  explanation: string
  evidence: string
  whyItMatters: string
}

type GapFinderResponse = {
  overview: string
  studyStructure: StructuredStudy
  detectedRrlEntries: RrlEntry[]
  crossPaperSynthesis: CrossPaperSynthesis
  comparisons: RrlComparison[]
  detectedGaps: DetectedGap[]
  researchGapParagraph: string
  sourceLabel: string
  extractedCharacters: number
  usedFallback: boolean
  fallbackReason: string | null
}

type GapFinderRequest = {
  studyText?: unknown
  rrlCorpus?: unknown
}

type GapProgressStage =
  | "analyzing-study"
  | "splitting-rrl"
  | "preparing-analysis"
  | "creating-analysis"
  | "finding-gaps"
  | "completed"

type GapProgressDetails = {
  entryCount?: number
  fastMode?: boolean
  sourceLabel?: string
  usedFallback?: boolean
  retrying?: boolean
}

type GapProgressReporter = (stage: GapProgressStage, details?: GapProgressDetails) => Promise<void> | void

type StudyAxis = "application" | "problem" | "intervention" | "feature" | "setting" | "evaluation" | "outcome"

type StudyRequirementSlot = {
  key: string
  axis: StudyAxis
  text: string
  label: string
}

type StudyRequirementProfile = {
  systemApplication: string
  problemAddressed: string
  interventionTechnology: string
  targetSetting: string
  contextDomain: string
  evaluationMethod: string
  keyFeatures: string[]
  intendedOutcomes: string[]
  slots: StudyRequirementSlot[]
}

type EntryReasoningProfile = {
  entry: RrlEntry
  quantifiedFindings: string[]
  coveredSlotKeys: string[]
  suggestedSlotKeys: string[]
  matchedFeatures: string[]
  matchedOutcomes: string[]
  axisScores: Record<Exclude<StudyAxis, "feature" | "outcome">, number>
  empiricalWeight: number
  exactApplicationMatch: boolean
  exactSettingMatch: boolean
  evaluationAligned: boolean
  supportSignals: number
  directSignals: number
  recommendedRelevance: RelevanceLevel
}

type SlotCoverageState = "supported" | "suggested" | "missing"

type SlotCoverage = {
  slot: StudyRequirementSlot
  coveredBy: EntryReasoningProfile[]
  suggestedBy: EntryReasoningProfile[]
  backgroundMentions: EntryReasoningProfile[]
  evidenceSnippets: string[]
  supportWeight: number
  state: SlotCoverageState
}

type CoverageMatrix = {
  studyProfile: StudyRequirementProfile
  profiles: EntryReasoningProfile[]
  directProfiles: EntryReasoningProfile[]
  indirectProfiles: EntryReasoningProfile[]
  backgroundProfiles: EntryReasoningProfile[]
  slotCoverage: SlotCoverage[]
  quantifiedEvidence: string[]
  evidenceThemes: string[]
  settings: string[]
  exactFeatureCombinationCovered: boolean
  evaluationAligned: boolean
  exactConfigurationCovered: boolean
}

function normalizeWhitespace(value: string) {
  return value.replace(/\u0000/g, " ").replace(/\s+/g, " ").trim()
}

function normalizeParagraphWhitespace(value: string) {
  return value.replace(/\r/g, "").replace(/\t/g, " ").replace(/[ ]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim()
}

function clampText(value: string, limit: number) {
  return value.length > limit ? value.slice(0, limit) : value
}

function clipForLog(value: string, limit = DEBUG_LOG_PREVIEW_CHARS) {
  return value.length <= limit ? value : `${value.slice(0, limit)}... [truncated ${value.length - limit} chars]`
}

function logGapFinderDebug(event: string, payload: Record<string, unknown>) {
  console.info(
    `[gap-finder] ${event}`,
    JSON.stringify(payload, (_key, value) => (typeof value === "string" ? clipForLog(value) : value))
  )
}

function normalizeArray(values: unknown) {
  if (!Array.isArray(values)) return []
  return values.map((value) => (typeof value === "string" ? normalizeWhitespace(value) : "")).filter(Boolean)
}

function dedupe(values: string[]) {
  return [...new Set(values.map((value) => normalizeWhitespace(value)).filter(Boolean))]
}

function containsRejectedPlaceholder(value: string) {
  const normalized = normalizeWhitespace(value).toLowerCase()
  return (
    normalized.includes("needs ai extraction") ||
    normalized.includes("not clearly stated") ||
    normalized.includes("fallback mode") ||
    normalized.includes("not fully clear") ||
    normalized.includes("more research is needed") ||
    normalized === "proposed system or application" ||
    normalized === "target setting described in the study"
  )
}

function isAuthorLikeValue(value: string) {
  const normalized = normalizeWhitespace(value)
  return (
    /^[A-Z][A-Za-z'`-]+,\s*[A-Z](?:\.\s*)?$/.test(normalized) ||
    /^[A-Z][A-Za-z'`-]+(?:\s+[A-Z][A-Za-z'`-]+){0,2}\.?$/.test(normalized) ||
    /^[A-Z][A-Za-z'`-]+\s+et al\.\s*\((?:19|20)\d{2}\)$/.test(normalized)
  )
}

function isTitleLikeValue(value: string) {
  const normalized = normalizeWhitespace(value)
  return /\((?:19|20)\d{2}\)/.test(normalized) || /^(abstract|introduction|full size image)$/i.test(normalized)
}

function looksLikeWeakExtractedField(value: string) {
  const normalized = normalizeWhitespace(value)
  return !normalized || containsRejectedPlaceholder(normalized) || isAuthorLikeValue(normalized) || isTitleLikeValue(normalized)
}

function hasUnbalancedOpeningDelimiter(value: string) {
  const pairs: Array<[RegExp, RegExp]> = [
    [/\(/g, /\)/g],
    [/\[/g, /\]/g],
  ]
  return pairs.some(([openPattern, closePattern]) => (value.match(openPattern)?.length ?? 0) > (value.match(closePattern)?.length ?? 0))
}

function looksLikeCitationStartLine(value: string) {
  const normalized = normalizeWhitespace(value)
  if (!normalized || normalized.length < 14) return false
  const startsWithAuthorList =
    /^[\p{Lu}][\p{L}'`-]+(?:\s+[\p{Lu}][\p{L}'`-]+){0,2},\s*(?:[\p{Lu}]\.\s*)+/u.test(normalized) ||
    /^[\p{Lu}][\p{L}'`-]+(?:\s+[\p{Lu}][\p{L}'`-]+){0,2},\s*(?:[\p{Lu}]\.\s*)+(?:,\s*[\p{Lu}][\p{L}'`-]+(?:\s+[\p{Lu}][\p{L}'`-]+){0,2},\s*(?:[\p{Lu}]\.\s*)+)+/u.test(normalized)
  if (!startsWithAuthorList) return false
  if (/\((?:19|20)\d{2}(?:,[^)]+)?\)\./.test(normalized)) return true
  return /\.\s+[A-Z][A-Za-z0-9'`]/.test(normalized)
}

function looksLikeCorpusTailMarker(value: string) {
  const normalized = normalizeWhitespace(value).toLowerCase()
  return normalized === "capstone project" || normalized === "your study" || normalized === "proposed study"
}

function looksLikeFragmentaryField(value: string) {
  const normalized = normalizeWhitespace(value)
  if (!normalized) return true
  if (looksLikeWeakExtractedField(normalized)) return true
  if (hasUnbalancedOpeningDelimiter(normalized)) return true
  if (/^full size image\b/i.test(normalized)) return true
  if (/^[\p{Lu}][\p{L}'`-]+(?:\s+et al\.)?\s*\((?:19|20)\d{2}\)?$/iu.test(normalized)) return true
  if (/\bet al\.?$/i.test(normalized)) return true
  return false
}

function looksLikeFragmentaryTitle(value: string) {
  const normalized = normalizeWhitespace(value)
  if (!normalized) return true
  if (looksLikeFragmentaryField(normalized)) return true
  if (/^[a-z]/.test(normalized)) return true
  if (
    /^(?:in fact|for example|for instance|this|these|their|our|however|moreover|furthermore|finally|additionally|subsequently|therefore|thus|because|while|although|despite|unlike)\b/i.test(
      normalized
    )
  ) {
    return true
  }
  if (
    !/[:?]/.test(normalized) &&
    /\b(?:is|are|was|were|has|have|can|could|will|would|do|does|did|refers|shows|show|indicates|indicate|provides|provide|uses|use|allows|allow|remains|remain|becomes|become)\b/i.test(
      normalized
    )
  ) {
    return true
  }
  return false
}

function looksLikeWeakContextLabel(value: string) {
  const normalized = normalizeWhitespace(value).toLowerCase()
  if (!normalized) return true
  return (
    normalized === "the context" ||
    normalized.startsWith("setting implied by the reviewed excerpt") ||
    normalized.startsWith("context grounded in the study statement") ||
    normalized === "automate operations" ||
    normalized === "to drive operations" ||
    normalized === "operations" ||
    normalized === "business context" ||
    /^(?:to\s+\w+(?:\s+\w+){0,4})$/.test(normalized)
  )
}

function splitSentences(text: string) {
  const protectedText = normalizeWhitespace(text)
    .replace(/\bvs\.\b/gi, "vs")
    .replace(/\bet al\.\b/gi, "et al")
    .replace(/\bFig\.\b/g, "Fig")
    .replace(/\bpp\.\b/gi, "pp")
  return protectedText
    .replace(/\s+/g, " ")
    .split(/(?<=[.?!])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

function words(text: string) {
  return normalizeWhitespace(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3)
}

function overlapScore(a: string, b: string) {
  const aWords = new Set(words(a))
  const bWords = new Set(words(b))
  let score = 0
  for (const word of bWords) {
    if (aWords.has(word)) score += 1
  }
  return score
}

function pickBestSentence(text: string, patterns: RegExp[]) {
  const sentences = splitSentences(text)
  for (const pattern of patterns) {
    const match = sentences.find((sentence) => pattern.test(sentence))
    if (match) return match
  }
  return sentences[0] || normalizeWhitespace(text).slice(0, 240)
}

function extractPhraseAfterCue(text: string, cues: string[]) {
  const sentences = splitSentences(text)
  for (const sentence of sentences) {
    for (const cue of cues) {
      const match = sentence.match(new RegExp(`\\b${cue}\\b\\s+([^.]*)`, "i"))
      if (match?.[1]) return normalizeWhitespace(match[1])
    }
  }
  return ""
}

function extractNounLikeLabel(text: string) {
  const normalized = normalizeWhitespace(text)
  const patterns = [
    /\b([A-Z][A-Za-z0-9/&,\- ]{3,100}?(?:system|application|platform|framework|workflow|pipeline|tool|model|architecture))\b/,
    /\b(?:develop|design|implement|propose|build|create|present|introduce)\s+(?:an?\s+)?([A-Za-z0-9/&,\- ]{4,100}?(?:system|application|platform|framework|workflow|pipeline|tool|model|architecture))\b/i,
  ]
  for (const pattern of patterns) {
    const match = normalized.match(pattern)
    if (match?.[1]) return normalizeWhitespace(match[1])
  }
  return ""
}

function cleanListArtifacts(value: string) {
  return normalizeWhitespace(
    value
      .replace(/\bobjective\s*:?/gi, "")
      .replace(/\b(?:feature|features|capability|capabilities)\s*:?/gi, "")
      .replace(/\b\d+\./g, " ")
      .replace(/(?:^|\s)[a-z](?=\s|$)/gi, " ")
      .replace(/\b[a-z]\.\s*/gi, " ")
      .replace(/\b(?:into|to|with)\s+the\b/gi, "")
      .replace(/\b(?:into|to|with)\b$/gi, "")
      .replace(/[;:]+/g, " ")
  )
}

function isCitationLikeSentence(sentence: string) {
  const normalized = normalizeWhitespace(sentence)
  if (!normalized) return true
  if (/^[A-Z][A-Za-z'`-]+,\s*[A-Z]/.test(normalized) && /\((?:19|20)\d{2}\)/.test(normalized)) return true
  if (/^(abstract|introduction|capstone project)$/i.test(normalized)) return true
  if (normalized.length < 40 && /^[A-Z][A-Za-z'`-]+(?:\s+[A-Z][A-Za-z'`-]+)*\.?$/.test(normalized)) return true
  return false
}

function extractContentBody(text: string) {
  const rawLines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)

  const abstractIndex = rawLines.findIndex((line) => /^(abstract|abstract:|summary)$/i.test(line))
  const lines = abstractIndex >= 0 ? rawLines.slice(abstractIndex + 1) : rawLines

  const kept = lines.filter((line, index) => {
    if (index === 0 && (/\((?:19|20)\d{2}\)/.test(line) || looksLikeCitationStartLine(line))) return false
    if (/^(abstract|introduction)$/i.test(line)) return false
    if (/^full size image$/i.test(line)) return false
    if (/^footnote$/i.test(line)) return false
    return true
  })

  return normalizeParagraphWhitespace(kept.join("\n"))
}

function extractTitleFromCitation(text: string) {
  const joined = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(" ")
    .trim()

  const citationLead = joined.match(
    /^([\p{Lu}][\p{L}'`-]+(?:\s+[\p{Lu}][\p{L}'`-]+){0,2},\s*(?:[\p{Lu}]\.\s*)+(?:,\s*(?:[\p{Lu}][\p{L}'`-]+(?:\s+[\p{Lu}][\p{L}'`-]+){0,2},\s*(?:[\p{Lu}]\.\s*)+|&\s*[\p{Lu}][\p{L}'`-]+(?:\s+[\p{Lu}][\p{L}'`-]+){0,2},\s*(?:[\p{Lu}]\.\s*)+))*)(.*)$/iu
  )
  if (!citationLead?.[2]) return ""

  const remainder = normalizeWhitespace(citationLead[2].replace(/^\((?:19|20)\d{2}(?:,[^)]+)?\)\.\s*/i, ""))
  if (!remainder) return ""

  const candidate =
    remainder.match(/^(.+?)(?=\.\s+(?:Abstract|ABSTRACT|In\b|arXiv\b|Journal\b|International\b)|\.$|$)/)?.[1] ?? remainder

  return normalizeWhitespace(candidate.replace(/\.$/, ""))
}

function extractFallbackEntryTitle(text: string, index: number) {
  const citationTitle = extractTitleFromCitation(text)
  if (citationTitle && !looksLikeFragmentaryTitle(citationTitle)) return citationTitle
  const nounLikeLabel = extractNounLikeLabel(text)
  if (nounLikeLabel && !looksLikeFragmentaryTitle(nounLikeLabel)) return nounLikeLabel
  return `Detected study ${index + 1}`
}

function splitListPhrase(value: string) {
  return dedupe(
    value
      .split(/,| and |;|\//i)
      .map((item) => cleanListArtifacts(item))
      .filter((item) => item.length > 3)
  )
}

function isWeakStudyFeature(value: string) {
  const normalized = cleanListArtifacts(value).toLowerCase()
  const wordCount = normalized.split(/\s+/).filter(Boolean).length
  return (
    normalized.length < 8 ||
    wordCount < 2 ||
    /^(?:feature|features|capability|capabilities|function|functions|system|study|objective)$/.test(normalized) ||
    normalized.includes("limitations of the current system")
  )
}

function normalizeStudyFeature(value: string) {
  const cleaned = cleanListArtifacts(value)
    .replace(/\//g, " or ")
    .replace(/\s+-\s+/g, "-")
  return normalizeWhitespace(cleaned)
}

function normalizeStudyApplication(value: string) {
  return normalizeWhitespace(
    value
      .replace(/^\s*\d+\s*[.)-]?\s*/i, "")
      .replace(/^\s*objective\s*\d+\s*[:.)-]?\s*/i, "")
      .replace(/^\b(?:into|to|with|for)\s+the\s+/i, "")
      .replace(/^\b(?:into|to|with|for)\s+/i, "")
      .replace(/\bwith\s+([A-Za-z0-9/&-]+)\s+with\b/gi, "with $1 and ")
  )
}

function looksLikeObjectiveClause(value: string) {
  const normalized = normalizeStudyApplication(value).toLowerCase()
  if (!normalized) return false
  return (
    /^(?:to\s+)?(?:identify|determine|evaluate|assess|analyze|examine|investigate|explore|improve|enhance|integrate|adapt)\b/.test(normalized) ||
    normalized.includes("feature limitations of the current system") ||
    normalized.includes("current system") && !/\b(system|application|dashboard|platform|portal|tool)\b/.test(normalized.split(/\s+/).slice(0, 5).join(" "))
  )
}

function looksLikeGenericSystemReference(value: string) {
  const normalized = normalizeStudyApplication(value).toLowerCase()
  if (!normalized) return false
  return /^(?:the\s+)?(?:developed|proposed|current|existing|present|new)\s+(?:system|application|dashboard|platform|portal|tool)$/.test(normalized)
}

function normalizeStudySystemLabel(value: string) {
  const normalized = normalizeStudyApplication(value)
  if (!normalized || looksLikeObjectiveClause(normalized) || looksLikeGenericSystemReference(normalized) || looksLikeWeakExtractedField(normalized)) return ""
  return normalized
}

function scoreStudySystemCandidate(value: string) {
  const raw = normalizeWhitespace(value)
  const normalized = normalizeStudySystemLabel(value)
  if (!normalized) return -1
  let score = 0
  const wordCount = normalized.split(/\s+/).filter(Boolean).length
  if (/\b(system|application|dashboard|platform|portal|tool|framework|workflow|pipeline|architecture)\b$/i.test(normalized)) score += 4
  if (/\b(system|application|dashboard|platform|portal|tool|framework|workflow|pipeline|architecture)\b/i.test(normalized)) score += 2
  if (/\b(?:with|and|management|information|monitoring|inventory|retrieval|generation)\b/i.test(normalized)) score += 1
  if (/[A-Z]{2,}/.test(normalized)) score += 1
  score += Math.min(4, Math.max(0, wordCount - 2))
  if (/^(?:the|a|an|proposed|current|existing)\b/i.test(normalized)) score -= 2
  if (/^\d+\s*[.)-]?\s*to\b/i.test(raw) || /^\d+\s*[.)-]?\s*/.test(raw)) score -= 6
  if (/^(?:to\s+)?(?:identify|determine|evaluate|assess|analyze|examine|investigate|explore|improve|enhance|integrate|adapt)\b/i.test(raw)) score -= 5
  if (wordCount < 3) score -= 1
  return score
}

function extractSystemLabelFromObjectiveLine(value: string) {
  const line = normalizeWhitespace(value)
  const match =
    line.match(
      /^(?:\d+\s*[.)-]?\s*)?(?:to\s+)?(?:identify|determine|evaluate|assess|analyze|examine|investigate|explore|improve|enhance|integrate|adapt)\b[^.]{0,120}?\b(?:into|for|within|in)\s+(?:the\s+)?([A-Za-z0-9/&,\- ]{4,140}?(?:system|application|dashboard|platform|portal|tool|framework|workflow|pipeline|architecture))\b/i
    ) ||
    line.match(
      /^(?:\d+\s*[.)-]?\s*)?(?:to\s+)?(?:identify|determine|evaluate|assess|analyze|examine|investigate|explore|improve|enhance|integrate|adapt)\b[^.]{0,120}?\b([A-Za-z0-9/&,\- ]{4,140}?(?:system|application|dashboard|platform|portal|tool|framework|workflow|pipeline|architecture))\b/i
    )
  return normalizeStudySystemLabel(match?.[1] ?? "")
}

function getStudyCandidateLines(text: string) {
  const rawLines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)

  const merged: string[] = []
  let buffer = ""

  for (const line of rawLines) {
    const startsNewBlock =
      /^objective\s*:?\s*$/i.test(line) ||
      /^\d+\s*[.)-]?\s+/.test(line) ||
      /^[a-z]\.\s+/i.test(line) ||
      /^(abstract|introduction|capstone project)$/i.test(line)

    if (!buffer) {
      buffer = line
      continue
    }

    const bufferEndsSentence = /[.?!;:]$/.test(buffer)
    const continuationLine = !startsNewBlock && !bufferEndsSentence && line.length <= 100

    if (continuationLine) {
      buffer = `${buffer} ${line}`
      continue
    }

    merged.push(buffer)
    buffer = line
  }

  if (buffer) merged.push(buffer)
  return merged
}

function extractLeadingStudyHeader(text: string) {
  const lines = getStudyCandidateLines(text)

  const headerLines: string[] = []
  for (const line of lines) {
    if (/\((?:19|20)\d{2}\)/.test(line) || /^(abstract|introduction|capstone project)$/i.test(line)) break
    if (/^objective\s*:?\s*$/i.test(line)) continue
    if (line.length > 140 || /[.?!:]$/.test(line)) {
      if (headerLines.length > 0) break
      continue
    }
    headerLines.push(line)
    if (headerLines.length >= 3) break
  }

  if (headerLines.length === 0) return ""
  return normalizeStudySystemLabel(headerLines.join(" "))
}

function hasQuantifiedResult(sentence: string) {
  return (
    /\b\d+(?:\.\d+)?%\b/.test(sentence) ||
    /\b\d+(?:\.\d+)?\s*(?:vs\.?|versus)\s*\d+(?:\.\d+)?\b/i.test(sentence) ||
    /\b\d+\s+out of\s+\d+\b/i.test(sentence)
  )
}

function normalizeSettingCandidate(value: string) {
  const candidate = normalizeWhitespace(
    value
      .replace(/^(?:in|for|within|across)\s+(?:the\s+)?/i, "")
      .replace(/^(?:application|setting|context|domain)\s+(?:of|for)\s+/i, "")
      .replace(/^[,;:. -]+|[,;:. -]+$/g, "")
  )
  if (!candidate || looksLikeWeakContextLabel(candidate)) return ""
  if (candidate.length < 4 || candidate.length > 120) return ""
  const firstWord = candidate.split(/\s+/)[0]?.toLowerCase() ?? ""
  if (/^[a-z]+\s+operations$/i.test(candidate) && /(ate|fy|ize|ing)$/.test(firstWord)) {
    return ""
  }
  return candidate
}

function looksTruncatedFinding(value: string) {
  const normalized = normalizeWhitespace(value)
  if (!normalized) return true
  return (
    /^[)\]}\d.%\s,;-]/.test(normalized) ||
    !/[A-Za-z]{3,}/.test(normalized.slice(0, 18)) ||
    (!/[.?!]$/.test(normalized) && normalized.length < 50)
  )
}

function extractStudyApplication(text: string) {
  const lines = getStudyCandidateLines(text)

  const candidates: string[] = []
  const headerCandidate = extractLeadingStudyHeader(text)
  if (headerCandidate) candidates.push(headerCandidate)

  for (const line of lines) {
    const objectiveCandidate = extractSystemLabelFromObjectiveLine(line)
    if (objectiveCandidate) {
      candidates.push(objectiveCandidate)
      continue
    }
    if (/^\d+\s*[.)-]?\s*to\b/i.test(line) || looksLikeObjectiveClause(line)) {
      continue
    }
    const matches = [
      ...Array.from(
        line.matchAll(
          /\b(?:existing|current|proposed)\s+(?:or\s+the\s+current\s+)?system(?:\s+used(?:\s+by\s+[A-Za-z0-9,&.\- ]+)?)?\s+(?:is|as)\s+([A-Za-z0-9/&,\- ]{4,140}?(?:system|application|dashboard|platform|portal|tool|framework|workflow|pipeline|architecture))\b/gi
        )
      ).map((match) => match[1] ?? ""),
      ...Array.from(
        line.matchAll(/\b([A-Za-z0-9/&,\- ]{4,140}?(?:system|application|dashboard|platform|portal|tool|framework|workflow|pipeline|architecture))\b/gi)
      ).map((match) => match[1] ?? ""),
    ]
    candidates.push(...matches)
  }

  candidates.push(extractNounLikeLabel(text))

  const ranked = dedupe(candidates.map(normalizeStudyApplication))
    .map((candidate) => ({ candidate, score: scoreStudySystemCandidate(candidate) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score || b.candidate.length - a.candidate.length)

  return ranked[0]?.candidate ?? ""
}

function deriveSettingFromSystemApplication(systemApplication: string) {
  const normalized = normalizeStudySystemLabel(systemApplication)
  if (!normalized) return ""
  const derived = normalizeWhitespace(
    normalized
      .replace(/\b(system|application|dashboard|platform|portal|tool|framework|workflow|pipeline|architecture)\b$/i, "")
      .replace(/\bwith\b/gi, "and")
  )
  return derived.length >= 6 ? derived : ""
}

function extractStudyFeatureCandidates(text: string) {
  const normalized = normalizeWhitespace(text)
  const bulletLines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => /^[-*]\s+|^[a-z]\.\s+|^\d+\s*[.)-]?\s+/.test(line))
    .map((line) => cleanListArtifacts(line.replace(/^[-*]\s+|^[a-z]\.\s+|^\d+\s*[.)-]?\s+/, "")))
    .filter((line) => line.length > 4 && !looksLikeObjectiveClause(line))
  const candidateMatches = [
    ...Array.from(normalized.matchAll(/\b(?:provide|provides|with|including|features?|capabilities?)\b([^.]{0,220})/gi)).map((match) => match[1] ?? ""),
    ...bulletLines,
  ]
  return dedupe(candidateMatches.flatMap((value) => splitListPhrase(value).map(normalizeStudyFeature)))
    .filter((value) => !isWeakStudyFeature(value))
    .slice(0, 8)
}

function extractTopicApplication(text: string) {
  const body = extractContentBody(text)
  const phrase =
    extractPhraseAfterCue(body, ["understanding of", "use of", "application of", "role of"]) ||
    extractPhraseAfterCue(body, ["explores", "investigates", "examines", "reviews", "presents", "proposes", "develops", "introduces"]) ||
    extractPhraseAfterCue(body, ["focuses on", "centers on"]) ||
    extractNounLikeLabel(body)
  const normalizedPhrase = normalizeWhitespace(phrase)
  if (
    normalizedPhrase &&
    !isAuthorLikeValue(normalizedPhrase) &&
    !isTitleLikeValue(normalizedPhrase) &&
    !looksLikeFragmentaryField(normalizedPhrase)
  ) {
    return clampText(normalizedPhrase, 140)
  }
  return ""
}

function extractSettingLabel(text: string) {
  const body = extractContentBody(text) || text
  const directCandidates = dedupe(
    [
      ...Array.from(
        body.matchAll(
          /\b(?:in|for|within|across)\s+(?:the\s+)?([A-Za-z][A-Za-z0-9,\- ]{3,100}?(?:operations|environment|environments|setting|domain|industry|organization|institution|context|management|modeling|resilience|workflows?|platforms?|networks?|systems?|databases?|support|reasoning|forecasting|analytics?|planning|governance|accounting))\b/gi
        )
      ).map((match) => match[1] ?? ""),
      ...Array.from(
        body.matchAll(
          /\b(?:context|setting|environment|domain)\s+(?:of|for)\s+([A-Za-z][A-Za-z0-9,\- ]{3,100})\b/gi
        )
      ).map((match) => match[1] ?? ""),
    ]
      .map(normalizeSettingCandidate)
      .filter(Boolean)
  )
  if (directCandidates[0]) return directCandidates[0]
  const sentence = pickBestSentence(body, [
    /\b(in|for|within|across)\b.*\b(setting|environment|environments|operations|domain|industry|organization|institution|resilience|management|modeling|workflows?|networks?|systems?|contexts?|support|reasoning|forecasting|analytics?|planning|governance|accounting)\b/i,
    /\b(?:context|setting|environment|domain)\s+(?:of|for)\b/i,
  ])
  const matchCandidates = [
    sentence.match(
      /\b(?:for|in|within|across)\s+(?:the\s+)?([A-Za-z][A-Za-z0-9,\- ]{3,100}?(?:operations|environment|environments|setting|domain|industry|organization|institution|context|management|modeling|resilience|workflows?|platforms?|networks?|systems?|databases?|support|reasoning|forecasting|analytics?|planning|governance|accounting))\b/i
    )?.[1] ?? "",
    sentence.match(
      /\b(?:context|setting|environment|domain)\s+(?:of|for)\s+([A-Za-z][A-Za-z0-9,\- ]{3,100})\b/i
    )?.[1] ?? "",
  ]
  const candidate = matchCandidates.map(normalizeSettingCandidate).find(Boolean)
  return candidate ?? ""
}

function extractFeatureCandidates(text: string) {
  const body = extractContentBody(text) || text
  const normalized = normalizeWhitespace(body)
  const explicit = normalized.match(/\b(?:features?|modules?|functions?|capabilities?|includes?|supports?|components?)\b[^.]{0,180}/gi) ?? []
  const inferred = splitSentences(body)
    .filter((sentence) => /\b(recommend|alert|track|monitor|forecast|compare|analy[sz]e|retrieve|route|rank|suggest|replenish)\b/i.test(sentence))
    .map((sentence) => normalizeWhitespace(sentence.replace(/\.$/, "")))
  return dedupe([
    ...explicit.map((value) =>
      normalizeWhitespace(value.replace(/^\b(?:features?|modules?|functions?|capabilities?|includes?|supports?)\b/i, "").replace(/^[:\s-]+/, ""))
    ),
    ...inferred,
  ])
    .filter((value) => value.length > 4)
    .slice(0, 8)
}

function extractOutcomeCandidates(text: string) {
  const body = extractContentBody(text) || text
  const explicit = splitSentences(body).filter((sentence) =>
    /\b(improve|increase|reduce|optimi[sz]e|support|enhance|faster|better|more accurate|more reliable)\b/i.test(sentence)
  )
  return dedupe(explicit.map((value) => cleanListArtifacts(value.replace(/\.$/, "")))).slice(0, 8)
}

function guessTechnology(text: string) {
  const normalized = normalizeWhitespace(text)
  if (/\bgraph\s*rag\b|\bgraphrag\b|\bgraph-based rag\b/i.test(normalized)) return "GraphRAG architecture"
  if ((/\brag\b|retrieval-augmented generation/i.test(normalized)) && /\b(multi-agent|agentic|agent-based)\b/i.test(normalized)) {
    return "multi-agent RAG workflow"
  }
  if ((/\brag\b|retrieval-augmented generation/i.test(normalized)) && /\b(question answering|qa)\b/i.test(normalized)) {
    return "RAG-driven question answering architecture"
  }
  if ((/\brag\b|retrieval-augmented generation/i.test(normalized)) && /\b(decision support|recommendation)\b/i.test(normalized)) {
    return "retrieval-augmented decision support"
  }
  if (/\brag\b|retrieval-augmented generation|retrieval augmented generation/i.test(normalized)) return "RAG integration"
  const match =
    normalized.match(/\b(?:web-based|mobile|cloud-based|desktop|barcode|qr code|rfid|database-driven|automated|computerized|online|multi-agent|agent-based|graph-based)\b[^.:\n]{0,100}/i) ||
    normalized.match(/\b(?:architecture|framework|pipeline|workflow)\b[^.:\n]{0,100}/i)
  return match?.[0]?.trim() || extractNounLikeLabel(text) || "Digital system approach"
}

function classifyPaperType(rawText: string): PaperType {
  const lower = normalizeWhitespace(rawText).toLowerCase()
  if (/\b(systematic review|literature review|review paper|survey paper|review of)\b/.test(lower)) return "review/survey paper"
  if (/\b(experiment|experimental|benchmark|evaluation|accuracy|validated|usability test|performance|questionnaire|test results|outperform|compared to baseline|helpful answers|precision increasing|experiments demonstrate|reduction in unhelpful responses)\b/.test(lower)) {
    return "evaluation/experimental paper"
  }
  if (
    /\b(prototype|implemented|implementation|deployed|deployment|built|developed|designed|develops and evaluates|implemented system|introduce a novel|orchestrating three specialized agents)\b/.test(lower) &&
    /\b(architecture|framework|platform|system|application|workflow|pipeline|methodology)\b/.test(lower)
  ) {
    return "system/application paper"
  }
  return "conceptual/background paper"
}

function classifyEvidenceStrength(rawText: string): EvidenceStrength {
  const lower = normalizeWhitespace(rawText).toLowerCase()
  const quantified = hasQuantifiedResult(rawText)
  const strongSignals = [
    "accuracy",
    "benchmark",
    "performance",
    "validated",
    "evaluation",
    "results showed",
    "results demonstrate",
    "experiments demonstrate",
    "questionnaire",
    "usability",
    "outperform",
    "helpful answers",
    "unhelpful responses",
    "relevancy",
    "faithfulness",
    "precision",
    "rrmse",
    "ground truth",
    "compared to baseline",
  ]
  const moderateSignals = ["case study", "prototype", "pilot", "implemented", "demonstrated", "tested", "feasibility study", "practical use cases"]
  const strongCount = strongSignals.filter((signal) => lower.includes(signal)).length
  const moderateCount = moderateSignals.filter((signal) => lower.includes(signal)).length
  const resultVerbs = /\b(results?|experiments?|evaluation|outperform|improv|reduc|increase|achiev|validated?)\b/.test(lower)
  if (quantified && (strongCount >= 1 || moderateCount >= 1 || resultVerbs)) return "strong"
  if (strongCount >= 2) return "strong"
  if (strongCount >= 1 || moderateCount >= 1 || quantified) return "moderate"
  return "weak"
}

function extractContributionSentence(text: string) {
  const body = extractContentBody(text) || text
  return pickBestSentence(body, [
    /\b(proposes|presents|develops|introduces|implements|designs|describes|explores|investigates|reviews)\b/i,
    /\b(this study|the study|this paper|the paper|this thesis|the chapter)\b/i,
  ])
}

function extractFindingSentence(text: string) {
  const body = extractContentBody(text) || text
  const sentences = splitSentences(body).filter((sentence) => !isCitationLikeSentence(sentence))
  const explicitFinding = sentences.find((sentence) => /\b(findings? from our study|serve as a foundation|results demonstrate|evaluation results indicate)\b/i.test(sentence))
  if (explicitFinding) return explicitFinding
  const scored = sentences
    .map((sentence) => {
      let score = 0
      if (hasQuantifiedResult(sentence)) score += 8
      if (/\b(results?|findings?|showed|revealed|demonstrated|indicated)\b/i.test(sentence)) score += 5
      if (/\b(improved|reduced|increased|enhanced|optimized|achieved|outperformed|validated)\b/i.test(sentence)) score += 4
      if (/\b(accuracy|efficiency|performance|usability|usefulness|satisfaction|time|cost)\b/i.test(sentence)) score += 3
      if (/\b(helpful answers|unhelpful responses|precision|relevancy|faithfulness|rrmse|accuracy)\b/i.test(sentence)) score += 3
      if (/\b(contributes to an understanding|provides guidance|serves as a foundation)\b/i.test(sentence)) score += 3
      if (/\b(system|application|platform|model|framework)\b/i.test(sentence)) score += 1
      return { sentence, score }
    })
    .sort((a, b) => b.score - a.score)
  if (scored[0]?.score) return scored[0].sentence
  return extractContributionSentence(body) || sentences[0] || normalizeWhitespace(body).slice(0, 280)
}

function extractFutureDirections(text: string) {
  const normalized = normalizeWhitespace(text)
  const match =
    normalized.match(/\b(?:future work|future research|further research|further work)\b[^.]{0,180}\./i) ||
    normalized.match(/\b(?:should be extended|can be extended|could be extended|remain[s]? for future)\b[^.]{0,180}\./i)
  return match?.[0] || "Future directions are implied through the study's remaining scope and limitations."
}

function extractAuthorsYear(text: string) {
  const normalized = normalizeWhitespace(text)
  const patterns = [
    /\b([A-Z][A-Za-z'`-]+(?:,\s*[A-Z]\.)?(?:\s*(?:and|&)\s*[A-Z][A-Za-z'`-]+(?:,\s*[A-Z]\.)?)?)\s*\(((?:19|20)\d{2})\)/,
    /\b([A-Z][A-Za-z'`-]+(?:\s+et al\.)?)\s*\(((?:19|20)\d{2})\)/,
    /\b([A-Z][A-Za-z'`-]+(?:,\s*[A-Z]\.)?(?:,\s*[A-Z][A-Za-z'`-]+(?:,\s*[A-Z]\.)?)?)\.\s*\(((?:19|20)\d{2})\)\./,
  ]
  for (const pattern of patterns) {
    const match = normalized.match(pattern)
    if (match?.[1] && match?.[2]) return `${normalizeWhitespace(match[1])} (${match[2]})`
  }
  const yearMatch = normalized.match(/\b((?:19|20)\d{2})\b/)
  if (yearMatch) return `Year noted: ${yearMatch[1]}`
  return "Author-year not explicit in excerpt"
}

function extractProblemCandidate(text: string) {
  const body = extractContentBody(text) || text
  return (
    extractPhraseAfterCue(body, ["addresses", "focuses on", "aims to address", "targets", "seeks to solve"]) ||
    pickBestSentence(body, [/\b(problem|challenge|issue|gap|need)\b/i, /\b(improve|support|reduce|optimi[sz]e)\b/i])
  )
}

function extractApproachCandidate(text: string) {
  const body = extractContentBody(text) || text
  return (
    extractPhraseAfterCue(body, ["proposes", "presents", "introduces", "implements", "develops", "designs", "uses", "evaluates"]) ||
    pickBestSentence(body, [/\b(proposes|presents|introduces|implements|develops|designs|uses|adopts|evaluates)\b/i])
  )
}

function extractEvaluationMethod(text: string, paperType?: PaperType) {
  const body = extractContentBody(text) || text
  const sentence = pickBestSentence(body, [
    /\b(questionnaire|survey|usability|usefulness|use\b|benchmark|experiment|case study|evaluation|testing|validated|interview|ragas|ground truth|metrics?)\b/i,
  ])
  const match = sentence.match(
    /\b(USE questionnaire|questionnaire|survey|usability testing|user testing|benchmark evaluation|experimental evaluation|case study|interview-based evaluation|performance evaluation|RAGAS framework|ground-truth comparison)\b/i
  )
  if (match?.[0]) return normalizeWhitespace(match[0])
  if (!isCitationLikeSentence(sentence) && /\b(questionnaire|survey|usability|benchmark|experiment|case study|evaluation|testing|validated|interview|ragas|metrics?)\b/i.test(sentence)) {
    return normalizeWhitespace(sentence)
  }
  if (paperType === "review/survey paper") return "Review-based analysis"
  if (paperType === "conceptual/background paper") return "Conceptual or background discussion without explicit empirical evaluation"
  return "Evaluation method inferred from the excerpt but not explicitly named"
}

function inferStudyStructure(studyText: string): StructuredStudy {
  const normalized = normalizeParagraphWhitespace(studyText)
  const systemApplication = normalizeStudySystemLabel(extractStudyApplication(normalized) || extractNounLikeLabel(normalized))
  const studyFocus = systemApplication || extractContributionSentence(normalized) || normalizeWhitespace(normalized).slice(0, 180)
  const problemAddressed = extractProblemCandidate(normalized)
  const interventionTechnology = guessTechnology(normalized)
  const keyFeatures = extractStudyFeatureCandidates(normalized)
  const fallbackFeatures = extractFeatureCandidates(normalized).map(normalizeStudyFeature).filter((item) => !isWeakStudyFeature(item))
  const targetSetting = extractSettingLabel(normalized) || deriveSettingFromSystemApplication(systemApplication) || "Target setting described in the study"
  const intendedOutcomes = extractOutcomeCandidates(normalized).filter((item) => !/^objective\b/i.test(item) && item.length > 12)
  const evaluationMethod = extractEvaluationMethod(normalized)
  return {
    studyFocus: studyFocus || systemApplication,
    problemAddressed: problemAddressed || "The study addresses a practical or research need described in the proposed study statement.",
    systemApplication: systemApplication || "Proposed system or application",
    interventionTechnology: interventionTechnology || "Technology approach stated in the study",
    keyFeatures:
      keyFeatures.length > 0
        ? keyFeatures
        : fallbackFeatures.length > 0
          ? fallbackFeatures
          : [extractApproachCandidate(normalized) || "Core system functions described in the study"],
    targetSetting: targetSetting || "Target setting described in the study",
    intendedOutcomes:
      intendedOutcomes.length > 0
        ? intendedOutcomes
        : [cleanListArtifacts(pickBestSentence(normalized, [/\b(improve|support|reduce|optimi[sz]e|enhance|visibility|coordination|accuracy|reliability)\b/i]))],
    evaluationMethod:
      /\bquestionnaire\b/i.test(evaluationMethod) && /\buse\b/i.test(normalized)
        ? "USE questionnaire"
        : evaluationMethod || "Evaluation approach described in the study",
    contextDomain: targetSetting || "Context grounded in the study statement",
  }
}

function classifyRelevanceLevel(entry: RrlEntry, study: StructuredStudy): RelevanceLevel {
  return buildEntryReasoningProfile(entry, buildStudyRequirementProfile(study)).recommendedRelevance
}

function inferRrlEntry(rawText: string, index: number, study: StructuredStudy): RrlEntry {
  const normalized = normalizeParagraphWhitespace(rawText)
  const title = extractFallbackEntryTitle(normalized, index)
  const body = extractContentBody(normalized)
  const paperType = classifyPaperType(body || normalized)
  const paperFocus = extractContributionSentence(body || normalized)
  const problemAddressed = extractProblemCandidate(body || normalized)
  const proposedApproach = extractApproachCandidate(body || normalized)
  const targetSetting = extractSettingLabel(body || normalized) || "Setting implied by the reviewed excerpt"
  const findings = extractFindingSentence(body || normalized)
  const actualContribution = extractContributionSentence(body || normalized)
  const features = extractFeatureCandidates(body || normalized)
  const topicApplication = extractTopicApplication(body || normalized) || paperFocus || actualContribution
  const evaluationMethod = extractEvaluationMethod(body || normalized, paperType)
  const entry: RrlEntry = {
    id: `rrl-${index + 1}`,
    label: `RRL ${index + 1}`,
    rawText: normalized,
    title,
    authorsYear: extractAuthorsYear(normalized),
    paperType,
    relevanceLevel: "background only",
    paperFocus: paperFocus || title,
    problemAddressed: problemAddressed || paperFocus || title,
    topicApplication: looksLikeWeakExtractedField(topicApplication) ? actualContribution || paperFocus || "Reviewed paper focus" : topicApplication,
    actualContribution: actualContribution || paperFocus || title,
    proposedApproach: proposedApproach || paperFocus || "Approach inferred from the excerpt",
    systemMethodUsed: guessTechnology(body || normalized),
    variablesFocus: features.length > 0 ? features : [paperFocus || title],
    targetSetting,
    contextDomain: targetSetting,
    evaluatedOutcome: findings,
    findings: looksLikeWeakExtractedField(findings) ? actualContribution || paperFocus || "Contribution inferred from the reviewed excerpt" : findings,
    limitations:
      pickBestSentence(body || normalized, [/\b(limit(?:ation)?s?|constraint|challenge|shortcoming)\b/i, /\bhowever|although|despite\b/i]) ||
      "The excerpt does not foreground limitations, so remaining scope is inferred conservatively.",
    futureDirections: extractFutureDirections(body || normalized),
    evaluationMethod:
      looksLikeWeakExtractedField(evaluationMethod) && paperType !== "evaluation/experimental paper"
        ? paperType === "review/survey paper"
          ? "Review-based analysis"
          : "Conceptual or background discussion without explicit empirical evaluation"
        : evaluationMethod,
    evidenceStrength: classifyEvidenceStrength(body || normalized),
  }
  entry.relevanceLevel = classifyRelevanceLevel(entry, study)
  return entry
}

function sanitizeStudyStructure(value: unknown, fallback: StructuredStudy): StructuredStudy {
  if (!value || typeof value !== "object") return fallback
  const record = value as Record<string, unknown>
  const keyFeatures = dedupe(normalizeArray(record.keyFeatures).map(normalizeStudyFeature).filter((item) => !isWeakStudyFeature(item)))
  const intendedOutcomes = dedupe(normalizeArray(record.intendedOutcomes))
  const evaluationMethodCandidate =
    typeof record.evaluationMethod === "string" && !containsRejectedPlaceholder(record.evaluationMethod)
      ? normalizeWhitespace(record.evaluationMethod)
      : fallback.evaluationMethod
  return {
    studyFocus: typeof record.studyFocus === "string" && !containsRejectedPlaceholder(record.studyFocus) ? normalizeWhitespace(record.studyFocus) : fallback.studyFocus,
    problemAddressed:
      typeof record.problemAddressed === "string" && !containsRejectedPlaceholder(record.problemAddressed)
        ? normalizeWhitespace(record.problemAddressed)
        : fallback.problemAddressed,
    systemApplication:
      typeof record.systemApplication === "string" &&
      !containsRejectedPlaceholder(record.systemApplication) &&
      !looksLikeGenericSystemReference(record.systemApplication)
        ? normalizeStudySystemLabel(record.systemApplication) || fallback.systemApplication
        : fallback.systemApplication,
    interventionTechnology:
      typeof record.interventionTechnology === "string" && !containsRejectedPlaceholder(record.interventionTechnology)
        ? normalizeWhitespace(record.interventionTechnology)
        : fallback.interventionTechnology,
    keyFeatures: keyFeatures.length > 0 ? keyFeatures : fallback.keyFeatures,
    targetSetting:
      typeof record.targetSetting === "string" && !containsRejectedPlaceholder(record.targetSetting) && !looksLikeWeakContextLabel(record.targetSetting)
        ? normalizeWhitespace(record.targetSetting)
        : fallback.targetSetting,
    intendedOutcomes: intendedOutcomes.length > 0 ? intendedOutcomes : fallback.intendedOutcomes,
    evaluationMethod: /\bquestionnaire\b/i.test(evaluationMethodCandidate) && /\buse\b/i.test(`${evaluationMethodCandidate} ${fallback.evaluationMethod}`) ? "USE questionnaire" : evaluationMethodCandidate,
    contextDomain:
      typeof record.contextDomain === "string" && !containsRejectedPlaceholder(record.contextDomain) && !looksLikeWeakContextLabel(record.contextDomain)
        ? normalizeWhitespace(record.contextDomain)
        : fallback.contextDomain,
  }
}

function paperTypeScore(value: PaperType) {
  switch (value) {
    case "evaluation/experimental paper":
      return 3
    case "system/application paper":
      return 2
    case "review/survey paper":
      return 1
    default:
      return 0
  }
}

function evidenceStrengthScore(value: EvidenceStrength) {
  switch (value) {
    case "strong":
      return 2
    case "moderate":
      return 1
    default:
      return 0
  }
}

function relevanceLevelScore(value: RelevanceLevel) {
  switch (value) {
    case "direct":
      return 2
    case "indirect/supporting":
      return 1
    default:
      return 0
  }
}

function joinWithConjunction(values: string[], conjunction = "and") {
  const items = dedupe(values).filter(Boolean)
  if (items.length === 0) return ""
  if (items.length === 1) return items[0]
  if (items.length === 2) return `${items[0]} ${conjunction} ${items[1]}`
  return `${items.slice(0, -1).join(", ")}, ${conjunction} ${items[items.length - 1]}`
}

function bestOverlapAcrossTexts(sourceParts: string[], targetParts: string[]) {
  const sources = sourceParts.map((value) => normalizeWhitespace(value)).filter(Boolean)
  const targets = targetParts.map((value) => normalizeWhitespace(value)).filter(Boolean)
  let best = 0
  for (const source of sources) {
    for (const target of targets) {
      best = Math.max(best, overlapScore(source, target))
    }
  }
  return best
}

function selectEntryEvidenceSnippet(entry: Pick<RrlEntry, "findings" | "actualContribution" | "evaluatedOutcome">) {
  if (hasQuantifiedResult(entry.findings)) return entry.findings
  if (!looksLikeWeakExtractedField(entry.evaluatedOutcome)) return entry.evaluatedOutcome
  if (!looksLikeWeakExtractedField(entry.actualContribution)) return entry.actualContribution
  return entry.findings
}

function extractQuantifiedFindings(entry: RrlEntry, limit = 3) {
  return dedupe(
    splitSentences([entry.findings, entry.evaluatedOutcome, extractContentBody(entry.rawText)].filter(Boolean).join(" "))
      .filter((sentence) => hasQuantifiedResult(sentence))
      .sort((a, b) => {
        const score = (value: string) => {
          let total = 0
          if (/\b(results?|experiments?|evaluation|outperform|improv|reduc|increase|achiev|validated?)\b/i.test(value)) total += 3
          if (/\b(relevancy|helpful answers?|unhelpful responses?|accuracy|precision|faithfulness|usability|usefulness|satisfaction|performance|efficiency|resolution time|workload|rrmse|baseline)\b/i.test(value)) total += 2
          if (hasQuantifiedResult(value)) total += 4
          return total
        }
        return score(b) - score(a)
      })
      .slice(0, limit)
  )
}

function extractOutcomeLikePhrases(text: string) {
  const normalized = normalizeWhitespace(text)
  const phrases = [
    ...Array.from(
      normalized.matchAll(
        /\b(?:improv(?:e|ed|ement)|increase(?:d)?|gain(?:ed)?|enhance(?:d|ment)|reduce(?:d|tion)|decrease(?:d)?)\s+(?:in|of)\s+([A-Za-z][A-Za-z -]{3,60})/gi
      )
    ).map((match) => match[1] ?? ""),
    ...Array.from(
      normalized.matchAll(
        /\b([A-Za-z][A-Za-z -]{3,60})\s+(?:improv(?:ed|es)|increase(?:d|s)|reduce(?:d|s)|decrease(?:d|s)|enhance(?:d|s)|outperform(?:ed|s)?)\b/gi
      )
    ).map((match) => match[1] ?? ""),
    ...Array.from(
      normalized.matchAll(
        /\b(?:measuring|using|based on)\s+([A-Za-z][A-Za-z -]{3,60})\b/gi
      )
    ).map((match) => match[1] ?? ""),
  ]
  return dedupe(
    phrases
      .map((phrase) =>
        normalizeWhitespace(
          phrase
            .replace(/\b(compared to|against|under|with|through|using)\b.*$/i, "")
            .replace(/\b(the|a|an)\b/gi, " ")
        )
      )
      .filter((phrase) => phrase.length >= 4 && phrase.split(/\s+/).length <= 6)
  ).slice(0, 6)
}

function extractEvidenceThemes(snippets: string[]) {
  const phrases = dedupe(snippets.flatMap((snippet) => extractOutcomeLikePhrases(snippet)))
  if (phrases.length > 0) return phrases.slice(0, 4)
  return ["measured outcomes"]
}

function buildStudyRequirementProfile(study: StructuredStudy): StudyRequirementProfile {
  const slots: StudyRequirementSlot[] = []
  const pushSlot = (axis: StudyAxis, text: string, index = 0) => {
    const normalized = normalizeWhitespace(text)
    if (!normalized || containsRejectedPlaceholder(normalized)) return
    slots.push({
      key: `${axis}-${index + 1}`,
      axis,
      text: normalized,
      label: normalized,
    })
  }
  pushSlot("application", study.systemApplication)
  pushSlot("problem", study.problemAddressed)
  pushSlot("intervention", study.interventionTechnology)
  pushSlot("setting", study.targetSetting)
  pushSlot("evaluation", study.evaluationMethod)
  study.keyFeatures.slice(0, 5).forEach((feature, index) => pushSlot("feature", feature, index))
  study.intendedOutcomes.slice(0, 4).forEach((outcome, index) => pushSlot("outcome", outcome, index))
  return {
    systemApplication: study.systemApplication,
    problemAddressed: study.problemAddressed,
    interventionTechnology: study.interventionTechnology,
    targetSetting: study.targetSetting,
    contextDomain: study.contextDomain,
    evaluationMethod: study.evaluationMethod,
    keyFeatures: study.keyFeatures.slice(0, 5),
    intendedOutcomes: study.intendedOutcomes.slice(0, 4),
    slots,
  }
}

function computeEmpiricalWeight(entry: RrlEntry, quantifiedFindings: string[]) {
  let weight = evidenceStrengthScore(entry.evidenceStrength)
  if (entry.paperType === "evaluation/experimental paper") weight += 3
  else if (entry.paperType === "system/application paper") weight += 2
  else if (entry.paperType === "review/survey paper") weight += 1
  if (quantifiedFindings.length > 0) weight += 2
  if (!/conceptual|review/i.test(entry.evaluationMethod)) weight += 1
  return weight
}

function buildEntryReasoningProfile(entry: RrlEntry, studyProfile: StudyRequirementProfile): EntryReasoningProfile {
  const applicationTexts = [entry.topicApplication, entry.paperFocus, entry.title, entry.actualContribution]
  const problemTexts = [entry.problemAddressed, entry.paperFocus, entry.actualContribution]
  const interventionTexts = [entry.proposedApproach, entry.systemMethodUsed, entry.actualContribution, entry.topicApplication]
  const settingTexts = [entry.targetSetting, entry.contextDomain, entry.topicApplication]
  const evaluationTexts = [entry.evaluationMethod, entry.findings, entry.evaluatedOutcome]
  const outcomeTexts = [entry.evaluatedOutcome, entry.findings, entry.actualContribution]
  const featureTexts = [...entry.variablesFocus, entry.actualContribution, entry.proposedApproach, entry.findings]

  const axisScores: EntryReasoningProfile["axisScores"] = {
    application: bestOverlapAcrossTexts(applicationTexts, [studyProfile.systemApplication]),
    problem: bestOverlapAcrossTexts(problemTexts, [studyProfile.problemAddressed]),
    intervention: bestOverlapAcrossTexts(interventionTexts, [studyProfile.interventionTechnology, studyProfile.systemApplication]),
    setting: bestOverlapAcrossTexts(settingTexts, [studyProfile.targetSetting, studyProfile.contextDomain]),
    evaluation: bestOverlapAcrossTexts(evaluationTexts, [studyProfile.evaluationMethod]),
  }

  const matchedFeatures = studyProfile.keyFeatures.filter((feature) => bestOverlapAcrossTexts(featureTexts, [feature]) >= 2)
  const suggestedFeatures = studyProfile.keyFeatures.filter(
    (feature) => !matchedFeatures.includes(feature) && bestOverlapAcrossTexts(featureTexts, [feature]) >= 1
  )
  const matchedOutcomes = studyProfile.intendedOutcomes.filter((outcome) => bestOverlapAcrossTexts(outcomeTexts, [outcome]) >= 2)
  const suggestedOutcomes = studyProfile.intendedOutcomes.filter(
    (outcome) => !matchedOutcomes.includes(outcome) && (bestOverlapAcrossTexts(outcomeTexts, [outcome]) >= 1 || hasQuantifiedResult(entry.findings))
  )
  const quantifiedFindings = extractQuantifiedFindings(entry)
  const empiricalWeight = computeEmpiricalWeight(entry, quantifiedFindings)

  const exactApplicationMatch = axisScores.application >= 2
  const exactSettingMatch = axisScores.setting >= 2
  const evaluationAligned = studyProfile.evaluationMethod ? axisScores.evaluation >= 1 : false
  const conceptualLike = entry.paperType === "conceptual/background paper" || entry.paperType === "review/survey paper"
  const empiricalLike = !conceptualLike && empiricalWeight >= 2

  const coveredSlotKeys: string[] = []
  const suggestedSlotKeys: string[] = []
  for (const slot of studyProfile.slots) {
    switch (slot.axis) {
      case "application":
        if (exactApplicationMatch) coveredSlotKeys.push(slot.key)
        else if (empiricalLike && (axisScores.intervention >= 1 || axisScores.problem >= 2 || quantifiedFindings.length > 0)) suggestedSlotKeys.push(slot.key)
        break
      case "problem":
        if (axisScores.problem >= 2) coveredSlotKeys.push(slot.key)
        else if (axisScores.problem >= 1) suggestedSlotKeys.push(slot.key)
        break
      case "intervention":
        if (axisScores.intervention >= 1) coveredSlotKeys.push(slot.key)
        else if (/\brag\b|retrieval-augmented generation/i.test(`${entry.systemMethodUsed} ${entry.proposedApproach} ${entry.actualContribution}`)) suggestedSlotKeys.push(slot.key)
        break
      case "setting":
        if (exactSettingMatch) coveredSlotKeys.push(slot.key)
        else if (axisScores.setting >= 1 || (!looksLikeWeakContextLabel(entry.targetSetting) && empiricalLike)) suggestedSlotKeys.push(slot.key)
        break
      case "evaluation":
        if (evaluationAligned) coveredSlotKeys.push(slot.key)
        else if (!/conceptual|review/i.test(entry.evaluationMethod) && !looksLikeWeakExtractedField(entry.evaluationMethod)) suggestedSlotKeys.push(slot.key)
        break
      case "feature":
        if (matchedFeatures.includes(slot.text)) coveredSlotKeys.push(slot.key)
        else if (suggestedFeatures.includes(slot.text)) suggestedSlotKeys.push(slot.key)
        break
      case "outcome":
        if (matchedOutcomes.includes(slot.text)) coveredSlotKeys.push(slot.key)
        else if (suggestedOutcomes.includes(slot.text)) suggestedSlotKeys.push(slot.key)
        break
    }
  }

  const supportSignals = [
    exactApplicationMatch,
    axisScores.problem >= 2,
    axisScores.intervention >= 1,
    matchedFeatures.length > 0,
    exactSettingMatch,
    evaluationAligned,
    matchedOutcomes.length > 0,
    quantifiedFindings.length > 0,
  ].filter(Boolean).length
  const directSignals = [exactApplicationMatch, axisScores.problem >= 2, axisScores.intervention >= 1, matchedFeatures.length > 0, exactSettingMatch].filter(Boolean).length

  let recommendedRelevance: RelevanceLevel = "background only"
  if (empiricalLike && exactApplicationMatch && (directSignals >= 3 || (axisScores.intervention >= 1 && (matchedFeatures.length > 0 || exactSettingMatch || evaluationAligned)))) {
    recommendedRelevance = "direct"
  } else if (
    empiricalLike &&
    (axisScores.intervention >= 1 || matchedFeatures.length > 0 || evaluationAligned || matchedOutcomes.length > 0 || quantifiedFindings.length > 0 || axisScores.problem >= 2)
  ) {
    recommendedRelevance = "indirect/supporting"
  } else if (exactApplicationMatch && (axisScores.problem >= 2 || axisScores.intervention >= 1 || exactSettingMatch)) {
    recommendedRelevance = "indirect/supporting"
  } else if (!conceptualLike && supportSignals >= 2) {
    recommendedRelevance = "indirect/supporting"
  }

  return {
    entry,
    quantifiedFindings,
    coveredSlotKeys: dedupe(coveredSlotKeys),
    suggestedSlotKeys: dedupe(suggestedSlotKeys),
    matchedFeatures,
    matchedOutcomes,
    axisScores,
    empiricalWeight,
    exactApplicationMatch,
    exactSettingMatch,
    evaluationAligned,
    supportSignals,
    directSignals,
    recommendedRelevance,
  }
}

function buildCoverageMatrix(entries: RrlEntry[], study: StructuredStudy): CoverageMatrix {
  const studyProfile = buildStudyRequirementProfile(study)
  const profiles = entries.map((entry) => buildEntryReasoningProfile(entry, studyProfile))
  const directProfiles = profiles.filter((profile) => profile.recommendedRelevance === "direct")
  const indirectProfiles = profiles.filter((profile) => profile.recommendedRelevance === "indirect/supporting")
  const backgroundProfiles = profiles.filter((profile) => profile.recommendedRelevance === "background only")

  const slotCoverage = studyProfile.slots.map((slot) => {
    const coveredBy = profiles.filter(
      (profile) => profile.coveredSlotKeys.includes(slot.key) && profile.recommendedRelevance !== "background only"
    )
    const suggestedBy = profiles.filter(
      (profile) =>
        !profile.coveredSlotKeys.includes(slot.key) &&
        profile.suggestedSlotKeys.includes(slot.key) &&
        profile.recommendedRelevance !== "background only"
    )
    const backgroundMentions = profiles.filter(
      (profile) =>
        !profile.coveredSlotKeys.includes(slot.key) &&
        profile.suggestedSlotKeys.includes(slot.key) &&
        profile.recommendedRelevance === "background only"
    )
    const supportWeight =
      coveredBy.reduce((total, profile) => total + profile.empiricalWeight, 0) +
      suggestedBy.reduce((total, profile) => total + Math.max(1, profile.empiricalWeight - 1) * 0.5, 0)

    let state: SlotCoverageState = "missing"
    if (slot.axis === "application") {
      if (coveredBy.some((profile) => profile.recommendedRelevance === "direct")) state = "supported"
      else if (coveredBy.length > 0 || suggestedBy.length > 0) state = "suggested"
    } else if (
      coveredBy.length >= 2 ||
      supportWeight >= 5 ||
      coveredBy.some((profile) => profile.empiricalWeight >= 5 && profile.recommendedRelevance !== "background only")
    ) {
      state = "supported"
    } else if (coveredBy.length > 0 || suggestedBy.length > 0 || backgroundMentions.length > 0) {
      state = "suggested"
    }

    const evidenceSnippets = dedupe(
      [...coveredBy, ...suggestedBy]
        .flatMap((profile) =>
          profile.quantifiedFindings.length > 0 ? profile.quantifiedFindings.slice(0, 1) : [selectEntryEvidenceSnippet(profile.entry)]
        )
        .filter((value) => value && !looksLikeWeakExtractedField(value))
    ).slice(0, 3)

    return {
      slot,
      coveredBy,
      suggestedBy,
      backgroundMentions,
      evidenceSnippets,
      supportWeight,
      state,
    }
  })

  const featureSlots = slotCoverage.filter((coverage) => coverage.slot.axis === "feature")
  const evaluationSlot = slotCoverage.find((coverage) => coverage.slot.axis === "evaluation")
  const exactFeatureCombinationCovered =
    studyProfile.keyFeatures.length === 0 ||
    profiles.some(
      (profile) =>
        profile.recommendedRelevance !== "background only" &&
        featureSlots.every((coverage) => profile.coveredSlotKeys.includes(coverage.slot.key))
    )
  const evaluationAligned = evaluationSlot ? evaluationSlot.state === "supported" : true
  const exactConfigurationCovered = profiles.some((profile) => {
    const requiredSlotKeys = studyProfile.slots
      .filter((slot) => slot.axis === "application" || slot.axis === "intervention" || slot.axis === "setting")
      .map((slot) => slot.key)
    const requiredCovered = requiredSlotKeys.every((key) => profile.coveredSlotKeys.includes(key))
    const featureCovered = studyProfile.keyFeatures.length === 0 || featureSlots.every((coverage) => profile.coveredSlotKeys.includes(coverage.slot.key))
    const evaluationCovered = !studyProfile.evaluationMethod || profile.coveredSlotKeys.includes("evaluation-1")
    return profile.recommendedRelevance === "direct" && requiredCovered && featureCovered && evaluationCovered
  })

  const quantifiedEvidence = dedupe(profiles.flatMap((profile) => profile.quantifiedFindings)).slice(0, 4)
  const evidenceThemes = extractEvidenceThemes(
    quantifiedEvidence.length > 0 ? quantifiedEvidence : profiles.map((profile) => profile.entry.findings).slice(0, 6)
  )
  const settings = dedupe(
    [...directProfiles, ...indirectProfiles]
      .map((profile) => normalizeWhitespace(profile.entry.targetSetting || profile.entry.contextDomain))
      .filter((value) => value && !looksLikeWeakContextLabel(value))
  ).slice(0, 4)

  return {
    studyProfile,
    profiles,
    directProfiles,
    indirectProfiles,
    backgroundProfiles,
    slotCoverage,
    quantifiedEvidence,
    evidenceThemes,
    settings,
    exactFeatureCombinationCovered,
    evaluationAligned,
    exactConfigurationCovered,
  }
}

function selectEvidenceSnippets(entries: RrlEntry[], limit = 3) {
  return dedupe(
    [...entries]
      .sort((a, b) => {
        const relevanceDelta = relevanceLevelScore(b.relevanceLevel) - relevanceLevelScore(a.relevanceLevel)
        if (relevanceDelta !== 0) return relevanceDelta
        const quantifiedDelta = Number(hasQuantifiedResult(b.findings)) - Number(hasQuantifiedResult(a.findings))
        if (quantifiedDelta !== 0) return quantifiedDelta
        return evidenceStrengthScore(b.evidenceStrength) - evidenceStrengthScore(a.evidenceStrength)
      })
      .map((entry) => {
        if (hasQuantifiedResult(entry.findings)) return entry.findings
        if (!looksLikeWeakExtractedField(entry.actualContribution)) return entry.actualContribution
        return entry.findings
      })
      .filter((value) => value && !looksLikeWeakExtractedField(value))
      .slice(0, limit)
  )
}

function sanitizeRrlEntry(value: unknown, index: number, rawFallback: string, study: StructuredStudy): RrlEntry {
  const fallback = inferRrlEntry(rawFallback, index, study)
  if (!value || typeof value !== "object") return fallback
  const record = value as Record<string, unknown>
  const variablesFocus = dedupe(normalizeArray(record.variablesFocus).filter((item) => !looksLikeFragmentaryField(item)))
  const allowedPaperTypes: PaperType[] = [
    "conceptual/background paper",
    "system/application paper",
    "evaluation/experimental paper",
    "review/survey paper",
  ]
  const allowedRelevanceLevels: RelevanceLevel[] = ["direct", "indirect/supporting", "background only"]
  const allowedEvidenceStrength: EvidenceStrength[] = ["strong", "moderate", "weak"]
  const safeString = (candidate: unknown, backup: string) =>
    typeof candidate === "string" && !looksLikeWeakExtractedField(candidate) && !looksLikeFragmentaryField(candidate)
      ? normalizeWhitespace(candidate)
      : backup
  const aiPaperType = allowedPaperTypes.includes(record.paperType as PaperType) ? (record.paperType as PaperType) : fallback.paperType
  const inferredPaperType = classifyPaperType(
    [rawFallback, safeString(record.proposedApproach, ""), safeString(record.findings, ""), safeString(record.evaluationMethod, "")]
      .filter(Boolean)
      .join("\n")
  )
  const resolvedPaperType = [fallback.paperType, aiPaperType, inferredPaperType].sort((a, b) => paperTypeScore(b) - paperTypeScore(a))[0]
  const aiEvidenceStrength = allowedEvidenceStrength.includes(record.evidenceStrength as EvidenceStrength)
    ? (record.evidenceStrength as EvidenceStrength)
    : fallback.evidenceStrength
  const inferredEvidenceStrength = classifyEvidenceStrength(
    [rawFallback, safeString(record.findings, ""), safeString(record.evaluationMethod, "")]
      .filter(Boolean)
      .join("\n")
  )
  const resolvedEvidenceStrength = [fallback.evidenceStrength, aiEvidenceStrength, inferredEvidenceStrength].sort(
    (a, b) => evidenceStrengthScore(b) - evidenceStrengthScore(a)
  )[0]
  const resolvedFindingsCandidate =
    typeof record.findings === "string" && !looksLikeWeakExtractedField(record.findings) && !looksTruncatedFinding(record.findings)
      ? normalizeWhitespace(record.findings)
      : fallback.findings
  const entry: RrlEntry = {
    ...fallback,
    title:
      typeof record.title === "string" && !looksLikeWeakExtractedField(record.title) && !looksLikeFragmentaryTitle(record.title)
        ? normalizeWhitespace(record.title)
        : fallback.title,
    authorsYear:
      typeof record.authorsYear === "string" && !containsRejectedPlaceholder(record.authorsYear)
        ? normalizeWhitespace(record.authorsYear)
        : fallback.authorsYear,
    paperType: resolvedPaperType,
    relevanceLevel:
      allowedRelevanceLevels.includes(record.relevanceLevel as RelevanceLevel)
        ? (record.relevanceLevel as RelevanceLevel)
        : classifyRelevanceLevel(fallback, study),
    paperFocus: safeString(record.paperFocus, fallback.paperFocus),
    problemAddressed: safeString(record.problemAddressed, fallback.problemAddressed),
    topicApplication: safeString(record.topicApplication, fallback.topicApplication),
    actualContribution: safeString(record.actualContribution, fallback.actualContribution),
    proposedApproach: safeString(record.proposedApproach, fallback.proposedApproach),
    systemMethodUsed: safeString(record.systemMethodUsed, fallback.systemMethodUsed),
    variablesFocus: variablesFocus.length > 0 ? variablesFocus : fallback.variablesFocus,
    targetSetting:
      typeof record.targetSetting === "string" && !looksLikeWeakContextLabel(record.targetSetting)
        ? safeString(record.targetSetting, fallback.targetSetting)
        : fallback.targetSetting,
    contextDomain:
      typeof record.contextDomain === "string" && !looksLikeWeakContextLabel(record.contextDomain)
        ? safeString(record.contextDomain, fallback.contextDomain)
        : fallback.contextDomain,
    evaluatedOutcome: safeString(record.evaluatedOutcome, fallback.evaluatedOutcome),
    findings: resolvedFindingsCandidate,
    limitations: safeString(record.limitations, fallback.limitations),
    futureDirections: safeString(record.futureDirections, fallback.futureDirections),
    evaluationMethod: safeString(record.evaluationMethod, fallback.evaluationMethod),
    evidenceStrength: resolvedEvidenceStrength,
  }
  const heuristicRelevanceLevel = classifyRelevanceLevel(entry, study)
  if (
    entry.relevanceLevel === "background only" &&
    heuristicRelevanceLevel === "indirect/supporting"
  ) {
    entry.relevanceLevel = heuristicRelevanceLevel
  } else if (entry.relevanceLevel !== "direct") {
    entry.relevanceLevel = heuristicRelevanceLevel
  }
  return entry
}

function sanitizeComparison(value: unknown, fallbackEntry: RrlEntry, study: StructuredStudy): RrlComparison {
  const buildAlignment = (relevanceLevel: RelevanceLevel) =>
    relevanceLevel === "direct"
      ? `This paper is directly relevant because its problem, approach, or setting materially overlaps with ${study.systemApplication}.`
      : relevanceLevel === "indirect/supporting"
        ? `This paper provides indirect support by informing part of the proposed study's problem, approach, system design, or evaluation logic.`
        : "This paper is primarily background context rather than direct evidence for the proposed study's exact configuration."
  const entryAlignment = buildAlignment(fallbackEntry.relevanceLevel)
  if (!value || typeof value !== "object") {
    return {
      rrlId: fallbackEntry.id,
      rrlLabel: fallbackEntry.label,
      relevanceLevel: fallbackEntry.relevanceLevel,
      alignment: entryAlignment,
      supports: fallbackEntry.relevanceLevel === "background only" ? [] : [fallbackEntry.actualContribution],
      doesNotYetSupport: [study.keyFeatures[0] || study.systemApplication],
      differences: [fallbackEntry.targetSetting],
      potentialGapSignals: [fallbackEntry.futureDirections],
    }
  }
  const record = value as Record<string, unknown>
  const aiRelevanceLevel =
    record.relevanceLevel === "direct" || record.relevanceLevel === "indirect/supporting" || record.relevanceLevel === "background only"
      ? (record.relevanceLevel as RelevanceLevel)
      : fallbackEntry.relevanceLevel
  const resolvedRelevanceLevel =
    relevanceLevelScore(fallbackEntry.relevanceLevel) >= relevanceLevelScore(aiRelevanceLevel) ? fallbackEntry.relevanceLevel : aiRelevanceLevel
  const resolvedAlignmentFallback = buildAlignment(resolvedRelevanceLevel)
  const aiAlignment =
    typeof record.alignment === "string" && !containsRejectedPlaceholder(record.alignment) ? normalizeWhitespace(record.alignment) : ""
  const alignmentLooksTooWeak =
    !aiAlignment ||
    (resolvedRelevanceLevel !== "background only" && /primarily background context|rather than direct evidence/i.test(aiAlignment))
  const supports = dedupe(normalizeArray(record.supports)).slice(0, 5)
  const doesNotYetSupport = dedupe(normalizeArray(record.doesNotYetSupport)).slice(0, 5)
  const differences = dedupe(normalizeArray(record.differences)).slice(0, 5)
  const potentialGapSignals = dedupe(normalizeArray(record.potentialGapSignals)).slice(0, 5)
  return {
    rrlId: typeof record.rrlId === "string" ? normalizeWhitespace(record.rrlId) : fallbackEntry.id,
    rrlLabel: typeof record.rrlLabel === "string" ? normalizeWhitespace(record.rrlLabel) : fallbackEntry.label,
    relevanceLevel: resolvedRelevanceLevel,
    alignment: alignmentLooksTooWeak ? resolvedAlignmentFallback : aiAlignment,
    supports:
      supports.length > 0
        ? supports
        : resolvedRelevanceLevel === "background only"
          ? []
          : [fallbackEntry.actualContribution],
    doesNotYetSupport: doesNotYetSupport.length > 0 ? doesNotYetSupport : [study.keyFeatures[0] || study.systemApplication],
    differences: differences.length > 0 ? differences : [fallbackEntry.targetSetting],
    potentialGapSignals: potentialGapSignals.length > 0 ? potentialGapSignals : [fallbackEntry.futureDirections],
  }
}

function sanitizeGap(value: unknown): DetectedGap | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  const allowedTypes: GapType[] = [
    "population gap",
    "domain gap",
    "application gap",
    "feature gap",
    "context gap",
    "evaluation gap",
    "deployment gap",
    "data gap",
    "integration gap",
    "user/setting gap",
  ]
  if (!allowedTypes.includes(record.type as GapType)) return null
  const title = typeof record.title === "string" ? normalizeWhitespace(record.title) : ""
  const explanation = typeof record.explanation === "string" ? normalizeWhitespace(record.explanation) : ""
  const evidence = typeof record.evidence === "string" ? normalizeWhitespace(record.evidence) : ""
  const whyItMatters = typeof record.whyItMatters === "string" ? normalizeWhitespace(record.whyItMatters) : ""
  if (!title || !explanation || !evidence || !whyItMatters) return null
  if ([title, explanation, evidence, whyItMatters].some(containsRejectedPlaceholder)) return null
  if (looksGenericGapEvidence(evidence)) return null
  return { type: record.type as GapType, title, explanation, evidence, whyItMatters }
}

function hasUsableStudyStructure(value: StructuredStudy | null | undefined) {
  if (!value) return false
  return Boolean(value.studyFocus && value.problemAddressed && value.systemApplication && value.targetSetting)
}

function hasUsableRrlEntry(value: RrlEntry | null | undefined) {
  if (!value) return false
  return Boolean(
    value.paperFocus &&
      value.problemAddressed &&
      value.actualContribution &&
      value.systemMethodUsed &&
      value.targetSetting &&
      value.findings &&
      value.paperType &&
      value.relevanceLevel
  )
}

function hasUsableGap(value: DetectedGap | null | undefined) {
  if (!value) return false
  return Boolean(
    value.title &&
      value.explanation &&
      value.evidence &&
      value.whyItMatters &&
      !looksGenericGapEvidence(value.evidence) &&
      !containsRejectedPlaceholder(value.explanation)
  )
}

function hasUsableSynthesisBlock(value: CrossPaperSynthesis | null | undefined) {
  if (!value) return false
  const allLines = [...value.consistentlySupported, ...value.conceptuallySuggested, ...value.missingForProposedStudy].filter(Boolean)
  return allLines.some((line) => !looksGenericSynthesisLine(line))
}

function hasUsableComparison(value: RrlComparison | null | undefined) {
  if (!value) return false
  return Boolean(value.rrlId && value.rrlLabel && value.alignment && (value.supports.length > 0 || value.potentialGapSignals.length > 0))
}

function splitRrlCorpus(corpus: string) {
  const lines = corpus.replace(/\r/g, "").split("\n")
  const chunks: string[] = []
  let current: string[] = []
  let seenCitationStart = false

  const flushCurrent = () => {
    const chunk = normalizeParagraphWhitespace(current.join("\n"))
    if (chunk.length > 120) chunks.push(chunk)
    current = []
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      if (current.length > 0 && current[current.length - 1] !== "") current.push("")
      continue
    }
    if (looksLikeCorpusTailMarker(trimmed) && (current.length > 0 || chunks.length > 0)) {
      if (current.length > 0) flushCurrent()
      break
    }
    if (looksLikeCitationStartLine(trimmed)) {
      if (current.length > 0) flushCurrent()
      current = [trimmed]
      seenCitationStart = true
      continue
    }
    if (!seenCitationStart && current.length === 0) continue
    current.push(trimmed)
  }

  if (current.length > 0) flushCurrent()
  if (chunks.length > 0) return chunks.slice(0, MAX_SPLIT_RRL_ENTRIES)

  return normalizeParagraphWhitespace(corpus)
    .split(/\n\s*\n+/)
    .map((chunk) => normalizeParagraphWhitespace(chunk))
    .filter((chunk) => chunk.length > 120)
    .slice(0, MAX_SPLIT_RRL_ENTRIES)
}

function extractJsonObject(raw: string) {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const source = fenced?.[1] ? fenced[1] : raw
  const arrayWrapped = source.trim()
  if (arrayWrapped.startsWith("{") && arrayWrapped.endsWith("}")) return arrayWrapped
  const start = source.indexOf("{")
  const end = source.lastIndexOf("}")
  if (start >= 0 && end > start) return source.slice(start, end + 1)
  throw new Error("No JSON object found in AI response")
}

function repairUnescapedQuotesInStrings(value: string) {
  let result = ""
  let inString = false
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    const prev = value[index - 1]
    const next = value[index + 1]
    if (char === '"' && prev !== "\\") {
      if (!inString) {
        inString = true
        result += char
        continue
      }
      if (next && ![",", "}", "]", ":"].includes(next) && !/\s/.test(next)) {
        result += '\\"'
        continue
      }
      inString = false
      result += char
      continue
    }
    result += inString && (char === "\n" || char === "\r") ? "\\n" : char
  }
  return result
}

function repairJsonString(raw: string) {
  return repairUnescapedQuotesInStrings(
    extractJsonObject(raw)
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u0000-\u001F]/g, " ")
      .replace(/"\s+"\s*:/g, '":')
      .replace(/"\s+"/g, '", "')
  )
}

function parseAiJson(raw: string) {
  return JSON.parse(repairJsonString(raw))
}

function parseTaggedList(value: string) {
  if (!value) return []
  return dedupe(
    value
      .split(/\s*\|\s*|\s*;\s*|\n+/)
      .map((item) => normalizeWhitespace(item))
      .filter(Boolean)
  )
}

function parseTaggedBlocks(raw: string) {
  const cleaned = raw
    .replace(/```(?:text|markdown)?/gi, "")
    .replace(/```/g, "")
    .replace(/\r/g, "")
  const lines = cleaned.split("\n")
  const map = new Map<string, string>()
  for (const line of lines) {
    const normalizedLine = line.replace(/^\s*[-*]\s*/, "").replace(/^\s*\d+\.\s*/, "").trim()
    const match = normalizedLine.match(/^\**\s*([A-Z0-9_]+)\s*[:=-]\s*(.*?)\**\s*$/)
    if (!match) continue
    map.set(match[1], normalizeWhitespace(match[2]))
  }
  return map
}

function detectTaggedEntryCount(tagged: Map<string, string>, analyzedEntries: string[]) {
  const declared = Number(tagged.get("RRL_ENTRY_COUNT") ?? 0)
  if (Number.isFinite(declared) && declared > 0) return Math.min(declared, analyzedEntries.length, MAX_AI_RRL_ENTRIES)
  let inferred = 0
  for (let index = 1; index <= Math.min(analyzedEntries.length, MAX_AI_RRL_ENTRIES); index += 1) {
    if (
      tagged.has(`RRL_${index}_TITLE`) ||
      tagged.has(`RRL_${index}_PAPER_FOCUS`) ||
      tagged.has(`RRL_${index}_ACTUAL_CONTRIBUTION`) ||
      tagged.has(`RRL_${index}_FINDINGS`)
    ) {
      inferred = index
    }
  }
  return inferred > 0 ? inferred : Math.min(analyzedEntries.length, MAX_AI_RRL_ENTRIES)
}

function detectTaggedGapCount(tagged: Map<string, string>) {
  const declared = Number(tagged.get("GAP_COUNT") ?? 0)
  if (Number.isFinite(declared) && declared > 0) return Math.min(declared, 8)
  let inferred = 0
  for (let index = 1; index <= 8; index += 1) {
    if (tagged.has(`GAP_${index}_TYPE`) || tagged.has(`GAP_${index}_TITLE`) || tagged.has(`GAP_${index}_EXPLANATION`)) {
      inferred = index
    }
  }
  return inferred
}

function getCoverageByAxis(matrix: CoverageMatrix, axis: StudyAxis) {
  return matrix.slotCoverage.filter((coverage) => coverage.slot.axis === axis)
}

function getSlotTextsByState(matrix: CoverageMatrix, axis: StudyAxis, state: SlotCoverageState) {
  return getCoverageByAxis(matrix, axis)
    .filter((coverage) => coverage.state === state)
    .map((coverage) => coverage.slot.text)
}

function looksGenericSynthesisLine(value: string) {
  const normalized = normalizeWhitespace(value).toLowerCase()
  if (!normalized) return true
  return (
    normalized.length < 35 ||
    normalized.includes("selected parts of the broader problem or technology space") ||
    normalized.includes("indirect or conceptual support without covering the proposed system end to end") ||
    normalized.includes("exact proposed configuration remains underexplored") ||
    normalized.includes("supports the broader problem, technology, or evaluation space")
  )
}

function looksGenericGapEvidence(value: string) {
  const normalized = normalizeWhitespace(value).toLowerCase()
  if (!normalized) return true
  const words = normalized.split(/\s+/).filter(Boolean)
  const hasVerb = /\b(report(?:s|ed)?|show(?:s|ed)?|find(?:s|ings)?|demonstrat(?:e|ed|es|ing)|indicat(?:e|ed|es|ing)|improv(?:e|ed|ement)|reduc(?:e|ed|tion)|increas(?:e|ed)|enhanc(?:e|ed|ement)|achiev(?:e|ed)|evaluat(?:e|ed|ion)|validat(?:e|ed|ion)|outperform(?:ed|s)?)\b/i.test(
    normalized
  )
  return (
    normalized.length < 30 ||
    normalized.includes("several papers provide indirect support") ||
    normalized.includes("conceptual support without covering") ||
    (!hasQuantifiedResult(normalized) && !hasVerb && !/[.?!,:;]/.test(normalized) && words.length >= 4)
  )
}

function hasUsableReasonedParagraph(value: string, study: StructuredStudy) {
  const normalized = normalizeWhitespace(value)
  if (!normalized || normalized.length < 120) return false
  return (
    normalized.includes(study.systemApplication) &&
    /\b(however|but|yet)\b/i.test(normalized) &&
    /\b(missing|limited|lacks?|does not|remain[s]?)\b/i.test(normalized)
  )
}

function summarizeConsistentlySupported(matrix: CoverageMatrix) {
  const lines: string[] = []
  if (matrix.quantifiedEvidence.length > 0) {
    const themeText = joinWithConjunction(matrix.evidenceThemes.slice(0, 4))
    const settingText =
      matrix.settings.length > 0 ? `across ${joinWithConjunction(matrix.settings.slice(0, 3))}` : "across adjacent evaluated contexts"
    lines.push(
      `Reviewed evaluated studies report measurable RAG-related gains in ${themeText} ${settingText}, including ${matrix.quantifiedEvidence
        .slice(0, 2)
        .join(" ")}`
    )
  }
  if (matrix.indirectProfiles.filter((profile) => profile.entry.paperType !== "conceptual/background paper").length >= 2) {
    lines.push(
      "The literature contains implemented or empirically assessed RAG-based systems in adjacent domains, showing that the broader technical approach is already operationalized beyond purely conceptual discussion."
    )
  }
  const supportedFeatures = getSlotTextsByState(matrix, "feature", "supported")
  if (supportedFeatures.length > 0) {
    lines.push(`Selected components of the proposed study are already supported individually in related systems, particularly ${joinWithConjunction(supportedFeatures.slice(0, 3))}.`)
  }
  if (getCoverageByAxis(matrix, "evaluation").some((coverage) => coverage.state !== "missing")) {
    lines.push(
      "Related studies also demonstrate that RAG-enabled systems can be evaluated empirically using benchmarks, case studies, or user-focused assessment approaches."
    )
  }
  return dedupe(lines).filter((line) => !looksGenericSynthesisLine(line)).slice(0, 4)
}

function summarizeConceptuallySuggested(matrix: CoverageMatrix) {
  const lines: string[] = []
  const applicationCoverage = getCoverageByAxis(matrix, "application")[0]
  if (applicationCoverage && applicationCoverage.state !== "supported" && matrix.indirectProfiles.length > 0) {
    lines.push(
      `Adjacent evaluated papers suggest that the broader RAG approach may transfer to ${matrix.studyProfile.systemApplication}, but the application remains indirectly supported rather than directly studied.`
    )
  }
  if (matrix.backgroundProfiles.length > 0) {
    lines.push(
      "Conceptual and review papers suggest broader opportunities, governance considerations, and architectural extensions for RAG, but they stop short of validating the exact proposed application."
    )
  }
  const suggestedFeatures = getSlotTextsByState(matrix, "feature", "suggested")
  if (suggestedFeatures.length > 0) {
    lines.push(`Some literature hints at partial support for ${joinWithConjunction(suggestedFeatures.slice(0, 3))}, but not within one integrated system design.`)
  }
  const suggestedSetting = getCoverageByAxis(matrix, "setting").find((coverage) => coverage.state === "suggested")
  if (suggestedSetting) {
    lines.push(`The reviewed studies suggest relevance for the broader operating context of ${suggestedSetting.slot.text}, but the setting is not yet consistently covered.`)
  }
  return dedupe(lines).filter((line) => !looksGenericSynthesisLine(line)).slice(0, 4)
}

function summarizeMissingForStudy(matrix: CoverageMatrix, study: StructuredStudy) {
  const lines: string[] = []
  const applicationCoverage = getCoverageByAxis(matrix, "application")[0]
  const settingCoverage = getCoverageByAxis(matrix, "setting")[0]
  const evaluationCoverage = getCoverageByAxis(matrix, "evaluation")[0]
  if (!applicationCoverage || applicationCoverage.state !== "supported") {
    lines.push(`No reviewed paper directly examines ${study.systemApplication} in the proposed form.`)
  }
  if (!matrix.exactFeatureCombinationCovered && study.keyFeatures.length > 0) {
    lines.push(`The literature does not integrate ${joinWithConjunction(study.keyFeatures.slice(0, 4))} within one evaluated system.`)
  }
  if (!evaluationCoverage || evaluationCoverage.state !== "supported") {
    lines.push(`The evaluation approach of ${study.evaluationMethod} is not consistently aligned with closely related systems in the corpus.`)
  }
  if (settingCoverage && settingCoverage.state === "missing") {
    lines.push(`The target setting of ${study.targetSetting} remains underrepresented in the reviewed studies.`)
  }
  if (!matrix.exactConfigurationCovered) {
    lines.push("The exact combination of application, feature set, setting, and evaluation remains missing for the proposed study.")
  }
  return dedupe(lines).filter((line) => !looksGenericSynthesisLine(line)).slice(0, 4)
}

function buildFallbackSynthesis(entries: RrlEntry[], study: StructuredStudy, matrix = buildCoverageMatrix(entries, study)): CrossPaperSynthesis {
  const consistentlySupported = summarizeConsistentlySupported(matrix)
  const conceptuallySuggested = summarizeConceptuallySuggested(matrix)
  const missingForProposedStudy = summarizeMissingForStudy(matrix, study)
  return {
    consistentlySupported:
      consistentlySupported.length > 0
        ? consistentlySupported
        : ["The reviewed literature provides empirical support for adjacent RAG-enabled systems, but not for the exact proposed study configuration."],
    conceptuallySuggested:
      conceptuallySuggested.length > 0
        ? conceptuallySuggested
        : ["Broader conceptual literature suggests relevant opportunities for the proposed study, but without direct end-to-end validation."],
    missingForProposedStudy:
      missingForProposedStudy.length > 0
        ? missingForProposedStudy
        : ["The exact proposed configuration remains insufficiently covered in the reviewed literature."],
  }
}

function sanitizeSynthesis(value: unknown, study: StructuredStudy, entries: RrlEntry[], matrix = buildCoverageMatrix(entries, study)): CrossPaperSynthesis {
  const fallback = buildFallbackSynthesis(entries, study, matrix)
  if (!value || typeof value !== "object") return fallback
  const record = value as Record<string, unknown>
  const consistentlySupported = dedupe(normalizeArray(record.consistentlySupported)).filter((line) => !looksGenericSynthesisLine(line))
  const conceptuallySuggested = dedupe(normalizeArray(record.conceptuallySuggested)).filter((line) => !looksGenericSynthesisLine(line))
  const missingForProposedStudy = dedupe(normalizeArray(record.missingForProposedStudy)).filter((line) => !looksGenericSynthesisLine(line))
  return {
    consistentlySupported: consistentlySupported.length > 0 ? consistentlySupported : fallback.consistentlySupported,
    conceptuallySuggested: conceptuallySuggested.length > 0 ? conceptuallySuggested : fallback.conceptuallySuggested,
    missingForProposedStudy: missingForProposedStudy.length > 0 ? missingForProposedStudy : fallback.missingForProposedStudy,
  }
}

function buildAlignmentFromProfile(profile: EntryReasoningProfile, study: StructuredStudy) {
  if (profile.recommendedRelevance === "direct") {
    return `This paper is directly aligned because it overlaps with ${study.systemApplication} at the application level and also matches key problem, approach, or setting elements.`
  }
  if (profile.recommendedRelevance === "indirect/supporting") {
    return `This paper provides indirect support because it evaluates or implements an adjacent system that informs the proposed study's approach, evidence base, or evaluation logic.`
  }
  return "This paper functions mainly as background because it remains conceptual or broadly related without directly validating the proposed study's application or configuration."
}

function buildFallbackComparisons(study: StructuredStudy, entries: RrlEntry[], matrix = buildCoverageMatrix(entries, study)): RrlComparison[] {
  return matrix.profiles.map((profile) => {
    const entry = profile.entry
    const missingFeatures = matrix.studyProfile.keyFeatures.filter((feature) => !profile.matchedFeatures.includes(feature))
    const supports = dedupe(
      [
        ...profile.quantifiedFindings.slice(0, 1),
        profile.matchedFeatures.length > 0 ? `Covers related feature areas such as ${joinWithConjunction(profile.matchedFeatures.slice(0, 3))}.` : "",
        profile.evaluationAligned ? `Uses an evaluation approach aligned with ${study.evaluationMethod}.` : "",
        !profile.evaluationAligned && !/conceptual|review/i.test(entry.evaluationMethod)
          ? `Provides empirical evaluation evidence through ${entry.evaluationMethod}.`
          : "",
        profile.axisScores.intervention >= 1 ? `Implements or evaluates a related technical direction through ${entry.systemMethodUsed}.` : "",
        profile.axisScores.problem >= 2 ? `Addresses a problem closely related to the proposed study.` : "",
      ].filter(Boolean)
    ).slice(0, 4)
    const doesNotYetSupport = dedupe(
      [
        profile.exactApplicationMatch ? "" : study.systemApplication,
        ...missingFeatures.slice(0, 3),
        profile.evaluationAligned ? "" : study.evaluationMethod,
        profile.exactSettingMatch ? "" : study.targetSetting,
      ].filter(Boolean)
    ).slice(0, 4)
    const differences = dedupe(
      [
        profile.exactSettingMatch ? "" : entry.targetSetting,
        profile.evaluationAligned ? "" : entry.evaluationMethod,
        profile.exactApplicationMatch ? "" : entry.topicApplication,
      ].filter(Boolean)
    ).slice(0, 4)
    return {
      rrlId: entry.id,
      rrlLabel: entry.label,
      relevanceLevel: profile.recommendedRelevance,
      alignment: buildAlignmentFromProfile(profile, study),
      supports,
      doesNotYetSupport,
      differences,
      potentialGapSignals: dedupe([entry.futureDirections, entry.limitations]).slice(0, 4),
    }
  })
}

function buildFallbackGaps(study: StructuredStudy, entries: RrlEntry[], synthesis: CrossPaperSynthesis, matrix = buildCoverageMatrix(entries, study)): DetectedGap[] {
  const gaps: DetectedGap[] = []
  const supportingEntries = entries.filter((entry) => entry.relevanceLevel !== "background only")
  const evidenceSnippets = selectEvidenceSnippets(supportingEntries, 3)
  const applicationCoverage = getCoverageByAxis(matrix, "application")[0]
  const evaluationCoverage = getCoverageByAxis(matrix, "evaluation")[0]
  const settingCoverage = getCoverageByAxis(matrix, "setting")[0]
  const applicationEvidence =
    matrix.quantifiedEvidence.length > 0 ? matrix.quantifiedEvidence.slice(0, 2).join(" ") : evidenceSnippets.length > 0 ? evidenceSnippets.join(" ") : synthesis.conceptuallySuggested.join(" ")

  if (!applicationCoverage || applicationCoverage.state !== "supported") {
    gaps.push({
      type: "application gap",
      title: "Limited direct literature on the exact application",
      explanation: `The reviewed studies provide adjacent empirical and conceptual support, but they do not directly examine ${study.systemApplication} in the proposed form.`,
      evidence: applicationEvidence,
      whyItMatters: "This matters because the proposed study needs application-specific evidence, not only adjacent proof that RAG works in other domains.",
    })
  }
  if (study.keyFeatures.length > 0 && !matrix.exactFeatureCombinationCovered) {
    gaps.push({
      type: "feature gap",
      title: "Feature-level combination remains underexplored",
      explanation: `Existing studies do not integrate the same feature combination emphasized in the proposed study, particularly ${joinWithConjunction(study.keyFeatures.slice(0, 4))}, within one evaluated system.`,
      evidence: [...matrix.quantifiedEvidence.slice(0, 2), ...synthesis.missingForProposedStudy].filter(Boolean).join(" "),
      whyItMatters: "This matters because the contribution of the proposed study lies not only in individual functions, but in combining them within one operational system.",
    })
  }
  if (!evaluationCoverage || evaluationCoverage.state !== "supported") {
    gaps.push({
      type: "evaluation gap",
      title: "Evaluation alignment remains limited",
      explanation: `Closely related systems are not consistently evaluated using ${study.evaluationMethod}, even when adjacent RAG systems report strong empirical results.`,
      evidence: [...matrix.quantifiedEvidence.slice(0, 2), ...synthesis.missingForProposedStudy].filter(Boolean).join(" "),
      whyItMatters: "This matters because the proposed study contributes not only a system design, but also user-centered evidence using the intended evaluation approach.",
    })
  }
  if (settingCoverage && settingCoverage.state === "missing" && gaps.length < 4) {
    gaps.push({
      type: "context gap",
      title: "Target setting coverage remains limited",
      explanation: `The reviewed literature does not sufficiently represent the target setting of ${study.targetSetting} while also aligning with the proposed application and feature set.`,
      evidence: synthesis.missingForProposedStudy.join(" "),
      whyItMatters: "This matters because system usefulness and operational value are shaped by the actual business setting in which the proposed study will be deployed.",
    })
  }
  return gaps.slice(0, 4)
}

function buildFallbackParagraph(
  study: StructuredStudy,
  entries: RrlEntry[] = [],
  synthesis?: CrossPaperSynthesis,
  matrix = buildCoverageMatrix(entries, study),
  gaps: DetectedGap[] = []
) {
  const effectiveSynthesis = synthesis ?? buildFallbackSynthesis(entries, study, matrix)
  const effectiveGaps = gaps.length > 0 ? gaps : buildFallbackGaps(study, entries, effectiveSynthesis, matrix)
  const featureText = joinWithConjunction(study.keyFeatures.slice(0, 4)) || "the intended feature set"
  const evidenceLead =
    matrix.quantifiedEvidence.length > 0
      ? `The reviewed studies show that RAG improves ${joinWithConjunction(matrix.evidenceThemes.slice(0, 4))} across ${
          matrix.settings.length > 0 ? joinWithConjunction(matrix.settings.slice(0, 3)) : "adjacent business and system contexts"
        }, with reported results including ${matrix.quantifiedEvidence.slice(0, 2).join(" ")}`
      : effectiveSynthesis.consistentlySupported[0] || "The reviewed studies provide evidence for adjacent RAG-enabled systems"
  const missingLine = effectiveSynthesis.missingForProposedStudy[0] || `The exact configuration of ${study.systemApplication} remains insufficiently covered.`
  const gapLine =
    effectiveGaps[0]?.explanation ||
    `The literature still does not directly examine ${study.systemApplication} with the intended combination of application scope, feature set, and evaluation approach.`
  const combinationLine = `The literature still does not examine ${study.systemApplication} that combines ${featureText}, operates in ${study.targetSetting}, and is evaluated using ${study.evaluationMethod}.`
  return `${evidenceLead}. However, most of this support remains adjacent, conceptual, or only partially aligned with ${study.systemApplication}. ${missingLine} ${gapLine} ${combinationLine} This leaves a clear evidence-driven gap that the proposed study addresses by integrating those missing elements within one focused system study.`
}

function buildFallbackResponse(studyText: string, corpus: string, splitEntries: string[], reason: string): GapFinderResponse {
  const studyStructure = inferStudyStructure(studyText)
  const detectedRrlEntries = splitEntries.map((entry, index) => inferRrlEntry(entry, index, studyStructure))
  const reasoningMatrix = buildCoverageMatrix(detectedRrlEntries, studyStructure)
  const comparisons = buildFallbackComparisons(studyStructure, detectedRrlEntries, reasoningMatrix)
  const crossPaperSynthesis = buildFallbackSynthesis(detectedRrlEntries, studyStructure, reasoningMatrix)
  const detectedGaps = buildFallbackGaps(studyStructure, detectedRrlEntries, crossPaperSynthesis, reasoningMatrix)
  return {
    overview: `The RRL corpus was split into ${detectedRrlEntries.length} detected entries. This response uses evidence-first fallback extraction because the AI output was unavailable or incomplete.`,
    studyStructure,
    detectedRrlEntries,
    crossPaperSynthesis,
    comparisons,
    detectedGaps,
    researchGapParagraph: buildFallbackParagraph(studyStructure, detectedRrlEntries, crossPaperSynthesis, reasoningMatrix, detectedGaps),
    sourceLabel: "fallback",
    extractedCharacters: studyText.length + corpus.length,
    usedFallback: true,
    fallbackReason: reason,
  }
}

function parseTaggedAnalysis(raw: string, fallbackStudy: StructuredStudy, analyzedEntries: string[]): GapFinderResponse {
  const tagged = parseTaggedBlocks(raw)
  const studyStructure = sanitizeStudyStructure(
    {
      studyFocus: tagged.get("STUDY_FOCUS"),
      problemAddressed: tagged.get("STUDY_PROBLEM_ADDRESSED"),
      systemApplication: tagged.get("STUDY_SYSTEM_APPLICATION"),
      interventionTechnology: tagged.get("STUDY_INTERVENTION"),
      keyFeatures: parseTaggedList(tagged.get("STUDY_KEY_FEATURES") ?? ""),
      targetSetting: tagged.get("STUDY_TARGET_SETTING"),
      intendedOutcomes: parseTaggedList(tagged.get("STUDY_INTENDED_OUTCOMES") ?? ""),
      evaluationMethod: tagged.get("STUDY_EVALUATION_METHOD"),
      contextDomain: tagged.get("STUDY_CONTEXT_DOMAIN"),
    },
    fallbackStudy
  )

  const count = detectTaggedEntryCount(tagged, analyzedEntries)
  const detectedRrlEntries = Array.from({ length: count }, (_, index) =>
    sanitizeRrlEntry(
      {
        title: tagged.get(`RRL_${index + 1}_TITLE`),
        authorsYear: tagged.get(`RRL_${index + 1}_AUTHORS_YEAR`),
        paperType: tagged.get(`RRL_${index + 1}_PAPER_TYPE`),
        relevanceLevel: tagged.get(`RRL_${index + 1}_RELEVANCE_LEVEL`),
        paperFocus: tagged.get(`RRL_${index + 1}_PAPER_FOCUS`),
        problemAddressed: tagged.get(`RRL_${index + 1}_PROBLEM_ADDRESSED`),
        topicApplication: tagged.get(`RRL_${index + 1}_TOPIC_APPLICATION`),
        actualContribution: tagged.get(`RRL_${index + 1}_ACTUAL_CONTRIBUTION`),
        proposedApproach: tagged.get(`RRL_${index + 1}_PROPOSED_APPROACH`),
        systemMethodUsed: tagged.get(`RRL_${index + 1}_SYSTEM_METHOD_USED`),
        variablesFocus: parseTaggedList(tagged.get(`RRL_${index + 1}_VARIABLES_FOCUS`) ?? ""),
        targetSetting: tagged.get(`RRL_${index + 1}_TARGET_SETTING`),
        contextDomain: tagged.get(`RRL_${index + 1}_CONTEXT_DOMAIN`),
        evaluatedOutcome: tagged.get(`RRL_${index + 1}_EVALUATED_OUTCOME`),
        findings: tagged.get(`RRL_${index + 1}_FINDINGS`),
        limitations: tagged.get(`RRL_${index + 1}_LIMITATIONS`),
        futureDirections: tagged.get(`RRL_${index + 1}_FUTURE_DIRECTIONS`),
        evaluationMethod: tagged.get(`RRL_${index + 1}_EVALUATION_METHOD`),
        evidenceStrength: tagged.get(`RRL_${index + 1}_EVIDENCE_STRENGTH`),
      },
      index,
      analyzedEntries[index] ?? "",
      studyStructure
    )
  )
  const reasoningMatrix = buildCoverageMatrix(detectedRrlEntries, studyStructure)

  const comparisons = detectedRrlEntries.map((entry, index) =>
    sanitizeComparison(
      {
        rrlId: entry.id,
        rrlLabel: entry.label,
        relevanceLevel: tagged.get(`COMPARE_${index + 1}_RELEVANCE_LEVEL`),
        alignment: tagged.get(`COMPARE_${index + 1}_ALIGNMENT`),
        supports: parseTaggedList(tagged.get(`COMPARE_${index + 1}_SUPPORTS`) ?? ""),
        doesNotYetSupport: parseTaggedList(tagged.get(`COMPARE_${index + 1}_DOES_NOT_YET_SUPPORT`) ?? ""),
        differences: parseTaggedList(tagged.get(`COMPARE_${index + 1}_DIFFERENCES`) ?? ""),
        potentialGapSignals: parseTaggedList(tagged.get(`COMPARE_${index + 1}_GAP_SIGNALS`) ?? ""),
      },
      entry,
      studyStructure
    )
  )
  const fallbackComparisons = buildFallbackComparisons(studyStructure, detectedRrlEntries, reasoningMatrix)

  const synthesis = sanitizeSynthesis(
    {
      consistentlySupported: parseTaggedList(tagged.get("SYNTHESIS_CONSISTENTLY_SUPPORTED") ?? ""),
      conceptuallySuggested: parseTaggedList(tagged.get("SYNTHESIS_CONCEPTUALLY_SUGGESTED") ?? ""),
      missingForProposedStudy: parseTaggedList(tagged.get("SYNTHESIS_MISSING_FOR_PROPOSED_STUDY") ?? ""),
    },
    studyStructure,
    detectedRrlEntries,
    reasoningMatrix
  )

  const gapCount = detectTaggedGapCount(tagged)
  const parsedGaps = Array.from({ length: gapCount }, (_, index) =>
    sanitizeGap({
      type: tagged.get(`GAP_${index + 1}_TYPE`),
      title: tagged.get(`GAP_${index + 1}_TITLE`),
      explanation: tagged.get(`GAP_${index + 1}_EXPLANATION`),
      evidence: tagged.get(`GAP_${index + 1}_EVIDENCE`),
      whyItMatters: tagged.get(`GAP_${index + 1}_WHY_IT_MATTERS`),
    })
  ).filter(Boolean) as DetectedGap[]
  const detectedGaps = parsedGaps.length > 0 ? parsedGaps : buildFallbackGaps(studyStructure, detectedRrlEntries, synthesis, reasoningMatrix)
  const usableComparisons = comparisons.some(hasUsableComparison) ? comparisons : fallbackComparisons
  const overview = normalizeWhitespace(
    tagged.get("OVERVIEW") ??
      `Evidence-led tagged analysis completed across ${detectedRrlEntries.length} detected RRL entries.`
  )
  const taggedParagraph = normalizeWhitespace(tagged.get("RESEARCH_GAP_PARAGRAPH") ?? "")
  const paragraph = hasUsableReasonedParagraph(taggedParagraph, studyStructure)
    ? taggedParagraph
    : buildFallbackParagraph(studyStructure, detectedRrlEntries, synthesis, reasoningMatrix, detectedGaps)

  return {
    overview,
    studyStructure,
    detectedRrlEntries,
    crossPaperSynthesis: synthesis,
    comparisons: usableComparisons,
    detectedGaps,
    researchGapParagraph: paragraph,
    sourceLabel: "tagged-ai",
    extractedCharacters: 0,
    usedFallback: false,
    fallbackReason: null,
  }
}

async function parseRequestBody(req: NextRequest) {
  const body = (await req.json()) as GapFinderRequest
  const studyText = typeof body.studyText === "string" ? normalizeParagraphWhitespace(body.studyText) : ""
  const rrlCorpus = typeof body.rrlCorpus === "string" ? normalizeParagraphWhitespace(body.rrlCorpus) : ""
  return {
    studyText: clampText(studyText, MAX_STUDY_CHARS),
    rrlCorpus: clampText(rrlCorpus, MAX_CORPUS_CHARS),
  }
}

const noopGapProgressReporter: GapProgressReporter = () => {}

async function reportGapProgress(
  reporter: GapProgressReporter,
  stage: GapProgressStage,
  details?: GapProgressDetails
) {
  await reporter(stage, details)
}

function buildAiEntryPayload(entries: string[], study: StructuredStudy) {
  const studyProfile = buildStudyRequirementProfile(study)
  return entries.slice(0, MAX_AI_RRL_ENTRIES).map((entry, index) => {
    const inferred = inferRrlEntry(entry, index, study)
    const reasoningProfile = buildEntryReasoningProfile(inferred, studyProfile)
    return {
      id: inferred.id,
      label: inferred.label,
      title: inferred.title,
      authorsYear: inferred.authorsYear,
      paperType: inferred.paperType,
      rawText: clampText(inferred.rawText, MAX_ENTRY_CHARS_FOR_AI),
      heuristicEvidence: {
        paperFocus: inferred.paperFocus,
        problemAddressed: inferred.problemAddressed,
        proposedApproach: inferred.proposedApproach,
        targetSetting: inferred.targetSetting,
        evaluatedOutcome: inferred.evaluatedOutcome,
        evaluationMethod: inferred.evaluationMethod,
      },
      heuristicReasoning: {
        recommendedRelevance: reasoningProfile.recommendedRelevance,
        coveredStudyAxes: dedupe(
          studyProfile.slots
            .filter((slot) => reasoningProfile.coveredSlotKeys.includes(slot.key))
            .map((slot) => slot.axis)
        ),
        suggestedStudyAxes: dedupe(
          studyProfile.slots
            .filter((slot) => reasoningProfile.suggestedSlotKeys.includes(slot.key))
            .map((slot) => slot.axis)
        ),
        matchedFeatures: reasoningProfile.matchedFeatures,
        quantifiedFindings: reasoningProfile.quantifiedFindings,
      },
    }
  })
}

function buildJsonSystemPrompt() {
  return `You are an academic research assistant for review-of-related-literature analysis.

Your task is to analyze the user's proposed study against a set of reviewed studies and identify literature-grounded research gaps.

Primary principle:
Work from evidence in the text, not from preset topic labels.

You must first extract what each paper actually says:
- what problem it addresses
- what it proposes, studies, implements, or evaluates
- what setting or domain it targets
- what outcomes or findings it reports
- what limitations or future directions it identifies

Only after extracting those evidence elements should you infer:
- paper type
- relevance level to the proposed study
- cross-paper synthesis
- research gaps

Important rules:
- Do not force papers into any predefined topic, domain, or application label unless the paper text truly supports that label.
- Do not over-rely on titles. Use the abstract or excerpt content as the main evidence source.
- Do not use author names, citation fragments, or title fragments as findings, evaluation methods, or context labels.
- For the proposed study, "systemApplication" must be the actual study or system name, not an objective clause beginning with verbs such as identify, evaluate, analyze, examine, or integrate.
- If a paper is only indirectly relevant, mark it as indirect/supporting or background only.
- Do not pretend a paper directly supports the user's exact study if it only discusses a broader adjacent concept without matching the problem, approach, setting, evidence, or outcomes.
- Prefer evidence-led synthesis over metadata-led synthesis.
- Reason separately across these axes before writing synthesis or gaps: application, problem, intervention/approach, feature coverage, setting/context, evaluation, and outcomes.
- Treat strong evaluated adjacent systems as indirect/supporting when they provide empirical evidence for the broader approach, even if the application domain is different.
- Treat conceptual or review papers without direct application evidence or empirical validation as background only unless they materially strengthen the interpretation of missing elements.
- Distinguish between conceptual/background papers, system/application papers, evaluation/experimental papers, and review/survey papers.
- Research gaps must be derived from evidence across the reviewed studies, not filler statements like "more research is needed."
- Never frame the proposed study as weak. Frame gaps as underexplored areas in the literature.
- For the proposed study, preserve exact application phrases and feature phrases when they are clearly stated.
- If a paper is conceptual or review-oriented, say that it has no explicit empirical evaluation instead of inventing one.
- When quantified findings are present, use them in cross-paper synthesis and gap writing.
- In the final paragraph, explicitly separate: what the literature already supports, what is only indirectly suggested, and what exact combination remains missing for the proposed study.
- Be precise, academic, and thesis-ready.
- Return valid JSON only.`
}

function buildJsonUserPrompt(studyText: string, study: StructuredStudy, aiEntries: ReturnType<typeof buildAiEntryPayload>) {
  return `Analyze the proposed study against the reviewed literature entries.

Proposed study:
${studyText}

Heuristic study interpretation:
${JSON.stringify(study, null, 2)}

Detected RRL entries:
${JSON.stringify(aiEntries, null, 2)}

Return JSON in this exact shape:
{
  "overview": "2-4 sentence evidence-led overview",
  "studyStructure": {
    "studyFocus": "string",
    "problemAddressed": "string",
    "systemApplication": "string",
    "interventionTechnology": "string",
    "keyFeatures": ["feature 1"],
    "targetSetting": "string",
    "intendedOutcomes": ["outcome 1"],
    "evaluationMethod": "string",
    "contextDomain": "string"
  },
  "detectedRrlEntries": [
    {
      "id": "rrl-1",
      "label": "RRL 1",
      "rawText": "string",
      "title": "string",
      "authorsYear": "string",
      "paperType": "conceptual/background paper | system/application paper | evaluation/experimental paper | review/survey paper",
      "relevanceLevel": "direct | indirect/supporting | background only",
      "paperFocus": "string",
      "problemAddressed": "string",
      "topicApplication": "string",
      "actualContribution": "string",
      "proposedApproach": "string",
      "systemMethodUsed": "string",
      "variablesFocus": ["focus 1"],
      "targetSetting": "string",
      "contextDomain": "string",
      "evaluatedOutcome": "string",
      "findings": "string",
      "limitations": "string",
      "futureDirections": "string",
      "evaluationMethod": "string",
      "evidenceStrength": "strong | moderate | weak"
    }
  ],
  "crossPaperSynthesis": {
    "consistentlySupported": ["pattern 1"],
    "conceptuallySuggested": ["pattern 1"],
    "missingForProposedStudy": ["gap 1"]
  },
  "comparisons": [
    {
      "rrlId": "rrl-1",
      "rrlLabel": "RRL 1",
      "relevanceLevel": "direct | indirect/supporting | background only",
      "alignment": "string",
      "supports": ["support 1"],
      "doesNotYetSupport": ["missing 1"],
      "differences": ["difference 1"],
      "potentialGapSignals": ["signal 1"]
    }
  ],
  "detectedGaps": [
    {
      "type": "population gap | domain gap | application gap | feature gap | context gap | evaluation gap | deployment gap | data gap | integration gap | user/setting gap",
      "title": "string",
      "explanation": "string",
      "evidence": "string",
      "whyItMatters": "string"
    }
  ],
  "researchGapParagraph": "string"
}

Hard rules:
- Infer meaning from the actual excerpt text.
- Do not force papers into preset domain labels.
- Do not claim direct support unless the paper truly matches the proposed study at the problem, approach, setting, and evidence levels.
- If a paper is only conceptual or broadly related, say so clearly.
- Do not use author names, title fragments, or citation fragments as findings or evaluation methods.
- For the proposed study, preserve exact application phrases, named features, and enumerated objectives when clearly present.
- For "systemApplication", prefer the actual system or study name over any objective sentence or verb-led clause.
- Do not output placeholders such as "Proposed system or application" or "Target setting described in the study" when the study text contains a more concrete phrase.
- Prefer evidence-led synthesis over generic abstract summaries.
- For each paper, reason across these axes: application, problem, intervention/approach, feature coverage, setting/context, evaluation, and outcomes.
- Use quantified findings to strengthen both synthesis and gap evidence whenever they exist.
- "consistentlySupported" should contain only patterns supported by repeated evidence or strong adjacent empirical findings.
- "conceptuallySuggested" should contain patterns that are plausible but not directly or repeatedly validated for the proposed study.
- "missingForProposedStudy" should state the exact missing application, feature, setting, evaluation, or integration elements.
- The final paragraph must clearly move from supported evidence to missing study-specific elements, not just say that literature is limited.
- The final paragraph must be grounded in the reviewed literature and explain what remains missing for the exact proposed study.`
}

function buildTaggedSystemPrompt() {
  return `You are an academic research assistant. Return plain text tags only, one per line, in TAG: value format.

Use evidence from the text before assigning relevance or gaps.
Do not force preset domain labels.
If a paper is indirect, say so clearly.
Never use author names or title fragments as findings or evaluation methods.
Reason across application, problem, intervention, features, setting, evaluation, and outcomes before writing synthesis or gaps.
Use quantified findings whenever present.
Do not output markdown or JSON.`
}

function buildTaggedUserPrompt(studyText: string, study: StructuredStudy, aiEntries: ReturnType<typeof buildAiEntryPayload>) {
  return `Analyze the proposed study against the reviewed literature.

Proposed study:
${studyText}

Heuristic study interpretation:
${JSON.stringify(study, null, 2)}

Detected RRL entries:
${JSON.stringify(aiEntries, null, 2)}

Return these tags:
OVERVIEW:
STUDY_FOCUS:
STUDY_PROBLEM_ADDRESSED:
STUDY_SYSTEM_APPLICATION:
STUDY_INTERVENTION:
STUDY_KEY_FEATURES:
STUDY_TARGET_SETTING:
STUDY_INTENDED_OUTCOMES:
STUDY_EVALUATION_METHOD:
STUDY_CONTEXT_DOMAIN:
RRL_ENTRY_COUNT:

For each entry i:
RRL_i_TITLE:
RRL_i_AUTHORS_YEAR:
RRL_i_PAPER_TYPE:
RRL_i_RELEVANCE_LEVEL:
RRL_i_PAPER_FOCUS:
RRL_i_PROBLEM_ADDRESSED:
RRL_i_TOPIC_APPLICATION:
RRL_i_ACTUAL_CONTRIBUTION:
RRL_i_PROPOSED_APPROACH:
RRL_i_SYSTEM_METHOD_USED:
RRL_i_VARIABLES_FOCUS:
RRL_i_TARGET_SETTING:
RRL_i_CONTEXT_DOMAIN:
RRL_i_EVALUATED_OUTCOME:
RRL_i_FINDINGS:
RRL_i_LIMITATIONS:
RRL_i_FUTURE_DIRECTIONS:
RRL_i_EVALUATION_METHOD:
RRL_i_EVIDENCE_STRENGTH:

For each comparison i:
COMPARE_i_RELEVANCE_LEVEL:
COMPARE_i_ALIGNMENT:
COMPARE_i_SUPPORTS:
COMPARE_i_DOES_NOT_YET_SUPPORT:
COMPARE_i_DIFFERENCES:
COMPARE_i_GAP_SIGNALS:

SYNTHESIS_CONSISTENTLY_SUPPORTED:
SYNTHESIS_CONCEPTUALLY_SUGGESTED:
SYNTHESIS_MISSING_FOR_PROPOSED_STUDY:
GAP_COUNT:

For each gap i:
GAP_i_TYPE:
GAP_i_TITLE:
GAP_i_EXPLANATION:
GAP_i_EVIDENCE:
GAP_i_WHY_IT_MATTERS:

RESEARCH_GAP_PARAGRAPH:

Use | as the separator for list values.`
}

async function executeGapFinderAnalysis(
  studyText: string,
  rrlCorpus: string,
  reportProgress: GapProgressReporter = noopGapProgressReporter
) {
  let splitEntries: string[] = []
  let jsonAttemptText = ""

  if (studyText.length < MIN_STUDY_TEXT_LENGTH) {
    throw new Error("Your Study must contain more detail before analysis.")
  }
  if (rrlCorpus.length < MIN_CORPUS_TEXT_LENGTH) {
    throw new Error("RRL Corpus must contain enough reviewed literature text for analysis.")
  }

  await reportGapProgress(reportProgress, "analyzing-study")
  splitEntries = splitRrlCorpus(rrlCorpus)
  if (splitEntries.length === 0) {
    throw new Error("The pasted RRL corpus could not be split into meaningful entries.")
  }

  await reportGapProgress(reportProgress, "splitting-rrl", { entryCount: splitEntries.length })
  const fallbackStudy = inferStudyStructure(studyText)
  const aiEntries = buildAiEntryPayload(splitEntries, fallbackStudy)
  const analyzedEntries = aiEntries.map((entry) => entry.rawText)
  const fastMode =
    splitEntries.length > GAP_FINDER_FAST_MODE_ENTRY_THRESHOLD ||
    rrlCorpus.length > GAP_FINDER_FAST_MODE_CORPUS_THRESHOLD

  await reportGapProgress(reportProgress, "preparing-analysis", {
    entryCount: analyzedEntries.length,
    fastMode,
  })

  try {
    await reportGapProgress(reportProgress, "creating-analysis")
    jsonAttemptText = await createTextCompletion({
      messages: [
        { role: "system", content: buildJsonSystemPrompt() },
        { role: "user", content: buildJsonUserPrompt(studyText, fallbackStudy, aiEntries) },
      ],
      temperature: 0.2,
      maxTokens: GAP_FINDER_JSON_MAX_TOKENS,
      requireJson: true,
      timeoutMs: GAP_FINDER_AI_TIMEOUT_MS,
      providerMode: "parallel",
    })

    logGapFinderDebug("ai-response", { mode: "json", response: jsonAttemptText })
    await reportGapProgress(reportProgress, "finding-gaps", { sourceLabel: "ai-json" })

    const parsedAi = parseAiJson(jsonAttemptText) as Record<string, unknown>
    const studyStructure = sanitizeStudyStructure(parsedAi.studyStructure, fallbackStudy)
    const detectedRrlEntries = Array.isArray(parsedAi.detectedRrlEntries)
      ? parsedAi.detectedRrlEntries
          .slice(0, analyzedEntries.length)
          .map((entry, index) => sanitizeRrlEntry(entry, index, analyzedEntries[index] ?? "", studyStructure))
      : splitEntries.map((entry, index) => inferRrlEntry(entry, index, studyStructure))
    const reasoningMatrix = buildCoverageMatrix(detectedRrlEntries, studyStructure)
    const fallbackComparisons = buildFallbackComparisons(studyStructure, detectedRrlEntries, reasoningMatrix)
    const comparisons = Array.isArray(parsedAi.comparisons)
      ? parsedAi.comparisons
          .slice(0, detectedRrlEntries.length)
          .map((comparison, index) => sanitizeComparison(comparison, detectedRrlEntries[index], studyStructure))
      : fallbackComparisons
    const usableComparisons = comparisons.some(hasUsableComparison) ? comparisons : fallbackComparisons
    const crossPaperSynthesis = sanitizeSynthesis(parsedAi.crossPaperSynthesis, studyStructure, detectedRrlEntries, reasoningMatrix)
    const parsedGaps = Array.isArray(parsedAi.detectedGaps)
      ? (parsedAi.detectedGaps.map((gap) => sanitizeGap(gap)).filter(Boolean) as DetectedGap[])
      : []
    const detectedGaps =
      parsedGaps.length > 0 ? parsedGaps : buildFallbackGaps(studyStructure, detectedRrlEntries, crossPaperSynthesis, reasoningMatrix)
    const aiParagraph =
      typeof parsedAi.researchGapParagraph === "string" && !containsRejectedPlaceholder(parsedAi.researchGapParagraph)
        ? normalizeWhitespace(parsedAi.researchGapParagraph)
        : ""
    const response: GapFinderResponse = {
      overview:
        typeof parsedAi.overview === "string" && !containsRejectedPlaceholder(parsedAi.overview)
          ? normalizeWhitespace(parsedAi.overview)
          : "Evidence-led analysis completed across the detected RRL entries.",
      studyStructure,
      detectedRrlEntries,
      crossPaperSynthesis,
      comparisons: usableComparisons,
      detectedGaps,
      researchGapParagraph:
        hasUsableReasonedParagraph(aiParagraph, studyStructure)
          ? aiParagraph
          : buildFallbackParagraph(studyStructure, detectedRrlEntries, crossPaperSynthesis, reasoningMatrix, detectedGaps),
      sourceLabel: "ai-json",
      extractedCharacters: studyText.length + rrlCorpus.length,
      usedFallback: false,
      fallbackReason: null,
    }

    if (
      hasUsableStudyStructure(response.studyStructure) &&
      response.detectedRrlEntries.some(hasUsableRrlEntry) &&
      response.comparisons.some(hasUsableComparison) &&
      response.detectedGaps.some(hasUsableGap) &&
      hasUsableSynthesisBlock(response.crossPaperSynthesis) &&
      hasUsableReasonedParagraph(response.researchGapParagraph, response.studyStructure)
    ) {
      await reportGapProgress(reportProgress, "completed", {
        sourceLabel: response.sourceLabel,
        usedFallback: response.usedFallback,
      })
      return response
    }

    throw new Error("Incomplete AI gap analysis")
  } catch (jsonError) {
    logGapFinderDebug("json-analysis-failed", {
      reason: jsonError instanceof Error ? jsonError.message : "Unknown JSON analysis error",
      fastMode,
    })

    try {
      if (jsonAttemptText) {
        try {
          const recoveredTaggedResponse = parseTaggedAnalysis(jsonAttemptText, fallbackStudy, analyzedEntries)
          recoveredTaggedResponse.extractedCharacters = studyText.length + rrlCorpus.length
          if (
            hasUsableStudyStructure(recoveredTaggedResponse.studyStructure) &&
            recoveredTaggedResponse.detectedRrlEntries.some(hasUsableRrlEntry) &&
            recoveredTaggedResponse.comparisons.some(hasUsableComparison) &&
            recoveredTaggedResponse.detectedGaps.some(hasUsableGap) &&
            hasUsableSynthesisBlock(recoveredTaggedResponse.crossPaperSynthesis) &&
            hasUsableReasonedParagraph(recoveredTaggedResponse.researchGapParagraph, recoveredTaggedResponse.studyStructure)
          ) {
            const recoveredResponse = { ...recoveredTaggedResponse, sourceLabel: "json-text-tagged-recovery" }
            logGapFinderDebug("tagged-recovery", { source: "json-attempt-text" })
            await reportGapProgress(reportProgress, "completed", {
              sourceLabel: recoveredResponse.sourceLabel,
              usedFallback: recoveredResponse.usedFallback,
            })
            return recoveredResponse
          }
        } catch {
          // Ignore and continue to a dedicated tagged retry.
        }
      }

      await reportGapProgress(reportProgress, "creating-analysis", { retrying: true })
      const taggedText = await createTextCompletion({
        messages: [
          { role: "system", content: buildTaggedSystemPrompt() },
          { role: "user", content: buildTaggedUserPrompt(studyText, fallbackStudy, aiEntries) },
        ],
        temperature: 0.2,
        maxTokens: GAP_FINDER_TAGGED_MAX_TOKENS,
        requireJson: false,
        timeoutMs: GAP_FINDER_AI_TIMEOUT_MS,
        providerMode: "parallel",
      })

      logGapFinderDebug("ai-response", { mode: "tagged", response: taggedText })
      await reportGapProgress(reportProgress, "finding-gaps", { sourceLabel: "tagged-ai", retrying: true })

      const taggedResponse = parseTaggedAnalysis(taggedText, fallbackStudy, analyzedEntries)
      taggedResponse.extractedCharacters = studyText.length + rrlCorpus.length

      if (
        hasUsableStudyStructure(taggedResponse.studyStructure) &&
        taggedResponse.detectedRrlEntries.some(hasUsableRrlEntry) &&
        taggedResponse.comparisons.some(hasUsableComparison) &&
        taggedResponse.detectedGaps.some(hasUsableGap) &&
        hasUsableSynthesisBlock(taggedResponse.crossPaperSynthesis) &&
        hasUsableReasonedParagraph(taggedResponse.researchGapParagraph, taggedResponse.studyStructure)
      ) {
        await reportGapProgress(reportProgress, "completed", {
          sourceLabel: taggedResponse.sourceLabel,
          usedFallback: taggedResponse.usedFallback,
        })
        return taggedResponse
      }

      throw new Error("Tagged retry returned incomplete analysis")
    } catch (taggedError) {
      const fallbackReason = `${jsonError instanceof Error ? jsonError.message : "JSON analysis failed"} | ${taggedError instanceof Error ? taggedError.message : "Tagged retry failed"}`
      logGapFinderDebug("fallback-triggered", { reason: fallbackReason })
      const fallbackResponse = buildFallbackResponse(studyText, rrlCorpus, splitEntries, fallbackReason)
      await reportGapProgress(reportProgress, "completed", {
        sourceLabel: fallbackResponse.sourceLabel,
        usedFallback: fallbackResponse.usedFallback,
      })
      return fallbackResponse
    }
  }
}

function createGapFinderStreamResponse(studyText: string, rrlCorpus: string) {
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enqueue = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`))
      }

      const progressReporter: GapProgressReporter = async (stage, details) => {
        enqueue({ type: "progress", stage, details })
      }

      try {
        const response = await executeGapFinderAnalysis(studyText, rrlCorpus, progressReporter)
        enqueue({ type: "result", data: response })
      } catch (error) {
        const message = error instanceof Error ? error.message : "Gap analysis failed."
        enqueue({ type: "error", error: message })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  })
}

export async function POST(req: NextRequest) {
  try {
    const { studyText, rrlCorpus } = await parseRequestBody(req)
    const wantsStream = req.headers.get("x-gap-finder-stream") === "1"

    if (wantsStream) {
      return createGapFinderStreamResponse(studyText, rrlCorpus)
    }

    const response = await executeGapFinderAnalysis(studyText, rrlCorpus)
    return NextResponse.json(response)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gap analysis failed."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
