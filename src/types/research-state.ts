export type ResearchStateAction = "ask" | "clarify" | "search" | "lookup"

export type ResearchStateConfidence = "low" | "medium" | "high"

export type ResearchState = {
  topic: string
  objective: string
  population: string
  context: string
  variables: string[]
  chosenScope: string
  chosenVariable: string
  studyType: string
  problem: string
  implementationFocus: string
  gapsOrConflicts: string[]
  missingInformation: string[]
  lastUnresolvedClarification: string
  approvedForSearch: boolean
  nextBestAction: ResearchStateAction
  cleanSummary: string
  refinedQuery: string
  confidence: ResearchStateConfidence
}
