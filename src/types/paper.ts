export type MatchType = "direct" | "supporting" | "background"

export type PopulationFit = "matched" | "broader" | "mismatch" | "unclear"

export type OutcomeFit = "matched" | "scoped" | "partial" | "unclear"

export type RelationshipStrength = "direct" | "indirect" | "contextual"

export type EvidenceDepth = "title-abstract" | "title-only" | "metadata-only"
export type ConceptEvidenceTier = "canonical" | "anchored" | "broad" | "missing"

export type EffectSignalDirection = "positive" | "negative" | "mixed" | "insignificant" | "unclear"

export type EffectSignalConfidence = "high" | "moderate" | "low"

export type PaperValidation = {
  populationFit: PopulationFit
  outcomeFit: OutcomeFit
  relationshipStrength: RelationshipStrength
  evidenceDepth: EvidenceDepth
  validationSummary: string
  cautionNotes: string[]
  reviewerCheck?: {
    subjectEvidence: ConceptEvidenceTier
    outcomeEvidence: ConceptEvidenceTier
    classificationBasis: string[]
  }
}

export type PaperEffectSignal = {
  direction: EffectSignalDirection
  confidence: EffectSignalConfidence
  rationale: string
  moderators: string[]
}

export type PaperInsight = {
  matchType: MatchType
  matchedSubject: string[]
  matchedVariable: string[]
  matchedPopulation: string[]
  whyIncluded: string
  whyRanked: string
  validation?: PaperValidation
  effectSignal?: PaperEffectSignal
  aiScore?: number
  aiReason?: string
}

export interface Paper {
  id: string
  title: string
  authors: string[]
  year: number | null
  abstract: string | null
  doi: string | null
  url: string | null
  openAccess: boolean
  source:
    | "semantic_scholar"
    | "openalex"
    | "crossref"
    | "arxiv"
    | "core"
    | "doaj"
    | "pubmed"
    | "europe_pmc"
    | "zenodo"
    | "figshare"
    | "hal"
    | "osf"
    | "external_lookup"
  citationCount?: number
  journal?: string | null
  insight?: PaperInsight | null
}

export interface SearchResult {
  papers: Paper[]
  total: number
  query: string
}
