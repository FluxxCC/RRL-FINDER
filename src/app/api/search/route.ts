import { NextRequest, NextResponse } from "next/server"
import {
  type ConceptEvidenceTier,
  MatchType,
  Paper,
  PaperInsight,
  type EffectSignalConfidence,
  type EvidenceDepth,
  type OutcomeFit,
  type PopulationFit,
  type RelationshipStrength,
} from "@/types/paper"
import type { ResearchState } from "@/types/research-state"
import { formatTopicLabel } from "@/lib/topic-label"
import { createTextCompletion } from "@/lib/ai/provider"

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "for",
  "from",
  "how",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
])

type SourceSearchResult = {
  papers: Paper[]
  warning?: string
}

type ProviderSearchResults = {
  semanticScholar: SourceSearchResult
  openAlex: Paper[]
  crossref: Paper[]
  arxiv: Paper[]
  core: Paper[]
  doaj: Paper[]
  pubmed: Paper[]
  europePmc: Paper[]
  zenodo: Paper[]
  figshare: Paper[]
  hal: Paper[]
  osf: Paper[]
}

type FilteredProviderResults = {
  semanticScholar: Paper[]
  openAlex: Paper[]
  crossref: Paper[]
  arxiv: Paper[]
  core: Paper[]
  doaj: Paper[]
  pubmed: Paper[]
  europePmc: Paper[]
  zenodo: Paper[]
  figshare: Paper[]
  hal: Paper[]
  osf: Paper[]
}

type SearchBuckets = {
  direct: Paper[]
  supporting: Paper[]
  background: Paper[]
}

type SourceCountValue = number | null

type SearchResearchContext = Pick<
  ResearchState,
  "topic" | "objective" | "population" | "context" | "variables" | "implementationFocus"
>

type SearchProfile = {
  displayTopic: string
  subjectConcepts: ConceptAliasGroup[]
  variableConcepts: ConceptAliasGroup[]
  populationConcepts: ConceptAliasGroup[]
  relationIntent: boolean
  searchConcepts: string[]
  systemConcepts: string[]
  anchorTerms: string[]
  aiQueries: string[]
  excludeTerms: string[]
  aiPlanned: boolean
  retrievalMode: "strict" | "recovery"
}

type ConceptMatch = {
  matches: number
  titleMatches: number
}

type ConceptAliasGroup = {
  canonical: string
  anchoredAliases: string[]
  broadAliases: string[]
}

type RelationshipConceptPair = {
  subject: string
  variable: string
}

type PaperSearchAssessment = {
  isRelevant: boolean
  isPrimary: boolean
  subjectMatches: number
  variableMatches: number
  populationMatches: number
  relationMatches: number
  populationFit: PopulationFit
  outcomeFit: OutcomeFit
  relationshipStrength: RelationshipStrength
  evidenceDepth: EvidenceDepth
  subjectEvidenceTier: ConceptEvidenceTier
  variableEvidenceTier: ConceptEvidenceTier
  coreSubjectGrounded: boolean
  coreVariableGrounded: boolean
  domainMismatch: boolean
  cautionNotes: string[]
  scoreBoost: number
}

type AssessedPaperResult = {
  paper: Paper
  assessment: PaperSearchAssessment
  aiScore?: number
  aiReason?: string
  strictPassHit: boolean
}

type BackgroundCandidate = {
  paper: Paper
  assessment: PaperSearchAssessment
}

type PopulationCategory =
  | "elementary"
  | "middle-school"
  | "high-school"
  | "college"
  | "teacher"
  | "employee"
  | "patient"
  | "general-student"
  | "adolescent"

type PopulationCategoryMatch = {
  category: PopulationCategory
  specificity: "specific" | "broad"
  terms: string[]
}

type ExactDoiMatch = {
  paper: Paper
  doi: string
}

type ExactTitleMatch = {
  paper: Paper
  title: string
}

type ExactUrlMatch = {
  paper: Paper
  url: string
}

const POPULATION_HINTS = [
  "senior high school students",
  "high school students",
  "college students",
  "university students",
  "undergraduate students",
  "on the job trainees",
  "on the job training students",
  "student trainees",
  "internship students",
  "practicum students",
  "grade 11 students",
  "grade 12 students",
  "senior high",
  "high school",
  "secondary school",
  "teachers",
  "faculty",
  "employees",
  "adolescents",
  "patients",
] as const

const OUTCOME_HINTS = [
  "academic performance",
  "academic achievement",
  "learning achievement",
  "grades",
  "grade point average",
  "gpa",
  "learning outcomes",
  "school performance",
  "study habits",
  "time management",
  "procrastination",
  "student engagement",
] as const

const OUTCOME_FALLBACK_HINTS = [
  "academic performance",
  "academic achievement",
  "learning achievement",
  "learning outcomes",
] as const

const ACADEMIC_OUTCOME_EQUIVALENTS = [
  "academic performance",
  "academic achievement",
  "learning achievement",
  "learning outcomes",
  "school performance",
  "scholastic achievement",
  "grade point average",
  "gpa",
  "grades",
] as const

const RELATION_HINTS = [
  "effect",
  "effects",
  "impact",
  "impacts",
  "influence",
  "relationship",
  "relationships",
  "association",
  "associated",
  "correlation",
  "correlates",
  "linked",
  "link between",
  "predict",
  "predicts",
  "predictor",
  "determine",
  "determines",
  "determining",
  "examine",
  "examines",
  "examined",
  "assess",
  "assesses",
  "assessed",
] as const

const SYSTEM_HINTS = [
  "digital tools",
  "digital system",
  "monitoring system",
  "tracking system",
  "real time monitoring",
  "real time tracking",
  "attendance system",
  "attendance tracking",
  "daily time record",
  "dtr",
  "reporting system",
  "internship monitoring",
  "ojt monitoring",
  "practicum monitoring",
  "student tracking",
  "internship tracking",
  "web based system",
  "information system",
] as const

const SYSTEM_INTENT_ACTION_WORDS = new Set([
  "monitoring",
  "tracking",
  "management",
  "reporting",
  "scheduling",
  "mapping",
  "automation",
  "coordination",
  "analytics",
  "surveillance",
  "logging",
]) as Set<string>

const SYSTEM_INTENT_ARTIFACT_WORDS = new Set([
  "system",
  "systems",
  "application",
  "applications",
  "app",
  "apps",
  "platform",
  "platforms",
  "dashboard",
  "portal",
  "website",
  "tool",
  "tools",
  "software",
  "prototype",
]) as Set<string>

type SearchPlan = {
  normalizedTopic?: string
  coreConcepts?: string[]
  relatedConcepts?: string[]
  populationConcepts?: string[]
  systemTerms?: string[]
  queries?: string[]
  excludeTerms?: string[]
}

const GENERIC_SEARCH_ANCHOR_WORDS = new Set([
  "system",
  "systems",
  "monitoring",
  "tracking",
  "management",
  "platform",
  "platforms",
  "application",
  "applications",
  "app",
  "apps",
  "tool",
  "tools",
  "digital",
  "web",
  "based",
  "information",
  "real",
  "time",
  "design",
  "development",
  "implementing",
  "implementation",
  "rethinking",
  "study",
  "paper",
  "review",
]) as Set<string>

const AMBIGUOUS_SEARCH_TERMS = new Set([
  "unknown",
  "known",
  "various",
  "several",
  "different",
  "general",
  "generic",
  "miscellaneous",
  "novel",
  "recent",
  "current",
  "emerging",
]) as Set<string>

const WEAK_SINGLE_DOMAIN_ANCHOR_WORDS = new Set([
  "enterprise",
  "information",
  "management",
  "framework",
  "frameworks",
  "model",
  "models",
  "method",
  "methods",
  "approach",
  "approaches",
  "application",
  "applications",
  "platform",
  "platforms",
  "design",
  "development",
  "implementation",
  "technology",
  "technologies",
]) as Set<string>

const GENERIC_CONCEPT_WORDS = new Set([
  "effect",
  "effects",
  "impact",
  "impacts",
  "relationship",
  "relationships",
  "between",
  "among",
  "study",
  "studies",
  "research",
  "analysis",
  "determine",
  "determining",
  "examine",
  "examining",
  "assess",
  "assessing",
  "identify",
  "identifying",
  "factors",
  "affecting",
  "influencing",
  "students",
  "student",
]) as Set<string>

const POPULATION_CATEGORY_DEFINITIONS: Array<{
  category: PopulationCategory
  specificity: "specific" | "broad"
  terms: string[]
}> = [
  {
    category: "elementary",
    specificity: "specific",
    terms: ["elementary school", "elementary students", "primary school", "primary students", "grade school", "children"],
  },
  {
    category: "middle-school",
    specificity: "specific",
    terms: ["middle school", "junior high school", "junior high students"],
  },
  {
    category: "high-school",
    specificity: "specific",
    terms: [
      "senior high school",
      "senior high school students",
      "high school",
      "high school students",
      "secondary school",
      "secondary students",
      "grade 11",
      "grade 12",
    ],
  },
  {
    category: "college",
    specificity: "specific",
    terms: ["college students", "college", "university students", "university", "undergraduate students", "undergraduate"],
  },
  {
    category: "teacher",
    specificity: "specific",
    terms: ["teacher", "teachers", "faculty", "instructor", "instructors"],
  },
  {
    category: "employee",
    specificity: "specific",
    terms: ["employee", "employees", "worker", "workers", "staff"],
  },
  {
    category: "patient",
    specificity: "specific",
    terms: ["patient", "patients", "clinical sample"],
  },
  {
    category: "general-student",
    specificity: "broad",
    terms: ["student", "students", "learner", "learners"],
  },
  {
    category: "adolescent",
    specificity: "broad",
    terms: ["adolescent", "adolescents", "teen", "teens", "teenager", "teenagers", "youth"],
  },
]

const SPECIALIZED_HIGHER_ED_TERMS = [
  "medical student",
  "medical students",
  "nursing student",
  "nursing students",
  "pharmacy student",
  "pharmacy students",
  "dental student",
  "dental students",
  "physical therapy student",
  "physical therapy students",
  "physiotherapy student",
  "physiotherapy students",
  "business student",
  "business students",
  "business education student",
  "business education students",
  "science education student",
  "science education students",
  "mathematics education student",
  "mathematics education students",
  "engineering student",
  "engineering students",
  "distance education student",
  "distance education students",
  "teacher education student",
  "teacher education students",
  "pre service teacher",
  "pre service teachers",
  "pre-service teacher",
  "pre-service teachers",
  "preservice teacher",
  "preservice teachers",
  "prospective teacher",
  "prospective teachers",
  "international business student",
  "international business students",
] as const

const NEGATIVE_EFFECT_TERMS = [
  "negative relationship",
  "negative association",
  "lower academic performance",
  "lower grades",
  "lower gpa",
  "poorer academic performance",
  "poorer grades",
  "decline in academic performance",
  "reduced academic performance",
  "reduced achievement",
  "academic problems",
  "academic disengagement",
  "poor school performance",
  "sleep deprivation",
  "problematic gaming",
  "gaming addiction",
  "internet gaming disorder",
  "depression",
  "stress",
  "distraction",
]

const POSITIVE_EFFECT_TERMS = [
  "improved academic performance",
  "higher grades",
  "higher gpa",
  "better academic performance",
  "enhanced learning",
  "improved learning outcomes",
  "increased motivation",
  "greater engagement",
  "educational games",
  "game based learning",
]

const MIXED_EFFECT_TERMS = [
  "mixed findings",
  "varied effects",
  "both positive and negative",
  "inconsistent results",
  "depends on",
  "depending on",
  "conditional effect",
]

const INSIGNIFICANT_EFFECT_TERMS = [
  "no significant",
  "not significant",
  "insignificant",
  "no clear relationship",
  "little effect",
  "non significant",
]

const MODERATOR_HINTS = [
  "time spent",
  "screen time",
  "hours",
  "duration",
  "frequency",
  "addiction",
  "problematic gaming",
  "educational games",
  "game based learning",
  "parental monitoring",
  "teacher support",
  "mental health",
  "sleep",
  "motivation",
  "engagement",
]

async function fetchWithTimeout(
  input: string,
  init?: RequestInit & { next?: { revalidate?: number } },
  timeoutMs = 6000
) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timeoutId)
  }
}

function normalizeText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()
}

function extractDoiFromInput(value: string) {
  const trimmed = value.trim()

  if (!trimmed) {
    return ""
  }

  const decoded = decodeURIComponent(trimmed)
  const doiMatch = decoded.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i)
  return doiMatch ? doiMatch[0].replace(/[)>.,\]]+$/g, "").trim() : ""
}

function isDoiQuery(value: string) {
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

function isPaperUrlQuery(value: string) {
  return Boolean(extractPaperUrlCandidate(value))
}

function extractExactPaperTitleCandidate(value: string) {
  const trimmed = value.trim()

  if (!trimmed || isDoiQuery(trimmed)) {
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

function normalizeExactTitle(value: string) {
  return value
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function computeTitleSimilarity(left: string, right: string) {
  const normalizedLeft = normalizeExactTitle(left)
  const normalizedRight = normalizeExactTitle(right)

  if (!normalizedLeft || !normalizedRight) {
    return 0
  }

  if (normalizedLeft === normalizedRight) {
    return 1
  }

  if (normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft)) {
    return 0.96
  }

  const leftTokens = new Set(normalizedLeft.split(" ").filter(Boolean))
  const rightTokens = new Set(normalizedRight.split(" ").filter(Boolean))
  const intersection = Array.from(leftTokens).filter((token) => rightTokens.has(token)).length
  const union = new Set([...leftTokens, ...rightTokens]).size

  return union > 0 ? intersection / union : 0
}

function extractMetaTagContents(html: string, key: string) {
  const patterns = [
    new RegExp(`<meta[^>]+name=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "gi"),
    new RegExp(`<meta[^>]+property=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "gi"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${key}["'][^>]*>`, "gi"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${key}["'][^>]*>`, "gi"),
  ]

  const values: string[] = []

  for (const pattern of patterns) {
    const matches = Array.from(html.matchAll(pattern))
    matches.forEach((match) => {
      const value = cleanTextContent(match[1] || "")
      if (value) {
        values.push(value)
      }
    })
  }

  return uniqueNormalizedStrings(values)
}

function extractTitleFromHtml(html: string) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return cleanTextContent(titleMatch?.[1] || "")
}

function uniqueNormalizedStrings(values: Array<string | null | undefined>) {
  const unique = new Map<string, string>()

  values.forEach((value) => {
    const trimmed = typeof value === "string" ? value.trim() : ""
    const normalized = normalizeText(trimmed)

    if (normalized && !unique.has(normalized)) {
      unique.set(normalized, trimmed)
    }
  })

  return Array.from(unique.values())
}

function dedupeStrings(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)))
}

function splitAbstractFromCrossref(value: string | null | undefined) {
  return cleanTextContent(value)
}

function cleanTextContent(value: string | null | undefined) {
  if (!value) {
    return null
  }

  const decoded = value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")

  const stripped = decoded
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  return stripped || null
}

function detectEvidenceDepth(paper: Paper): EvidenceDepth {
  if (paper.title?.trim() && paper.abstract?.trim()) {
    return "title-abstract"
  }

  if (paper.title?.trim()) {
    return "title-only"
  }

  return "metadata-only"
}

function extractPopulationCategoryMatches(text: string) {
  const normalized = normalizeText(text)

  if (!normalized) {
    return [] as PopulationCategoryMatch[]
  }

  return POPULATION_CATEGORY_DEFINITIONS
    .map((definition) => {
      const terms = definition.terms.filter((term) => normalized.includes(normalizeText(term)))

      if (terms.length === 0) {
        return null
      }

      return {
        category: definition.category,
        specificity: definition.specificity,
        terms: dedupeStrings(terms),
      } satisfies PopulationCategoryMatch
    })
    .filter((match): match is PopulationCategoryMatch => Boolean(match))
}

function extractSpecializedHigherEducationTerms(text: string) {
  const normalized = normalizeText(text)

  if (!normalized) {
    return [] as string[]
  }

  return dedupeStrings(
    SPECIALIZED_HIGHER_ED_TERMS.filter((term) => normalized.includes(normalizeText(term)))
  )
}

function analyzePopulationFit(paper: Paper, profile: SearchProfile) {
  const requiresPopulation = profile.populationConcepts.length > 0

  if (!requiresPopulation) {
    return {
      fit: "unclear" as PopulationFit,
      matchedTerms: [] as string[],
      conflictingTerms: [] as string[],
    }
  }

  const targetPopulationText = flattenConceptGroups(profile.populationConcepts).join(" ")
  const paperPopulationText = `${paper.title || ""} ${paper.abstract || ""} ${paper.journal || ""}`
  const targetMatches = extractPopulationCategoryMatches(targetPopulationText)
  const paperMatches = extractPopulationCategoryMatches(paperPopulationText)
  const targetSpecializedHigherEdTerms = extractSpecializedHigherEducationTerms(targetPopulationText)
  const paperSpecializedHigherEdTerms = extractSpecializedHigherEducationTerms(paperPopulationText)
  const targetSpecializedHigherEdSet = new Set(
    targetSpecializedHigherEdTerms.map((term) => normalizeText(term))
  )
  const overlappingSpecializedHigherEdTerms = paperSpecializedHigherEdTerms.filter((term) =>
    targetSpecializedHigherEdSet.has(normalizeText(term))
  )

  const targetSpecific = new Set(
    targetMatches.filter((match) => match.specificity === "specific").map((match) => match.category)
  )
  const paperSpecific = paperMatches.filter((match) => match.specificity === "specific")
  const matchingSpecific = paperSpecific.filter((match) => targetSpecific.has(match.category))
  const conflictingSpecific = paperSpecific.filter((match) => !targetSpecific.has(match.category))
  const paperBroadTerms = paperMatches
    .filter((match) => match.specificity === "broad")
    .flatMap((match) => match.terms)
  const targetsCollegePopulation = targetSpecific.has("college")

  if (targetsCollegePopulation) {
    if (targetSpecializedHigherEdTerms.length === 0 && paperSpecializedHigherEdTerms.length > 0) {
      return {
        fit: "broader" as PopulationFit,
        matchedTerms: dedupeStrings(paperSpecializedHigherEdTerms),
        conflictingTerms: [] as string[],
      }
    }

    if (
      targetSpecializedHigherEdTerms.length > 0 &&
      paperSpecializedHigherEdTerms.length > 0 &&
      overlappingSpecializedHigherEdTerms.length === 0
    ) {
      return {
        fit: "mismatch" as PopulationFit,
        matchedTerms: [] as string[],
        conflictingTerms: dedupeStrings(paperSpecializedHigherEdTerms),
      }
    }

    if (
      targetSpecializedHigherEdTerms.length > 0 &&
      paperSpecializedHigherEdTerms.length === 0 &&
      (paperMatches.some((match) => match.category === "college") || paperBroadTerms.length > 0)
    ) {
      return {
        fit: "broader" as PopulationFit,
        matchedTerms: dedupeStrings([
          ...paperMatches
            .filter((match) => match.category === "college")
            .flatMap((match) => match.terms),
          ...paperBroadTerms,
        ]),
        conflictingTerms: [] as string[],
      }
    }
  }

  if (matchingSpecific.length > 0) {
    return {
      fit: "matched" as PopulationFit,
      matchedTerms: dedupeStrings(matchingSpecific.flatMap((match) => match.terms)),
      conflictingTerms: [] as string[],
    }
  }

  if (targetSpecific.size > 0 && conflictingSpecific.length > 0) {
    return {
      fit: "mismatch" as PopulationFit,
      matchedTerms: [] as string[],
      conflictingTerms: dedupeStrings(conflictingSpecific.flatMap((match) => match.terms)),
    }
  }

  if (paperBroadTerms.length > 0) {
    return {
      fit: "broader" as PopulationFit,
      matchedTerms: dedupeStrings(paperBroadTerms),
      conflictingTerms: [] as string[],
    }
  }

  if (paperMatches.length > 0) {
    return {
      fit: "matched" as PopulationFit,
      matchedTerms: dedupeStrings(paperMatches.flatMap((match) => match.terms)),
      conflictingTerms: [] as string[],
    }
  }

  return {
    fit: "unclear" as PopulationFit,
    matchedTerms: [] as string[],
    conflictingTerms: [] as string[],
  }
}

function analyzeOutcomeFit(
  paper: Paper,
  profile: SearchProfile,
  variableEvidenceTier: ConceptEvidenceTier,
  hasBroadVariableMatch: boolean,
  subjectEvidenceTier: ConceptEvidenceTier,
  hasGroundedSubjectEvidence: boolean
) {
  if (profile.variableConcepts.length === 0) {
    return "unclear" as OutcomeFit
  }

  const titleText = normalizeText(paper.title || "")
  const abstractText = normalizeText(paper.abstract || "")
  const text = normalizeText(`${paper.title || ""} ${paper.abstract || ""} ${paper.journal || ""}`)
  const canonicalOutcomeTerms = flattenConceptGroups(profile.variableConcepts, "canonical")
  const anchoredOutcomeTerms = flattenConceptGroups(profile.variableConcepts, "anchored")
  const academicOutcomeTerms = uniqueNormalizedStrings([
    ...canonicalOutcomeTerms,
    ...anchoredOutcomeTerms,
  ]).filter((term) => isEquivalentAcademicOutcome(term))
  const requiresAcademicOutcomePhrase = academicOutcomeTerms.length > 0
  const hasAcademicOutcomePhraseMatch =
    !requiresAcademicOutcomePhrase ||
    academicOutcomeTerms.some(
      (term) => textContainsTerm(titleText, term) || textContainsTerm(abstractText, term)
    )
  const hasCanonicalOutcomeMatch = canonicalOutcomeTerms.some(
    (term) => textContainsTerm(titleText, term) || textContainsTerm(abstractText, term)
  )
  const hasAnchoredOutcomeMatch = anchoredOutcomeTerms.some(
    (term) => textContainsTerm(titleText, term) || textContainsTerm(abstractText, term)
  )
  const hasVariableTokenOverlap = profile.variableConcepts.some((group) => {
    const tokens = extractMeaningfulTokens(group.canonical).filter(
      (token) =>
        token.length > 3 &&
        !GENERIC_CONCEPT_WORDS.has(token) &&
        !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(token)
    )

    if (tokens.length < 2) {
      return false
    }

    const matchedTokenCount = tokens.filter(
      (token) => textContainsTerm(titleText, token) || textContainsTerm(abstractText, token)
    ).length

    return matchedTokenCount >= Math.min(2, tokens.length)
  })

  if (variableEvidenceTier === "canonical" && hasAcademicOutcomePhraseMatch) {
    return "matched" as OutcomeFit
  }

  if (hasCanonicalOutcomeMatch && hasAcademicOutcomePhraseMatch) {
    return "matched" as OutcomeFit
  }

  if ((variableEvidenceTier === "anchored" || hasAnchoredOutcomeMatch) && hasAcademicOutcomePhraseMatch) {
    return "partial" as OutcomeFit
  }

  const subjectGroundedForRecovery =
    hasGroundedSubjectEvidence ||
    subjectEvidenceTier === "canonical" ||
    subjectEvidenceTier === "anchored"

  if (
    subjectGroundedForRecovery &&
    (hasVariableTokenOverlap || variableEvidenceTier === "broad" || hasBroadVariableMatch) &&
    (!requiresAcademicOutcomePhrase || hasAcademicOutcomePhraseMatch)
  ) {
    return "partial" as OutcomeFit
  }

  const hasRelatedOutcome =
    OUTCOME_FALLBACK_HINTS.some((hint) => text.includes(normalizeText(hint))) &&
    profile.variableConcepts.some((group) => {
      const canonicalTokens = extractMeaningfulTokens(group.canonical).filter(
        (token) =>
          token.length > 3 &&
          !GENERIC_CONCEPT_WORDS.has(token) &&
          !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(token)
      )

      return canonicalTokens.some((token) => textContainsTerm(titleText, token) || textContainsTerm(abstractText, token))
    })

  return hasRelatedOutcome && subjectGroundedForRecovery
    ? "partial" as OutcomeFit
    : "unclear" as OutcomeFit
}

function determineRelationshipStrength(assessment: Pick<PaperSearchAssessment, "isPrimary" | "isRelevant" | "subjectMatches" | "variableMatches" | "relationMatches">) {
  if (assessment.isPrimary) {
    return "direct" as RelationshipStrength
  }

  if (assessment.isRelevant && assessment.subjectMatches > 0 && assessment.variableMatches > 0) {
    return "indirect" as RelationshipStrength
  }

  if (assessment.subjectMatches > 0 || assessment.variableMatches > 0 || assessment.relationMatches > 0) {
    return "contextual" as RelationshipStrength
  }

  return "contextual" as RelationshipStrength
}

function countMatchedTerms(text: string, terms: string[]) {
  return terms.reduce((count, term) => count + (text.includes(normalizeText(term)) ? 1 : 0), 0)
}

function analyzeEffectSignal(
  paper: Paper,
  assessment: Pick<PaperSearchAssessment, "outcomeFit" | "relationshipStrength" | "evidenceDepth">
) {
  const text = normalizeText(`${paper.title || ""} ${paper.abstract || ""}`)
  const negativeCount = countMatchedTerms(text, NEGATIVE_EFFECT_TERMS)
  const positiveCount = countMatchedTerms(text, POSITIVE_EFFECT_TERMS)
  const mixedCount = countMatchedTerms(text, MIXED_EFFECT_TERMS)
  const insignificantCount = countMatchedTerms(text, INSIGNIFICANT_EFFECT_TERMS)
  const moderators = dedupeStrings(MODERATOR_HINTS.filter((term) => text.includes(normalizeText(term)))).slice(0, 4)
  const outcomeIsDirect = assessment.outcomeFit === "matched"
  const hasAbstract = assessment.evidenceDepth === "title-abstract"

  let direction: "positive" | "negative" | "mixed" | "insignificant" | "unclear" = "unclear"
  let confidence: EffectSignalConfidence = "low"
  let rationale = "The available title and abstract do not clearly state the direction of the effect."

  if (insignificantCount > 0) {
    direction = "insignificant"
    confidence = outcomeIsDirect && hasAbstract ? "high" : "moderate"
    rationale = "The abstract uses non-significant or minimal-effect language."
  } else if (mixedCount > 0 || (negativeCount > 0 && positiveCount > 0)) {
    direction = "mixed"
    confidence = hasAbstract ? "moderate" : "low"
    rationale = moderators.length > 0
      ? `The study suggests the effect depends on moderators such as ${moderators.join(", ")}.`
      : "The abstract contains mixed or conditional effect language."
  } else if (negativeCount > 0 && (outcomeIsDirect || negativeCount >= 2)) {
    direction = "negative"
    confidence = outcomeIsDirect && hasAbstract ? "high" : hasAbstract ? "moderate" : "low"
    rationale = moderators.length > 0
      ? `The paper links the topic to negative outcomes, especially around ${moderators.join(", ")}.`
      : "The abstract emphasizes lower performance, harm, or problematic use."
  } else if (positiveCount > 0 && outcomeIsDirect) {
    direction = "positive"
    confidence = hasAbstract ? "moderate" : "low"
    rationale = moderators.length > 0
      ? `The paper reports positive outcomes under conditions such as ${moderators.join(", ")}.`
      : "The abstract emphasizes improved or beneficial academic outcomes."
  }

  if (assessment.relationshipStrength === "contextual" && confidence !== "high") {
    confidence = "low"
  }

  return {
    direction,
    confidence,
    rationale,
    moderators,
  }
}

function extractQuotedPhrases(query: string) {
  const matches = Array.from(query.matchAll(/"([^"]+)"/g)).map((match) => match[1]?.trim()).filter(Boolean)
  return uniqueNormalizedStrings(matches)
}

function findMatchedHintPhrases(text: string, hints: readonly string[]) {
  const normalized = normalizeText(text)

  if (!normalized) {
    return [] as string[]
  }

  const matched = Array.from(
    new Set(
      hints
        .map((hint) => normalizeText(hint))
        .filter((hint) => hint && normalized.includes(hint))
        .sort((left, right) => right.length - left.length)
    )
  )

  return matched.filter((hint, index) => {
    return !matched.slice(0, index).some((existing) => existing.includes(hint))
  })
}

function cleanupConceptCandidate(value: string) {
  const normalized = normalizeText(value)

  if (!normalized) {
    return ""
  }

  return normalized
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(
      /\b(?:among|amongst|for|within|in|at|from|of)\s+(?:the\s+)?(?:students?|teachers?|employees?|participants?|respondents?|grade\s+\d+|senior high school students?|junior high school students?|high school students?|college students?|university students?|undergraduate students?|graduate students?|learners?|adolescents?)\b.*$/i,
      ""
    )
    .replace(/^(?:and|or|of|on|to|for|with)\s+/i, "")
    .replace(/\s+(?:and|or)$/i, "")
    .replace(/\s+/g, " ")
    .trim()
}

function queryHasSystemIntent(value: string) {
  const normalized = normalizeText(value)

  if (!normalized) {
    return false
  }

  const tokens = normalized.split(" ").filter(Boolean)
  const artifactHits = tokens.filter((token) => SYSTEM_INTENT_ARTIFACT_WORDS.has(token)).length
  const actionHits = tokens.filter((token) => SYSTEM_INTENT_ACTION_WORDS.has(token)).length
  const designIntent =
    /\b(?:design|develop|development|implement|implementation|prototype|framework|architecture)\b/.test(normalized)
  const compoundSystemPhrase =
    /\b(?:web|mobile|online|digital|information|management|monitoring|tracking|reporting)\s+(?:system|platform|application|app|dashboard|portal|tool)\b/.test(normalized)

  if (compoundSystemPhrase) {
    return true
  }

  if (artifactHits > 0 && (actionHits > 0 || designIntent)) {
    return true
  }

  return SYSTEM_HINTS.some((hint) => normalized.includes(normalizeText(hint)))
}

function sanitizeSearchPlanningPhrase(value: string) {
  const cleaned = cleanupConceptCandidate(value)

  if (!cleaned) {
    return ""
  }

  const words = cleaned
    .split(" ")
    .filter(Boolean)
    .filter((word) => !AMBIGUOUS_SEARCH_TERMS.has(word))

  return words.join(" ").trim()
}

function dedupeNormalized(values: string[]) {
  return uniqueNormalizedStrings(values.map((value) => normalizeText(value)).filter(Boolean))
}

function sanitizePhraseCandidates(values: Array<string | null | undefined>, limit = 12) {
  return uniqueNormalizedStrings(
    values
      .map((value) => (typeof value === "string" ? sanitizeSearchPlanningPhrase(value) : ""))
      .filter((value) => value.length > 1)
  ).slice(0, limit)
}

function hasPopulationSignals(value: string) {
  return extractPopulationCategoryMatches(value).length > 0 || extractSpecializedHigherEducationTerms(value).length > 0
}

function extractFallbackConceptCandidates(text: string) {
  const normalized = normalizeText(text)

  if (!normalized) {
    return [] as string[]
  }

  const pairCandidates = extractRelationshipConceptPairs(normalized).flatMap((pair) => [pair.subject, pair.variable])
  const residual = normalized
    .replace(/\b(?:effects?|impact|impacts|influence|relationship|relationships|association|associated|correlation|correlates|linked|predict|predicts|predictor|determine|determines|determining|examine|examines|examined|assess|assesses|assessed|role)\b/g, " ")
    .replace(/\b(?:between|among|amongst|with|without|via|using|through|toward|towards|into|from|for|of|on|and)\b/g, " ")
    .replace(/[,:;()/-]+/g, " ")
  const residualCandidates = Array.from(
    new Set(
      residual
        .split(/\b(?:in relation to|versus|vs)\b/g)
        .flatMap((segment) => segment.split(/\s{2,}/g))
        .map((segment) => cleanupConceptCandidate(segment))
        .map((segment) => sanitizeSearchPlanningPhrase(segment))
        .filter(Boolean)
    )
  )

  return sanitizePhraseCandidates(
    [...pairCandidates, ...residualCandidates],
    8
  ).filter((candidate) => {
    const meaningfulTokens = extractMeaningfulTokens(candidate)
    const containsStrongToken = meaningfulTokens.some(
      (token) => token.length > 4 && !GENERIC_CONCEPT_WORDS.has(token) && !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(token)
    )

    return (
      meaningfulTokens.length >= 2 &&
      containsStrongToken &&
      !hasPopulationSignals(candidate) &&
      !queryHasSystemIntent(candidate)
    )
  })
}

function filterResidualConceptsForFallback(candidates: string[], options?: { exclude?: string[]; populationOnly?: boolean }) {
  const excluded = new Set((options?.exclude ?? []).map((value) => normalizeText(value)))

  return uniqueNormalizedStrings(candidates).filter((candidate) => {
    const normalized = normalizeText(candidate)

    if (!normalized || excluded.has(normalized)) {
      return false
    }

    if (options?.populationOnly) {
      return hasPopulationSignals(candidate)
    }

    return !hasPopulationSignals(candidate) && !queryHasSystemIntent(candidate)
  })
}

function extractEmergencyHintFallback(
  texts: string[],
  hints: readonly string[],
  options?: { requirePopulationSignals?: boolean }
) {
  const normalizedTexts = uniqueNormalizedStrings(texts).map((text) => normalizeText(text)).filter(Boolean)

  if (normalizedTexts.length === 0) {
    return [] as string[]
  }

  return sanitizePhraseCandidates(
    normalizedTexts.flatMap((text) =>
      findMatchedHintPhrases(text, hints).filter((phrase) =>
        options?.requirePopulationSignals ? hasPopulationSignals(phrase) : true
      )
    ),
    4
  )
}

function extractPopulationFallbackCandidates(values: string[]) {
  const categories = uniqueNormalizedStrings(
    values.flatMap((value) =>
      extractPopulationCategoryMatches(value).flatMap((match) => match.terms)
    )
  )
  const specialized = uniqueNormalizedStrings(
    values.flatMap((value) => extractSpecializedHigherEducationTerms(value))
  )

  return sanitizePhraseCandidates([...specialized, ...categories], 6)
}

function stripConceptPhrases(text: string, phrases: string[]) {
  const normalized = normalizeText(text)

  if (!normalized) {
    return ""
  }

  let stripped = ` ${normalized} `

  uniqueNormalizedStrings(phrases)
    .map((phrase) => normalizeText(phrase))
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)
    .forEach((phrase) => {
      stripped = stripped.replace(new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "g"), " ")
    })

  return cleanupConceptCandidate(
    stripped
      .replace(
        /\b(?:effects?|impacts?|influence|influences|influenced|role|relationship|relationships|association|associations|correlation|correlations|link|links|linked|predict|predicts|predictor|determine|determines|determining|examine|examines|examined|assess|assesses|assessed|explore|explores|explored|exploring|investigate|investigates|investigated|investigating|study|studies|studied|studying|analysis|analyze|analyzes|analyzed|analyzing)\b/g,
        " "
      )
      .replace(/\b(?:of|on|in|to|for|with|among|amongst|between|and|via|through|regarding|using|the)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  )
}

function deriveStructuredSubjectCandidates(input: {
  sourceTexts: string[]
  variablePhrases: string[]
  populationPhrases: string[]
}) {
  const excludedPhrases = new Set(
    [...input.variablePhrases, ...input.populationPhrases].map((phrase) => normalizeText(phrase)).filter(Boolean)
  )

  return sanitizePhraseCandidates(
    input.sourceTexts.map((text) =>
      stripConceptPhrases(text, [...input.variablePhrases, ...input.populationPhrases])
    ),
    6
  ).filter((candidate) => {
    const normalizedCandidate = normalizeText(candidate)

    if (
      !normalizedCandidate ||
      excludedPhrases.has(normalizedCandidate) ||
      hasPopulationSignals(candidate) ||
      queryHasSystemIntent(candidate) ||
      extractRelationshipConceptPairs(candidate).length > 0
    ) {
      return false
    }

    const strongTokens = getStrongMeaningfulTokens(candidate)
    return strongTokens.length >= 1 && extractMeaningfulTokens(candidate).length >= 2
  })
}

function extractMeaningfulTokens(value: string) {
  return normalizeText(value)
    .split(" ")
    .filter(
      (word) =>
        word.length > 2 &&
        !STOP_WORDS.has(word) &&
        !GENERIC_SEARCH_ANCHOR_WORDS.has(word) &&
        !AMBIGUOUS_SEARCH_TERMS.has(word)
    )
}

function createConceptAliasGroup(
  canonical: string,
  anchoredAliases: string[] = [],
  broadAliases: string[] = []
): ConceptAliasGroup {
  const normalizedCanonical = normalizeText(canonical)

  return {
    canonical: normalizedCanonical,
    anchoredAliases: dedupeNormalized(anchoredAliases).filter((alias) => alias !== normalizedCanonical),
    broadAliases: dedupeNormalized(broadAliases).filter(
      (alias) => alias !== normalizedCanonical && !anchoredAliases.map((value) => normalizeText(value)).includes(alias)
    ),
  }
}

function getSubjectResearchVariantAliases(canonical: string, allowBroadAliases: boolean) {
  const normalized = normalizeText(canonical)

  if (!normalized) {
    return {
      anchoredAliases: [] as string[],
      broadAliases: [] as string[],
    }
  }

  const educationalGameSignals =
    /\b(?:learning|education|educational|teaching|instruction|classroom|quiz|curriculum|pedagog|gamification|training)\b/.test(normalized)
  const hasGamingSignals =
    /\b(?:gaming|game|games|gamer|gamers)\b/.test(normalized)

  if (!hasGamingSignals || educationalGameSignals) {
    return {
      anchoredAliases: [] as string[],
      broadAliases: [] as string[],
    }
  }

  const anchoredAliases = new Set<string>()
  const broadAliases = new Set<string>()
  const hasMobileGaming = /\bmobile\s+gaming\b/.test(normalized) || /\bmobile\s+game(?:s)?\b/.test(normalized)
  const hasOnlineGaming = /\bonline\s+gaming\b/.test(normalized) || /\bonline\s+game(?:s)?\b/.test(normalized)
  const hasVideoGaming = /\bvideo\s+gaming\b/.test(normalized) || /\bvideo\s+game(?:s)?\b/.test(normalized)

  if (/\bgaming\b/.test(normalized)) {
    anchoredAliases.add(normalized.replace(/\bgaming\b/g, "game").trim())
  }

  if (/\bgames\b/.test(normalized)) {
    anchoredAliases.add(normalized.replace(/\bgames\b/g, "gaming").trim())
  }

  if (!allowBroadAliases) {
    return {
      anchoredAliases: Array.from(anchoredAliases).filter(Boolean),
      broadAliases: [] as string[],
    }
  }

  anchoredAliases.add("gaming addiction")
  anchoredAliases.add("problematic gaming")

  broadAliases.add("video gaming")
  broadAliases.add("online gaming")
  broadAliases.add("electronic gaming")
  broadAliases.add("computer gaming")

  if (hasMobileGaming) {
    anchoredAliases.add("mobile game addiction")
    anchoredAliases.add("problem mobile gaming")
    anchoredAliases.add("problematic mobile gaming")
    anchoredAliases.add("smartphone gaming")
    broadAliases.add("internet gaming disorder")
  }

  if (hasOnlineGaming || hasVideoGaming) {
    broadAliases.add("gaming disorder")
  }

  return {
    anchoredAliases: Array.from(anchoredAliases).filter(Boolean),
    broadAliases: Array.from(broadAliases).filter(Boolean),
  }
}

function expandSubjectConceptAliases(
  phrase: string,
  options?: { allowBroadAliases?: boolean }
) {
  const baseGroup = expandConceptAliases(phrase, options)

  if (!baseGroup) {
    return null as ConceptAliasGroup | null
  }

  const variants = getSubjectResearchVariantAliases(
    getCanonicalConcept(baseGroup),
    options?.allowBroadAliases !== false
  )

  return createConceptAliasGroup(
    getCanonicalConcept(baseGroup),
    uniqueNormalizedStrings([
      ...baseGroup.anchoredAliases,
      ...variants.anchoredAliases,
    ]),
    uniqueNormalizedStrings([
      ...baseGroup.broadAliases,
      ...variants.broadAliases,
    ])
  )
}

function getCanonicalConcept(group: ConceptAliasGroup | undefined) {
  return group?.canonical || ""
}

function getAnchoredAliases(group: ConceptAliasGroup | undefined) {
  if (!group) {
    return [] as string[]
  }

  return dedupeNormalized([group.canonical, ...group.anchoredAliases])
}

function getAllAliases(group: ConceptAliasGroup | undefined) {
  if (!group) {
    return [] as string[]
  }

  return dedupeNormalized([group.canonical, ...group.anchoredAliases, ...group.broadAliases])
}

function getSecondaryConceptAlias(group: ConceptAliasGroup | undefined) {
  return group?.anchoredAliases[0] || group?.broadAliases[0] || ""
}

function collectQueryableConceptPhrases(
  groups: ConceptAliasGroup[],
  options?: { maxGroups?: number; maxAnchoredPerGroup?: number; includeBroad?: boolean; maxPhrases?: number }
) {
  const maxGroups = options?.maxGroups ?? groups.length
  const maxAnchoredPerGroup = options?.maxAnchoredPerGroup ?? 1
  const maxPhrases = options?.maxPhrases ?? 6

  return uniqueNormalizedStrings(
    groups
      .slice(0, maxGroups)
      .flatMap((group) => [
        getCanonicalConcept(group),
        ...group.anchoredAliases.slice(0, maxAnchoredPerGroup),
        ...(options?.includeBroad ? group.broadAliases.slice(0, 1) : []),
      ])
      .filter(Boolean)
  ).slice(0, maxPhrases)
}

function normalizeComparableToken(value: string) {
  const token = normalizeText(value)

  if (!token) {
    return ""
  }

  if (token.endsWith("ies") && token.length > 4) {
    return `${token.slice(0, -3)}y`
  }

  if (token.endsWith("ing") && token.length > 5) {
    return token.slice(0, -3)
  }

  if (token.endsWith("ed") && token.length > 4) {
    return token.slice(0, -2)
  }

  if (token.endsWith("es") && token.length > 4) {
    return token.slice(0, -2)
  }

  if (token.endsWith("s") && token.length > 3) {
    return token.slice(0, -1)
  }

  return token
}

function extractComparableTokens(value: string) {
  return uniqueNormalizedStrings(
    extractMeaningfulTokens(value)
      .map((token) => normalizeComparableToken(token))
      .filter((token) => token.length > 2)
  )
}

function getStrongMeaningfulTokens(value: string) {
  return extractMeaningfulTokens(value).filter(
    (word) => !GENERIC_CONCEPT_WORDS.has(word) && !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(word)
  )
}

function hasMeaningfulConceptOverlap(left: string, right: string) {
  const leftTokens = extractComparableTokens(left).filter(
    (token) => !GENERIC_CONCEPT_WORDS.has(token) && !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(token)
  )
  const rightTokens = new Set(
    extractComparableTokens(right).filter(
      (token) => !GENERIC_CONCEPT_WORDS.has(token) && !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(token)
    )
  )

  if (leftTokens.length === 0 || rightTokens.size === 0) {
    return false
  }

  return leftTokens.some((token) => rightTokens.has(token))
}

function conceptAppearsInText(value: string, group: ConceptAliasGroup | undefined) {
  const normalizedValue = normalizeText(value)

  if (!normalizedValue || !group) {
    return false
  }

  if (getAllAliases(group).some((alias) => textContainsTerm(normalizedValue, alias))) {
    return true
  }

  const canonical = getCanonicalConcept(group)
  if (!canonical) {
    return false
  }

  const canonicalTokens = extractComparableTokens(canonical).filter(
    (token) => !GENERIC_CONCEPT_WORDS.has(token) && !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(token)
  )
  if (canonicalTokens.length === 0) {
    return false
  }

  const valueTokens = new Set(extractComparableTokens(normalizedValue))
  const tokenMatches = canonicalTokens.filter((token) => valueTokens.has(token)).length
  return tokenMatches >= Math.min(2, canonicalTokens.length)
}

function flattenConceptGroups(
  groups: ConceptAliasGroup[],
  mode: "canonical" | "anchored" | "all" = "all"
) {
  return groups.flatMap((group) =>
    mode === "canonical"
      ? [getCanonicalConcept(group)]
      : mode === "anchored"
        ? getAnchoredAliases(group)
        : getAllAliases(group)
  )
}

function extractAnchorTerms(values: string[]) {
  const phraseWeights = new Map<string, number>()
  const tokenWeights = new Map<string, number>()
  const addWeight = (map: Map<string, number>, key: string, amount: number) => {
    if (!key) {
      return
    }

    map.set(key, (map.get(key) || 0) + amount)
  }

  values.forEach((value, index) => {
    const normalized = sanitizeSearchPlanningPhrase(value)

    if (!normalized) {
      return
    }

    const baseWeight = index === 0 ? 4 : index <= 2 ? 3 : 2
    const meaningfulTokens = extractMeaningfulTokens(normalized).filter(
      (word) => !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(word)
    )
    const compactPhrase = meaningfulTokens.join(" ").trim()

    if (normalized.includes(" ")) {
      addWeight(phraseWeights, normalized, baseWeight)
    }

    if (compactPhrase.split(" ").filter(Boolean).length >= 2) {
      addWeight(phraseWeights, compactPhrase, baseWeight + 2)
    }

    meaningfulTokens.forEach((word) => addWeight(tokenWeights, word, baseWeight))
  })

  const rankedPhrases = Array.from(phraseWeights.entries())
    .sort((left, right) => {
      if (left[1] !== right[1]) {
        return right[1] - left[1]
      }

      return right[0].length - left[0].length
    })
    .map(([phrase]) => phrase)
    .slice(0, 6)
  const rankedTokens = Array.from(tokenWeights.entries())
    .sort((left, right) => {
      if (left[1] !== right[1]) {
        return right[1] - left[1]
      }

      return right[0].length - left[0].length
    })
    .map(([token]) => token)
    .slice(0, 4)

  return uniqueNormalizedStrings([...rankedPhrases, ...rankedTokens]).slice(0, 10)
}

function buildDomainAnchors(profile: SearchProfile) {
  const phraseAnchors = new Set<string>()
  const tokenAnchors = new Set<string>()

  uniqueNormalizedStrings([
    ...profile.searchConcepts,
    ...profile.systemConcepts,
    ...profile.subjectConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
    ...profile.variableConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
    ...profile.anchorTerms,
  ])
    .map((value) => sanitizeSearchPlanningPhrase(value))
    .filter(Boolean)
    .forEach((candidate) => {
      if (candidate.includes(" ")) {
        phraseAnchors.add(candidate)
      }

      candidate.split(" ").forEach((word) => {
        if (
          word.length > 2 &&
          !STOP_WORDS.has(word) &&
          !GENERIC_SEARCH_ANCHOR_WORDS.has(word) &&
          !AMBIGUOUS_SEARCH_TERMS.has(word) &&
          !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(word)
        ) {
          tokenAnchors.add(word)
        }
      })
    })

  return {
    phraseAnchors: Array.from(phraseAnchors).sort((a, b) => b.length - a.length).slice(0, 8),
    tokenAnchors: Array.from(tokenAnchors).slice(0, 5),
  }
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function textContainsTerm(text: string, term: string) {
  const normalizedText = normalizeText(text)
  const normalizedTerm = normalizeText(term)

  if (!normalizedText || !normalizedTerm) {
    return false
  }

  if (normalizedTerm.includes(" ")) {
    return normalizedText.includes(normalizedTerm)
  }

  return new RegExp(`\\b${escapeRegExp(normalizedTerm)}\\b`).test(normalizedText)
}

function splitBrandedTopicVariants(value: string | null | undefined) {
  const raw = typeof value === "string" ? value.trim() : ""

  if (!raw) {
    return [] as string[]
  }

  const variants = new Set<string>([raw])
  const colonParts = raw.split(":").map((part) => part.trim()).filter(Boolean)

  if (colonParts.length >= 2) {
    variants.add(colonParts.slice(1).join(": ").trim())
  }

  const dashParts = raw.split(/\s[-–]\s/).map((part) => part.trim()).filter(Boolean)

  if (dashParts.length >= 2) {
    variants.add(dashParts.slice(1).join(" ").trim())
  }

  return uniqueNormalizedStrings(Array.from(variants))
}

function extractRelationshipConceptPairs(text: string) {
  const normalized = normalizeText(text)

  if (!normalized) {
    return [] as RelationshipConceptPair[]
  }

  const leadingResearchVerb =
    "(?:examines?|examined|examining|explores?|explored|exploring|investigates?|investigated|investigating|assesses?|assessed|assessing|determines?|determined|determining|analyzes?|analyzed|analyzing|analyses|study|studies|studied|studying)\\s+"
  const patterns: Array<{ regex: RegExp; subjectGroup: number; variableGroup: number }> = [
    {
      regex: new RegExp(
        `\\b(?:${leadingResearchVerb})?(?:the\\s+)?(?:effects?|impact|impacts|influence|influences|role)\\s+of\\s+(.+?)\\s+(?:on|in|to|upon|toward|towards|regarding|for)\\s+(.+)`,
        "i"
      ),
      subjectGroup: 1,
      variableGroup: 2,
    },
    {
      regex: new RegExp(
        `\\b(?:${leadingResearchVerb})?(?:the\\s+)?(?:relationship|association|correlation|link)\\s+between\\s+(.+?)\\s+and\\s+(.+)`,
        "i"
      ),
      subjectGroup: 1,
      variableGroup: 2,
    },
    {
      regex: /\b(?:the\s+)?(.+?)\s+in relation to\s+(.+)/i,
      subjectGroup: 1,
      variableGroup: 2,
    },
  ]

  const pairs: RelationshipConceptPair[] = []

  for (const pattern of patterns) {
    const match = normalized.match(pattern.regex)

    if (!match) {
      continue
    }

    const subject = cleanupConceptCandidate(match[pattern.subjectGroup] || "")
    const variable = cleanupConceptCandidate(match[pattern.variableGroup] || "")

    if (!subject || !variable) {
      continue
    }

    const alreadyAdded = pairs.some((pair) => pair.subject === subject && pair.variable === variable)
    if (!alreadyAdded) {
      pairs.push({ subject, variable })
    }
  }

  return pairs
}

function coerceSearchResearchContext(value: unknown): SearchResearchContext | null {
  if (!value || typeof value !== "object") {
    return null
  }

  const state = value as Partial<SearchResearchContext>

  return {
    topic: typeof state.topic === "string" ? state.topic.trim() : "",
    objective: typeof state.objective === "string" ? state.objective.trim() : "",
    population: typeof state.population === "string" ? state.population.trim() : "",
    context: typeof state.context === "string" ? state.context.trim() : "",
    implementationFocus: typeof state.implementationFocus === "string" ? state.implementationFocus.trim() : "",
    variables: Array.isArray(state.variables)
      ? state.variables.map((item) => String(item).trim()).filter(Boolean)
      : [],
  }
}

function buildDisplayTopicLabel(query: string, researchState: SearchResearchContext | null) {
  const topic = formatTopicLabel(researchState?.topic || query, "your topic")
  const population = typeof researchState?.population === "string" ? researchState.population.trim() : ""

  if (!topic || !population) {
    return topic
  }

  if (normalizeText(topic).includes(normalizeText(population))) {
    return topic
  }

  return `${topic} among ${population}`
}

function expandConceptAliases(
  phrase: string,
  options?: { allowBroadAliases?: boolean }
) {
  const candidates = sanitizePhraseCandidates(
    [
      phrase,
      cleanupConceptCandidate(phrase),
      sanitizeSearchPlanningPhrase(phrase),
      ...splitBrandedTopicVariants(phrase),
    ],
    6
  )
  const canonical = candidates[0] || normalizeText(phrase)

  if (!canonical) {
    return null as ConceptAliasGroup | null
  }

  const anchoredAliases = candidates.filter((candidate) => candidate !== canonical)
  const meaningfulBroadTokens = extractMeaningfulTokens(canonical).filter(
    (word) =>
      word.length > 4 &&
      !GENERIC_CONCEPT_WORDS.has(word) &&
      !WEAK_SINGLE_DOMAIN_ANCHOR_WORDS.has(word)
  )
  const broadAliases =
    options?.allowBroadAliases !== false &&
    canonical.split(" ").length <= 4 &&
    meaningfulBroadTokens.length >= 2
      ? uniqueNormalizedStrings([
          meaningfulBroadTokens.join(" "),
          meaningfulBroadTokens.slice(0, 2).join(" "),
          meaningfulBroadTokens.slice(-2).join(" "),
        ])
          .filter((alias) => alias.split(" ").filter(Boolean).length >= 2 && alias !== canonical)
          .slice(0, 2)
      : []

  return createConceptAliasGroup(canonical, anchoredAliases, broadAliases)
}

function isEquivalentAcademicOutcome(value: string) {
  const normalized = normalizeText(value)

  if (!normalized) {
    return false
  }

  return ACADEMIC_OUTCOME_EQUIVALENTS.some((term) => {
    const normalizedTerm = normalizeText(term)
    return (
      normalized === normalizedTerm ||
      normalized.includes(normalizedTerm) ||
      normalizedTerm.includes(normalized) ||
      hasMeaningfulConceptOverlap(normalized, normalizedTerm)
    )
  })
}

function expandVariableConceptAliases(
  phrase: string,
  options?: { allowBroadAliases?: boolean }
) {
  const baseGroup = expandConceptAliases(phrase, options)

  if (!baseGroup) {
    return null as ConceptAliasGroup | null
  }

  const canonical = getCanonicalConcept(baseGroup)

  if (!isEquivalentAcademicOutcome(canonical)) {
    return baseGroup
  }

  const anchoredAliases = uniqueNormalizedStrings([
    ...baseGroup.anchoredAliases,
    ...ACADEMIC_OUTCOME_EQUIVALENTS,
  ]).filter((alias) => normalizeText(alias) !== canonical)

  return createConceptAliasGroup(canonical, anchoredAliases, baseGroup.broadAliases)
}

function buildSearchProfile(
  query: string,
  researchState: SearchResearchContext | null,
  options?: {
    retrievalMode?: "strict" | "recovery"
    allowFallbackConcepts?: boolean
    allowBroadAliases?: boolean
  }
): SearchProfile {
  const retrievalMode = options?.retrievalMode ?? "strict"
  const allowFallbackConcepts = options?.allowFallbackConcepts ?? (retrievalMode === "recovery")
  const allowBroadAliases = options?.allowBroadAliases ?? (retrievalMode === "recovery")
  const quotedPhrases = sanitizePhraseCandidates(extractQuotedPhrases(query), 8)
  const profileSourceTexts = uniqueNormalizedStrings([
    ...splitBrandedTopicVariants(query),
    ...splitBrandedTopicVariants(researchState?.topic),
    ...splitBrandedTopicVariants(researchState?.objective),
    ...splitBrandedTopicVariants(researchState?.implementationFocus),
  ])
  const systemIntent = profileSourceTexts.some((text) => queryHasSystemIntent(text))
  const relationshipPairs = profileSourceTexts.flatMap((text) => extractRelationshipConceptPairs(text))
  const relationshipSubjectPhrases = sanitizePhraseCandidates(
    relationshipPairs.map((pair) => pair.subject),
    8
  )
  const explicitStateVariablePhrases = sanitizePhraseCandidates(
    (researchState?.variables ?? []).filter((candidate) => {
      const normalizedCandidate = normalizeText(candidate)

      if (!normalizedCandidate) {
        return false
      }

      return !relationshipSubjectPhrases.some((subjectPhrase) =>
        normalizedCandidate === normalizeText(subjectPhrase) ||
        hasMeaningfulConceptOverlap(candidate, subjectPhrase)
      )
    }),
    8
  )
  const explicitVariablePhrases = sanitizePhraseCandidates(
    [
      ...relationshipPairs.map((pair) => pair.variable),
      ...explicitStateVariablePhrases,
    ],
    8
  )
  const derivedPopulationPhrases = extractPopulationFallbackCandidates([
    query,
    researchState?.population || "",
    researchState?.context || "",
    researchState?.objective || "",
    ...quotedPhrases,
    ...profileSourceTexts,
  ])
  const explicitPopulationPhrases = sanitizePhraseCandidates(
    [researchState?.population, researchState?.context, ...derivedPopulationPhrases],
    6
  )
  const explicitSystemPhrases = systemIntent
    ? sanitizePhraseCandidates(
        [
          researchState?.implementationFocus,
          ...profileSourceTexts.filter((text) => queryHasSystemIntent(text)),
        ],
        6
      )
    : []
  const fallbackSourceCandidates = allowFallbackConcepts
    ? profileSourceTexts.flatMap((text) => extractFallbackConceptCandidates(text))
    : []
  const residualSubjectPhrases = fallbackSourceCandidates.filter(Boolean)
  const sourceDrivenVariableCandidates = allowFallbackConcepts
    ? filterResidualConceptsForFallback(
        [
          ...quotedPhrases,
          ...fallbackSourceCandidates,
        ],
        {
          exclude: [
            ...explicitPopulationPhrases,
            ...explicitSystemPhrases,
          ],
        }
      )
    : []
  const residualPopulationPhrases = allowFallbackConcepts
    ? filterResidualConceptsForFallback(
        [
          ...quotedPhrases,
          ...fallbackSourceCandidates,
        ],
        { populationOnly: true }
      )
    : []
  const fallbackVariablePhrases =
    !allowFallbackConcepts
      ? []
      : explicitVariablePhrases.length > 0
      ? []
      : sourceDrivenVariableCandidates.length > 0
        ? sanitizePhraseCandidates(sourceDrivenVariableCandidates, 6)
        : (() => {
            const emergencyOutcomePhrases = extractEmergencyHintFallback(
              [
                researchState?.objective || "",
                query,
              ],
              OUTCOME_HINTS
            )

            return emergencyOutcomePhrases.filter((phrase) => {
              const normalizedPhrase = normalizeText(phrase)
              const objectiveText = normalizeText(researchState?.objective || "")
              const queryText = normalizeText(query)

              return (
                textContainsTerm(objectiveText, normalizedPhrase) ||
                textContainsTerm(queryText, normalizedPhrase)
              )
            })
          })()
  const fallbackPopulationPhrases =
    !allowFallbackConcepts
      ? []
      : explicitPopulationPhrases.length > 0
      ? []
      : residualPopulationPhrases.length > 0
        ? sanitizePhraseCandidates(residualPopulationPhrases, 4)
        : derivedPopulationPhrases.length > 0
          ? derivedPopulationPhrases
        : extractEmergencyHintFallback(
            [
              query,
              researchState?.population || "",
              researchState?.context || "",
              researchState?.objective || "",
            ],
            POPULATION_HINTS,
            { requirePopulationSignals: true }
          )
  const preliminaryVariablePhrases = uniqueNormalizedStrings([
    ...explicitVariablePhrases,
    ...fallbackVariablePhrases,
  ]).slice(0, 8)
  const populationPhrases = uniqueNormalizedStrings([
    ...explicitPopulationPhrases,
    ...fallbackPopulationPhrases,
  ]).slice(0, 6)
  const structuredSubjectPhrases = deriveStructuredSubjectCandidates({
    sourceTexts: [
      query,
      researchState?.topic || "",
      researchState?.objective || "",
      ...profileSourceTexts,
      ...quotedPhrases,
    ],
    variablePhrases: preliminaryVariablePhrases,
    populationPhrases,
  })
  const subjectLikePhrases = uniqueNormalizedStrings([
    ...relationshipSubjectPhrases,
    ...structuredSubjectPhrases,
  ])
  const variablePhrases = preliminaryVariablePhrases.filter((phrase) => {
    const normalizedPhrase = normalizeText(phrase)

    return (
      normalizedPhrase &&
      !subjectLikePhrases.some((subjectPhrase) => {
        const normalizedSubject = normalizeText(subjectPhrase)

        return (
          normalizedPhrase === normalizedSubject ||
          hasMeaningfulConceptOverlap(phrase, subjectPhrase)
        )
      })
    )
  }).slice(0, 8)
  const variableSet = new Set(variablePhrases.map((phrase) => normalizeText(phrase)))
  const populationSet = new Set(populationPhrases.map((phrase) => normalizeText(phrase)))
  const subjectPhrases = sanitizePhraseCandidates(
    [
      ...relationshipPairs.map((pair) => pair.subject),
      ...structuredSubjectPhrases,
      relationshipPairs.length === 0 && structuredSubjectPhrases.length === 0 ? researchState?.topic : "",
      ...quotedPhrases,
      ...residualSubjectPhrases,
      !queryHasSystemIntent(researchState?.implementationFocus || "")
      ? researchState?.implementationFocus
      : "",
    ],
    10
  ).filter((phrase) => {
    const normalizedPhrase = normalizeText(phrase)

    return (
      normalizedPhrase &&
      !variableSet.has(normalizedPhrase) &&
      !populationSet.has(normalizedPhrase) &&
      extractRelationshipConceptPairs(normalizedPhrase).length === 0 &&
      !RELATION_HINTS.some((term) => normalizedPhrase.includes(normalizeText(term)))
    )
  })

  const normalizedSourceTexts = profileSourceTexts.map((text) => normalizeText(text))
  const relationIntent =
    relationshipPairs.length > 0 ||
    (researchState?.variables?.length ?? 0) > 0 ||
    (subjectPhrases.length > 0 && variablePhrases.length > 0)
      ? true
      : quotedPhrases.length >= 2 ||
        normalizedSourceTexts.some((text) =>
          RELATION_HINTS.some((term) => text.includes(normalizeText(term)))
        )

  const anchorTerms = extractAnchorTerms([
    query,
    ...subjectPhrases,
    ...variablePhrases,
    ...populationPhrases,
    ...explicitSystemPhrases,
  ])
  const searchConcepts = uniqueNormalizedStrings([
    ...subjectPhrases,
    ...variablePhrases,
    ...populationPhrases,
    ...explicitSystemPhrases,
  ]).slice(0, 10)

  return {
    displayTopic: buildDisplayTopicLabel(query, researchState),
    subjectConcepts: subjectPhrases.map((phrase) => expandSubjectConceptAliases(phrase, { allowBroadAliases })).filter((group): group is ConceptAliasGroup => Boolean(group)),
    variableConcepts: variablePhrases.map((phrase) => expandVariableConceptAliases(phrase, { allowBroadAliases })).filter((group): group is ConceptAliasGroup => Boolean(group)),
    populationConcepts: populationPhrases.map((phrase) => expandConceptAliases(phrase, { allowBroadAliases })).filter((group): group is ConceptAliasGroup => Boolean(group)),
    relationIntent,
    searchConcepts,
    systemConcepts: explicitSystemPhrases,
    anchorTerms,
    aiQueries: [],
    excludeTerms: [],
    aiPlanned: false,
    retrievalMode,
  }
}

function sanitizeSearchPlanArray(value: unknown, limit = 8) {
  if (!Array.isArray(value)) {
    return [] as string[]
  }

  return uniqueNormalizedStrings(
    value
      .map((item) => (typeof item === "string" ? sanitizeSearchPlanningPhrase(item) : ""))
      .filter((item) => item.length > 1)
  ).slice(0, limit)
}

function mergeSearchProfileWithPlan(
  base: SearchProfile,
  plan: SearchPlan,
  options?: {
    allowRecoveryExpansion?: boolean
  }
): SearchProfile {
  const allowRecoveryExpansion = options?.allowRecoveryExpansion ?? (base.retrievalMode === "recovery")
  const basePrimarySubject = getCanonicalConcept(base.subjectConcepts[0])
  const basePrimaryVariable = getCanonicalConcept(base.variableConcepts[0])
  const baseSubjectCanonicals = new Set(
    base.subjectConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean).map((value) => normalizeText(value))
  )
  const basePopulationCanonicals = new Set(
    base.populationConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean).map((value) => normalizeText(value))
  )
  const aiSubjectPhrases = sanitizeSearchPlanArray([
    ...(plan.coreConcepts ?? []),
    ...(allowRecoveryExpansion ? (plan.relatedConcepts ?? []) : []),
  ]).filter((phrase) => {
    if (!basePrimarySubject) {
      return true
    }

    if (!allowRecoveryExpansion) {
      return false
    }

    return hasMeaningfulConceptOverlap(phrase, basePrimarySubject)
  })
  const aiVariablePhrases = sanitizeSearchPlanArray([
    ...(allowRecoveryExpansion ? (plan.relatedConcepts ?? []) : []),
    ...(base.variableConcepts.length > 0 ? (plan.coreConcepts ?? []) : []),
  ]).filter((phrase) => {
    const normalizedPhrase = normalizeText(phrase)

    if (
      !normalizedPhrase ||
      baseSubjectCanonicals.has(normalizedPhrase) ||
      basePopulationCanonicals.has(normalizedPhrase) ||
      hasPopulationSignals(phrase) ||
      queryHasSystemIntent(phrase)
    ) {
      return false
    }

    const meaningfulTokens = extractMeaningfulTokens(phrase)
    if (meaningfulTokens.length >= 2) {
      return true
    }

    return Boolean(basePrimaryVariable && hasMeaningfulConceptOverlap(phrase, basePrimaryVariable))
  })
  const aiPopulationPhrases = sanitizeSearchPlanArray(plan.populationConcepts, 4)
  const aiSystemTerms = sanitizeSearchPlanArray(plan.systemTerms, 6)
  const aiQueries = sanitizeSearchPlanArray(plan.queries, 6).filter((candidate) => {
    if (!base.subjectConcepts[0]) {
      return true
    }

    return conceptAppearsInText(candidate, base.subjectConcepts[0]) || hasMeaningfulConceptOverlap(candidate, basePrimarySubject)
  })
  const excludeTerms = sanitizeSearchPlanArray(plan.excludeTerms, 6)
  const mergedSubjectPhrases = uniqueNormalizedStrings([
    ...base.subjectConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
    ...(base.subjectConcepts.length === 0 || allowRecoveryExpansion ? aiSubjectPhrases : []),
  ]).slice(0, allowRecoveryExpansion ? 10 : 8)
  const mergedVariablePhrases = uniqueNormalizedStrings([
    ...base.variableConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
    ...(allowRecoveryExpansion ? aiVariablePhrases : []),
  ]).filter((phrase) => {
    const normalizedPhrase = normalizeText(phrase)

    return (
      normalizedPhrase &&
      !basePopulationCanonicals.has(normalizedPhrase) &&
      !hasPopulationSignals(phrase) &&
      !queryHasSystemIntent(phrase)
    )
  }).slice(0, 8)
  const mergedPopulationPhrases = uniqueNormalizedStrings([
    ...base.populationConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
    ...aiPopulationPhrases,
  ]).slice(0, 6)

  const mergedSearchConcepts = uniqueNormalizedStrings([
    ...(plan.normalizedTopic ? [plan.normalizedTopic] : []),
    ...mergedSubjectPhrases,
    ...mergedVariablePhrases,
    ...mergedPopulationPhrases,
    ...aiSystemTerms,
    ...base.searchConcepts,
  ]).slice(0, 12)

  return {
    ...base,
    subjectConcepts: mergedSubjectPhrases
      .map((phrase) => expandSubjectConceptAliases(phrase, { allowBroadAliases: allowRecoveryExpansion }))
      .filter((group): group is ConceptAliasGroup => Boolean(group)),
    variableConcepts: mergedVariablePhrases
      .map((phrase) => expandVariableConceptAliases(phrase, { allowBroadAliases: allowRecoveryExpansion }))
      .filter((group): group is ConceptAliasGroup => Boolean(group)),
    populationConcepts: mergedPopulationPhrases
      .map((phrase) => expandConceptAliases(phrase, { allowBroadAliases: allowRecoveryExpansion }))
      .filter((group): group is ConceptAliasGroup => Boolean(group)),
    systemConcepts: uniqueNormalizedStrings([...base.systemConcepts, ...aiSystemTerms]),
    searchConcepts: mergedSearchConcepts,
    anchorTerms: extractAnchorTerms([
      ...(allowRecoveryExpansion ? aiQueries : []),
      ...mergedSearchConcepts,
      ...base.anchorTerms,
    ]),
    aiQueries: allowRecoveryExpansion ? aiQueries : base.aiQueries,
    excludeTerms: allowRecoveryExpansion ? excludeTerms : base.excludeTerms,
    aiPlanned: aiQueries.length > 0 || aiSubjectPhrases.length > 0,
  }
}

async function buildSearchProfileWithAI(query: string, researchState: SearchResearchContext | null) {
  const baseProfile = buildSearchProfile(query, researchState, {
    retrievalMode: "strict",
    allowFallbackConcepts: false,
    allowBroadAliases: false,
  })

  try {
    const content = await createTextCompletion({
      temperature: 0.1,
      maxTokens: 900,
      requireJson: true,
      messages: [
        {
          role: "system",
          content: `You plan academic literature search strategies.

Return valid JSON only with this shape:
{
  "normalizedTopic": "short phrase",
  "coreConcepts": ["concept"],
  "relatedConcepts": ["concept"],
  "populationConcepts": ["population"],
  "systemTerms": ["system term"],
  "queries": ["academic search query"],
  "excludeTerms": ["likely false-positive term"]
}

Rules:
- Infer concepts from meaning, not just exact keyword overlap.
- Always expand the user's topic into semantically related academic search concepts, even when the original wording is vague, branded, or informal.
- Work for any topic, not just one domain.
- When the topic expresses a relationship, keep the main subject or exposure in coreConcepts. Do not collapse the topic into only the outcome, population, or a generic academic-performance phrase.
- Add close indexing variants for the same subject when appropriate, such as behavior/intensity/addiction/problematic-use wording, but only when they still refer to the same underlying exposure.
- Queries should be concise academic search phrases, usually 3 to 8 words.
- Each query must retain the main subject anchor when one is present in the topic.
- When the outcome is an educational or academic result, include nearby academic indexing phrases if they are semantically equivalent or clearly adjacent in the literature.
- Include synonyms, task terms, technologies, methods, or domain wording only when they are clearly relevant.
- Do not turn ambiguous modifiers like "unknown", "known", "novel", or "recent" into core search concepts unless the user is explicitly studying that idea itself.
- If the topic includes an acronym or branded term such as "RAG", expand it only when the expansion is domain-relevant.
- Use excludeTerms sparingly, only for obvious false-positive domains likely caused by ambiguous words.
- Do not invent populations if none are given.
- Avoid broad filler like "study", "research", "effect", or "paper" as standalone concepts.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            userQuery: query,
            extractedState: researchState,
            seedProfile: {
              relationIntent: baseProfile.relationIntent,
              searchConcepts: baseProfile.searchConcepts,
              subjectConcepts: baseProfile.subjectConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
              variableConcepts: baseProfile.variableConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
              populationConcepts: baseProfile.populationConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
              systemConcepts: baseProfile.systemConcepts,
              anchorTerms: baseProfile.anchorTerms,
            },
          }),
        },
      ],
    })

    const parsed = parseJsonObject(content) as SearchPlan
    return mergeSearchProfileWithPlan(baseProfile, parsed, { allowRecoveryExpansion: false })
  } catch {
    return baseProfile
  }
}

function countConceptMatches(
  text: string,
  titleText: string,
  conceptGroups: ConceptAliasGroup[],
  mode: "all" | "anchored" = "all"
): ConceptMatch {
  return conceptGroups.reduce<ConceptMatch>(
    (summary, group) => {
      const aliases = mode === "anchored" ? getAnchoredAliases(group) : getAllAliases(group)
      const matchesTitle = aliases.some((alias) => textContainsTerm(titleText, alias))
      const matchesText = matchesTitle || aliases.some((alias) => textContainsTerm(text, alias))

      if (!matchesText) {
        return summary
      }

      return {
        matches: summary.matches + 1,
        titleMatches: summary.titleMatches + (matchesTitle ? 1 : 0),
      }
    },
    { matches: 0, titleMatches: 0 }
  )
}

function countHighConfidenceConceptMatches(
  contentText: string,
  titleText: string,
  abstractText: string,
  conceptGroups: ConceptAliasGroup[]
): ConceptMatch {
  return conceptGroups.reduce<ConceptMatch>(
    (summary, group) => {
      const canonical = normalizeText(getCanonicalConcept(group))

      if (!canonical) {
        return summary
      }

      const canonicalTokens = canonical
        .split(" ")
        .filter(
          (word) =>
            word.length > 2 &&
            !STOP_WORDS.has(word) &&
            !GENERIC_SEARCH_ANCHOR_WORDS.has(word) &&
            !AMBIGUOUS_SEARCH_TERMS.has(word)
        )
      const titleCanonicalMatch = textContainsTerm(titleText, canonical)
      const abstractCanonicalMatch = textContainsTerm(abstractText, canonical)
      const contentCanonicalMatch = textContainsTerm(contentText, canonical)
      const tokenMatches = canonicalTokens.filter((token) => textContainsTerm(contentText, token)).length
      const requiredTokenMatches =
        canonicalTokens.length <= 1
          ? canonicalTokens.length
          : Math.min(2, canonicalTokens.length)
      const hasStrongMatch =
        titleCanonicalMatch ||
        abstractCanonicalMatch ||
        (requiredTokenMatches > 0 && tokenMatches >= requiredTokenMatches) ||
        (canonicalTokens.length === 0 && contentCanonicalMatch)

      if (!hasStrongMatch) {
        return summary
      }

      return {
        matches: summary.matches + 1,
        titleMatches: summary.titleMatches + (titleCanonicalMatch ? 1 : 0),
      }
    },
    { matches: 0, titleMatches: 0 }
  )
}

function getConceptEvidenceTier(input: {
  required: boolean
  highConfidence: boolean
  anchored: boolean
  broad: boolean
}): ConceptEvidenceTier {
  if (!input.required) {
    return "missing"
  }

  if (input.highConfidence) {
    return "canonical"
  }

  if (input.anchored) {
    return "anchored"
  }

  if (input.broad) {
    return "broad"
  }

  return "missing"
}

function getEvidenceTierScore(
  tier: ConceptEvidenceTier,
  weights: { canonical: number; anchored: number; broad: number; missing: number }
) {
  if (tier === "canonical") return weights.canonical
  if (tier === "anchored") return weights.anchored
  if (tier === "broad") return weights.broad
  return weights.missing
}

function countRelationMatches(text: string, titleText: string) {
  return RELATION_HINTS.reduce((count, term) => {
    if (titleText.includes(term)) {
      return count + 2
    }

    if (text.includes(term)) {
      return count + 1
    }

    return count
  }, 0)
}

function isLeisureGamingSubject(value: string) {
  const normalized = normalizeText(value)

  if (!normalized) {
    return false
  }

  return (
    /\b(?:gaming|game|games|gamer|gamers)\b/.test(normalized) &&
    !/\b(?:learning|education|educational|teaching|instruction|classroom|quiz|gamification|training)\b/.test(normalized)
  )
}

function isEducationalGamingInterventionPaper(titleText: string, abstractText: string) {
  const text = `${titleText} ${abstractText}`.trim()

  if (!text) {
    return false
  }

  const educationalSignals = [
    "game based learning",
    "mobile game based learning",
    "learning game",
    "mobile learning game",
    "educational game",
    "quiz game",
    "augmented reality",
    "application to enhance",
    "enhance academic performance",
    "instructional strategy",
    "classroom intervention",
    "teaching strategy",
  ]
  const behavioralGamingSignals = [
    "gaming addiction",
    "problematic gaming",
    "internet gaming disorder",
    "mobile gaming hours",
    "time spent gaming",
    "gaming frequency",
    "gaming habits",
    "play time",
    "in game spending",
    "player preferences",
    "gaming context",
    "sleep quality",
  ]

  return (
    educationalSignals.some((term) => text.includes(term)) &&
    !behavioralGamingSignals.some((term) => text.includes(term))
  )
}

function assessPaperWithProfile(paper: Paper, profile: SearchProfile): PaperSearchAssessment {
  const titleText = normalizeText(paper.title || "")
  const abstractText = normalizeText(paper.abstract || "")
  const contentText = normalizeText(`${paper.title || ""} ${paper.abstract || ""}`)
  const text = normalizeText(`${paper.title || ""} ${paper.abstract || ""} ${paper.journal || ""} ${paper.authors.join(" ")}`)
  const primarySubjectConcepts = profile.subjectConcepts.slice(0, 1)
  const primaryVariableConcepts = profile.variableConcepts.slice(0, 1)
  const subject = countConceptMatches(contentText, titleText, profile.subjectConcepts)
  const variable = countConceptMatches(contentText, titleText, profile.variableConcepts)
  const population = countConceptMatches(contentText, titleText, profile.populationConcepts)
  const primarySubject = countConceptMatches(contentText, titleText, primarySubjectConcepts)
  const primaryVariable = countConceptMatches(contentText, titleText, primaryVariableConcepts)
  const anchoredSubject = countConceptMatches(contentText, titleText, primarySubjectConcepts, "anchored")
  const anchoredVariable = countConceptMatches(contentText, titleText, primaryVariableConcepts, "anchored")
  const highConfidenceSubject = countHighConfidenceConceptMatches(
    contentText,
    titleText,
    abstractText,
    primarySubjectConcepts
  )
  const highConfidenceVariable = countHighConfidenceConceptMatches(
    contentText,
    titleText,
    abstractText,
    primaryVariableConcepts
  )
  const abstractAnchoredSubject = countConceptMatches(abstractText, "", primarySubjectConcepts, "anchored")
  const abstractAnchoredVariable = countConceptMatches(abstractText, "", primaryVariableConcepts, "anchored")
  const relationMatches = countRelationMatches(text, titleText)
  const anchorMatches = countKeywordMatches(text, profile.anchorTerms)
  const domainAnchors = buildDomainAnchors(profile)
  const domainPhraseMatches = countKeywordMatches(text, domainAnchors.phraseAnchors)
  const domainTitlePhraseMatches = countKeywordMatches(titleText, domainAnchors.phraseAnchors)
  const domainTokenMatches = countKeywordMatches(text, domainAnchors.tokenAnchors)
  const populationAnalysis = analyzePopulationFit(paper, profile)

  const requiresSubject = profile.subjectConcepts.length > 0
  const requiresVariable = profile.variableConcepts.length > 0
  const requiresPopulation = profile.populationConcepts.length > 0
  const requiresCoreRelationship = requiresSubject && requiresVariable
  const requiresAnchors = profile.anchorTerms.length > 0

  const broadSubjectMatch = !requiresSubject || primarySubject.matches > 0
  const broadVariableMatch = !requiresVariable || primaryVariable.matches > 0
  const hasPopulation = !requiresPopulation || populationAnalysis.fit !== "mismatch"
  const hasAnchor = !requiresAnchors || anchorMatches > 0
  const hasCoreRelationship = broadSubjectMatch && broadVariableMatch
  const bothInAbstract = abstractAnchoredSubject.matches > 0 && abstractAnchoredVariable.matches > 0
  const strongSubjectEvidence =
    !requiresSubject || anchoredSubject.titleMatches > 0 || abstractAnchoredSubject.matches > 0
  const strongVariableEvidence =
    !requiresVariable || anchoredVariable.titleMatches > 0 || abstractAnchoredVariable.matches > 0
  const initialHighConfidenceSubjectEvidence =
    !requiresSubject || highConfidenceSubject.titleMatches > 0 || highConfidenceSubject.matches > 0
  const initialHighConfidenceVariableEvidence =
    !requiresVariable || highConfidenceVariable.titleMatches > 0 || highConfidenceVariable.matches > 0
  const subjectEvidenceTier = getConceptEvidenceTier({
    required: requiresSubject,
    highConfidence: initialHighConfidenceSubjectEvidence,
    anchored: strongSubjectEvidence,
    broad: broadSubjectMatch,
  })
  const variableEvidenceTier = getConceptEvidenceTier({
    required: requiresVariable,
    highConfidence: initialHighConfidenceVariableEvidence,
    anchored: strongVariableEvidence,
    broad: broadVariableMatch,
  })
  const highConfidenceSubjectEvidence = !requiresSubject || subjectEvidenceTier === "canonical"
  const highConfidenceVariableEvidence = !requiresVariable || variableEvidenceTier === "canonical"
  const strongCoreRelationship =
    (subjectEvidenceTier === "canonical" || subjectEvidenceTier === "anchored") &&
    (variableEvidenceTier === "canonical" || variableEvidenceTier === "anchored")
  const anchoredSupportSubjectEvidence =
    !requiresSubject || subjectEvidenceTier === "canonical" || subjectEvidenceTier === "anchored"
  const anchoredSupportVariableEvidence =
    !requiresVariable || variableEvidenceTier === "canonical" || variableEvidenceTier === "anchored"
  const relevantSubjectMatch = anchoredSupportSubjectEvidence
  const relevantVariableMatch = anchoredSupportVariableEvidence
  const domainAnchorCount = domainAnchors.phraseAnchors.length + domainAnchors.tokenAnchors.length
  const domainGateEnabled =
    domainAnchorCount >= 2 &&
    (profile.searchConcepts.length > 0 || profile.systemConcepts.length > 0 || requiresSubject || requiresVariable)
  const primarySubjectLabel = getCanonicalConcept(profile.subjectConcepts[0])
  const leisureGamingTopic = isLeisureGamingSubject(primarySubjectLabel)
  const educationalGamingMismatch =
    leisureGamingTopic &&
    isEducationalGamingInterventionPaper(titleText, abstractText)
  const hasStrongDomainAlignment =
    domainTitlePhraseMatches > 0 ||
    domainPhraseMatches > 0 ||
    domainTokenMatches >= Math.min(2, Math.max(1, domainAnchors.tokenAnchors.length))
  const domainMismatch =
    educationalGamingMismatch ||
    domainGateEnabled &&
    !hasStrongDomainAlignment &&
    (
      requiresCoreRelationship
        ? !highConfidenceSubjectEvidence || !highConfidenceVariableEvidence
        : requiresSubject
          ? !relevantSubjectMatch
          : requiresVariable
            ? !relevantVariableMatch
            : subject.matches === 0 && variable.matches === 0
    )
  const directRelationshipSignal =
    relationMatches > 0 ||
    (anchoredSubject.titleMatches > 0 && anchoredVariable.titleMatches > 0) ||
    (anchoredSubject.titleMatches > 0 && abstractAnchoredVariable.matches > 0) ||
    (anchoredVariable.titleMatches > 0 && abstractAnchoredSubject.matches > 0) ||
    bothInAbstract
  const titleCenteredSubject = anchoredSubject.titleMatches > 0 || highConfidenceSubject.titleMatches > 0
  const titleCenteredVariable = anchoredVariable.titleMatches > 0 || highConfidenceVariable.titleMatches > 0
  const contextOnlyStudy =
    /\b(?:bibliometric|scientometric|trend analysis|mapping study|systematic mapping|research trends?)\b/.test(titleText) &&
    (!titleCenteredVariable || !highConfidenceVariableEvidence)
  const strongVariableSignal =
    anchoredVariable.matches > 0 &&
    (
      anchoredVariable.titleMatches > 0 ||
      anchoredSubject.titleMatches > 0 ||
      bothInAbstract
    )
  const strongRelationSignal =
    relationMatches > 0 &&
    (
      hasCoreRelationship ||
      anchoredSubject.titleMatches > 0 ||
      anchoredVariable.titleMatches > 0
    )
  const outcomeFit = analyzeOutcomeFit(
    paper,
    profile,
    variableEvidenceTier,
    broadVariableMatch,
    subjectEvidenceTier,
    highConfidenceSubjectEvidence || anchoredSupportSubjectEvidence || titleCenteredSubject
  )
  const evidenceDepth = detectEvidenceDepth(paper)
  const broadVariableOnly = requiresVariable && variableEvidenceTier === "broad"
  const exactPopulationForPrimary = !requiresPopulation || populationAnalysis.fit === "matched"
  const canonicalOutcomeGrounded =
    !requiresVariable ||
    profile.variableConcepts.some((group) => {
      const canonical = getCanonicalConcept(group)
      return canonical && (textContainsTerm(titleText, canonical) || textContainsTerm(abstractText, canonical))
    })
  const coreSubjectGrounded =
    !requiresSubject ||
    anchoredSubject.matches > 0 ||
    highConfidenceSubject.titleMatches > 0
  const coreVariableGrounded =
    !requiresVariable ||
    anchoredVariable.matches > 0 ||
    highConfidenceVariable.titleMatches > 0 ||
    canonicalOutcomeGrounded
  const exactOutcomeForPrimary = !requiresVariable || (outcomeFit === "matched" && canonicalOutcomeGrounded)
  const detailedEvidenceForPrimary = evidenceDepth === "title-abstract"
  const directRelationshipGrounded =
    !profile.relationIntent || directRelationshipSignal || (strongCoreRelationship && bothInAbstract)
  const hardSubjectMiss =
    requiresSubject &&
    !coreSubjectGrounded &&
    (requiresCoreRelationship || requiresAnchors || outcomeFit !== "unclear")
  const semanticSupportVariableEvidence =
    !requiresVariable ||
    highConfidenceVariableEvidence ||
    anchoredSupportVariableEvidence ||
    primaryVariable.matches > 0 ||
    variable.matches > 0 ||
    outcomeFit === "partial"
  const supportPopulationAcceptable =
    !requiresPopulation ||
    populationAnalysis.fit === "matched" ||
    populationAnalysis.fit === "broader"
  const supportRelationshipSignal =
    strongRelationSignal ||
    strongVariableSignal ||
    bothInAbstract ||
    relationMatches > 0
  const supportSubjectCoreRequired =
    !requiresSubject ||
    coreSubjectGrounded ||
    titleCenteredSubject
  const supportOutcomeCoreRequired =
    !requiresVariable ||
    coreVariableGrounded ||
    outcomeFit === "matched" ||
    (outcomeFit === "partial" && titleCenteredSubject && supportRelationshipSignal)
  const supportPrecisionGuard =
    !requiresCoreRelationship
      ? supportSubjectCoreRequired &&
        (
          highConfidenceSubjectEvidence ||
          titleCenteredSubject ||
          supportRelationshipSignal ||
          outcomeFit === "matched"
        )
      : (
          supportSubjectCoreRequired &&
          supportOutcomeCoreRequired &&
          (
            (coreSubjectGrounded && outcomeFit === "matched") ||
            (coreSubjectGrounded && coreVariableGrounded && supportRelationshipSignal) ||
            (titleCenteredSubject && outcomeFit === "partial" && supportRelationshipSignal) ||
            (titleCenteredSubject && titleCenteredVariable)
          )
        )
  const titleCenteredForPrimary =
    !requiresCoreRelationship
      ? (!requiresSubject || titleCenteredSubject) && (!requiresVariable || titleCenteredVariable)
      : titleCenteredSubject &&
        (
          titleCenteredVariable ||
          (relationMatches > 0 && abstractAnchoredVariable.matches > 0)
        )

  const isPrimary =
    !hardSubjectMiss &&
    !contextOnlyStudy &&
    !domainMismatch &&
    hasAnchor &&
    relevantSubjectMatch &&
    relevantVariableMatch &&
    detailedEvidenceForPrimary &&
    titleCenteredForPrimary &&
    highConfidenceSubjectEvidence &&
    highConfidenceVariableEvidence &&
    exactPopulationForPrimary &&
    exactOutcomeForPrimary &&
    directRelationshipGrounded

  const isSupport =
    !isPrimary &&
    !hardSubjectMiss &&
    !contextOnlyStudy &&
    !domainMismatch &&
    !broadVariableOnly &&
    hasAnchor &&
    supportPrecisionGuard &&
    supportPopulationAcceptable &&
    supportSubjectCoreRequired &&
    supportOutcomeCoreRequired &&
    evidenceDepth === "title-abstract" &&
    semanticSupportVariableEvidence &&
    (
      requiresCoreRelationship
        ? supportSubjectCoreRequired &&
          semanticSupportVariableEvidence &&
          (
            (coreSubjectGrounded && outcomeFit === "matched") ||
            (coreSubjectGrounded && coreVariableGrounded && supportRelationshipSignal) ||
            (outcomeFit === "partial" && highConfidenceSubjectEvidence && supportRelationshipSignal)
          )
        : supportSubjectCoreRequired &&
          (
            highConfidenceSubjectEvidence ||
            highConfidenceVariableEvidence ||
            supportRelationshipSignal ||
            outcomeFit === "matched" ||
            (!requiresVariable && hasPopulation && relationMatches > 0)
          )
    )

  const isRelevant = isPrimary || isSupport
  const relationshipStrength = determineRelationshipStrength({
    isPrimary,
    isRelevant,
    subjectMatches: subject.matches,
    variableMatches: variable.matches,
    relationMatches,
  })
  const cautionNotes = dedupeStrings([
    populationAnalysis.fit === "mismatch"
      ? `Population mismatch: this paper focuses on ${populationAnalysis.conflictingTerms.join(", ")}, not the requested population.`
      : "",
    populationAnalysis.fit === "broader"
      ? "Population is related but not an exact match for the requested group, so use it as partial evidence instead of a precise population match."
      : "",
    populationAnalysis.fit === "unclear" && requiresPopulation
      ? "Population is not clearly stated in the available metadata."
      : "",
    outcomeFit === "partial"
      ? "The paper uses related outcomes, but it may not measure the exact dependent variable directly."
      : "",
    outcomeFit === "unclear" && requiresVariable
      ? "The exact dependent variable is not clearly stated in the available metadata."
      : "",
    !highConfidenceSubjectEvidence && requiresSubject
      ? "The paper does not show a high-confidence match for the main query subject in the title or abstract."
      : "",
    hardSubjectMiss
      ? "The paper overlaps with the outcome or population, but it does not ground the main query subject strongly enough to count as a supporting study."
      : "",
    !highConfidenceVariableEvidence && requiresVariable
      ? "The paper does not show a high-confidence match for the main query outcome in the title or abstract."
      : "",
    broadVariableOnly
      ? "The paper only overlaps with a broad outcome term, so it is too weak for a reliable supporting classification."
      : "",
    requiresCoreRelationship && broadSubjectMatch && broadVariableMatch && !anchoredSupportSubjectEvidence
      ? "The paper is related, but the main query subject is not anchored strongly enough for a reliable supporting match."
      : "",
    !titleCenteredForPrimary && requiresCoreRelationship
      ? "The title does not center the exact subject-outcome relationship strongly enough for a direct classification."
      : "",
    hasCoreRelationship && !strongCoreRelationship && requiresCoreRelationship
      ? "The paper mentions both sides of the query, but not strongly enough in the title or abstract to count as direct evidence."
      : "",
    domainMismatch
      ? "The paper overlaps only on broad or ambiguous terms and does not align with the core domain of the query."
      : "",
    contextOnlyStudy
      ? "The paper is a bibliometric or trend-mapping study, so it is too indirect to count as a supporting empirical match for this query."
      : "",
    educationalGamingMismatch
      ? "The paper studies a classroom or educational game intervention rather than students' own gaming behavior, so it does not align with the target exposure."
      : "",
    !hasAnchor && requiresAnchors
      ? "The paper does not share the core domain terms from the query, so it is likely off-topic."
      : "",
    evidenceDepth !== "title-abstract"
      ? "Assessment is based on limited metadata rather than a full abstract."
      : "",
  ])
  const populationPenalty =
    populationAnalysis.fit === "mismatch"
      ? 140
      : populationAnalysis.fit === "broader"
        ? 80
        : requiresPopulation && !hasPopulation
          ? 24
          : 0
  const variablePenalty =
    outcomeFit === "unclear" && requiresVariable
      ? 95
    : outcomeFit === "partial"
        ? 78
        : requiresVariable && !relevantVariableMatch
          ? 95
          : 0
  const subjectPenalty =
    requiresSubject && !relevantSubjectMatch
      ? 95
      : 0
  const hardSubjectPenalty = hardSubjectMiss ? 320 : 0
  const subjectTierScore = getEvidenceTierScore(subjectEvidenceTier, {
    canonical: 220,
    anchored: 130,
    broad: -40,
    missing: -180,
  })
  const variableTierScore = getEvidenceTierScore(variableEvidenceTier, {
    canonical: 210,
    anchored: 125,
    broad: 30,
    missing: -190,
  })
  const evidencePenalty =
    evidenceDepth === "metadata-only"
      ? 95
      : evidenceDepth === "title-only"
        ? 55
        : 0
  const anchorPenalty = requiresAnchors && !hasAnchor ? 180 : 0
  const domainPenalty = domainMismatch ? 260 : 0
  const contextOnlyPenalty = contextOnlyStudy ? 260 : 0
  const titleAlignmentPenalty =
    requiresCoreRelationship && !titleCenteredSubject && !titleCenteredVariable
      ? 72
      : requiresSubject && !titleCenteredSubject
        ? 45
        : requiresVariable && !titleCenteredVariable
          ? 40
          : 0

  return {
    isRelevant,
    isPrimary,
    subjectMatches: subject.matches,
    variableMatches: variable.matches,
    populationMatches: population.matches,
    relationMatches,
    populationFit: populationAnalysis.fit,
    outcomeFit,
    relationshipStrength,
    evidenceDepth,
    subjectEvidenceTier,
    variableEvidenceTier,
    coreSubjectGrounded,
    coreVariableGrounded,
    domainMismatch,
    cautionNotes,
    scoreBoost:
      subjectTierScore +
      variableTierScore +
      subject.matches * 118 +
      variable.matches * 82 +
      population.matches * 18 +
      relationMatches * 18 +
      subject.titleMatches * 70 +
      variable.titleMatches * 58 -
      hardSubjectPenalty -
      subjectPenalty -
      (highConfidenceSubjectEvidence ? 0 : requiresSubject ? 120 : 0) -
      (highConfidenceVariableEvidence ? 0 : requiresVariable ? 110 : 0) -
      (strongSubjectEvidence ? 0 : 80) -
      (strongVariableEvidence ? 0 : requiresVariable ? 70 : 0) -
      titleAlignmentPenalty -
      contextOnlyPenalty -
      domainPenalty -
      anchorPenalty -
      populationPenalty -
      variablePenalty -
      evidencePenalty,
  }
}

function sanitizeProviderSearchQuery(value: string) {
  const sanitized = value
    .replace(/["()]/g, " ")
    .replace(/\b(?:AND|OR|NOT)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()

  return sanitizeSearchPlanningPhrase(sanitized)
}

function buildProviderSearchQueries(query: string, profile: SearchProfile) {
  const conceptOnlyQuery = uniqueNormalizedStrings(profile.searchConcepts.slice(0, 5)).join(" ")
  const subjectPhrases = collectQueryableConceptPhrases(profile.subjectConcepts, {
    maxGroups: profile.retrievalMode === "recovery" ? 3 : 1,
    maxAnchoredPerGroup: profile.retrievalMode === "recovery" ? 2 : 1,
    includeBroad: profile.retrievalMode === "recovery",
    maxPhrases: profile.retrievalMode === "recovery" ? 6 : 3,
  })
  const variablePhrases = collectQueryableConceptPhrases(profile.variableConcepts, {
    maxGroups: profile.retrievalMode === "recovery" ? 2 : 1,
    maxAnchoredPerGroup: 1,
    includeBroad: profile.retrievalMode === "recovery",
    maxPhrases: 4,
  })
  const populationPhrases = collectQueryableConceptPhrases(profile.populationConcepts, {
    maxGroups: 2,
    maxAnchoredPerGroup: 1,
    includeBroad: true,
    maxPhrases: 3,
  })
  const primarySubject = subjectPhrases[0] || getCanonicalConcept(profile.subjectConcepts[0])
  const secondarySubject = subjectPhrases[1] || getSecondaryConceptAlias(profile.subjectConcepts[0])
  const primaryVariable = variablePhrases[0] || getCanonicalConcept(profile.variableConcepts[0])
  const secondaryVariable = variablePhrases[1] || getSecondaryConceptAlias(profile.variableConcepts[0])
  const primaryPopulation = populationPhrases[0] || getCanonicalConcept(profile.populationConcepts[0])
  const secondaryPopulation = populationPhrases[1] || getSecondaryConceptAlias(profile.populationConcepts[0])
  const coreRelationshipQuery = uniqueNormalizedStrings([
    primarySubject,
    primaryVariable,
    primaryPopulation,
  ]).join(" ")

  const broadRelationshipQuery = uniqueNormalizedStrings([
    primarySubject,
    primaryVariable,
  ]).join(" ")

  const noPopulationRelationshipQuery = uniqueNormalizedStrings([
    primarySubject,
    secondarySubject,
    primaryVariable,
  ]).join(" ")

  const noPopulationSynonymQuery = uniqueNormalizedStrings([
    primarySubject,
    secondarySubject,
    primaryVariable,
    secondaryVariable,
  ]).join(" ")

  const synonymExpandedQuery = uniqueNormalizedStrings([
    primarySubject,
    secondarySubject,
    primaryVariable,
    secondaryVariable,
    primaryPopulation,
  ]).join(" ")

  const populationBroadQuery = uniqueNormalizedStrings([
    primarySubject,
    primaryVariable,
    primaryPopulation,
    secondaryPopulation,
  ]).join(" ")

  const systemsQuery = profile.systemConcepts.length > 0
    ? uniqueNormalizedStrings([
        primarySubject,
        secondarySubject,
        ...profile.systemConcepts.slice(0, 2),
        primaryPopulation,
      ]).join(" ")
    : ""

  const cleanedOriginalQuery = sanitizeProviderSearchQuery(query)
  const subjectAnchoredQueries = (queries: string[]) => {
    return uniqueNormalizedStrings(queries).filter((candidate) => {
      if (!candidate) {
        return false
      }

      if (!profile.subjectConcepts[0]) {
        return true
      }

      return (
        conceptAppearsInText(candidate, profile.subjectConcepts[0]) ||
        hasMeaningfulConceptOverlap(candidate, primarySubject)
      )
    })
  }
  const buildQuery = (...parts: Array<string | null | undefined>) =>
    uniqueNormalizedStrings(parts.filter(Boolean) as string[]).join(" ")

  const strictQueries = subjectAnchoredQueries([
    coreRelationshipQuery,
    buildQuery(primarySubject, primaryVariable),
    buildQuery(primarySubject, secondaryVariable, primaryPopulation),
    buildQuery(primarySubject, secondaryVariable),
    buildQuery(primarySubject, primaryVariable, primaryPopulation),
    buildQuery(primarySubject, secondarySubject, primaryVariable),
    buildQuery(primarySubject, primaryPopulation),
    profile.systemConcepts.length > 0
      ? buildQuery(primarySubject, ...profile.systemConcepts.slice(0, 1), primaryPopulation)
      : "",
    primarySubject,
    !primarySubject ? cleanedOriginalQuery : "",
  ]).slice(0, 6)

  if (profile.retrievalMode === "strict") {
    return strictQueries
  }

  const recoverySubjectQueries = subjectPhrases
    .slice(0, 5)
    .flatMap((subjectPhrase) => [
      buildQuery(subjectPhrase, primaryVariable, primaryPopulation),
      buildQuery(subjectPhrase, primaryVariable),
      buildQuery(subjectPhrase, primaryPopulation),
      subjectPhrase,
    ])
  const recoveryOutcomeQueries = subjectPhrases
    .slice(0, 4)
    .flatMap((subjectPhrase) =>
      variablePhrases.slice(0, 3).map((variablePhrase) =>
        buildQuery(subjectPhrase, variablePhrase, primaryPopulation)
      )
    )
  const recoveryPopulationQueries = subjectPhrases
    .slice(0, 4)
    .flatMap((subjectPhrase) =>
      populationPhrases.slice(0, 2).map((populationPhrase) =>
        buildQuery(subjectPhrase, primaryVariable, populationPhrase)
      )
    )

  return subjectAnchoredQueries([
    ...strictQueries,
    ...recoveryOutcomeQueries,
    ...recoveryPopulationQueries,
    ...recoverySubjectQueries,
    broadRelationshipQuery,
    noPopulationRelationshipQuery,
    synonymExpandedQuery,
    noPopulationSynonymQuery,
    populationBroadQuery,
    ...profile.aiQueries,
    profile.systemConcepts.length > 0 ? systemsQuery : "",
    conceptOnlyQuery,
    !primarySubject ? cleanedOriginalQuery : "",
    buildQuery(primarySubject, secondarySubject, secondaryVariable),
  ]).slice(0, 12)
}

function formatAttemptedQuerySummary(attemptedQueries: string[]) {
  return uniqueNormalizedStrings(
    attemptedQueries
      .map((value) => sanitizeProviderSearchQuery(value))
      .filter((value) => value.length > 2)
  )
    .slice(0, 4)
    .map((value) => `"${value}"`)
    .join(", ")
}

function getQueryContext(query: string) {
  const normalized = normalizeText(query)
  const hasOjtIntent = /\bojt\b/.test(normalized) || normalized.includes("on the job training")
  const hasSystemIntent = queryHasSystemIntent(query)

  const aliasTerms = hasOjtIntent
    ? ["ojt", "on the job training", "internship", "practicum", "work immersion", "training manual"]
    : []

  const hasBiomedicalIntent = [
    "health",
    "medical",
    "medicine",
    "nursing",
    "psychology",
    "psychological",
    "mental health",
    "public health",
    "clinical",
    "biomedical",
    "disease",
    "patient",
    "therapy",
    "intervention",
  ].some((term) => normalized.includes(term))

  const systemTerms = hasSystemIntent
    ? ["system", "application", "platform", "dashboard", "monitoring", "tracking", "information system", "web based"]
    : []

  const expandedQuery = Array.from(new Set([query, ...aliasTerms, ...systemTerms])).join(" ")

  return {
    normalized,
    hasOjtIntent,
    hasSystemIntent,
    hasBiomedicalIntent,
    aliasTerms,
    systemTerms,
    expandedQuery,
  }
}

function extractKeywords(query: string) {
  return normalizeText(query)
    .split(" ")
    .filter(
      (word) =>
        word.length > 2 &&
        !STOP_WORDS.has(word) &&
        !AMBIGUOUS_SEARCH_TERMS.has(word) &&
        !GENERIC_CONCEPT_WORDS.has(word)
    )
}

function countKeywordMatches(text: string, keywords: string[]) {
  return keywords.reduce((count, keyword) => (textContainsTerm(text, keyword) ? count + 1 : count), 0)
}

function calculateRelevanceScore(query: string, paper: Paper, profile?: SearchProfile) {
  const context = getQueryContext(query)
  const keywords = extractKeywords(query)
  const title = paper.title || ""
  const abstract = paper.abstract || ""
  const journal = paper.journal || ""
  const authors = paper.authors.join(" ")
  const normalizedQuery = normalizeText(query)
  const normalizedTitle = normalizeText(title)
  const normalizedAbstract = normalizeText(abstract)
  const combinedText = `${title} ${abstract} ${journal} ${authors}`

  const titleMatches = countKeywordMatches(title, keywords)
  const abstractMatches = countKeywordMatches(abstract, keywords)
  const journalMatches = countKeywordMatches(journal, keywords)
  const authorMatches = countKeywordMatches(authors, keywords)
  const phraseInTitle = normalizedQuery.length > 0 && normalizedTitle.includes(normalizedQuery)
  const phraseInAbstract = normalizedQuery.length > 0 && normalizedAbstract.includes(normalizedQuery)
  const keywordCoverage = keywords.length > 0 ? (titleMatches + abstractMatches) / keywords.length : 0
  const aliasMatches = countKeywordMatches(combinedText, context.aliasTerms)
  const systemMatches = countKeywordMatches(combinedText, context.systemTerms)

  const citationWeight = Math.min(paper.citationCount || 0, 300)
  const abstractBonus = paper.abstract ? 18 : 0
  const doiBonus = paper.doi ? 8 : 0
  const openAccessBonus = paper.openAccess ? 8 : 0
  const recentYearBonus = paper.year ? Math.max(0, paper.year - 2015) : 0
  const sourceBonus =
    paper.source === "semantic_scholar" ? 10 :
    paper.source === "pubmed" ? 10 :
    paper.source === "europe_pmc" ? 9 :
    paper.source === "openalex" ? 8 :
    paper.source === "doaj" ? 8 :
    paper.source === "core" ? 7 :
    paper.source === "crossref" ? 6 :
    4
  const intentBonus = aliasMatches * 28 + systemMatches * 18
  const arxivPenalty = context.hasOjtIntent && paper.source === "arxiv" ? 80 : 0
  const biomedicalBonus =
    context.hasBiomedicalIntent && (paper.source === "pubmed" || paper.source === "europe_pmc")
      ? 35
      : 0
  const profileAssessment = profile ? assessPaperWithProfile(paper, profile) : null
  const profileBoost = profileAssessment ? profileAssessment.scoreBoost : 0
  const excludedTermPenalty =
    profile && profile.excludeTerms.some((term) => normalizeText(combinedText).includes(normalizeText(term)))
      ? profileAssessment && (profileAssessment.subjectMatches > 0 || profileAssessment.variableMatches > 0)
        ? 0
        : 140
      : 0
  const subjectMissPenalty =
    profileAssessment && !profileAssessment.coreSubjectGrounded && (profile?.subjectConcepts.length ?? 0) > 0
      ? 260
      : 0
  const wrongSubjectOutcomePenalty =
    profileAssessment &&
    !profileAssessment.coreSubjectGrounded &&
    (profileAssessment.outcomeFit === "matched" || profileAssessment.outcomeFit === "partial")
      ? 220
      : 0
  const thinMetadataPenalty =
    profileAssessment &&
    !profileAssessment.isPrimary &&
    profileAssessment.evidenceDepth !== "title-abstract"
      ? 90
      : 0

  return (
    titleMatches * 35 +
    abstractMatches * 14 +
    journalMatches * 8 +
    authorMatches * 4 +
    (phraseInTitle ? 60 : 0) +
    (phraseInAbstract ? 28 : 0) +
    keywordCoverage * 30 +
    citationWeight +
    abstractBonus +
    doiBonus +
    openAccessBonus +
    recentYearBonus +
    sourceBonus +
    intentBonus -
    arxivPenalty +
    biomedicalBonus +
    profileBoost -
    subjectMissPenalty -
    wrongSubjectOutcomePenalty -
    thinMetadataPenalty -
    excludedTermPenalty
  )
}

function isAssessmentStrongRetrievalCandidate(
  assessment: PaperSearchAssessment,
  profile?: Pick<SearchProfile, "subjectConcepts" | "variableConcepts" | "populationConcepts">
) {
  if (assessment.domainMismatch) {
    return false
  }

  const requiresSubject = (profile?.subjectConcepts.length ?? 0) > 0
  const requiresVariable = (profile?.variableConcepts.length ?? 0) > 0
  const requiresPopulation = (profile?.populationConcepts.length ?? 0) > 0
  const usableEvidence = assessment.evidenceDepth !== "metadata-only"
  const populationCompatible = assessment.populationFit !== "mismatch"
  const anchoredOutcomeSignal =
    assessment.outcomeFit === "matched" ||
    (
      assessment.coreVariableGrounded &&
      assessment.variableEvidenceTier !== "missing"
    ) ||
    (
      assessment.outcomeFit === "partial" &&
      (assessment.variableEvidenceTier === "canonical" || assessment.variableEvidenceTier === "anchored")
    )
  const relationshipSignal =
    assessment.relationshipStrength !== "contextual" || assessment.relationMatches > 0

  const strictCandidate =
    assessment.coreSubjectGrounded &&
    usableEvidence &&
    populationCompatible &&
    (
      requiresVariable
        ? anchoredOutcomeSignal
        : anchoredOutcomeSignal || relationshipSignal
    )

  const adjacentCandidate =
    requiresSubject &&
    requiresVariable &&
    !assessment.coreSubjectGrounded &&
    assessment.subjectEvidenceTier === "broad" &&
    assessment.evidenceDepth === "title-abstract" &&
    (!requiresPopulation || populationCompatible) &&
    anchoredOutcomeSignal

  return strictCandidate || adjacentCandidate
}

function isAssessmentBroadDiscoveryCandidate(
  assessment: PaperSearchAssessment,
  profile?: Pick<SearchProfile, "subjectConcepts" | "variableConcepts" | "populationConcepts">
) {
  if (assessment.domainMismatch || assessment.evidenceDepth === "metadata-only") {
    return false
  }

  if (assessment.isRelevant || isAssessmentStrongRetrievalCandidate(assessment, profile)) {
    return true
  }

  const requiresPopulation = (profile?.populationConcepts.length ?? 0) > 0
  const populationCompatible = !requiresPopulation || assessment.populationFit !== "mismatch"
  const subjectSignal =
    assessment.coreSubjectGrounded ||
    assessment.subjectEvidenceTier === "broad" ||
    assessment.subjectMatches > 0
  const outcomeSignal =
    assessment.outcomeFit === "matched" ||
    assessment.outcomeFit === "partial" ||
    assessment.coreVariableGrounded ||
    assessment.variableMatches > 0
  const relationshipSignal =
    assessment.relationshipStrength !== "contextual" || assessment.relationMatches > 0

  if (!populationCompatible) {
    return false
  }

  return (
    (subjectSignal && outcomeSignal) ||
    (subjectSignal && relationshipSignal && assessment.outcomeFit !== "unclear") ||
    (assessment.populationFit === "matched" && outcomeSignal)
  )
}

function isRelevantToQuery(query: string, paper: Paper, profile?: SearchProfile) {
  const profileAssessment = profile ? assessPaperWithProfile(paper, profile) : null
  const combinedText = normalizeText(`${paper.title || ""} ${paper.abstract || ""} ${paper.journal || ""}`)

  if (
    profile &&
    profile.excludeTerms.some((term) => combinedText.includes(normalizeText(term))) &&
    (!profileAssessment ||
      (profileAssessment.subjectMatches === 0 &&
        profileAssessment.variableMatches === 0 &&
        profileAssessment.populationMatches === 0))
  ) {
    return false
  }

  if (
    profile &&
    profileAssessment &&
    (profile.subjectConcepts.length > 0 || profile.variableConcepts.length > 0 || profile.populationConcepts.length > 0)
  ) {
    if (profileAssessment.isRelevant) {
      return true
    }

    return isAssessmentStrongRetrievalCandidate(profileAssessment, profile)
  }

  const context = getQueryContext(query)
  const keywords = extractKeywords(query)
  if (keywords.length === 0) return true

  const titleMatches = countKeywordMatches(paper.title || "", keywords)
  const abstractMatches = countKeywordMatches(paper.abstract || "", keywords)
  const normalizedQuery = normalizeText(query)
  const phraseInTitle = normalizeText(paper.title || "").includes(normalizedQuery)
  const phraseInAbstract = normalizeText(paper.abstract || "").includes(normalizedQuery)
  const combinedTextRaw = `${paper.title || ""} ${paper.abstract || ""} ${paper.journal || ""}`
  const aliasMatches = countKeywordMatches(combinedTextRaw, context.aliasTerms)
  const systemMatches = countKeywordMatches(combinedTextRaw, context.systemTerms)

  if (context.hasOjtIntent && context.hasSystemIntent) {
    return aliasMatches > 0 && systemMatches > 0
  }

  if (context.hasOjtIntent) {
    return aliasMatches > 0
  }

  if (phraseInTitle || phraseInAbstract) return true
  if (keywords.length === 1) return titleMatches > 0 || abstractMatches > 0
  const keywordRelevant = titleMatches >= 1 && (titleMatches + abstractMatches) >= 2

  return profileAssessment?.isRelevant || keywordRelevant
}

function matchesYearFilters(
  paper: Paper,
  yearFrom: number | null,
  yearTo: number | null
) {
  if (yearFrom || yearTo) {
    if (!paper.year) return false
  }

  if (yearFrom && paper.year && paper.year < yearFrom) return false
  if (yearTo && paper.year && paper.year > yearTo) return false

  return true
}

function buildSuggestedQueries(query: string) {
  const normalized = query.trim()
  if (!normalized) return []

  return [
    `${normalized} in the Philippines`,
    `${normalized} systematic review`,
    `${normalized} higher education`,
  ].filter((value, index, list) => list.indexOf(value) === index)
}

function buildSuggestedQueriesFromProfile(query: string, profile: SearchProfile) {
  const providerQueries = buildProviderSearchQueries(query, profile)

  return uniqueNormalizedStrings([
    ...providerQueries.slice(0, 4),
    ...buildSuggestedQueries(query),
  ]).slice(0, 5)
}

type SearchQualitySummary = {
  relevantCount: number
  directCount: number
  supportingCount: number
  titleAbstractCount: number
  lowEvidenceCount: number
  mismatchCount: number
  unclearPopulationCount: number
  unclearOutcomeCount: number
  contextualCount: number
  needsRefinement: boolean
}

function evaluateSearchQuality(
  assessedResults: AssessedPaperResult[],
  profile: SearchProfile
): SearchQualitySummary {
  const relevant = assessedResults.filter(({ assessment }) => assessment.isRelevant)
  const directCount = relevant.filter(({ assessment }) => assessment.isPrimary).length
  const supportingCount = Math.max(0, relevant.length - directCount)
  const titleAbstractCount = relevant.filter(
    ({ assessment }) => assessment.evidenceDepth === "title-abstract"
  ).length
  const lowEvidenceCount = relevant.filter(
    ({ assessment }) => assessment.evidenceDepth !== "title-abstract"
  ).length
  const mismatchCount = relevant.filter(
    ({ assessment }) => assessment.populationFit === "mismatch"
  ).length
  const unclearPopulationCount = relevant.filter(
    ({ assessment }) => assessment.populationFit === "unclear"
  ).length
  const unclearOutcomeCount = relevant.filter(
    ({ assessment }) => assessment.outcomeFit === "unclear"
  ).length
  const contextualCount = relevant.filter(
    ({ assessment }) => assessment.relationshipStrength === "contextual"
  ).length

  const needsRefinement =
    relevant.length < 4 ||
    directCount === 0 ||
    titleAbstractCount < Math.min(3, relevant.length) ||
    contextualCount >= Math.max(3, Math.ceil(relevant.length * 0.6)) ||
    mismatchCount > 0 ||
    (profile.variableConcepts.length > 0 &&
      unclearOutcomeCount >= Math.max(2, Math.ceil(relevant.length * 0.6)))

  return {
    relevantCount: relevant.length,
    directCount,
    supportingCount,
    titleAbstractCount,
    lowEvidenceCount,
    mismatchCount,
    unclearPopulationCount,
    unclearOutcomeCount,
    contextualCount,
    needsRefinement,
  }
}

async function refineSearchProfileAfterResultsWithAI(input: {
  query: string
  researchState: SearchResearchContext | null
  profile: SearchProfile
  attemptedQueries: string[]
  assessedResults: AssessedPaperResult[]
  quality: SearchQualitySummary
}) {
  const { query, researchState, profile, attemptedQueries, assessedResults, quality } = input
  const candidatePapers = assessedResults.slice(0, 14).map(({ paper, assessment }) => ({
    title: paper.title,
    journal: paper.journal,
    year: paper.year,
    abstract: truncateAbstract(paper.abstract, 260),
    matchType: assessment.isPrimary ? "direct" : assessment.isRelevant ? "supporting" : "background",
    populationFit: assessment.populationFit,
    outcomeFit: assessment.outcomeFit,
    relationshipStrength: assessment.relationshipStrength,
    evidenceDepth: assessment.evidenceDepth,
    cautionNotes: assessment.cautionNotes,
  }))

  try {
    const content = await createTextCompletion({
      temperature: 0.1,
      maxTokens: 900,
      requireJson: true,
      messages: [
        {
          role: "system",
          content: `You repair weak academic literature searches.

Return valid JSON only with this shape:
{
  "coreConcepts": ["concept"],
  "relatedConcepts": ["concept"],
  "queries": ["refined query"],
  "excludeTerms": ["term"]
}

Rules:
- Use the failed or weak first-pass results to infer what went wrong.
- Balance precision with recall. If the first pass looks too narrow, broaden the second pass with adjacent subject, outcome, and population variants before narrowing.
- If the first pass drifted into papers that only share an ambiguous word, remove that word from the refined search and favor the true domain anchors instead.
- Keep the refined queries anchored to the main subject or exposure from the user topic; do not refine into outcome-only or population-only searches.
- Recover close subject and outcome variants from near-miss papers when they still point to the same study variables.
- Add broader academic phrasing when it stays in the same research family, such as addiction, problematic use, frequency, GPA, grades, school performance, learning outcomes, or academic achievement.
- Prefer a mix of exact, adjacent, and broader-supporting queries rather than only narrowing to the exact title wording.
- Reject "same word, wrong field" matches such as unrelated physics, biology, or statistics papers that only echo a generic token from the topic.
- Add excludeTerms only for obvious false-positive domains that should be filtered early.
- Keep queries concise and academic.
- Do not repeat the already-attempted queries unless needed with a meaningful refinement.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            userQuery: query,
            extractedState: researchState,
            attemptedQueries,
            currentProfile: {
              searchConcepts: profile.searchConcepts,
              subjectConcepts: profile.subjectConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
              variableConcepts: profile.variableConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
              populationConcepts: profile.populationConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
              systemConcepts: profile.systemConcepts,
              excludeTerms: profile.excludeTerms,
            },
            quality,
            topResults: candidatePapers,
          }),
        },
      ],
    })

    const parsed = parseJsonObject(content) as SearchPlan
    return augmentRecoveryProfileFromResults(
      {
        ...mergeSearchProfileWithPlan(
          {
            ...profile,
            retrievalMode: "recovery",
          },
          parsed,
          { allowRecoveryExpansion: true }
        ),
        retrievalMode: "recovery",
      },
      assessedResults
    )
  } catch {
    return augmentRecoveryProfileFromResults(
      {
        ...profile,
        retrievalMode: "recovery",
      },
      assessedResults
    )
  }
}

async function executeSearchPass(input: {
  query: string
  profile: SearchProfile
  yearFrom: number | null
  yearTo: number | null
  perSourceLimit: number
  maxQueries: number
  providerResults?: ProviderSearchResults
  attemptedQueries?: string[]
}) {
  const {
    query,
    profile,
    yearFrom,
    yearTo,
    perSourceLimit,
    maxQueries,
    providerResults: initialProviderResults,
    attemptedQueries: initialAttemptedQueries,
  } = input

  const providerQueries = buildProviderSearchQueries(query, profile)
  const attemptedQueries = [...(initialAttemptedQueries ?? [])]
  let providerResults = initialProviderResults ?? createEmptyProviderResults()
  let filteredSourceResults = filterProviderResults(providerResults, query, yearFrom, yearTo, profile)
  let executed = 0

  for (const providerQuery of providerQueries) {
    if (executed >= maxQueries) {
      break
    }

    if (attemptedQueries.includes(providerQuery)) {
      continue
    }

    attemptedQueries.push(providerQuery)
    const nextProviderResults = await executeProviderSearches(providerQuery, perSourceLimit)
    providerResults = mergeProviderSearchResults(providerResults, nextProviderResults)
    executed += 1
  }

  filteredSourceResults = filterProviderResults(providerResults, query, yearFrom, yearTo, profile)

  return {
    providerResults,
    filteredSourceResults,
    attemptedQueries,
  }
}

function buildRetrievalCandidatePapers(input: {
  providerResults: ProviderSearchResults
  query: string
  yearFrom: number | null
  yearTo: number | null
  profile: SearchProfile
  limit?: number
}) {
  const { providerResults, query, yearFrom, yearTo, profile, limit = 72 } = input

  return collectDedupedProviderPapers(providerResults)
    .filter((paper) => matchesYearFilters(paper, yearFrom, yearTo))
    .map((paper) => {
      const assessment = assessPaperWithProfile(paper, profile)
      const broadDiscoveryCandidate = isAssessmentBroadDiscoveryCandidate(assessment, profile)
      const retrievalScore =
        calculateRelevanceScore(query, paper, profile) +
        (assessment.isRelevant ? 1200 : 0) +
        (assessment.isPrimary ? 300 : 0) +
        (isAssessmentStrongRetrievalCandidate(assessment, profile) ? 800 : 0) +
        (broadDiscoveryCandidate ? 420 : 0) +
        (assessment.coreSubjectGrounded ? 180 : 0) +
        (assessment.outcomeFit === "matched" ? 150 : assessment.outcomeFit === "partial" ? 80 : 0) +
        (assessment.populationFit === "matched" ? 70 : assessment.populationFit === "broader" ? 24 : 0) -
        (assessment.domainMismatch ? 900 : 0)

      return {
        paper,
        assessment,
        broadDiscoveryCandidate,
        retrievalScore,
      }
    })
    .filter(({ broadDiscoveryCandidate }) => broadDiscoveryCandidate)
    .sort((left, right) => {
      if (left.assessment.isRelevant !== right.assessment.isRelevant) {
        return Number(right.assessment.isRelevant) - Number(left.assessment.isRelevant)
      }

      if (left.assessment.isPrimary !== right.assessment.isPrimary) {
        return Number(right.assessment.isPrimary) - Number(left.assessment.isPrimary)
      }

      return right.retrievalScore - left.retrievalScore
    })
    .slice(0, limit)
    .map(({ paper }) => paper)
}

function getAssessmentRankingBand(assessment: PaperSearchAssessment) {
  if (assessment.isPrimary) {
    return 5
  }

  if (
    assessment.isRelevant &&
    assessment.coreSubjectGrounded &&
    assessment.outcomeFit === "matched" &&
    assessment.populationFit === "matched"
  ) {
    return 4
  }

  if (
    assessment.isRelevant &&
    assessment.coreSubjectGrounded &&
    (assessment.outcomeFit === "matched" || assessment.coreVariableGrounded)
  ) {
    return 3
  }

  if (assessment.isRelevant && assessment.coreSubjectGrounded) {
    return 2
  }

  if (!assessment.isRelevant && assessment.coreSubjectGrounded) {
    return 1
  }

  return 0
}

function sortAssessedResults(query: string, profile: SearchProfile, assessedResults: AssessedPaperResult[]) {
  return assessedResults.sort((a, b) => {
    if (a.strictPassHit !== b.strictPassHit) {
      return Number(b.strictPassHit) - Number(a.strictPassHit)
    }

    const leftBand = getAssessmentRankingBand(a.assessment)
    const rightBand = getAssessmentRankingBand(b.assessment)

    if (leftBand !== rightBand) {
      return rightBand - leftBand
    }

    return calculateRelevanceScore(query, b.paper, profile) - calculateRelevanceScore(query, a.paper, profile)
  })
}

function augmentRecoveryProfileFromResults(
  profile: SearchProfile,
  assessedResults: AssessedPaperResult[]
): SearchProfile {
  if (profile.retrievalMode !== "recovery") {
    return profile
  }

  const primarySubject = getCanonicalConcept(profile.subjectConcepts[0])
  const primaryVariable = getCanonicalConcept(profile.variableConcepts[0])
  const primaryPopulation = getCanonicalConcept(profile.populationConcepts[0])
  const existingSubjectPhrases = new Set(
    profile.subjectConcepts.map((group) => normalizeText(getCanonicalConcept(group))).filter(Boolean)
  )
  const existingVariablePhrases = new Set(
    profile.variableConcepts.map((group) => normalizeText(getCanonicalConcept(group))).filter(Boolean)
  )
  const titleRecoveredPairs = assessedResults
    .slice(0, 18)
    .map(({ paper }) => {
      const normalizedTitle = normalizeText(paper.title || "")
      const pairMatch = normalizedTitle.match(/\b(.+?)\s+and\s+(.+?)\s+(?:among|of|in)\s+(.+)/i)

      if (!pairMatch) {
        return null as { subject: string; variable: string } | null
      }

      const subject = cleanupConceptCandidate(pairMatch[1] || "")
      const variable = cleanupConceptCandidate(pairMatch[2] || "")

      if (!subject || !variable) {
        return null
      }

      if (
        primaryVariable &&
        (
          hasMeaningfulConceptOverlap(variable, primaryVariable) ||
          isEquivalentAcademicOutcome(variable)
        )
      ) {
        return { subject, variable }
      }

      return null
    })
    .filter((pair): pair is { subject: string; variable: string } => Boolean(pair))
  const candidateTexts = assessedResults
    .slice(0, 18)
    .flatMap(({ paper }) => [paper.title || "", truncateAbstract(paper.abstract, 280)])
    .filter(Boolean)

  const recoveredSubjectPhrases = sanitizePhraseCandidates(
    candidateTexts.flatMap((text) => [
      ...extractRelationshipConceptPairs(text).map((pair) => pair.subject),
      ...titleRecoveredPairs.map((pair) => pair.subject),
      ...extractFallbackConceptCandidates(text),
    ]),
    8
  ).filter((phrase) => {
    const normalizedPhrase = normalizeText(phrase)

    return (
      normalizedPhrase &&
      !existingSubjectPhrases.has(normalizedPhrase) &&
      !hasPopulationSignals(phrase) &&
      !queryHasSystemIntent(phrase) &&
      Boolean(primarySubject && hasMeaningfulConceptOverlap(phrase, primarySubject))
    )
  })

  const recoveredVariablePhrases = sanitizePhraseCandidates(
    candidateTexts.flatMap((text) => [
      ...extractRelationshipConceptPairs(text).map((pair) => pair.variable),
      ...titleRecoveredPairs.map((pair) => pair.variable),
      ...findMatchedHintPhrases(text, OUTCOME_HINTS),
      ...extractFallbackConceptCandidates(text),
    ]),
    8
  ).filter((phrase) => {
    const normalizedPhrase = normalizeText(phrase)

    return (
      normalizedPhrase &&
      !existingVariablePhrases.has(normalizedPhrase) &&
      !hasPopulationSignals(phrase) &&
      !queryHasSystemIntent(phrase) &&
      !Boolean(primarySubject && hasMeaningfulConceptOverlap(phrase, primarySubject)) &&
      (
        Boolean(primaryVariable && hasMeaningfulConceptOverlap(phrase, primaryVariable)) ||
        findMatchedHintPhrases(phrase, OUTCOME_HINTS).length > 0
      )
    )
  })

  const recoveredQueries = uniqueNormalizedStrings([
    ...recoveredSubjectPhrases.flatMap((subjectPhrase) => [
      uniqueNormalizedStrings([subjectPhrase, primaryVariable, primaryPopulation]).join(" "),
      uniqueNormalizedStrings([subjectPhrase, primaryVariable]).join(" "),
    ]),
    ...recoveredVariablePhrases.flatMap((variablePhrase) => [
      uniqueNormalizedStrings([primarySubject, variablePhrase, primaryPopulation]).join(" "),
      uniqueNormalizedStrings([primarySubject, variablePhrase]).join(" "),
    ]),
  ]).slice(0, 6)

  const mergedSubjectPhrases = uniqueNormalizedStrings([
    ...profile.subjectConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
    ...recoveredSubjectPhrases,
  ]).slice(0, 10)
  const mergedVariablePhrases = uniqueNormalizedStrings([
    ...profile.variableConcepts.map((group) => getCanonicalConcept(group)).filter(Boolean),
    ...recoveredVariablePhrases,
  ]).slice(0, 8)
  const mergedSearchConcepts = uniqueNormalizedStrings([
    ...profile.searchConcepts,
    ...recoveredSubjectPhrases,
    ...recoveredVariablePhrases,
  ]).slice(0, 14)
  const mergedAiQueries = uniqueNormalizedStrings([
    ...profile.aiQueries,
    ...recoveredQueries,
  ]).slice(0, 8)

  return {
    ...profile,
    subjectConcepts: mergedSubjectPhrases
      .map((phrase) => expandSubjectConceptAliases(phrase, { allowBroadAliases: true }))
      .filter((group): group is ConceptAliasGroup => Boolean(group)),
    variableConcepts: mergedVariablePhrases
      .map((phrase) => expandVariableConceptAliases(phrase, { allowBroadAliases: true }))
      .filter((group): group is ConceptAliasGroup => Boolean(group)),
    searchConcepts: mergedSearchConcepts,
    aiQueries: mergedAiQueries,
    anchorTerms: extractAnchorTerms([
      ...mergedSearchConcepts,
      ...mergedAiQueries,
      ...profile.anchorTerms,
    ]),
  }
}

function formatSourceCoverage(sources: {
  semanticScholar: SourceCountValue
  openAlex: SourceCountValue
  crossref: SourceCountValue
  arxiv: SourceCountValue
  core: SourceCountValue
  doaj: SourceCountValue
  pubmed: SourceCountValue
  europePmc: SourceCountValue
  zenodo: SourceCountValue
  figshare: SourceCountValue
  hal: SourceCountValue
  osf: SourceCountValue
}) {
  const formatValue = (value: SourceCountValue) => (typeof value === "number" ? String(value) : "Unavailable")

  return [
    `Semantic Scholar: ${formatValue(sources.semanticScholar)}`,
    `OpenAlex: ${formatValue(sources.openAlex)}`,
    `Crossref: ${formatValue(sources.crossref)}`,
    `arXiv: ${formatValue(sources.arxiv)}`,
    `CORE: ${formatValue(sources.core)}`,
    `DOAJ: ${formatValue(sources.doaj)}`,
    `PubMed: ${formatValue(sources.pubmed)}`,
    `Europe PMC: ${formatValue(sources.europePmc)}`,
    `Zenodo: ${formatValue(sources.zenodo)}`,
    `Figshare: ${formatValue(sources.figshare)}`,
    `HAL: ${formatValue(sources.hal)}`,
    `OSF: ${formatValue(sources.osf)}`,
  ].join(", ")
}

async function searchSemanticScholar(query: string, limit = 10): Promise<SourceSearchResult> {
  const apiKey = process.env.SEMANTIC_SCHOLAR_API_KEY?.trim()

  try {
    const context = getQueryContext(query)
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(context.expandedQuery)}&limit=${limit}&fields=paperId,title,authors,year,abstract,externalIds,openAccessPdf,citationCount,publicationVenue`
    const res = await fetchWithTimeout(url, {
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "x-api-key": apiKey } : {}),
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) {
      const warning =
        res.status === 429
          ? apiKey
            ? "Semantic Scholar is rate-limiting requests right now, so its results may be missing from this search."
            : "Semantic Scholar is currently returning rate-limit responses, and this app does not have a configured SEMANTIC_SCHOLAR_API_KEY."
          : res.status === 401 || res.status === 403
            ? "Semantic Scholar rejected the request. Check the configured SEMANTIC_SCHOLAR_API_KEY."
            : !apiKey
              ? `Semantic Scholar did not return results (HTTP ${res.status}), and this app does not have a configured SEMANTIC_SCHOLAR_API_KEY.`
              : `Semantic Scholar did not return results for this search (HTTP ${res.status}).`

      return { papers: [], warning }
    }
    const data = await res.json()

    return {
      papers: (data.data || []).map((p: Record<string, unknown>): Paper => ({
        id: `ss_${String(p.paperId ?? "")}`,
        title: String(p.title || "Untitled"),
        authors: Array.isArray(p.authors)
          ? p.authors
              .map((a) => (typeof a === "object" && a && "name" in a ? String((a as { name?: string }).name || "") : ""))
              .filter(Boolean)
          : [],
        year: typeof p.year === "number" ? p.year : null,
        abstract: typeof p.abstract === "string" ? p.abstract : null,
        doi: typeof (p.externalIds as { DOI?: string } | undefined)?.DOI === "string" ? (p.externalIds as { DOI?: string }).DOI ?? null : null,
        url:
          typeof (p.openAccessPdf as { url?: string } | undefined)?.url === "string"
            ? (p.openAccessPdf as { url?: string }).url ?? null
            : typeof (p.externalIds as { DOI?: string } | undefined)?.DOI === "string"
              ? `https://doi.org/${(p.externalIds as { DOI?: string }).DOI}`
              : null,
        openAccess: Boolean((p.openAccessPdf as { url?: string } | undefined)?.url),
        source: "semantic_scholar",
        citationCount: typeof p.citationCount === "number" ? p.citationCount : 0,
        journal:
          typeof ((p.publicationVenue as { name?: string } | undefined)?.name) === "string"
            ? (p.publicationVenue as { name?: string }).name ?? null
            : null,
      })),
    }
  } catch {
    return {
      papers: [],
      warning: apiKey
        ? "Semantic Scholar is temporarily unavailable right now, so its results may be missing from this search."
        : "Semantic Scholar is unavailable right now, and this app does not have a configured SEMANTIC_SCHOLAR_API_KEY.",
    }
  }
}

async function searchOpenAlex(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(context.expandedQuery)}&per-page=${limit}&filter=has_abstract:true&select=id,title,authorships,publication_year,abstract_inverted_index,doi,open_access,cited_by_count,primary_location`
    const res = await fetchWithTimeout(url, {
      headers: { "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)" },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []
    const data = await res.json()

    return (data.results || []).map((w: Record<string, unknown>): Paper => {
      let abstract: string | null = null
      const invertedIndex = w.abstract_inverted_index as Record<string, number[]> | undefined

      if (invertedIndex) {
        const positions: [string, number][] = []
        for (const [word, locs] of Object.entries(invertedIndex)) {
          for (const pos of locs) positions.push([word, pos])
        }
        positions.sort((a, b) => a[1] - b[1])
        abstract = positions.map((p) => p[0]).join(" ")
      }

      const doiValue = typeof w.doi === "string" ? w.doi.replace("https://doi.org/", "") : null
      const openAccess = (w.open_access as { is_oa?: boolean; oa_url?: string } | undefined) ?? {}

      return {
        id: `oa_${String(w.id ?? "")}`,
        title: String(w.title || "Untitled"),
        authors: Array.isArray(w.authorships)
          ? w.authorships
              .map((a) =>
                typeof a === "object" && a && "author" in a
                  ? String(((a as { author?: { display_name?: string } }).author?.display_name) || "")
                  : ""
              )
              .filter(Boolean)
              .slice(0, 6)
          : [],
        year: typeof w.publication_year === "number" ? w.publication_year : null,
        abstract,
        doi: doiValue,
        url: openAccess.oa_url || (doiValue ? `https://doi.org/${doiValue}` : null),
        openAccess: Boolean(openAccess.is_oa),
        source: "openalex",
        citationCount: typeof w.cited_by_count === "number" ? w.cited_by_count : 0,
        journal:
          typeof ((w.primary_location as { source?: { display_name?: string } } | undefined)?.source?.display_name) === "string"
            ? ((w.primary_location as { source?: { display_name?: string } } | undefined)?.source?.display_name ?? null)
            : null,
      }
    })
  } catch {
    return []
  }
}

async function searchCrossref(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(context.expandedQuery)}&filter=type:journal-article&rows=${limit}&select=DOI,title,author,published-print,published-online,abstract,is-referenced-by-count,container-title,URL,license`
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []
    const data = (await res.json()) as { message?: { items?: Array<Record<string, unknown>> } }
    const items = Array.isArray(data.message?.items) ? data.message?.items : []

    return items
      .map((item: Record<string, unknown>): Paper | null => {
        const title = Array.isArray(item.title) ? String(item.title[0] || "") : ""
        if (!title) return null

        const abstractRaw = typeof item.abstract === "string" ? item.abstract : ""
        const abstract = abstractRaw
          ? abstractRaw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
          : null

        const publishedPrint = item["published-print"] as { "date-parts"?: number[][] } | undefined
        const publishedOnline = item["published-online"] as { "date-parts"?: number[][] } | undefined
        const year =
          publishedPrint?.["date-parts"]?.[0]?.[0] ??
          publishedOnline?.["date-parts"]?.[0]?.[0] ??
          null

        const doi = typeof item.DOI === "string" ? item.DOI : null
        const urlValue = typeof item.URL === "string" ? item.URL : doi ? `https://doi.org/${doi}` : null

        return {
          id: `cr_${doi || title.toLowerCase().replace(/\s+/g, "-").slice(0, 80)}`,
          title,
          authors: Array.isArray(item.author)
            ? item.author
                .map((author) => {
                  if (typeof author !== "object" || !author) return ""
                  const given = String((author as { given?: string }).given || "").trim()
                  const family = String((author as { family?: string }).family || "").trim()
                  return [given, family].filter(Boolean).join(" ").trim()
                })
                .filter(Boolean)
            : [],
          year: typeof year === "number" ? year : null,
          abstract,
          doi,
          url: urlValue,
          openAccess: Array.isArray(item.license) && item.license.length > 0,
          source: "crossref",
          citationCount: typeof item["is-referenced-by-count"] === "number" ? item["is-referenced-by-count"] : 0,
          journal: Array.isArray(item["container-title"]) ? String(item["container-title"][0] || "") || null : null,
        }
      })
      .filter((paper: Paper | null): paper is Paper => paper !== null)
  } catch {
    return []
  }
}

async function searchArxiv(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(context.expandedQuery)}&start=0&max_results=${limit}&sortBy=relevance&sortOrder=descending`
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []

    const xml = await res.text()
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || []

    return entries.map((entry, index): Paper => {
      const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/\s+/g, " ").trim() || "Untitled"
      const summary = entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1]?.replace(/\s+/g, " ").trim() || null
      const published = entry.match(/<published>([\s\S]*?)<\/published>/)?.[1] || ""
      const year = published ? parseInt(published.slice(0, 4), 10) : null
      const id = entry.match(/<id>([\s\S]*?)<\/id>/)?.[1]?.trim() || `arxiv_${index}`
      const doi = entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/)?.[1]?.trim() || null
      const authors = Array.from(entry.matchAll(/<name>([\s\S]*?)<\/name>/g)).map((match) =>
        match[1].replace(/\s+/g, " ").trim()
      )

      return {
        id: `arxiv_${id}`,
        title,
        authors,
        year: Number.isNaN(year) ? null : year,
        abstract: summary,
        doi,
        url: id,
        openAccess: true,
        source: "arxiv",
        citationCount: 0,
        journal: "arXiv Preprint",
      }
    })
  } catch {
    return []
  }
}

async function searchCore(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const apiKey = process.env.CORE_API_KEY?.trim()
    const res = await fetchWithTimeout(`https://api.core.ac.uk/v3/search/works?q=${encodeURIComponent(context.expandedQuery)}&limit=${limit}`, {
      headers: {
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      next: { revalidate: 3600 },
    }, 6000)

    if (!res.ok) return []

    const data = await res.json()
    const results = Array.isArray(data.results) ? data.results : []

    return results.map((item: Record<string, unknown>, index: number): Paper => {
      const authors = Array.isArray(item.authors)
        ? item.authors
            .map((author) => {
              if (typeof author === "string") return author
              if (typeof author === "object" && author) {
                return String((author as { name?: string }).name || "")
              }
              return ""
            })
            .filter(Boolean)
        : []

      const links = Array.isArray(item.sourceFulltextUrls)
        ? item.sourceFulltextUrls.filter((value): value is string => typeof value === "string" && value.length > 0)
        : []

      const year = typeof item.yearPublished === "number"
        ? item.yearPublished
        : typeof item.year === "number"
          ? item.year
          : null

      return {
        id: `core_${String(item.id ?? item.doi ?? index)}`,
        title: String(item.title || "Untitled"),
        authors,
        year,
        abstract: typeof item.abstract === "string" ? item.abstract : null,
        doi: typeof item.doi === "string" ? item.doi : null,
        url:
          typeof item.downloadUrl === "string"
            ? item.downloadUrl
            : links[0] || null,
        openAccess: Boolean(item.downloadUrl) || links.length > 0,
        source: "core",
        citationCount: typeof item.citationCount === "number" ? item.citationCount : 0,
        journal:
          typeof item.publisher === "string"
            ? item.publisher
            : typeof item.journal === "string"
              ? item.journal
              : null,
      }
    })
  } catch {
    return []
  }
}

async function searchDoaj(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const res = await fetchWithTimeout(`https://doaj.org/api/search/articles/${encodeURIComponent(context.expandedQuery)}?pageSize=${limit}`, {
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []

    const data = (await res.json()) as { results?: Array<Record<string, unknown>> }
    const results = Array.isArray(data.results) ? data.results : []

    return results
      .map((item: Record<string, unknown>, index: number): Paper | null => {
        const bibjson = (item.bibjson as Record<string, unknown> | undefined) ?? {}
        const title = typeof bibjson.title === "string" ? bibjson.title : ""
        if (!title) return null

        const identifiers = Array.isArray(bibjson.identifier) ? bibjson.identifier as Array<Record<string, unknown>> : []
        const doi = identifiers.find((identifier) => identifier.type === "doi")?.id
        const authors = Array.isArray(bibjson.author)
          ? (bibjson.author as Array<Record<string, unknown>>)
              .map((author) => String(author.name || "").trim())
              .filter(Boolean)
          : []
        const journal = typeof (bibjson.journal as Record<string, unknown> | undefined)?.title === "string"
          ? String((bibjson.journal as Record<string, unknown>).title)
          : null
        const year = typeof bibjson.year === "number"
          ? bibjson.year
          : typeof bibjson.year === "string"
            ? parseInt(bibjson.year, 10)
            : null
        const links = Array.isArray(bibjson.link) ? bibjson.link as Array<Record<string, unknown>> : []
        const bestLink = links.find((link) => typeof link.url === "string")?.url
        const abstract = typeof bibjson.abstract === "string" ? bibjson.abstract : null

        return {
          id: `doaj_${String(item.id ?? doi ?? index)}`,
          title,
          authors,
          year: Number.isNaN(year) ? null : year,
          abstract,
          doi: typeof doi === "string" ? doi : null,
          url: typeof bestLink === "string" ? bestLink : null,
          openAccess: true,
          source: "doaj",
          citationCount: 0,
          journal,
        }
      })
      .filter((paper: Paper | null): paper is Paper => paper !== null)
  } catch {
    return []
  }
}

async function searchPubMed(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=${limit}&term=${encodeURIComponent(context.expandedQuery)}`
    const searchRes = await fetchWithTimeout(searchUrl, {
      next: { revalidate: 3600 },
    }, 5000)

    if (!searchRes.ok) return []

    const searchData = await searchRes.json()
    const ids = searchData?.esearchresult?.idlist
    if (!Array.isArray(ids) || ids.length === 0) {
      return []
    }

    const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(",")}`
    const summaryRes = await fetchWithTimeout(summaryUrl, {
      next: { revalidate: 3600 },
    }, 5000)

    if (!summaryRes.ok) return []

    const summaryData = await summaryRes.json()

    return ids
      .map((id: string): Paper | null => {
        const item = summaryData?.result?.[id]
        if (!item?.title) return null

        const pubDate = typeof item.pubdate === "string" ? item.pubdate : ""
        const yearMatch = pubDate.match(/\b(19|20)\d{2}\b/)
        const year = yearMatch ? parseInt(yearMatch[0], 10) : null
        const articleIds = Array.isArray(item.articleids) ? item.articleids : []
        const doi = articleIds.find((entry: Record<string, unknown>) => entry.idtype === "doi")?.value

        return {
          id: `pubmed_${id}`,
          title: String(item.title),
          authors: Array.isArray(item.authors)
            ? item.authors
                .map((author: Record<string, unknown>) => String(author.name || "").trim())
                .filter(Boolean)
            : [],
          year,
          abstract: null,
          doi: typeof doi === "string" ? doi : null,
          url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
          openAccess: false,
          source: "pubmed",
          citationCount: 0,
          journal: typeof item.fulljournalname === "string" ? item.fulljournalname : null,
        }
      })
      .filter((paper: Paper | null): paper is Paper => paper !== null)
  } catch {
    return []
  }
}

async function searchEuropePmc(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(context.expandedQuery)}&format=json&pageSize=${limit}&resultType=core`
    const res = await fetchWithTimeout(url, {
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []

    const data = await res.json()
    const results = Array.isArray(data?.resultList?.result) ? data.resultList.result : []

    return results.map((item: Record<string, unknown>, index: number): Paper => {
      const year = typeof item.pubYear === "string" ? parseInt(item.pubYear, 10) : null
      const doi = typeof item.doi === "string" ? item.doi : null
      const fullTextUrl =
        typeof item.fullTextUrl === "string"
          ? item.fullTextUrl
          : typeof item.pmid === "string"
            ? `https://europepmc.org/article/MED/${item.pmid}`
            : typeof item.id === "string"
              ? `https://europepmc.org/article/${item.source}/${item.id}`
              : null

      return {
        id: `epmc_${String(item.id ?? index)}`,
        title: String(item.title || "Untitled"),
        authors: typeof item.authorString === "string"
          ? item.authorString.split(",").map((name) => name.trim()).filter(Boolean)
          : [],
        year: Number.isNaN(year) ? null : year,
        abstract: typeof item.abstractText === "string" ? item.abstractText : null,
        doi,
        url: fullTextUrl,
        openAccess: String(item.isOpenAccess || "").toUpperCase() === "Y" || Boolean(item.fullTextUrl),
        source: "europe_pmc",
        citationCount: typeof item.citedByCount === "number" ? item.citedByCount : 0,
        journal: typeof item.journalTitle === "string" ? item.journalTitle : null,
      }
    })
  } catch {
    return []
  }
}

async function searchZenodo(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const url = `https://zenodo.org/api/records/?q=${encodeURIComponent(context.expandedQuery)}&size=${limit}`
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []

    const data = await res.json()
    const hits = Array.isArray(data?.hits?.hits) ? data.hits.hits : []

    return hits
      .map((item: Record<string, unknown>, index: number): Paper | null => {
        const metadata = (item.metadata as Record<string, unknown> | undefined) ?? {}
        const title = typeof metadata.title === "string" ? metadata.title : ""
        if (!title) return null
        const resourceType = typeof (metadata.resource_type as Record<string, unknown> | undefined)?.title === "string"
          ? normalizeText(String((metadata.resource_type as Record<string, unknown>).title))
          : ""
        const allowedResourceTypes = new Set([
          "journal article",
          "conference paper",
          "conference proceeding",
          "preprint",
        ])

        if (resourceType && !allowedResourceTypes.has(resourceType)) {
          return null
        }

        const publicationDate = typeof metadata.publication_date === "string" ? metadata.publication_date : ""
        const year = publicationDate ? parseInt(publicationDate.slice(0, 4), 10) : null
        const creators = Array.isArray(metadata.creators) ? metadata.creators as Array<Record<string, unknown>> : []
        const doi = typeof item.doi === "string"
          ? item.doi
          : typeof metadata.doi === "string"
            ? metadata.doi
            : null
        const urlValue = typeof item.doi_url === "string"
          ? item.doi_url
          : typeof item.links === "object" && item.links && typeof (item.links as Record<string, unknown>).self_html === "string"
            ? String((item.links as Record<string, unknown>).self_html)
            : doi
              ? `https://doi.org/${doi}`
              : null

        return {
          id: `zenodo_${String(item.id ?? doi ?? index)}`,
          title,
          authors: creators
            .map((creator) => String(creator.name || "").trim())
            .filter(Boolean),
          year: Number.isNaN(year) ? null : year,
          abstract: cleanTextContent(typeof metadata.description === "string" ? metadata.description : null),
          doi,
          url: urlValue,
          openAccess: true,
          source: "zenodo",
          citationCount: 0,
          journal: typeof (metadata.resource_type as Record<string, unknown> | undefined)?.title === "string"
            ? String((metadata.resource_type as Record<string, unknown>).title)
            : "Zenodo",
        }
      })
      .filter((paper: Paper | null): paper is Paper => paper !== null)
  } catch {
    return []
  }
}

async function searchFigshare(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const listUrl = `https://api.figshare.com/v2/articles?search_for=${encodeURIComponent(context.expandedQuery)}&page_size=${limit}&order=published_date&order_direction=desc`
    const listRes = await fetchWithTimeout(listUrl, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!listRes.ok) return []

    const items = await listRes.json()
    const list = Array.isArray(items) ? items : []

    const detailed = await Promise.all(
      list.slice(0, limit).map(async (item: Record<string, unknown>) => {
        const detailUrl = typeof item.url_public_api === "string"
          ? item.url_public_api
          : typeof item.url === "string"
            ? item.url
            : null

        if (!detailUrl) {
          return item
        }

        try {
          const detailRes = await fetchWithTimeout(detailUrl, {
            headers: {
              "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
            },
            next: { revalidate: 3600 },
          }, 5000)

          if (!detailRes.ok) {
            return item
          }

          return await detailRes.json()
        } catch {
          return item
        }
      })
    )

    return detailed
      .map((item: Record<string, unknown>, index: number): Paper | null => {
        const title = typeof item.title === "string" ? item.title : ""
        if (!title) return null
        const definedType = typeof item.defined_type_name === "string" ? normalizeText(item.defined_type_name) : ""
        const allowedDefinedTypes = new Set([
          "journal contribution",
          "conference contribution",
          "preprint",
        ])

        if (definedType && !allowedDefinedTypes.has(definedType)) {
          return null
        }

        const publishedDate = typeof item.published_date === "string" ? item.published_date : ""
        const year = publishedDate ? parseInt(publishedDate.slice(0, 4), 10) : null
        const doi = typeof item.doi === "string" ? item.doi : null
        const authors = Array.isArray(item.authors)
          ? (item.authors as Array<Record<string, unknown>>)
              .map((author) => String(author.full_name || "").trim())
              .filter(Boolean)
          : []
        const files = Array.isArray(item.files) ? item.files as Array<Record<string, unknown>> : []
        const bestFile = files.find((file) => typeof file.download_url === "string")

        return {
          id: `figshare_${String(item.id ?? doi ?? index)}`,
          title,
          authors,
          year: Number.isNaN(year) ? null : year,
          abstract: cleanTextContent(typeof item.description === "string" ? item.description : null),
          doi,
          url:
            typeof bestFile?.download_url === "string"
              ? String(bestFile.download_url)
              : typeof item.url_public_html === "string"
                ? item.url_public_html
                : doi
                  ? `https://doi.org/${doi}`
                  : null,
          openAccess: true,
          source: "figshare",
          citationCount: 0,
          journal: typeof item.defined_type_name === "string" ? item.defined_type_name : "Figshare",
        }
      })
      .filter((paper: Paper | null): paper is Paper => paper !== null)
  } catch {
    return []
  }
}

async function searchHal(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const fields = [
      "docid",
      "title_s",
      "abstract_s",
      "producedDateY_i",
      "authFullName_s",
      "doiId_s",
      "uri_s",
      "journalTitle_s",
    ].join(",")
    const url = `https://api.archives-ouvertes.fr/search/?q=${encodeURIComponent(context.expandedQuery)}&rows=${limit}&wt=json&fl=${fields}`
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []

    const data = await res.json()
    const docs = Array.isArray(data?.response?.docs) ? data.response.docs : []

    return docs
      .map((item: Record<string, unknown>, index: number): Paper | null => {
        const title = Array.isArray(item.title_s) ? String(item.title_s[0] || "") : ""
        if (!title) return null

        const doi = Array.isArray(item.doiId_s) ? String(item.doiId_s[0] || "") || null : null
        return {
          id: `hal_${String(item.docid ?? doi ?? index)}`,
          title,
          authors: Array.isArray(item.authFullName_s)
            ? item.authFullName_s
                .map((author) => String(author || "").trim())
                .filter(Boolean)
            : [],
          year: typeof item.producedDateY_i === "number" ? item.producedDateY_i : null,
          abstract: Array.isArray(item.abstract_s) ? cleanTextContent(String(item.abstract_s[0] || "")) : null,
          doi,
          url: Array.isArray(item.uri_s)
            ? String(item.uri_s[0] || "") || (doi ? `https://doi.org/${doi}` : null)
            : doi
              ? `https://doi.org/${doi}`
              : null,
          openAccess: true,
          source: "hal",
          citationCount: 0,
          journal: Array.isArray(item.journalTitle_s) ? String(item.journalTitle_s[0] || "") || "HAL" : "HAL",
        }
      })
      .filter((paper: Paper | null): paper is Paper => paper !== null)
  } catch {
    return []
  }
}

async function searchOsf(query: string, limit = 10): Promise<Paper[]> {
  try {
    const context = getQueryContext(query)
    const url = `https://api.osf.io/v2/preprints/?filter[title]=${encodeURIComponent(context.expandedQuery)}&page[size]=${limit}`
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) return []

    const data = await res.json()
    const results = Array.isArray(data?.data) ? data.data : []

    return results
      .map((item: Record<string, unknown>, index: number): Paper | null => {
        const attributes = (item.attributes as Record<string, unknown> | undefined) ?? {}
        const links = (item.links as Record<string, unknown> | undefined) ?? {}
        const title = typeof attributes.title === "string" ? attributes.title : ""
        if (!title) return null

        const publishedDate =
          typeof attributes.date_published === "string"
            ? attributes.date_published
            : typeof attributes.date_created === "string"
              ? attributes.date_created
              : ""
        const year = publishedDate ? parseInt(publishedDate.slice(0, 4), 10) : null
        const doi = typeof attributes.doi === "string"
          ? attributes.doi
          : typeof links.preprint_doi === "string"
            ? String(links.preprint_doi).replace("https://doi.org/", "")
            : null

        return {
          id: `osf_${String(item.id ?? doi ?? index)}`,
          title,
          authors: [],
          year: Number.isNaN(year) ? null : year,
          abstract: cleanTextContent(typeof attributes.description === "string" ? attributes.description : null),
          doi,
          url: typeof links.html === "string" ? links.html : doi ? `https://doi.org/${doi}` : null,
          openAccess: true,
          source: "osf",
          citationCount: 0,
          journal: typeof links.html === "string" && links.html.includes("/preprints/")
            ? "OSF Preprints"
            : "OSF",
        }
      })
      .filter((paper: Paper | null): paper is Paper => paper !== null)
  } catch {
    return []
  }
}

async function fetchPaperByDoi(doiInput: string): Promise<ExactDoiMatch | null> {
  const doi = extractDoiFromInput(doiInput)

  if (!doi) {
    return null
  }

  try {
    const res = await fetchWithTimeout(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      next: { revalidate: 3600 },
    }, 5000)

    if (!res.ok) {
      return null
    }

    const data = await res.json()
    const item = data?.message

    if (!item || typeof item !== "object") {
      return null
    }

    const paper: Paper = {
      id: `doi_${doi.toLowerCase()}`,
      title: Array.isArray(item.title) ? String(item.title[0] || "Untitled") : "Untitled",
      authors: Array.isArray(item.author)
        ? item.author
            .map((author: Record<string, unknown>) =>
              [author.given, author.family].filter((part) => typeof part === "string" && part.trim()).join(" ").trim()
            )
            .filter(Boolean)
        : [],
      year:
        Array.isArray(item["published-print"]?.["date-parts"]?.[0]) && typeof item["published-print"]["date-parts"][0][0] === "number"
          ? item["published-print"]["date-parts"][0][0]
          : Array.isArray(item["published-online"]?.["date-parts"]?.[0]) && typeof item["published-online"]["date-parts"][0][0] === "number"
            ? item["published-online"]["date-parts"][0][0]
            : null,
      abstract: splitAbstractFromCrossref(typeof item.abstract === "string" ? item.abstract : null),
      doi,
      url: typeof item.URL === "string" ? item.URL : `https://doi.org/${doi}`,
      openAccess: Array.isArray(item.license) ? item.license.length > 0 : false,
      source: "crossref",
      citationCount: typeof item["is-referenced-by-count"] === "number" ? item["is-referenced-by-count"] : 0,
      journal: Array.isArray(item["container-title"]) ? String(item["container-title"][0] || "") || null : null,
    }

    return { paper, doi }
  } catch {
    return null
  }
}

async function fetchPaperByExactTitle(titleInput: string): Promise<ExactTitleMatch | null> {
  const title = extractExactPaperTitleCandidate(titleInput) || titleInput.trim()

  if (!title || title.split(/\s+/).length < 6) {
    return null
  }

  try {
    const [semanticScholar, openAlex, crossref] = await Promise.all([
      searchSemanticScholar(title, 8),
      searchOpenAlex(title, 8),
      searchCrossref(title, 8),
    ])

    const candidates = deduplicatePapers([
      ...semanticScholar.papers,
      ...openAlex,
      ...crossref,
    ])
      .map((paper) => ({
        paper,
        score: computeTitleSimilarity(title, paper.title || ""),
      }))
      .sort((left, right) => right.score - left.score)

    const best = candidates[0]

    if (!best || best.score < 0.78) {
      return null
    }

    const [enrichedPaper] = await enrichWithUnpaywall([best.paper])
    return {
      paper: enrichedPaper,
      title,
    }
  } catch {
    return null
  }
}

async function fetchPaperByUrl(urlInput: string): Promise<ExactUrlMatch | null> {
  const url = extractPaperUrlCandidate(urlInput)

  if (!url) {
    return null
  }

  const inlineDoi = extractDoiFromInput(url)
  if (inlineDoi) {
    const doiMatch = await fetchPaperByDoi(inlineDoi)
    if (doiMatch) {
      return {
        paper: doiMatch.paper,
        url,
      }
    }
  }

  try {
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
      },
      redirect: "follow",
      next: { revalidate: 3600 },
    }, 7000)

    if (!res.ok) {
      return null
    }

    const resolvedUrl = res.url || url
    const resolvedDoi = extractDoiFromInput(resolvedUrl)
    if (resolvedDoi) {
      const doiMatch = await fetchPaperByDoi(resolvedDoi)
      if (doiMatch) {
        return {
          paper: doiMatch.paper,
          url: resolvedUrl,
        }
      }
    }

    const contentType = res.headers.get("content-type") || ""
    if (!contentType.toLowerCase().includes("html")) {
      return null
    }

    const html = await res.text()
    const citationDoi = extractMetaTagContents(html, "citation_doi")[0] || ""
    if (citationDoi) {
      const doiMatch = await fetchPaperByDoi(citationDoi)
      if (doiMatch) {
        return {
          paper: {
            ...doiMatch.paper,
            url: doiMatch.paper.url || resolvedUrl,
          },
          url: resolvedUrl,
        }
      }
    }

    const title =
      extractMetaTagContents(html, "citation_title")[0] ||
      extractMetaTagContents(html, "dc.title")[0] ||
      extractMetaTagContents(html, "og:title")[0] ||
      extractTitleFromHtml(html) ||
      ""

    if (!title) {
      return null
    }

    const publicationDate =
      extractMetaTagContents(html, "citation_publication_date")[0] ||
      extractMetaTagContents(html, "citation_online_date")[0] ||
      extractMetaTagContents(html, "dc.date")[0] ||
      ""
    const yearMatch = publicationDate.match(/\b(19|20)\d{2}\b/)
    const abstract =
      extractMetaTagContents(html, "citation_abstract")[0] ||
      extractMetaTagContents(html, "description")[0] ||
      extractMetaTagContents(html, "og:description")[0] ||
      null
    const authors = uniqueNormalizedStrings(extractMetaTagContents(html, "citation_author")).slice(0, 8)
    const journal =
      extractMetaTagContents(html, "citation_journal_title")[0] ||
      extractMetaTagContents(html, "citation_conference_title")[0] ||
      null
    const bestUrl =
      extractMetaTagContents(html, "citation_fulltext_html_url")[0] ||
      extractMetaTagContents(html, "citation_pdf_url")[0] ||
      resolvedUrl

    return {
      paper: {
        id: `lookup_${normalizeExactTitle(title).slice(0, 80) || encodeURIComponent(resolvedUrl)}`,
        title,
        authors,
        year: yearMatch ? parseInt(yearMatch[0], 10) : null,
        abstract,
        doi: citationDoi || null,
        url: bestUrl,
        openAccess: Boolean(extractMetaTagContents(html, "citation_pdf_url")[0] || extractMetaTagContents(html, "citation_fulltext_html_url")[0]),
        source: "external_lookup",
        citationCount: 0,
        journal,
      },
      url: resolvedUrl,
    }
  } catch {
    return null
  }
}

function paperMergeScore(paper: Paper) {
  return (
    (paper.abstract ? 30 : 0) +
    (paper.doi ? 20 : 0) +
    (paper.url ? 18 : 0) +
    (paper.year ? 12 : 0) +
    (paper.openAccess ? 8 : 0) +
    Math.min(paper.citationCount || 0, 50)
  )
}

function mergePaperRecords(existing: Paper, incoming: Paper): Paper {
  return {
    ...existing,
    ...incoming,
    title: paperMergeScore(incoming) >= paperMergeScore(existing) ? incoming.title : existing.title,
    authors: incoming.authors.length >= existing.authors.length ? incoming.authors : existing.authors,
    year: incoming.year ?? existing.year,
    abstract: incoming.abstract || existing.abstract,
    doi: incoming.doi || existing.doi,
    url: incoming.url || existing.url,
    openAccess: incoming.openAccess || existing.openAccess,
    citationCount: Math.max(incoming.citationCount || 0, existing.citationCount || 0),
    journal: incoming.journal || existing.journal,
    source: paperMergeScore(incoming) >= paperMergeScore(existing) ? incoming.source : existing.source,
  }
}

function deduplicatePapers(papers: Paper[]): Paper[] {
  const canonicalRecords = new Map<string, Paper>()
  const keyToCanonical = new Map<string, string>()

  for (const paper of papers) {
    const titleKey = normalizeExactTitle(paper.title || "").slice(0, 180)
    const keys = uniqueNormalizedStrings([
      paper.doi ? `doi::${paper.doi.toLowerCase()}` : "",
      titleKey ? `title::${titleKey}` : "",
    ])

    if (keys.length === 0) {
      continue
    }

    const canonicalKey =
      keys
        .map((key) => keyToCanonical.get(key))
        .find((value): value is string => typeof value === "string" && value.length > 0) ||
      keys[0]

    const existing = canonicalRecords.get(canonicalKey)
    const merged = existing ? mergePaperRecords(existing, paper) : paper

    canonicalRecords.set(canonicalKey, merged)
    keys.forEach((key) => keyToCanonical.set(key, canonicalKey))
  }

  return Array.from(canonicalRecords.values())
}

async function enrichWithUnpaywall(papers: Paper[]) {
  const email = process.env.UNPAYWALL_EMAIL?.trim()
  if (!email) {
    return papers
  }

  return Promise.all(
    papers.map(async (paper) => {
      if (!paper.doi || paper.url) {
        return paper
      }

      try {
        const res = await fetchWithTimeout(`https://api.unpaywall.org/v2/${encodeURIComponent(paper.doi)}?email=${encodeURIComponent(email)}`, {
          next: { revalidate: 3600 },
        }, 3500)

        if (!res.ok) {
          return paper
        }

        const data = await res.json()
        const oaLocation = data?.best_oa_location || data?.first_oa_location
        const url = typeof oaLocation?.url_for_pdf === "string"
          ? oaLocation.url_for_pdf
          : typeof oaLocation?.url === "string"
            ? oaLocation.url
            : null

        if (!url) {
          return paper
        }

        return {
          ...paper,
          url,
          openAccess: true,
        }
      } catch {
        return paper
      }
    })
  )
}

async function executeProviderSearches(searchQuery: string, perSourceLimit: number): Promise<ProviderSearchResults> {
  const [semanticScholar, openAlex, crossref, arxiv, core, doaj, pubmed, europePmc, zenodo, figshare, hal, osf] = await Promise.all([
    searchSemanticScholar(searchQuery, perSourceLimit),
    searchOpenAlex(searchQuery, perSourceLimit),
    searchCrossref(searchQuery, perSourceLimit),
    searchArxiv(searchQuery, Math.max(6, Math.ceil(perSourceLimit / 2))),
    searchCore(searchQuery, perSourceLimit),
    searchDoaj(searchQuery, perSourceLimit),
    searchPubMed(searchQuery, perSourceLimit),
    searchEuropePmc(searchQuery, perSourceLimit),
    searchZenodo(searchQuery, perSourceLimit),
    searchFigshare(searchQuery, Math.max(6, Math.ceil(perSourceLimit / 2))),
    searchHal(searchQuery, perSourceLimit),
    searchOsf(searchQuery, perSourceLimit),
  ])

  return {
    semanticScholar,
    openAlex,
    crossref,
    arxiv,
    core,
    doaj,
    pubmed,
    europePmc,
    zenodo,
    figshare,
    hal,
    osf,
  }
}

function createEmptyProviderResults(): ProviderSearchResults {
  return {
    semanticScholar: { papers: [] },
    openAlex: [],
    crossref: [],
    arxiv: [],
    core: [],
    doaj: [],
    pubmed: [],
    europePmc: [],
    zenodo: [],
    figshare: [],
    hal: [],
    osf: [],
  }
}

function mergeProviderSearchResults(
  base: ProviderSearchResults,
  incoming: ProviderSearchResults
): ProviderSearchResults {
  return {
    semanticScholar: {
      papers: [...base.semanticScholar.papers, ...incoming.semanticScholar.papers],
      warning: base.semanticScholar.warning || incoming.semanticScholar.warning,
    },
    openAlex: [...base.openAlex, ...incoming.openAlex],
    crossref: [...base.crossref, ...incoming.crossref],
    arxiv: [...base.arxiv, ...incoming.arxiv],
    core: [...base.core, ...incoming.core],
    doaj: [...base.doaj, ...incoming.doaj],
    pubmed: [...base.pubmed, ...incoming.pubmed],
    europePmc: [...base.europePmc, ...incoming.europePmc],
    zenodo: [...base.zenodo, ...incoming.zenodo],
    figshare: [...base.figshare, ...incoming.figshare],
    hal: [...base.hal, ...incoming.hal],
    osf: [...base.osf, ...incoming.osf],
  }
}

function collectDedupedProviderPapers(providerResults: ProviderSearchResults) {
  return deduplicatePapers([
    ...providerResults.semanticScholar.papers,
    ...providerResults.openAlex,
    ...providerResults.crossref,
    ...providerResults.arxiv,
    ...providerResults.core,
    ...providerResults.doaj,
    ...providerResults.pubmed,
    ...providerResults.europePmc,
    ...providerResults.zenodo,
    ...providerResults.figshare,
    ...providerResults.hal,
    ...providerResults.osf,
  ])
}

function filterProviderResults(
  providerResults: ProviderSearchResults,
  query: string,
  yearFrom: number | null,
  yearTo: number | null,
  profile: SearchProfile,
  mode: "strict" | "retrieval" = "strict"
): FilteredProviderResults {
  const includePaper = (paper: Paper) => {
    if (!matchesYearFilters(paper, yearFrom, yearTo)) {
      return false
    }

    if (mode === "strict") {
      return isRelevantToQuery(query, paper, profile)
    }

    const assessment = assessPaperWithProfile(paper, profile)
    return isAssessmentBroadDiscoveryCandidate(assessment, profile)
  }

  return {
    semanticScholar: providerResults.semanticScholar.papers.filter(includePaper),
    openAlex: providerResults.openAlex.filter(includePaper),
    crossref: providerResults.crossref.filter(includePaper),
    arxiv: providerResults.arxiv.filter(includePaper),
    core: providerResults.core.filter(includePaper),
    doaj: providerResults.doaj.filter(includePaper),
    pubmed: providerResults.pubmed.filter(includePaper),
    europePmc: providerResults.europePmc.filter(includePaper),
    zenodo: providerResults.zenodo.filter(includePaper),
    figshare: providerResults.figshare.filter(includePaper),
    hal: providerResults.hal.filter(includePaper),
    osf: providerResults.osf.filter(includePaper),
  }
}

function buildProfileSummary(profile: SearchProfile) {
  const subject = getCanonicalConcept(profile.subjectConcepts[0]) || "the study topic"
  const variable = getCanonicalConcept(profile.variableConcepts[0]) || "the main outcome"
  const population = getCanonicalConcept(profile.populationConcepts[0]) || ""

  return {
    subject,
    variable,
    population,
  }
}

function collectMatchedConceptLabels(text: string, titleText: string, conceptGroups: ConceptAliasGroup[]) {
  return conceptGroups
    .map((group) => {
      const aliases = getAnchoredAliases(group)
      const matches = aliases.some((alias) => textContainsTerm(titleText, alias) || textContainsTerm(text, alias))
      return matches ? getCanonicalConcept(group) : ""
    })
    .filter(Boolean)
}

function determineBackgroundCandidates(assessedResults: AssessedPaperResult[], profile: SearchProfile) {
  const outcomeFitScore = (value: OutcomeFit) =>
    value === "matched" ? 3 : value === "partial" ? 2 : 1
  const evidenceTierScore = (value: ConceptEvidenceTier) =>
    getEvidenceTierScore(value, {
      canonical: 4,
      anchored: 3,
      broad: 2,
      missing: 1,
    })

  return assessedResults
    .filter(({ assessment }) => !assessment.isRelevant)
    .filter(({ assessment }) => isAssessmentBroadDiscoveryCandidate(assessment, profile))
    .filter(({ assessment }) => assessment.evidenceDepth !== "metadata-only")
    .filter(({ assessment }) =>
      assessment.coreSubjectGrounded ||
      assessment.subjectEvidenceTier !== "missing" ||
      assessment.subjectMatches > 0
    )
    .filter(({ assessment }) =>
      assessment.subjectMatches > 0 ||
      assessment.variableMatches > 0 ||
      assessment.outcomeFit === "matched" ||
      assessment.outcomeFit === "partial" ||
      assessment.relationMatches > 0
    )
    .sort((left, right) => {
      if (left.assessment.coreSubjectGrounded !== right.assessment.coreSubjectGrounded) {
        return Number(right.assessment.coreSubjectGrounded) - Number(left.assessment.coreSubjectGrounded)
      }

      if (left.assessment.populationFit !== right.assessment.populationFit) {
        const leftPopulationScore = left.assessment.populationFit === "matched" ? 3 : left.assessment.populationFit === "broader" ? 2 : 1
        const rightPopulationScore = right.assessment.populationFit === "matched" ? 3 : right.assessment.populationFit === "broader" ? 2 : 1
        return rightPopulationScore - leftPopulationScore
      }

      if (left.assessment.outcomeFit !== right.assessment.outcomeFit) {
        return outcomeFitScore(right.assessment.outcomeFit) - outcomeFitScore(left.assessment.outcomeFit)
      }

      if (left.assessment.coreVariableGrounded !== right.assessment.coreVariableGrounded) {
        return Number(right.assessment.coreVariableGrounded) - Number(left.assessment.coreVariableGrounded)
      }

      if (left.assessment.subjectEvidenceTier !== right.assessment.subjectEvidenceTier) {
        return evidenceTierScore(right.assessment.subjectEvidenceTier) - evidenceTierScore(left.assessment.subjectEvidenceTier)
      }

      if (left.assessment.variableEvidenceTier !== right.assessment.variableEvidenceTier) {
        return evidenceTierScore(right.assessment.variableEvidenceTier) - evidenceTierScore(left.assessment.variableEvidenceTier)
      }

      if (left.assessment.subjectMatches !== right.assessment.subjectMatches) {
        return right.assessment.subjectMatches - left.assessment.subjectMatches
      }

      if (left.assessment.variableMatches !== right.assessment.variableMatches) {
        return right.assessment.variableMatches - left.assessment.variableMatches
      }

      return right.assessment.relationMatches - left.assessment.relationMatches
    })
    .slice(0, 12)
    .map(({ paper, assessment }) => ({ paper, assessment }))
}

function buildValidationSummary(assessment: PaperSearchAssessment) {
  const relationshipText =
    assessment.relationshipStrength === "direct"
      ? "direct relationship evidence"
      : assessment.relationshipStrength === "indirect"
        ? "indirect relationship evidence"
        : "contextual evidence"
  const populationText =
    assessment.populationFit === "matched"
      ? "population matches the requested group"
      : assessment.populationFit === "broader"
        ? "population is related but not an exact match to the requested group"
        : assessment.populationFit === "mismatch"
          ? "population does not match the requested group"
          : "population is unclear from the available metadata"
  const outcomeText =
    assessment.outcomeFit === "matched"
      ? "measures the requested outcome directly"
      : assessment.outcomeFit === "partial"
        ? "uses a related outcome rather than the exact requested outcome"
        : "does not clearly state the exact outcome"
  const evidenceText =
    assessment.evidenceDepth === "title-abstract"
      ? "title and abstract available"
      : assessment.evidenceDepth === "title-only"
        ? "title available but abstract missing"
        : "metadata-only evidence"

  return `${relationshipText}; ${populationText}; ${outcomeText}; ${evidenceText}.`
}

function buildReviewerClassificationBasis(assessment: PaperSearchAssessment, matchType: MatchType) {
  const basis: string[] = []

  basis.push(
    `Subject evidence: ${assessment.subjectEvidenceTier === "canonical"
      ? "canonical"
      : assessment.subjectEvidenceTier === "anchored"
        ? "anchored"
        : assessment.subjectEvidenceTier === "broad"
          ? "broad only"
          : "missing"}`
  )
  basis.push(
    `Outcome evidence: ${assessment.variableEvidenceTier === "canonical"
      ? "canonical"
      : assessment.variableEvidenceTier === "anchored"
        ? "anchored"
        : assessment.variableEvidenceTier === "broad"
          ? "broad only"
          : "missing"}`
  )

  if (matchType === "direct") {
    basis.push("Classified as direct because the subject and outcome both passed the high-confidence gate.")
  } else if (matchType === "supporting") {
    basis.push("Classified as supporting because the paper stayed anchored to the query core, but did not clear the full direct-evidence gate.")
  } else {
    basis.push("Kept as background because it is useful context but not strong enough for direct or supporting evidence.")
  }

  if (assessment.populationFit === "broader") {
    basis.push("Population is related but not an exact match to the requested group.")
  } else if (assessment.populationFit === "mismatch") {
    basis.push("Population does not match the requested group.")
  }

  if (assessment.outcomeFit === "partial") {
    basis.push("Outcome overlap is related but not exact.")
  } else if (assessment.outcomeFit === "unclear") {
    basis.push("Outcome evidence remains unclear from the available metadata.")
  }

  return basis
}

function buildPaperInsight(
  paper: Paper,
  profile: SearchProfile,
  assessment: PaperSearchAssessment,
  matchType: MatchType,
  ai?: { score?: number; reason?: string }
): PaperInsight {
  const text = normalizeText(`${paper.title || ""} ${paper.abstract || ""} ${paper.journal || ""}`)
  const titleText = normalizeText(paper.title || "")
  const matchedSubject = collectMatchedConceptLabels(text, titleText, profile.subjectConcepts)
  const matchedVariable = collectMatchedConceptLabels(text, titleText, profile.variableConcepts)
  const matchedPopulation = collectMatchedConceptLabels(text, titleText, profile.populationConcepts)
  const effectSignal = analyzeEffectSignal(paper, assessment)

  let whyIncluded = "Included because it overlaps with your topic."

  if (matchType === "direct") {
    whyIncluded =
      assessment.populationFit === "matched"
        ? "Direct relationship study: it links the main topic and outcome and matches the requested population."
        : assessment.populationFit === "broader"
          ? "Direct relationship study: it links the main topic and outcome, but the population is related rather than an exact match to your target group."
          : "Direct relationship study: it links the main topic and outcome, but the population details are incomplete."
  } else if (matchType === "supporting") {
    whyIncluded =
      assessment.populationFit === "mismatch"
        ? "Supporting study: the core relationship is relevant, but the paper uses a different population from the one you asked for."
        : assessment.outcomeFit === "partial"
          ? "Supporting study: it overlaps with the topic, but it uses a related outcome rather than the exact dependent variable."
          : "Supporting study: it overlaps with the topic, but the relationship or scope is broader than the target study."
  } else if (matchType === "background") {
    whyIncluded = "Background source: useful for context, definitions, or broader framing."
  }

  const whyRanked =
    ai?.reason?.trim() ||
    (
      matchType === "direct"
        ? "Ranked higher because the relationship evidence is clearer and the validation signals are stronger."
        : "Ranked higher because it has useful overlap, but some validation signals are weaker or broader."
    )

  return {
    matchType,
    matchedSubject,
    matchedVariable,
    matchedPopulation,
    whyIncluded,
    whyRanked,
    validation: {
      populationFit: assessment.populationFit,
      outcomeFit: assessment.outcomeFit,
      relationshipStrength: assessment.relationshipStrength,
      evidenceDepth: assessment.evidenceDepth,
      validationSummary: buildValidationSummary(assessment),
      cautionNotes: assessment.cautionNotes,
      reviewerCheck: {
        subjectEvidence: assessment.subjectEvidenceTier,
        outcomeEvidence: assessment.variableEvidenceTier,
        classificationBasis: buildReviewerClassificationBasis(assessment, matchType),
      },
    },
    effectSignal,
    ...(typeof ai?.score === "number" ? { aiScore: ai.score } : {}),
    ...(ai?.reason?.trim() ? { aiReason: ai.reason.trim() } : {}),
  }
}

function bucketResults(
  assessedResults: AssessedPaperResult[],
  backgroundCandidates: BackgroundCandidate[],
  profile: SearchProfile
): SearchBuckets {
  const direct = assessedResults
    .filter(({ assessment }) => assessment.isPrimary)
    .map(({ paper, assessment, aiScore, aiReason }) => ({
      ...paper,
      insight: buildPaperInsight(paper, profile, assessment, "direct", { score: aiScore, reason: aiReason }),
    }))

  const supporting = assessedResults
    .filter(({ assessment }) => !assessment.isPrimary && assessment.isRelevant)
    .map(({ paper, assessment, aiScore, aiReason }) => ({
      ...paper,
      insight: buildPaperInsight(paper, profile, assessment, "supporting", { score: aiScore, reason: aiReason }),
    }))

  const background = backgroundCandidates.map(({ paper, assessment }) => ({
    ...paper,
    insight: buildPaperInsight(paper, profile, assessment, "background"),
  }))

  return {
    direct,
    supporting,
    background,
  }
}

function truncateAbstract(value: string | null, maxLength = 420) {
  const text = (value || "").replace(/\s+/g, " ").trim()

  if (text.length <= maxLength) {
    return text
  }

  return `${text.slice(0, maxLength - 3).trim()}...`
}

function parseJsonObject(text: string) {
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    const match = text.match(/\{[\s\S]*\}/)

    if (!match) {
      throw new Error("No JSON object found in AI reranker response.")
    }

    return JSON.parse(match[0]) as Record<string, unknown>
  }
}

async function rerankPapersWithAI(
  query: string,
  profile: SearchProfile,
  assessedResults: AssessedPaperResult[]
) {
  const candidates = assessedResults.slice(0, 12)

  if (candidates.length < 3) {
    return {
      applied: false,
      results: assessedResults,
    }
  }

  const { subject, variable, population } = buildProfileSummary(profile)

  try {
    const content = await createTextCompletion({
      temperature: 0.1,
      maxTokens: 900,
      requireJson: true,
      messages: [
        {
          role: "system",
          content: `You are reranking academic search results for a literature review.

Return valid JSON only in this shape:
{
  "papers": [
    { "id": "paper-id", "score": 0-100, "reason": "short reason" }
  ]
}

Scoring rules:
- Prioritize papers that directly study the relationship between the subject and the outcome.
- A paper can still score well without explicit words like "effect" if the title or abstract clearly links the subject and the outcome.
- If the paper is clearly about a different population (for example elementary or college when the request is for high school), score it as supporting evidence rather than a direct match.
- If the exact outcome is unclear or only loosely related, score it lower than papers that directly measure the requested outcome.
- Penalize papers whose independent variable is different from the subject even if they mention the same outcome.
- Keep reasons short and concrete.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            userQuery: query,
            targetRelationship: {
              subject,
              variable,
              population: population || null,
            },
            papers: candidates.map(({ paper, assessment }) => ({
              id: paper.id,
              title: paper.title,
              year: paper.year,
              journal: paper.journal,
              abstract: truncateAbstract(paper.abstract),
              initialClassification: assessment.isPrimary ? "primary" : "support",
              populationFit: assessment.populationFit,
              outcomeFit: assessment.outcomeFit,
              relationshipStrength: assessment.relationshipStrength,
              cautionNotes: assessment.cautionNotes,
            })),
          }),
        },
      ],
    })

    const parsed = parseJsonObject(content)
    const rerankedList = Array.isArray(parsed.papers) ? parsed.papers : []
    const aiScores = new Map<string, { score: number; reason: string }>()

    for (const entry of rerankedList) {
      if (!entry || typeof entry !== "object") {
        continue
      }

      const id = typeof entry.id === "string" ? entry.id : ""
      const score = typeof entry.score === "number" ? Math.max(0, Math.min(100, entry.score)) : NaN
      const reason = typeof entry.reason === "string" ? entry.reason.trim() : ""

      if (!id || Number.isNaN(score)) {
        continue
      }

      aiScores.set(id, { score, reason })
    }

    if (aiScores.size === 0) {
      return {
        applied: false,
        results: assessedResults,
      }
    }

    const rerankedResults = assessedResults
      .map((entry) => {
        const aiMatch = aiScores.get(entry.paper.id)

        return aiMatch
          ? {
              ...entry,
              aiScore: aiMatch.score,
              aiReason: aiMatch.reason,
            }
          : entry
      })
      .sort((left, right) => {
        if (left.strictPassHit !== right.strictPassHit) {
          return Number(right.strictPassHit) - Number(left.strictPassHit)
        }

        const leftScore = typeof left.aiScore === "number" ? left.aiScore : -1
        const rightScore = typeof right.aiScore === "number" ? right.aiScore : -1

        if (leftScore !== rightScore) {
          return rightScore - leftScore
        }

        const leftBand = getAssessmentRankingBand(left.assessment)
        const rightBand = getAssessmentRankingBand(right.assessment)

        if (leftBand !== rightBand) {
          return rightBand - leftBand
        }

        return calculateRelevanceScore(query, right.paper, profile) - calculateRelevanceScore(query, left.paper, profile)
      })

    return {
      applied: true,
      results: rerankedResults,
    }
  } catch {
    return {
      applied: false,
      results: assessedResults,
    }
  }
}

async function handleExactDoiRequest(input: {
  query: string
  displayLimit: number
  yearFrom: number | null
  yearTo: number | null
  researchState: SearchResearchContext | null
}) {
  const { query, displayLimit, yearFrom, yearTo, researchState } = input
  const exactMatch = await fetchPaperByDoi(query)

  if (!exactMatch) {
    return handleSearchRequest(input)
  }

  const relatedQuery = exactMatch.paper.title || exactMatch.doi
  const searchProfile = await buildSearchProfileWithAI(relatedQuery, researchState)
  const yearMessage =
    yearFrom || yearTo
      ? ` within the ${yearFrom || "earliest"} to ${yearTo || "latest"} range`
      : ""

  return NextResponse.json({
    papers: [exactMatch.paper].slice(0, displayLimit),
    buckets: {
      direct: [exactMatch.paper],
      supporting: [],
      background: [],
    } satisfies SearchBuckets,
    total: 1,
    databaseMatchesTotal: 1,
    relevantTotal: 1,
    displayedTotal: 1,
    searchMode: "doi",
    exactPaperDoi: exactMatch.doi,
    query,
    yearFrom,
    yearTo,
    assistantMessage: `I fetched the exact paper for DOI ${exactMatch.doi}${yearMessage}. You can review it below, summarize it, analyze it, or find related studies from this paper.`,
    suggestedQueries: buildSuggestedQueriesFromProfile(relatedQuery, searchProfile),
    sources: {
      semanticScholar: 0,
      openAlex: 0,
      crossref: 1,
      arxiv: 0,
      core: 0,
      doaj: 0,
      pubmed: 0,
      europePmc: 0,
      zenodo: 0,
      figshare: 0,
      hal: 0,
      osf: 0,
    },
    sourceAlerts: null,
  })
}

async function handleExactTitleRequest(input: {
  query: string
  displayLimit: number
  yearFrom: number | null
  yearTo: number | null
  researchState: SearchResearchContext | null
}) {
  const { query, displayLimit, yearFrom, yearTo } = input
  const exactMatch = await fetchPaperByExactTitle(query)

  if (!exactMatch) {
    return handleSearchRequest(input)
  }

  const yearMessage =
    yearFrom || yearTo
      ? ` within the ${yearFrom || "earliest"} to ${yearTo || "latest"} range`
      : ""

  return NextResponse.json({
    papers: [exactMatch.paper].slice(0, displayLimit),
    buckets: {
      direct: [exactMatch.paper],
      supporting: [],
      background: [],
    } satisfies SearchBuckets,
    total: 1,
    databaseMatchesTotal: 1,
    relevantTotal: 1,
    displayedTotal: 1,
    searchMode: "title",
    query,
    yearFrom,
    yearTo,
    assistantMessage: `I found the paper that matches the title "${exactMatch.title}"${yearMessage}. You can review it below, summarize it, analyze it, or find related studies from this paper.`,
    suggestedQueries: [],
    sources: {
      semanticScholar: 0,
      openAlex: 0,
      crossref: 0,
      arxiv: 0,
      core: 0,
      doaj: 0,
      pubmed: 0,
      europePmc: 0,
      zenodo: 0,
      figshare: 0,
      hal: 0,
      osf: 0,
    },
    sourceAlerts: null,
  })
}

async function handleExactUrlRequest(input: {
  query: string
  displayLimit: number
  yearFrom: number | null
  yearTo: number | null
  researchState: SearchResearchContext | null
}) {
  const { query, displayLimit, yearFrom, yearTo } = input
  const exactMatch = await fetchPaperByUrl(query)

  if (!exactMatch) {
    return handleSearchRequest(input)
  }

  const yearMessage =
    yearFrom || yearTo
      ? ` within the ${yearFrom || "earliest"} to ${yearTo || "latest"} range`
      : ""

  return NextResponse.json({
    papers: [exactMatch.paper].slice(0, displayLimit),
    buckets: {
      direct: [exactMatch.paper],
      supporting: [],
      background: [],
    } satisfies SearchBuckets,
    total: 1,
    databaseMatchesTotal: 1,
    relevantTotal: 1,
    displayedTotal: 1,
    searchMode: "url",
    query,
    yearFrom,
    yearTo,
    assistantMessage: `I resolved the paper from the link you provided${yearMessage}. You can review it below, summarize it, analyze it, or find related studies from this paper.`,
    suggestedQueries: [],
    sources: {
      semanticScholar: 0,
      openAlex: 0,
      crossref: 0,
      arxiv: 0,
      core: 0,
      doaj: 0,
      pubmed: 0,
      europePmc: 0,
      zenodo: 0,
      figshare: 0,
      hal: 0,
      osf: 0,
    },
    sourceAlerts: null,
  })
}

async function handleSearchRequest(input: {
  query: string
  displayLimit: number
  yearFrom: number | null
  yearTo: number | null
  researchState: SearchResearchContext | null
}) {
  try {
    const { query, displayLimit, yearFrom, yearTo, researchState } = input

    if (!query) {
      return NextResponse.json({ error: "Missing query parameter" }, { status: 400 })
    }

    const perSourceLimit = 16
    let searchProfile = await buildSearchProfileWithAI(query, researchState)
    let {
      providerResults,
      attemptedQueries,
    } = await executeSearchPass({
      query,
      profile: searchProfile,
      yearFrom,
      yearTo,
      perSourceLimit,
      maxQueries: 6,
    })
    let retrievalSourceResults = filterProviderResults(
      providerResults,
      query,
      yearFrom,
      yearTo,
      searchProfile,
      "retrieval"
    )
    const strictPassCandidatePapers = buildRetrievalCandidatePapers({
      providerResults,
      query,
      yearFrom,
      yearTo,
      profile: searchProfile,
      limit: 72,
    })
    const strictPassPaperIds = new Set(strictPassCandidatePapers.map((paper) => paper.id))

    let allAssessedResults: AssessedPaperResult[] = strictPassCandidatePapers
      .map((paper) => ({
        paper,
        assessment: assessPaperWithProfile(paper, searchProfile),
        strictPassHit: strictPassPaperIds.has(paper.id),
      }))
    allAssessedResults = sortAssessedResults(query, searchProfile, allAssessedResults)

    const initialQuality = evaluateSearchQuality(allAssessedResults, searchProfile)
    let autoRefined = false

    if (initialQuality.needsRefinement) {
      const refinedProfile = await refineSearchProfileAfterResultsWithAI({
        query,
        researchState,
        profile: searchProfile,
        attemptedQueries,
        assessedResults: allAssessedResults,
        quality: initialQuality,
      })

      if (
        refinedProfile.aiQueries.some((candidate) => !attemptedQueries.includes(candidate)) ||
        refinedProfile.excludeTerms.join("|") !== searchProfile.excludeTerms.join("|")
      ) {
        searchProfile = refinedProfile
        const secondPass = await executeSearchPass({
          query,
          profile: searchProfile,
          yearFrom,
          yearTo,
          perSourceLimit,
          maxQueries: searchProfile.retrievalMode === "recovery" ? 10 : 6,
          providerResults,
          attemptedQueries,
        })

        providerResults = secondPass.providerResults
        attemptedQueries = secondPass.attemptedQueries
        autoRefined = true
        retrievalSourceResults = filterProviderResults(
          providerResults,
          query,
          yearFrom,
          yearTo,
          searchProfile,
          "retrieval"
        )

        allAssessedResults = buildRetrievalCandidatePapers({
          providerResults,
          query,
          yearFrom,
          yearTo,
          profile: searchProfile,
          limit: searchProfile.retrievalMode === "recovery" ? 96 : 72,
        })
          .map((paper) => ({
            paper,
            assessment: assessPaperWithProfile(paper, searchProfile),
            strictPassHit: strictPassPaperIds.has(paper.id),
          }))
        allAssessedResults = sortAssessedResults(query, searchProfile, allAssessedResults)
      }
    }

    const relevantAssessedResults = allAssessedResults.filter(({ assessment }) => {
      return assessment.isRelevant || isAssessmentBroadDiscoveryCandidate(assessment, searchProfile)
    })
    const backgroundCandidates = determineBackgroundCandidates(allAssessedResults, searchProfile)
    const aiRerank = await rerankPapersWithAI(query, searchProfile, relevantAssessedResults.slice(0, 24))
    const rerankedAssessedResults = aiRerank.results
    const buckets = bucketResults(rerankedAssessedResults, backgroundCandidates, searchProfile)
    const rankedResults = [...buckets.direct, ...buckets.supporting, ...buckets.background]
    const relevantTotal = buckets.direct.length + buckets.supporting.length
    const displayedResults = rankedResults.slice(0, displayLimit)
    const enriched = await enrichWithUnpaywall(displayedResults)
    const displayedBuckets: SearchBuckets = {
      direct: enriched.filter((paper) => paper.insight?.matchType === "direct"),
      supporting: enriched.filter((paper) => paper.insight?.matchType === "supporting"),
      background: enriched.filter((paper) => paper.insight?.matchType === "background"),
    }
    const sourceAlerts = {
      semanticScholar: providerResults.semanticScholar.warning,
    }

    const sourceCounts = {
      semanticScholar: providerResults.semanticScholar.warning ? null : retrievalSourceResults.semanticScholar.length,
      openAlex: retrievalSourceResults.openAlex.length,
      crossref: retrievalSourceResults.crossref.length,
      arxiv: retrievalSourceResults.arxiv.length,
      core: retrievalSourceResults.core.length,
      doaj: retrievalSourceResults.doaj.length,
      pubmed: retrievalSourceResults.pubmed.length,
      europePmc: retrievalSourceResults.europePmc.length,
      zenodo: retrievalSourceResults.zenodo.length,
      figshare: retrievalSourceResults.figshare.length,
      hal: retrievalSourceResults.hal.length,
      osf: retrievalSourceResults.osf.length,
    }
    const databaseMatchesTotal = Object.values(sourceCounts).reduce(
      (sum: number, value) => sum + (typeof value === "number" ? value : 0),
      0
    )
    const sourceCoverageText = formatSourceCoverage(sourceCounts)
    const relatedQuerySummary = formatAttemptedQuerySummary(attemptedQueries)

    const yearMessage =
      yearFrom || yearTo
        ? ` within the ${yearFrom || "earliest"} to ${yearTo || "latest"} range`
        : ""

    const displayTopic = searchProfile.displayTopic
    const primaryCount = buckets.direct.length
    const supportCount = buckets.supporting.length
    const backgroundCount = buckets.background.length
    const broaderPopulationCount = enriched.filter(
      (paper) => paper.insight?.validation?.populationFit === "broader"
    ).length
    const mismatchedPopulationCount = enriched.filter(
      (paper) => paper.insight?.validation?.populationFit === "mismatch"
    ).length
    const limitedEvidenceCount = enriched.filter(
      (paper) => paper.insight?.validation?.evidenceDepth !== "title-abstract"
    ).length
    const relevanceSummary =
      searchProfile.subjectConcepts.length > 0 && searchProfile.variableConcepts.length > 0
        ? primaryCount > 0
          ? supportCount > 0
            ? ` ${primaryCount} directly examine the core relationship, and ${supportCount} are supporting studies with partial overlap.`
            : ` ${primaryCount} directly examine the core relationship.`
          : supportCount > 0
            ? ` I could not confirm direct relationship matches, so I kept ${supportCount} supporting studies with partial overlap.`
            : ""
        : ""
    const bucketSummary =
      backgroundCount > 0
        ? ` I also kept ${backgroundCount} background sources for context.`
        : ""
    const validationSummary =
      broaderPopulationCount > 0 || mismatchedPopulationCount > 0 || limitedEvidenceCount > 0
        ? ` Validation notes: ${broaderPopulationCount > 0 ? `${broaderPopulationCount} use related but not exact populations` : ""}${broaderPopulationCount > 0 && mismatchedPopulationCount > 0 ? "; " : ""}${mismatchedPopulationCount > 0 ? `${mismatchedPopulationCount} use a clearly different population` : ""}${(broaderPopulationCount > 0 || mismatchedPopulationCount > 0) && limitedEvidenceCount > 0 ? "; " : ""}${limitedEvidenceCount > 0 ? `${limitedEvidenceCount} rely on limited metadata rather than a full abstract` : ""}.`
        : ""
    const rerankSummary = aiRerank.applied ? " I also used AI reranking to sort the strongest matches first." : ""
    const refinementSummary = autoRefined
      ? " The first pass looked weak, so I automatically refined the search and ran a second semantic pass."
      : ""

    const assistantMessage =
      enriched.length > 0
        ? `I found ${databaseMatchesTotal} related database hits for "${displayTopic}"${yearMessage}. Database coverage: ${sourceCoverageText}. I searched the topic through academic concept queries${relatedQuerySummary ? ` such as ${relatedQuerySummary}` : ""}. After removing duplicates and applying relationship-aware relevance checks, ${relevantTotal} core results remained, and I am showing ${enriched.length} below.${relevanceSummary}${bucketSummary}${validationSummary}${refinementSummary}${rerankSummary}`
        : `No papers appeared to match the exact title or system name for "${displayTopic}"${yearMessage}, so I broadened the search to related academic concepts${relatedQuerySummary ? ` such as ${relatedQuerySummary}` : ""}. Database coverage: ${sourceCoverageText}.${refinementSummary} The databases still returned very limited usable evidence, so try one of the related search directions below instead of the branded topic name.`

    return NextResponse.json({
      papers: enriched,
      buckets: displayedBuckets,
      total: enriched.length,
      databaseMatchesTotal,
      relevantTotal,
      displayedTotal: enriched.length,
      searchMode: "topic",
      query,
      yearFrom,
      yearTo,
      assistantMessage,
      suggestedQueries: buildSuggestedQueriesFromProfile(query, searchProfile),
      sources: sourceCounts,
      sourceAlerts,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

function parseIntegerParam(value: string | null | undefined) {
  if (!value) {
    return null
  }

  const parsed = parseInt(value, 10)
  return Number.isFinite(parsed) ? parsed : null
}

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q")?.trim() || ""
  const lookupMode = req.nextUrl.searchParams.get("lookup")?.trim() || ""
  const displayLimit = Math.min(parseInt(req.nextUrl.searchParams.get("limit") || "96", 10), 96)
  const yearFrom = parseIntegerParam(req.nextUrl.searchParams.get("yearFrom"))
  const yearTo = parseIntegerParam(req.nextUrl.searchParams.get("yearTo"))
  const input = {
    query,
    displayLimit,
    yearFrom,
    yearTo,
    researchState: null,
  }

  if (isDoiQuery(query)) {
    return handleExactDoiRequest(input)
  }

  if (lookupMode === "url" || isPaperUrlQuery(query)) {
    return handleExactUrlRequest(input)
  }

  if (lookupMode === "title") {
    return handleExactTitleRequest(input)
  }

  return handleSearchRequest(input)
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const query = typeof body.q === "string" ? body.q.trim() : ""
    const lookupMode = typeof body.lookupMode === "string" ? body.lookupMode.trim() : ""
    const displayLimit = Math.min(parseInt(String(body.limit || "96"), 10), 96)
    const yearFrom = parseIntegerParam(body.yearFrom ? String(body.yearFrom) : null)
    const yearTo = parseIntegerParam(body.yearTo ? String(body.yearTo) : null)
    const researchState = coerceSearchResearchContext(body.researchState)
    const input = {
      query,
      displayLimit,
      yearFrom,
      yearTo,
      researchState,
    }

    if (isDoiQuery(query)) {
      return handleExactDoiRequest(input)
    }

    if (lookupMode === "url" || isPaperUrlQuery(query)) {
      return handleExactUrlRequest(input)
    }

    if (lookupMode === "title") {
      return handleExactTitleRequest(input)
    }

    return handleSearchRequest(input)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid search request"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
