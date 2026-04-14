export const CHAPTER2_WRITING_MODES = [
  "thematic",
  "chronological",
  "variable-based",
  "local-vs-foreign",
  "gap-focused",
] as const

export type Chapter2WritingMode = (typeof CHAPTER2_WRITING_MODES)[number]

export const EFFECT_DIRECTIONS = [
  "positive",
  "negative",
  "mixed",
  "insignificant",
  "unclear",
] as const

export type EffectDirection = (typeof EFFECT_DIRECTIONS)[number]

export const SYNTHESIS_CONFIDENCE_LEVELS = ["high", "moderate", "low"] as const

export type SynthesisConfidence = (typeof SYNTHESIS_CONFIDENCE_LEVELS)[number]

export const FINDING_CONFIDENCE_LEVELS = ["high", "moderate", "low"] as const

export type FindingConfidence = (typeof FINDING_CONFIDENCE_LEVELS)[number]

export const EVIDENCE_SOURCE_LEVELS = ["full-text", "abstract", "search-insight", "heuristic"] as const

export type EvidenceSource = (typeof EVIDENCE_SOURCE_LEVELS)[number]

export const CAUSAL_LANGUAGE_LEVELS = ["causal", "correlational", "unclear"] as const

export type CausalLanguage = (typeof CAUSAL_LANGUAGE_LEVELS)[number]

export const QUALITY_CHECK_SEVERITIES = ["high", "medium", "low"] as const

export type QualityCheckSeverity = (typeof QUALITY_CHECK_SEVERITIES)[number]

export type QualityCheckNote = {
  issue: string
  severity: QualityCheckSeverity
  recommendation: string
}

export const LOCAL_COVERAGE_LEVELS = ["local", "foreign", "mixed", "unclear"] as const

export type LocalCoverage = (typeof LOCAL_COVERAGE_LEVELS)[number]

export type ResearchMap = {
  independentVariable: string
  dependentVariable: string
  population: string
  keyThemes: string[]
  likelySubtopics: string[]
  expectedResearchGaps: string[]
  conflictingFindings: string[]
  writingMode: Chapter2WritingMode
}

export type PaperFinding = {
  paperId: string
  title: string
  effectDirection: EffectDirection
  summary: string
  reason: string
  evidenceWeight: number
  weightReason: string
  isLocalContext: boolean | null
  reasoningConfidence: FindingConfidence
  evidenceSource: EvidenceSource
  causalLanguage: CausalLanguage
  moderators: string[]
  limitations: string[]
}

export type SynthesisCluster = {
  theme: string
  paperIds: string[]
  paperTitles: string[]
  consensus: EffectDirection
  explanation: string
  averageWeight: number
  localCoverage: LocalCoverage
}
