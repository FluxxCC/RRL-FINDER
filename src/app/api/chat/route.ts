  import { NextRequest, NextResponse } from "next/server"
  import { createTextCompletion } from "@/lib/ai/provider"
  import type { ResearchState, ResearchStateConfidence } from "@/types/research-state"

  type ChatResponse = {
    message: string
    suggestions: string[]
    shouldSearch: boolean
    refinedQuery?: string
    usedAI: boolean
    researchState: ResearchState | null
  }

  type ChatHistoryMessage = {
    role: "user" | "assistant"
    content: string
  }

  type GuidedState = {
    topic: string
    objective: string
    respondents: string
    studyType: string
    implementationFocus: string
    variables: string[]
    context: string
  }

  type ResearchAnalysis = {
    cleanSummary: string
    topic: string
    objective: string
    variables: string[]
    population: string
    context: string
    studyType: string
    problem: string
    implementationFocus: string
    missingFields: string[]
    inconsistencies: string[]
    nextAction: "ask" | "clarify" | "search"
    nextQuestion: string
    suggestions: string[]
    refinedQuery: string
    confidence: ResearchStateConfidence
  }

  const MAX_HISTORY_MESSAGES = 14

  const RESPONDENT_PATTERNS = [
    /(?:respondents?\s+(?:are|will\s+be)|target\s+users?\s+(?:are|will\s+be)|participants?\s+(?:are|will\s+be)|study\s+population\s+(?:is|will\s+be))\s+(.+)/i,
    /(?:among|for|with|within|of)\s+(.+)/i,
  ]

  const GENERIC_VARIABLE_TERMS = new Set([
    "effect",
    "effects",
    "impact",
    "relationship",
    "relationships",
    "association",
    "study",
    "research",
    "topic",
    "problem",
    "system",
    "application",
    "platform",
    "students",
    "student",
    "teachers",
    "teacher",
    "respondents",
    "participants",
    "performance",
  ])

  function normalizeInput(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()
  }

  function isAffirmativeReply(message: string) {
    const normalized = normalizeInput(message)

    return [
      "yes",
      "yes please",
      "yeah",
      "yep",
      "yup",
      "correct",
      "right",
      "exactly",
      "sure",
      "okay",
      "ok",
      "go ahead",
      "sounds good",
      "that works",
      "pwede",
      "sige",
    ].includes(normalized)
  }

  function wantsRecommendation(message: string) {
    const normalized = normalizeInput(message)

    return (
      normalized.includes("suggest") ||
      normalized.includes("recommend") ||
      normalized.includes("which is better") ||
      normalized.includes("which one is better") ||
      normalized.includes("which one is best") ||
      normalized.includes("what do you think is best") ||
      normalized.includes("best option") ||
      normalized.includes("best choice") ||
      normalized.includes("you decide") ||
      normalized.includes("pick one") ||
      normalized.includes("pick for me") ||
      normalized.includes("ikaw bahala")
    )
  }

  function isCasualGreeting(message: string) {
    const normalized = normalizeInput(message)

    if ([
      "hi",
      "hi there",
      "hello",
      "hello there",
      "hey",
      "hey there",
      "good morning",
      "good afternoon",
      "good evening",
      "yo",
      "what s up",
      "whats up",
    ].includes(normalized)) {
      return true
    }

    return /^(hi|hello|hey)\b/.test(normalized) && normalized.split(" ").length <= 4
  }

  function createEmptyGuidedState(): GuidedState {
    return {
      topic: "",
      objective: "",
      respondents: "",
      studyType: "",
      implementationFocus: "",
      variables: [],
      context: "",
    }
  }

  function createEmptyResearchState(): ResearchState {
    return {
      topic: "",
      objective: "",
      population: "",
      context: "",
      variables: [],
      chosenScope: "",
      chosenVariable: "",
      studyType: "",
      problem: "",
      implementationFocus: "",
      gapsOrConflicts: [],
      missingInformation: [],
      lastUnresolvedClarification: "",
      approvedForSearch: false,
      nextBestAction: "ask",
      cleanSummary: "",
      refinedQuery: "",
      confidence: "low",
    }
  }

  function firstNonEmpty(...values: Array<string | undefined | null>) {
    return values.find((value) => typeof value === "string" && value.trim())?.trim() || ""
  }

  function mergeUniqueStrings(...groups: Array<Array<string> | undefined>) {
    const merged: string[] = []

    for (const group of groups) {
      for (const value of group ?? []) {
        const trimmed = value?.trim()

        if (!trimmed) {
          continue
        }

        const normalized = normalizeInput(trimmed)
        if (!normalized) {
          continue
        }

        if (!merged.some((existing) => normalizeInput(existing) === normalized)) {
          merged.push(trimmed)
        }
      }
    }

    return merged
  }

  function coerceResearchState(value: ResearchState | null | undefined): ResearchState | null {
    if (!value || typeof value !== "object") {
      return null
    }

    const base = createEmptyResearchState()

    return {
      ...base,
      ...value,
      variables: Array.isArray(value.variables) ? value.variables.map((item) => String(item).trim()).filter(Boolean) : base.variables,
      gapsOrConflicts: Array.isArray(value.gapsOrConflicts) ? value.gapsOrConflicts.map((item) => String(item).trim()).filter(Boolean) : base.gapsOrConflicts,
      missingInformation: Array.isArray(value.missingInformation) ? value.missingInformation.map((item) => String(item).trim()).filter(Boolean) : base.missingInformation,
      nextBestAction:
        value.nextBestAction === "ask" || value.nextBestAction === "clarify" || value.nextBestAction === "search"
          ? value.nextBestAction
          : base.nextBestAction,
      confidence:
        value.confidence === "low" || value.confidence === "medium" || value.confidence === "high"
          ? value.confidence
          : base.confidence,
      approvedForSearch: Boolean(value.approvedForSearch),
    }
  }

  function cleanupFieldValue(value: string) {
    return value
      .replace(/^(?:ok|okay|so|well|actually|hmm|uh|um)\b[\s,]*/i, "")
      .replace(/^(?:ok|okay)\s+so\b[\s,]*/i, "")
      .replace(/^(?:i mean|for example|like)\b[\s,]*/i, "")
      .replace(/^(?:about|on|regarding)\s+/i, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.]+$/g, "")
  }

  function cleanTopicLabel(topic: string) {
    return cleanupFieldValue(topic)
      .replace(/\bmaking\s+an?\s+/i, "")
      .replace(/\bmaking\s+/i, "")
      .replace(/\bweb\s+based\b/i, "web-based")
      .replace(/\s+/g, " ")
      .trim()
  }

  function looksLikeResearchTopic(text: string) {
    const normalized = normalizeInput(text)
    const wordCount = normalized.split(" ").filter(Boolean).length

    if (wordCount < 4) {
      return false
    }

    if (
      /\b(?:effects?\s+of|impact\s+of|relationship\s+between|association\s+between|correlation\s+between|factors?\s+(?:affecting|causing|influencing)|study\s+of|analysis\s+of|assessment\s+of|evaluation\s+of)\b/.test(normalized)
    ) {
      return true
    }

    const abstractResearchSignals = [
      "research",
      "study",
      "objective",
      "problem",
      "respondents",
      "participants",
      "population",
      "effects",
      "impact",
      "relationship",
      "factors",
      "evaluate",
      "assess",
      "examine",
      "determine",
      "exploring",
      "investigating",
      "using",
      "among",
    ]

    return abstractResearchSignals.filter((signal) => normalized.includes(signal)).length >= 2
  }

  function stripLeadInPhrases(value: string) {
    return cleanupFieldValue(value)
      .replace(/^(?:i\s*(?:am|'m)?\s+looking\s+for\s+related\s+studies\s+for\s+(?:our|my)\s+research(?:\s+(?:so|and|because|since))?\s*)/i, "")
      .replace(/^(?:a\s+research\s+about|research\s+about|a\s+study\s+about|study\s+about|research\s+on|study\s+on)\s+/i, "")
      .replace(/^(?:my|our|the|this)\s+(?:research|study|topic)(?:\s+topic|\s+title)?\s+(?:is|is\s+about)\s+/i, "")
      .trim()
  }

  function tokenizeMeaningfulPhrase(value: string) {
    return normalizeInput(value)
      .split(" ")
      .filter((token) => token.length > 2 && !GENERIC_VARIABLE_TERMS.has(token))
  }

  function isSpecificVariablePhrase(value: string) {
    const cleaned = cleanupFieldValue(value)
    if (!cleaned) {
      return false
    }

    const tokens = tokenizeMeaningfulPhrase(cleaned)
    return tokens.length > 0 && cleaned.split(/\s+/).length <= 8
  }

  function dedupePhraseList(values: string[]) {
    const deduped: string[] = []

    for (const value of values) {
      const cleaned = cleanupFieldValue(value)
      const normalized = normalizeInput(cleaned)

      if (!cleaned || !normalized || !isSpecificVariablePhrase(cleaned)) {
        continue
      }

      if (!deduped.some((item) => normalizeInput(item) === normalized)) {
        deduped.push(cleaned)
      }
    }

    return deduped
  }

  function extractSemanticVariableCandidates(text: string) {
    const raw = cleanupFieldValue(text)
    const normalized = normalizeInput(raw)

    if (!normalized) {
      return [] as string[]
    }

    const candidates: string[] = []
    const relationshipMatch = raw.match(/relationship between\s+(.+?)\s+and\s+(.+)/i)
    if (relationshipMatch?.[1] && relationshipMatch?.[2]) {
      candidates.push(relationshipMatch[1], relationshipMatch[2])
    }

    const effectMatch = raw.match(/(?:effects?|impact|influence)\s+of\s+(.+?)\s+on\s+(.+)/i)
    if (effectMatch?.[2]) {
      candidates.push(effectMatch[2])
    }

    const relationMatch = raw.match(/(.+?)\s+in relation to\s+(.+)/i)
    if (relationMatch?.[1] && relationMatch?.[2]) {
      candidates.push(relationMatch[1], relationMatch[2])
    }

    const factorMatch = raw.match(/(?:factors?\s+(?:affecting|causing|influencing)|causes?\s+of)\s+(.+)/i)
    if (factorMatch?.[1]) {
      candidates.push(factorMatch[1])
    }

    const outcomeTailMatch = raw.match(/(?:determine|examines?|identify|assess|evaluate)\s+(.+)/i)
    if (outcomeTailMatch?.[1]) {
      const tail = cleanupFieldValue(outcomeTailMatch[1])
      const onMatch = tail.match(/.+?\s+on\s+(.+)/i)
      if (onMatch?.[1]) {
        candidates.push(onMatch[1])
      } else {
        candidates.push(tail)
      }
    }

    return dedupePhraseList(candidates)
  }

  function findBestVariableSelectionMatch(message: string, candidates: string[]) {
    const normalizedMessage = normalizeInput(message)

    if (!normalizedMessage) {
      return ""
    }

    const matches = dedupePhraseList(candidates).filter((candidate) => {
      const normalizedCandidate = normalizeInput(candidate)
      return normalizedCandidate && (
        normalizedMessage.includes(normalizedCandidate) ||
        normalizedCandidate.includes(normalizedMessage)
      )
    })

    return matches.length === 1 ? matches[0] : ""
  }

  function hasMeaningfulPhraseOverlap(left: string, right: string) {
    const leftTokens = tokenizeMeaningfulPhrase(left)
    const rightTokens = new Set(tokenizeMeaningfulPhrase(right))

    return leftTokens.some((token) => rightTokens.has(token))
  }

  function extractTopicFromMessage(message: string) {
    const trimmed = stripLeadInPhrases(message.trim())

    if (/^a\s+/i.test(trimmed) && trimmed.split(/\s+/).length >= 5) {
      return cleanTopicLabel(trimmed)
    }

    if (looksLikeResearchTopic(trimmed)) {
      return cleanTopicLabel(trimmed)
    }

    return ""
  }

  function extractObjectiveFromMessage(message: string) {
    const trimmed = message.trim()
    const directObjectiveMatch = trimmed.match(
      /(?:i\s+want\s+to\s+find\s+out|we\s+want\s+to\s+find\s+out|the\s+study\s+aims\s+to|this\s+study\s+aims\s+to|our\s+study\s+aims\s+to|the\s+objective\s+is\s+to|our\s+objective\s+is\s+to|my\s+objective\s+is\s+to|this\s+study\s+focuses\s+on|our\s+study\s+focuses\s+on|my\s+study\s+focuses\s+on)\s+(.+)/i
    )

    if (directObjectiveMatch?.[1]) {
      return cleanupFieldValue(directObjectiveMatch[1])
    }

    const actionObjectiveMatch = trimmed.match(/^(to\s+)?(determine|examine|identify|assess|evaluate)\s+(.+)/i)
    if (actionObjectiveMatch?.[2] && actionObjectiveMatch?.[3]) {
      return `${actionObjectiveMatch[2].toLowerCase()} ${cleanupFieldValue(actionObjectiveMatch[3])}`
    }

    const relationshipObjectiveMatch = trimmed.match(/^(factors?\s+(?:causing|affecting|influencing)|causes?\s+of|effects?\s+of|impact\s+of)\s+(.+)/i)
    if (relationshipObjectiveMatch?.[1] && relationshipObjectiveMatch?.[2]) {
      return `${relationshipObjectiveMatch[1].toLowerCase()} ${cleanupFieldValue(relationshipObjectiveMatch[2])}`
    }

    return ""
  }

  function extractRespondentsFromMessage(message: string) {
    const trimmed = message.trim()

    for (const pattern of RESPONDENT_PATTERNS) {
      const match = trimmed.match(pattern)
      if (match?.[1]) {
        const candidate = cleanupFieldValue(match[1])
          .replace(/\b(?:using|through|via|in|at)\b.+$/i, "")
          .replace(/\b(?:who|that|which)\b.+$/i, "")
          .trim()

        if (candidate.split(/\s+/).filter(Boolean).length >= 1 && candidate.split(/\s+/).length <= 8) {
          return candidate
        }
      }
    }

    const normalized = normalizeInput(trimmed)

    if (normalized && normalized.split(" ").filter(Boolean).length <= 6) {
      return cleanupFieldValue(trimmed)
    }

    return ""
  }

  function extractStudyTypeFromMessage(message: string) {
    const normalized = normalizeInput(message)

    if (/\b(system|development)\s+study\b/.test(normalized)) return "System or development study"
    if (/\bdescriptive\b/.test(normalized)) return "Descriptive study"
    if (/\bexperimental\b/.test(normalized)) return "Experimental study"
    if (/\bcorrelational\b/.test(normalized)) return "Correlational study"
    if (/\bqualitative\b/.test(normalized)) return "Qualitative study"
    if (/\bquantitative\b/.test(normalized)) return "Quantitative study"

    return ""
  }

  function inferStudyTypeFromContext(topic: string, objective: string) {
    const normalizedTopic = normalizeInput(topic)
    const normalizedObjective = normalizeInput(objective)
    const combined = `${normalizedTopic} ${normalizedObjective}`.trim()

    if (/\bexperimental\b|\bquasi experimental\b|\bquasi experimental\b/.test(combined)) {
      return "Experimental study"
    }

    if (/\bqualitative\b/.test(combined)) {
      return "Qualitative study"
    }

    if (/\bquantitative\b/.test(combined)) {
      return "Quantitative study"
    }

    if (/\bdescriptive\b/.test(combined)) {
      return "Descriptive study"
    }

    if (combined.includes("correlational")) {
      return "Correlational study"
    }

    return ""
  }

  function inferObjectiveFromTopic(topic: string) {
    const normalized = normalizeInput(topic)

    if (normalized.startsWith("determining the factors affecting")) {
      return cleanupFieldValue(topic.replace(/^determining\s+/i, "determine "))
    }

    if (normalized.startsWith("determining the factors causing")) {
      return cleanupFieldValue(topic.replace(/^determining\s+/i, "determine "))
    }

    if (normalized.startsWith("determine the factors affecting")) {
      return cleanupFieldValue(topic)
    }

    if (normalized.startsWith("determine the factors causing")) {
      return cleanupFieldValue(topic)
    }

    if (normalized.includes("effects of")) {
      return cleanupFieldValue(topic.replace(/.*?\beffects of\b/i, "Examine the effects of "))
    }

    if (normalized.includes("impact of")) {
      return cleanupFieldValue(topic.replace(/.*?\bimpact of\b/i, "Examine the impact of "))
    }

    if (normalized.includes("relationship between")) {
      return cleanupFieldValue(topic.replace(/.*?\brelationship between\b/i, "Examine the relationship between "))
    }

    return ""
  }

  function inferImplementationFocusFromUserTurns(userTurns: string[]) {
    const normalizedTurns = userTurns.map((turn) => normalizeInput(turn))
    const joined = normalizedTurns.join(" ")
    const focus: string[] = []
    const workflowMatch = joined.match(
      /\b(?:digitize|digitalize|digitalized|digitized|automate|automation of|improve|streamline|monitor|tracking of|management of)\s+([a-z0-9\s-]{3,80})/i
    )

    if (workflowMatch?.[1]) {
      focus.push(cleanupFieldValue(workflowMatch[1]))
    }

    if (focus.length === 0) {
      return ""
    }

    const deduped = Array.from(new Set(focus))
    return deduped.length === 1
      ? deduped[0]
      : `${deduped.slice(0, -1).join(", ")} and ${deduped[deduped.length - 1]}`
  }

  function inferVariablesFromUserTurns(userTurns: string[], objective = "", topic = "") {
    const scores = new Map<string, number>()
    const recentTurns = userTurns.slice(-3)
    const weightedSources = [
      { text: objective, weight: 4 },
      { text: recentTurns[recentTurns.length - 1] ?? "", weight: 3 },
      { text: recentTurns[recentTurns.length - 2] ?? "", weight: 2 },
      { text: recentTurns[recentTurns.length - 3] ?? "", weight: 1 },
      { text: topic, weight: 2 },
    ]

    for (const source of weightedSources) {
      if (!source.text.trim()) {
        continue
      }

      for (const phrase of extractSemanticVariableCandidates(source.text)) {
        scores.set(phrase, (scores.get(phrase) || 0) + source.weight)
      }
    }

    return Array.from(scores.entries())
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([label]) => label)
  }

  function inferContextFromUserTurns(userTurns: string[]) {
    const reversedTurns = [...userTurns].reverse()
    let institution = ""
    let organizationType = ""
    let department = ""
    let setting = ""
    let location = ""

    for (const turn of reversedTurns) {
      const raw = turn
      const normalized = normalizeInput(turn)

      if (!institution) {
        const institutionMatch = raw.match(/\b(?:at|from|in)\s+([A-Z][A-Za-z0-9&.,\- ]{2,60})/g)
        const candidate = institutionMatch?.[0]?.replace(/^(?:at|from|in)\s+/i, "").trim() || ""
        if (candidate && candidate.split(/\s+/).length <= 8) {
          institution = cleanupFieldValue(candidate)
        }
      }

      if (!organizationType) {
        const organizationMatch = normalized.match(/\b(public|private|remote|hybrid|clinical|industrial|corporate|community)\s+(school|workplace|company|organization|institution|hospital|office|agency)\b/)
        if (organizationMatch?.[0]) {
          organizationType = organizationMatch[0]
        }
      }

      if (!department) {
        const departmentMatch = normalized.match(/\b([a-z][a-z\s]{2,40})\s+(department|program|sector|industry|unit|team)\b/)
        if (departmentMatch?.[0]) {
          department = cleanupFieldValue(departmentMatch[0])
        }
      }

      if (!setting) {
        const settingMatch = normalized.match(/\b(remote|online|on site|onsite|hybrid|internship|clinical|community based|office based)\b/)
        if (settingMatch?.[0]) {
          setting = cleanupFieldValue(settingMatch[0])
        }
      }

      if (!location) {
        const locationMatch = raw.match(/\b(?:in|at|from)\s+([A-Z][A-Za-z0-9.\- ]{2,60})/g)
        const locationCandidate = locationMatch?.[0]?.replace(/^(?:in|at|from)\s+/i, "").trim() || ""
        if (locationCandidate && locationCandidate.split(/\s+/).length <= 6) {
          location = cleanupFieldValue(locationCandidate)
        }
      }
    }

    const contextParts = [
      institution,
      organizationType,
      department,
      setting,
      location,
    ].filter(Boolean)

    return mergeUniqueStrings(contextParts).join(", ")
  }

  function inferObjectiveFromUserTurns(userTurns: string[], topic: string) {
    const normalizedTurns = userTurns.map((turn) => normalizeInput(turn))
    const recentJoined = normalizedTurns.slice(-3).join(" ")
    const fragments = dedupePhraseList(extractSemanticVariableCandidates(recentJoined)).slice(0, 3)
    const implementationFocus = inferImplementationFocusFromUserTurns(userTurns)

    if (fragments.length > 0) {
      const focus =
        fragments.length === 1
          ? fragments[0]
          : `${fragments.slice(0, -1).join(", ")} and ${fragments[fragments.length - 1]}`

      if (normalizeInput(topic).includes("effects of")) {
        return `Examine the effects of ${cleanupFieldValue(topic.replace(/.*?\beffects of\b/i, ""))} on ${focus}`
      }

      return `Examine ${focus} in relation to ${topic}`
    }

    if (
      implementationFocus &&
      (normalizeInput(topic).includes("system") ||
        normalizeInput(topic).includes("monitoring") ||
        normalizeInput(topic).includes("web based") ||
        normalizeInput(topic).includes("application") ||
        normalizeInput(topic).includes("website"))
    ) {
      return `Develop a web-based system that digitizes ${implementationFocus}`
    }

    return inferObjectiveFromTopic(topic)
  }

  function inferRespondentsFromAssistantPrompt(history: ChatHistoryMessage[], latestMessage: string) {
    return ""
  }

  function inferVariablesFromAssistantPrompt(history: ChatHistoryMessage[], latestMessage: string) {
    void history
    void latestMessage
    return []
  }

  function getLastAssistantMessage(history: ChatHistoryMessage[]) {
    return [...history].reverse().find((entry) => entry.role === "assistant")?.content || ""
  }

  function isSearchInvitation(message: string) {
    const normalized = normalizeInput(message)

    return (
      normalized.includes("if that looks right i can start finding related literature") ||
      normalized.includes("i can start finding related literature") ||
      normalized.includes("i can now start finding related literature") ||
      normalized.includes("i can now look for academic papers") ||
      normalized.includes("start rrl search") ||
      normalized.includes("start the literature search") ||
      normalized.includes("ready to search professionally")
    )
  }

  function didUserApproveSearch(message: string, history: ChatHistoryMessage[]) {
    const normalized = normalizeInput(message)

    if (
      normalized.includes("start rrl search") ||
      normalized.includes("search this topic") ||
      normalized.includes("start search") ||
      normalized.includes("search now") ||
      normalized.includes("begin the search")
    ) {
      return true
    }

    const lastAssistant = getLastAssistantMessage(history)

    if (!isSearchInvitation(lastAssistant)) {
      return false
    }

    return (
      isAffirmativeReply(message) ||
      normalized.includes("go ahead") ||
      normalized.includes("continue") ||
      normalized.includes("proceed")
    )
  }

  function isShortSelectionReply(message: string) {
    const normalized = normalizeInput(message)

    if (!normalized) {
      return false
    }

    return normalized.split(" ").filter(Boolean).length <= 6
  }

  function inferChosenVariableFromConversation(
    message: string,
    analysis: ResearchAnalysis,
    guidedState: GuidedState,
    previousState: ResearchState | null
  ) {
    const normalizedMessage = normalizeInput(message)
    const likelySelectionReply = Boolean(previousState?.lastUnresolvedClarification && isShortSelectionReply(message))
    const analysisVariableMatches =
      Array.isArray(analysis.variables) && analysis.variables.length > 0
        ? analysis.variables.filter((item) => {
            const normalizedItem = normalizeInput(item)
            return normalizedItem && (normalizedMessage.includes(normalizedItem) || normalizedItem.includes(normalizedMessage))
          })
        : []

    if (analysisVariableMatches.length === 1) {
      return analysisVariableMatches[0]
    }

    if (Array.isArray(analysis.variables) && analysis.variables.length === 1) {
      return analysis.variables[0]
    }

    if (previousState?.chosenVariable && !likelySelectionReply) {
      return previousState.chosenVariable
    }

    const selectedFromMessage = likelySelectionReply
      ? findBestVariableSelectionMatch(message, [
          ...analysis.variables,
          ...guidedState.variables,
          ...(previousState?.variables ?? []),
        ])
      : ""

    if (selectedFromMessage) {
      return selectedFromMessage
    }

    if (likelySelectionReply && guidedState.variables.length === 1) {
      return guidedState.variables[0]
    }

    return previousState?.chosenVariable || ""
  }

  function inferChosenScopeFromConversation(
    message: string,
    history: ChatHistoryMessage[],
    chosenVariable: string,
    analysis: ResearchAnalysis,
    previousState: ResearchState | null
  ) {
    const previousAssistant = getLastAssistantMessage(history)
    const selectedFromMessage =
      isShortSelectionReply(message) || Boolean(previousState?.lastUnresolvedClarification)
        ? findBestVariableSelectionMatch(message, [
            ...analysis.variables,
            chosenVariable,
            ...(previousState?.variables ?? []),
          ].filter(Boolean))
        : ""

    if (isBroadValidScopeAnswer(message)) {
      if (chosenVariable) {
        return `general ${chosenVariable}`
      }

      return "general scope"
    }

    if (isScopeClarificationQuestion(previousAssistant)) {
      if (chosenVariable) {
        return chosenVariable
      }

      if (Array.isArray(analysis.variables) && analysis.variables.length === 1) {
        return analysis.variables[0]
      }

      if (selectedFromMessage) {
        return selectedFromMessage
      }
    }

    return previousState?.chosenScope || ""
  }

  function buildStudySummary(state: GuidedState) {
    const normalizedTopic = normalizeInput(state.topic)
    const normalizedObjective = normalizeInput(state.objective)

    if (
      state.studyType === "System or development study" &&
      state.implementationFocus &&
      (normalizedTopic.includes("system") || normalizedTopic.includes("monitoring"))
    ) {
      const respondentPhrase = state.respondents ? ` for ${state.respondents}` : ""
      return `your study is about developing ${state.topic} that digitizes ${state.implementationFocus}${respondentPhrase}`
    }

    if (
      state.objective &&
      normalizedObjective.includes("develop a web based") &&
      state.implementationFocus
    ) {
      return `your study is about developing a web-based system that digitizes ${state.implementationFocus}`
    }

    const summaryParts = [
      `your study is about ${state.topic}`,
      state.objective ? `and it aims to ${state.objective.charAt(0).toLowerCase()}${state.objective.slice(1)}` : "",
      state.implementationFocus ? `by digitizing ${state.implementationFocus}` : "",
      state.respondents ? `for ${state.respondents}` : "",
    ].filter(Boolean)

    return summaryParts.join(" ")
  }

  function extractFocusLabels(text: string) {
    return extractSemanticVariableCandidates(text)
  }

  function buildMismatchClarification(state: GuidedState): ChatResponse | null {
    if (!state.topic || !state.objective) {
      return null
    }

    const normalizedTopic = normalizeInput(state.topic)
    const normalizedObjective = normalizeInput(state.objective)

    if (
      normalizedObjective.includes("relationship between") ||
      normalizedObjective.includes("in relation to") ||
      normalizedObjective.includes("effects of") ||
      normalizedObjective.includes("impact of")
    ) {
      return null
    }

    const topicFocuses = extractFocusLabels(state.topic)
    const objectiveFocuses = extractFocusLabels(state.objective)

    if (topicFocuses.length !== 1 || objectiveFocuses.length !== 1) {
      return null
    }

    const topicFocus = topicFocuses[0]
    const objectiveFocus = objectiveFocuses[0]

    if (topicFocus === objectiveFocus) {
      return null
    }

    if (
      normalizedTopic.includes(normalizeInput(objectiveFocus)) ||
      normalizedObjective.includes(normalizeInput(topicFocus)) ||
      hasMeaningfulPhraseOverlap(topicFocus, objectiveFocus)
    ) {
      return null
    }

    const topicTokens = tokenizeMeaningfulPhrase(topicFocus)
    const objectiveTokens = tokenizeMeaningfulPhrase(objectiveFocus)

    if (topicTokens.length === 0 || objectiveTokens.length === 0) {
      return null
    }

    const combinedOption = `the relationship between ${topicFocus} and ${objectiveFocus}`

    return {
      message: `I noticed a possible shift in your study. Earlier, your topic focused on ${topicFocus}, but your objective now focuses on ${objectiveFocus}. Before I start the RRL search, should I focus on ${topicFocus}, ${objectiveFocus}, or ${combinedOption}?`,
      suggestions: [topicFocus, objectiveFocus, combinedOption],
      shouldSearch: false,
      usedAI: false,
      researchState: null,
    }
  }

  function buildAffirmativeClarification(history: ChatHistoryMessage[], message: string): ChatResponse | null {
    if (!isAffirmativeReply(message)) {
      return null
    }

    const lastAssistant = [...history].reverse().find((entry) => entry.role === "assistant")?.content || ""
    const normalizedAssistant = normalizeInput(lastAssistant)

    if (
      normalizedAssistant.includes("specific aspect") ||
      normalizedAssistant.includes("which aspect") ||
      normalizedAssistant.includes("what aspect")
    ) {
      return {
        message: "Which specific aspect do you want to focus on?",
        suggestions: [],
        shouldSearch: false,
        usedAI: false,
        researchState: null,
      }
    }

    return null
  }

  function buildSuggestionRequestResponse(history: ChatHistoryMessage[], message: string, researchState: ResearchState | null): ChatResponse | null {
    if (!wantsRecommendation(message)) {
      return null
    }

    const lastAssistant = [...history].reverse().find((entry) => entry.role === "assistant")?.content || ""
    const normalizedAssistant = normalizeInput(lastAssistant)
    const normalizedTopic = normalizeInput(researchState?.topic || "")
    const normalizedObjective = normalizeInput(researchState?.objective || "")
    const combined = `${normalizedTopic} ${normalizedObjective}`.trim()
    const looksLikeSystemStudy =
      combined.includes("system") ||
      combined.includes("web based") ||
      combined.includes("application") ||
      combined.includes("monitoring")

    if (normalizedAssistant.includes("study design")) {
      const recommendation =
        looksLikeSystemStudy
          ? "System or development study"
          : combined.includes("relationship") || combined.includes("correlational")
            ? "Correlational study"
            : combined.includes("factors causing") || combined.includes("determine factors")
              ? "Descriptive study"
              : researchState?.studyType || "Descriptive study"

      return {
        message: `${recommendation} is a good choice for this study because it fits your current objective. If you want, I can use that and continue refining the RRL search.`,
        suggestions: [recommendation, "Use this design", "Refine the objective"],
        shouldSearch: false,
        usedAI: false,
        researchState,
      }
    }

    if (researchState?.lastUnresolvedClarification && researchState.chosenVariable) {
      return {
        message: `${researchState.chosenVariable} is a strong choice because it already fits the direction of your study and should work well for the RRL search. If you want, I can continue using that focus.`,
        suggestions: [researchState.chosenVariable, "Use this focus", "Start RRL search"],
        shouldSearch: false,
        usedAI: false,
        researchState,
      }
    }

    if (researchState?.lastUnresolvedClarification && researchState.population) {
      return {
        message: `${researchState.population} is a practical population to use for this study because it keeps the scope clear and researchable. If you want, I can continue with that population.`,
        suggestions: [researchState.population, "Use this population", "Start RRL search"],
        shouldSearch: false,
        usedAI: false,
        researchState,
      }
    }

    return {
      message: "I can suggest the best next step, but I need the current research focus to be clearer first. Tell me the exact aspect you want to study, and I'll recommend the best option.",
      suggestions: [],
      shouldSearch: false,
      usedAI: false,
      researchState,
    }
  }

  function alignRespondentsWithTopic(topic: string, respondents: string) {
    void topic
    return respondents
  }

  function inferGuidedState(history: ChatHistoryMessage[], message: string) {
    const userTurns = [...history, { role: "user" as const, content: message }]
      .filter((entry) => entry.role === "user")
      .map((entry) => entry.content.trim())
      .filter((entry) => entry && !isCasualGreeting(entry))

    const state = createEmptyGuidedState()

    for (const turn of userTurns) {
      if (!state.topic) {
        const extractedTopic = extractTopicFromMessage(turn)
        if (extractedTopic) {
          state.topic = extractedTopic
          continue
        }
      }

      if (!state.objective) {
        const extractedObjective = extractObjectiveFromMessage(turn)
        if (extractedObjective) {
          state.objective = extractedObjective
        }
      }

      if (!state.respondents) {
        const extractedRespondents = extractRespondentsFromMessage(turn)
        if (extractedRespondents) {
          state.respondents = extractedRespondents
        }
      }

      if (!state.studyType) {
        const extractedStudyType = extractStudyTypeFromMessage(turn)
        if (extractedStudyType) {
          state.studyType = extractedStudyType
        }
      }
    }

    if (!state.topic && userTurns[0]) state.topic = cleanTopicLabel(userTurns[0])
    if (state.topic) state.topic = cleanTopicLabel(state.topic)
    state.implementationFocus = inferImplementationFocusFromUserTurns(userTurns)
    state.context = inferContextFromUserTurns(userTurns)
    if (!state.objective && state.topic) state.objective = inferObjectiveFromUserTurns(userTurns, state.topic)
    state.variables = Array.from(
      new Set([
        ...inferVariablesFromUserTurns(userTurns, state.objective, state.topic),
        ...inferVariablesFromAssistantPrompt(history, message),
      ])
    )
    if (!state.respondents) state.respondents = inferRespondentsFromAssistantPrompt(history, message)
    if (state.respondents) state.respondents = alignRespondentsWithTopic(state.topic, state.respondents)
    if (!state.studyType && state.topic && state.objective) state.studyType = inferStudyTypeFromContext(state.topic, state.objective)

    return state
  }

  function buildHeuristicResearchState(state: GuidedState): ResearchState {
    const chosenVariable = state.variables[0] || ""
    const chosenScope = ""

    return {
      ...createEmptyResearchState(),
      topic: state.topic,
      objective: state.objective,
      population: state.respondents,
      context: state.context,
      variables: state.variables,
      chosenScope,
      chosenVariable,
      studyType: state.studyType,
      problem: state.implementationFocus,
      implementationFocus: state.implementationFocus,
      nextBestAction: "ask",
      cleanSummary: state.topic ? buildStudySummary(state) : "",
      refinedQuery: [state.topic, state.objective, state.implementationFocus, state.respondents, state.context, state.studyType]
        .filter(Boolean)
        .join(" ")
        .trim(),
      confidence: state.topic ? "medium" : "low",
    }
  }

  function buildGuidedQuestion(state: GuidedState): ChatResponse {
    if (!state.topic) {
      return {
        message: "Hi! What is your research topic or working title?",
        suggestions: [],
        shouldSearch: false,
        usedAI: false,
        researchState: null,
      }
    }

    const mismatchClarification = buildMismatchClarification(state)
    if (mismatchClarification) {
      return mismatchClarification
    }

    const heuristicResearchState = buildHeuristicResearchState(state)

    if (hasSearchReadyCore(heuristicResearchState)) {
      const summary = buildStudySummary(state)
      const studyTypeSentence = state.studyType ? ` This looks like a ${state.studyType}.` : ""

      return {
        message: `Here's what I understand so far: ${summary}.${studyTypeSentence} If that looks right, I can start finding related literature and help you build Chapter 2 step by step.`,
        suggestions: [],
        shouldSearch: true,
        refinedQuery: heuristicResearchState.refinedQuery,
        usedAI: false,
        researchState: null,
      }
    }

    return {
      message:
        buildHighValueMissingQuestion(heuristicResearchState) ||
        "Tell me the specific effect, relationship, or problem your study focuses on so I can narrow the RRL search properly.",
      suggestions: [],
      shouldSearch: false,
      usedAI: false,
      researchState: null,
    }
  }

  function sanitizeSuggestions(message: string, suggestions: string[]) {
    const normalizedMessage = normalizeInput(message)
    const lowSignalPatterns = [
      "impacts and effects",
      "mitigation strategies",
      "policy and governance",
      "adaptation and resilience",
      "public awareness and behavior",
    ]

    const cleaned = suggestions
      .map((suggestion) => suggestion.trim().replace(/\s+/g, " "))
      .filter(Boolean)
      .filter((suggestion) => {
        const normalized = normalizeInput(suggestion)
        if (normalized === normalizedMessage) return false
        if (normalized.startsWith(`${normalizedMessage} `) && lowSignalPatterns.some((pattern) => normalized.includes(pattern))) {
          return false
        }
        if (lowSignalPatterns.some((pattern) => normalized === pattern)) {
          return false
        }
        return true
      })
      .filter((suggestion, index, list) => {
        const normalized = normalizeInput(suggestion)
        return list.findIndex((item) => normalizeInput(item) === normalized) === index
      })

    return cleaned.slice(0, 5)
  }

  function fallbackChatReply(message: string): ChatResponse {
    const trimmed = message.trim()
    const topicLabel = trimmed || "your topic"

    if (isCasualGreeting(message)) {
      return {
        message: "Hello! I'm RRL Finder, your research assistant. Tell me your topic, research title, or problem statement, and I'll help you refine it or search for sources.",
        suggestions: [],
        shouldSearch: false,
        usedAI: false,
        researchState: null,
      }
    }

    return {
      message: `I can help with "${topicLabel}", but I need a little more context first. Tell me what you are trying to find out, and then I will guide the next step before searching the literature.`,
      suggestions: [],
      shouldSearch: false,
      usedAI: false,
      researchState: null,
    }
  }

  function buildReadyToSearchReply(message: string, refinedQuery?: string): ChatResponse {
    const topicLabel = refinedQuery?.trim() || message.trim() || "your topic"

    return {
      message: `Your topic is clear enough to search professionally. I can now look for academic papers on "${topicLabel}". If you want to narrow it further by population, location, or timeframe, tell me before I search.`,
      suggestions: [],
      shouldSearch: true,
      refinedQuery: topicLabel,
      usedAI: true,
      researchState: null,
    }
  }

  function buildFallbackAnalysis(state: GuidedState): ResearchAnalysis {
    const heuristicResearchState = buildHeuristicResearchState(state)
    const mismatchClarification = buildMismatchClarification(state)
    const searchReady = hasSearchReadyCore(heuristicResearchState)
    const missingFields: string[] = []

    if (!state.topic) {
      missingFields.push("topic")
    } else if (!searchReady) {
      if (!state.objective && state.variables.length === 0 && !state.implementationFocus.trim()) {
        missingFields.push("objective")
      }

      if (!state.respondents && !state.context) {
        missingFields.push("population")
      }
    }

    const guidedQuestion = buildGuidedQuestion(state)
    const nextAction =
      mismatchClarification ? "clarify" :
      searchReady ? "search" :
      "ask"

    return {
      cleanSummary: heuristicResearchState.cleanSummary,
      topic: state.topic,
      objective: state.objective,
      variables: state.variables,
      population: state.respondents,
      context: state.context,
      studyType: state.studyType,
      problem: state.implementationFocus,
      implementationFocus: state.implementationFocus,
      missingFields,
      inconsistencies: mismatchClarification ? ["Possible shift in research focus"] : [],
      nextAction,
      nextQuestion:
        mismatchClarification?.message ||
        guidedQuestion.message,
      suggestions:
        mismatchClarification?.suggestions ||
        guidedQuestion.suggestions,
      refinedQuery: heuristicResearchState.refinedQuery,
      confidence: nextAction === "search" || state.topic ? "medium" : "low",
    }
  }

  function buildResearchStateFromAnalysis(
    previousState: ResearchState | null,
    guidedState: GuidedState,
    analysis: ResearchAnalysis,
    history: ChatHistoryMessage[] = [],
    message = ""
  ): ResearchState {
    const base = previousState ?? createEmptyResearchState()
    const heuristicSummary = guidedState.topic ? buildStudySummary(guidedState) : ""
    const mergedVariables =
      Array.isArray(analysis.variables) && analysis.variables.length > 0
        ? analysis.variables.slice(0, 8)
        : mergeUniqueStrings(base.variables, guidedState.variables).slice(0, 8)
    const mergedGaps =
      Array.isArray(analysis.inconsistencies) && analysis.inconsistencies.length > 0
        ? analysis.inconsistencies
        : base.gapsOrConflicts
    const mergedMissing =
      analysis.nextAction === "search"
        ? []
        : Array.isArray(analysis.missingFields) && analysis.missingFields.length > 0
          ? analysis.missingFields
          : base.missingInformation
    const nextTopic = firstNonEmpty(analysis.topic, base.topic, guidedState.topic)
    const nextObjective = firstNonEmpty(analysis.objective, base.objective, guidedState.objective)
    const nextPopulation = firstNonEmpty(analysis.population, base.population, guidedState.respondents)
    const nextContext = firstNonEmpty(analysis.context, base.context, guidedState.context)
    const nextStudyType = firstNonEmpty(analysis.studyType, base.studyType, guidedState.studyType)
    const nextProblem = firstNonEmpty(analysis.problem, base.problem, guidedState.implementationFocus)
    const nextImplementationFocus = firstNonEmpty(analysis.implementationFocus, base.implementationFocus, guidedState.implementationFocus)
    const chosenVariable = inferChosenVariableFromConversation(message, analysis, guidedState, previousState)
    const chosenScope = inferChosenScopeFromConversation(message, history, chosenVariable, analysis, previousState)
    const sameStudyAsPrevious =
      normalizeInput(base.topic) === normalizeInput(nextTopic) &&
      normalizeInput(base.objective) === normalizeInput(nextObjective)
    const approvedForSearch = Boolean((sameStudyAsPrevious && base.approvedForSearch) || didUserApproveSearch(message, history))
    const lastUnresolvedClarification =
      analysis.nextAction === "ask" || analysis.nextAction === "clarify"
        ? analysis.nextQuestion?.trim() || base.lastUnresolvedClarification
        : ""
    const fallbackRefinedQuery = [
      nextTopic,
      nextObjective,
      nextImplementationFocus,
      nextPopulation,
      nextContext,
      nextStudyType,
    ]
      .filter(Boolean)
      .join(" ")
      .trim()

    return {
      topic: nextTopic,
      objective: nextObjective,
      population: nextPopulation,
      context: nextContext,
      variables: mergedVariables,
      chosenScope,
      chosenVariable,
      studyType: nextStudyType,
      problem: nextProblem,
      implementationFocus: nextImplementationFocus,
      gapsOrConflicts: mergedGaps,
      missingInformation: mergedMissing,
      lastUnresolvedClarification,
      approvedForSearch,
      nextBestAction: analysis.nextAction,
      cleanSummary: firstNonEmpty(analysis.cleanSummary, heuristicSummary, base.cleanSummary),
      refinedQuery: firstNonEmpty(analysis.refinedQuery, fallbackRefinedQuery, base.refinedQuery),
      confidence: analysis.confidence || base.confidence,
    }
  }

  function countAssistantTurns(history: ChatHistoryMessage[]) {
    return history.filter((entry) => entry.role === "assistant").length
  }

  function buildConversationText(history: ChatHistoryMessage[], message: string) {
    return [...history.map((entry) => entry.content), message].join(" ")
  }

  function hasLiteratureSearchIntent(history: ChatHistoryMessage[], message: string) {
    const normalized = normalizeInput(buildConversationText(history, message))

    return (
      normalized.includes("related studies") ||
      normalized.includes("related literature") ||
      normalized.includes("review of related literature") ||
      normalized.includes("rrl") ||
      normalized.includes("chapter 2") ||
      normalized.includes("literature review")
    )
  }

  function hasMethodologyIntent(history: ChatHistoryMessage[], message: string) {
    const normalized = normalizeInput(buildConversationText(history, message))

    return (
      normalized.includes("study design") ||
      normalized.includes("research design") ||
      normalized.includes("experimental design") ||
      normalized.includes("quasi experimental") ||
      normalized.includes("randomized controlled") ||
      normalized.includes("between subjects") ||
      normalized.includes("within subjects") ||
      normalized.includes("methodology")
    )
  }

  function isMethodologyDetailQuestion(question: string) {
    const normalized = normalizeInput(question)
    const implementationSpecificQuestion =
      (normalized.includes("what type of") || normalized.includes("what specific")) &&
      (
        normalized.includes("game") ||
        normalized.includes("gamification") ||
        normalized.includes("reward") ||
        normalized.includes("leaderboard") ||
        normalized.includes("narrative") ||
        normalized.includes("mechanic") ||
        normalized.includes("intervention") ||
        normalized.includes("implementation")
      )

    return (
      normalized.includes("study design") ||
      normalized.includes("experimental design") ||
      normalized.includes("between subjects") ||
      normalized.includes("within subjects") ||
      normalized.includes("randomized controlled") ||
      normalized.includes("quasi experimental") ||
      normalized.includes("implementation focus") ||
      normalized.includes("what type of casual mobile game") ||
      normalized.includes("gamification") ||
      normalized.includes("rewards") ||
      normalized.includes("leaderboards") ||
      normalized.includes("narrative elements") ||
      normalized.includes("what specific rewards") ||
      normalized.includes("what specific gamification") ||
      normalized.includes("what specific aspect of gamification") ||
      normalized.includes("points based system") ||
      implementationSpecificQuestion
    )
  }

  function isOverRefiningQuestion(question: string) {
    const normalized = normalizeInput(question)

    return (
      normalized.includes("specific aspect") ||
      normalized.includes("specific type") ||
      normalized.includes("to further refine") ||
      normalized.includes("could you please specify") ||
      normalized.includes("what specific")
    )
  }

  function isOptionalScopeQuestion(question: string) {
    const normalized = normalizeInput(question)

    if (!normalized) {
      return false
    }

    const asksForExtraSpecificity =
      normalized.includes("specific") ||
      normalized.includes("specify") ||
      normalized.includes("more information") ||
      normalized.includes("elaborate") ||
      normalized.includes("clarify") ||
      normalized.includes("details") ||
      normalized.includes("characteristics")
    const asksAboutScopeFrame =
      normalized.includes("scope") ||
      normalized.includes("population") ||
      normalized.includes("respondents") ||
      normalized.includes("participants") ||
      normalized.includes("context") ||
      normalized.includes("group") ||
      normalized.includes("worker") ||
      normalized.includes("workers") ||
      normalized.includes("industry") ||
      normalized.includes("industries") ||
      normalized.includes("location") ||
      normalized.includes("department") ||
      normalized.includes("year level") ||
      normalized.includes("work hours") ||
      normalized.includes("job type") ||
      normalized.includes("job types")
    const asksForCategorization =
      normalized.startsWith("who ") ||
      normalized.startsWith("which ") ||
      normalized.startsWith("can you ") ||
      normalized.startsWith("could you ") ||
      normalized.startsWith("what type ") ||
      normalized.startsWith("what kind ")
    const asksForClassification =
      normalized.includes("which type") ||
      normalized.includes("what type") ||
      normalized.includes("what kind") ||
      normalized.includes("which kind") ||
      normalized.includes("being focused on") ||
      normalized.includes("being targeted")
    const asksForCoreStudyDetail =
      normalized.includes("effect") ||
      normalized.includes("relationship") ||
      normalized.includes("outcome") ||
      normalized.includes("objective") ||
      normalized.includes("problem") ||
      normalized.includes("workflow") ||
      normalized.includes("process") ||
      normalized.includes("variable") ||
      normalized.includes("focus")

    if (asksForCoreStudyDetail) {
      return false
    }

    return (
      (asksForExtraSpecificity && asksAboutScopeFrame) ||
      (asksForCategorization && asksAboutScopeFrame) ||
      (asksForClassification && asksAboutScopeFrame)
    )
  }

  function isBroadValidScopeAnswer(message: string) {
    const normalized = normalizeInput(message)

    return (
      normalized === "in general" ||
      normalized === "general" ||
      normalized === "overall" ||
      normalized === "not specific to one subject" ||
      normalized.includes("in general") ||
      normalized.includes("overall") ||
      normalized.includes("not limited to one subject")
    )
  }

  function isScopeClarificationQuestion(question: string) {
    const normalized = normalizeInput(question)

    return (
      normalized.includes("subject or aspect") ||
      normalized.includes("which subject") ||
      normalized.includes("what subject") ||
      normalized.includes("specific subject") ||
      normalized.includes("subject or area") ||
      normalized.includes("specific area")
    )
  }

  function isRepeatedClarification(history: ChatHistoryMessage[], nextQuestion: string) {
    const previousAssistant = normalizeInput(getLastAssistantMessage(history))
    const normalizedNext = normalizeInput(nextQuestion)

    if (!previousAssistant || !normalizedNext) {
      return false
    }

    if (previousAssistant === normalizedNext) {
      return true
    }

    return isScopeClarificationQuestion(previousAssistant) && isScopeClarificationQuestion(normalizedNext)
  }

  function hasSearchReadyCore(researchState: ResearchState) {
    if (!researchState.topic.trim()) {
      return false
    }

    const hasFocus = Boolean(
      researchState.objective.trim() ||
      researchState.problem.trim() ||
      researchState.implementationFocus.trim() ||
      researchState.variables.length > 0 ||
      researchState.chosenVariable.trim()
    )

    if (researchState.studyType === "System or development study") {
      return Boolean(researchState.topic.trim() && (researchState.implementationFocus.trim() || researchState.objective.trim() || researchState.problem.trim()))
    }

    return Boolean(researchState.topic.trim() && hasFocus)
  }

  function isSearchableRelationshipStudy(researchState: ResearchState) {
    const normalizedTopic = normalizeInput(researchState.topic)
    const normalizedObjective = normalizeInput(researchState.objective)
    const combined = `${normalizedTopic} ${normalizedObjective}`.trim()
    const looksLikeSystemStudy =
      researchState.studyType === "System or development study" ||
      normalizedTopic.includes("system") ||
      normalizedTopic.includes("monitoring") ||
      normalizedTopic.includes("web based") ||
      normalizedTopic.includes("application") ||
      normalizedTopic.includes("website")
    const relationshipSignals = [
      "relationship between",
      "in relation to",
      "effects of",
      "effect of",
      "impact of",
      "association between",
      "correlation between",
      "influence of",
      "among",
      "using",
    ]

    if (looksLikeSystemStudy || !hasSearchReadyCore(researchState)) {
      return false
    }

    if (researchState.variables.length >= 2 || researchState.chosenVariable.trim()) {
      return true
    }

    return relationshipSignals.some((signal) => combined.includes(signal))
  }

  function buildHighValueMissingQuestion(researchState: ResearchState) {
    if (hasSearchReadyCore(researchState)) {
      return ""
    }

    const normalizedTopic = normalizeInput(researchState.topic)
    const looksLikeSystemStudy =
      normalizedTopic.includes("system") ||
      normalizedTopic.includes("monitoring") ||
      normalizedTopic.includes("web based") ||
      normalizedTopic.includes("application") ||
      normalizedTopic.includes("website")

    if (
      !researchState.objective.trim() &&
      researchState.variables.length === 0 &&
      !researchState.problem.trim() &&
      !researchState.implementationFocus.trim()
    ) {
      if (looksLikeSystemStudy) {
        return "What specific process, record, or workflow will this system improve or digitize?"
      }

      return "What specific effect, relationship, or outcome do you want to examine in this study?"
    }

    if (isSearchableRelationshipStudy(researchState)) {
      return ""
    }

    if (!researchState.population.trim() && !researchState.context.trim()) {
      return "Who are the main respondents or target students in this study?"
    }

    return ""
  }

  function stabilizeAnalysis(
    message: string,
    history: ChatHistoryMessage[],
    analysis: ResearchAnalysis,
    researchState: ResearchState
  ) {
    const assistantTurns = countAssistantTurns(history)
    const literatureIntent = hasLiteratureSearchIntent(history, message)
    const methodologyIntent = hasMethodologyIntent(history, message)
    const methodologyQuestion = isMethodologyDetailQuestion(analysis.nextQuestion)
    const overRefiningQuestion = isOverRefiningQuestion(analysis.nextQuestion)
    const broadScopeAnswer = isBroadValidScopeAnswer(message)
    const repeatedClarification = isRepeatedClarification(history, analysis.nextQuestion)
    const previousAssistant = getLastAssistantMessage(history)

    const nextAnalysis: ResearchAnalysis = {
      ...analysis,
      suggestions: analysis.nextAction === "clarify" ? analysis.suggestions : [],
    }

    const nextResearchState: ResearchState = {
      ...researchState,
      nextBestAction: nextAnalysis.nextAction,
    }

    if (didUserApproveSearch(message, history)) {
      nextResearchState.approvedForSearch = true
    }

    if (
      hasSearchReadyCore(nextResearchState) &&
      isSearchableRelationshipStudy(nextResearchState) &&
      nextAnalysis.nextAction === "ask" &&
      !methodologyIntent &&
      !buildHighValueMissingQuestion(nextResearchState)
    ) {
      nextAnalysis.nextAction = "search"
      nextAnalysis.nextQuestion =
        nextResearchState.cleanSummary
          ? `Here's what I understand so far: ${nextResearchState.cleanSummary}. If that looks right, I can start finding related literature and help you build Chapter 2 step by step.`
          : buildReadyToSearchReply(message, nextResearchState.refinedQuery).message
      nextAnalysis.suggestions = []
      nextResearchState.nextBestAction = "search"
      nextResearchState.lastUnresolvedClarification = ""
      return { analysis: nextAnalysis, researchState: nextResearchState }
    }

    if (
      hasSearchReadyCore(nextResearchState) &&
      isSearchableRelationshipStudy(nextResearchState) &&
      nextAnalysis.nextAction === "ask" &&
      (
        (methodologyQuestion && !methodologyIntent) ||
        overRefiningQuestion ||
        isOptionalScopeQuestion(nextAnalysis.nextQuestion)
      )
    ) {
      nextAnalysis.nextAction = "search"
      nextAnalysis.nextQuestion =
        nextResearchState.cleanSummary
          ? `Here's what I understand so far: ${nextResearchState.cleanSummary}. If that looks right, I can start finding related literature and help you build Chapter 2 step by step.`
          : buildReadyToSearchReply(message, nextResearchState.refinedQuery).message
      nextAnalysis.suggestions = []
      nextResearchState.nextBestAction = "search"
      nextResearchState.lastUnresolvedClarification = ""
      return { analysis: nextAnalysis, researchState: nextResearchState }
    }

    if (
      broadScopeAnswer &&
      isScopeClarificationQuestion(previousAssistant) &&
      hasSearchReadyCore(nextResearchState) &&
      (nextAnalysis.nextAction === "ask" || repeatedClarification)
    ) {
      nextAnalysis.nextAction = "search"
      nextAnalysis.nextQuestion =
        nextResearchState.cleanSummary
          ? `Here's what I understand so far: ${nextResearchState.cleanSummary}. Since you want a broad scope, I can now start finding related literature and help you build Chapter 2 step by step.`
          : buildReadyToSearchReply(message, nextResearchState.refinedQuery).message
      nextAnalysis.suggestions = []
      nextResearchState.nextBestAction = "search"
      nextResearchState.lastUnresolvedClarification = ""
      return { analysis: nextAnalysis, researchState: nextResearchState }
    }

    if (
      nextResearchState.approvedForSearch &&
      hasSearchReadyCore(nextResearchState) &&
      nextAnalysis.nextAction !== "clarify"
    ) {
      nextAnalysis.nextAction = "search"
      nextAnalysis.nextQuestion =
        nextResearchState.cleanSummary
          ? `Here's what I understand so far: ${nextResearchState.cleanSummary}. I already have enough information, so I can now start finding related literature and help you build Chapter 2 step by step.`
          : buildReadyToSearchReply(message, nextResearchState.refinedQuery).message
      nextAnalysis.suggestions = []
      nextResearchState.nextBestAction = "search"
      nextResearchState.lastUnresolvedClarification = ""
      return { analysis: nextAnalysis, researchState: nextResearchState }
    }

    if (
      methodologyQuestion &&
      !methodologyIntent
    ) {
      const highValueMissingQuestion = buildHighValueMissingQuestion(nextResearchState)

      if (highValueMissingQuestion) {
        nextAnalysis.nextAction = "ask"
          nextAnalysis.nextQuestion = highValueMissingQuestion
          nextAnalysis.suggestions = []
          nextResearchState.nextBestAction = "ask"
          nextResearchState.lastUnresolvedClarification = highValueMissingQuestion
          nextResearchState.missingInformation = nextResearchState.missingInformation.filter((item) => normalizeInput(item) !== "studytype")
          return { analysis: nextAnalysis, researchState: nextResearchState }
        }
      }

    if (
      (literatureIntent || assistantTurns >= 2) &&
      hasSearchReadyCore(nextResearchState) &&
      (methodologyQuestion || overRefiningQuestion || (nextAnalysis.nextAction === "ask" && assistantTurns >= 3))
    ) {
      nextAnalysis.nextAction = "search"
      nextAnalysis.nextQuestion =
        nextResearchState.cleanSummary
          ? `Here's what I understand so far: ${nextResearchState.cleanSummary}. If that looks right, I can start finding related literature and help you build Chapter 2 step by step.`
          : buildReadyToSearchReply(message, nextResearchState.refinedQuery).message
      nextAnalysis.suggestions = []
      nextResearchState.nextBestAction = "search"
      nextResearchState.lastUnresolvedClarification = ""
      return { analysis: nextAnalysis, researchState: nextResearchState }
    }

    return { analysis: nextAnalysis, researchState: nextResearchState }
  }

  function buildResponseFromAnalysis(message: string, analysis: ResearchAnalysis, researchState: ResearchState): ChatResponse {
    const suggestions =
      analysis.nextAction === "clarify"
        ? sanitizeSuggestions(message, Array.isArray(analysis.suggestions) ? analysis.suggestions.map((item) => item.trim()).filter(Boolean) : []).slice(0, 4)
        : []

    if (analysis.nextAction === "search") {
      const refinedQuery =
        analysis.refinedQuery?.trim() ||
        [analysis.topic, analysis.objective, analysis.population, analysis.studyType]
          .filter(Boolean)
          .join(" ")
          .trim() ||
        message.trim()

      return {
        message:
          analysis.nextQuestion?.trim() ||
          (analysis.cleanSummary
            ? `Here's what I understand so far: ${analysis.cleanSummary}. If that looks right, I can start finding related literature and help you build Chapter 2 step by step.`
            : buildReadyToSearchReply(message, refinedQuery).message),
        suggestions: [],
        shouldSearch: true,
        refinedQuery,
        usedAI: true,
        researchState,
      }
    }

    return {
      message: analysis.nextQuestion?.trim() || fallbackChatReply(message).message,
      suggestions,
      shouldSearch: false,
      refinedQuery: analysis.refinedQuery?.trim() || undefined,
      usedAI: true,
      researchState,
    }
  }

  async function generateResearchReply(
    message: string,
    history: ChatHistoryMessage[],
    analysis: ResearchAnalysis,
    researchState: ResearchState,
    yearFrom?: string,
    yearTo?: string
  ): Promise<ChatResponse> {
    const content = await createTextCompletion({
      messages: [
        {
          role: "system",
          content: `You are RRL Finder, the user-facing research assistant.

  You are given an analyzed research state and your job is to write the next reply naturally.

  Return valid JSON only in this exact shape:
  {
    "message": "assistant reply",
    "suggestions": ["optional short suggestion 1", "optional short suggestion 2"]
  }

  Rules:
  - Use the provided analysis instead of reinterpreting the conversation from scratch.
  - Trust the analyzed research state more than heuristic keyword guesses when they conflict.
  - Preserve novel topic and variable wording from the analysis instead of forcing everything into familiar catalog labels.
  - Sound natural, concise, and intelligent.
  - Do not ask for information that the analysis says is already known.
  - If the user already gave a broad but valid scope, accept it instead of repeating the same clarification.
  - Ask only one best next question at a time when next action is ask.
  - If next action is clarify, explain the mismatch clearly and ask the clarification question.
  - If next action is search, summarize the study cleanly and invite the user to begin the literature search.
  - Do not repeat the user's messy wording awkwardly.
  - If the user asks you to suggest or recommend an option, give the best recommendation directly and briefly explain why.
  - If the study is already clear enough for literature search, do not keep narrowing it.
  - Do not ask deep implementation or methodology questions unless the user explicitly wants methodology.
  - Prefer professional academic guidance over questionnaires.
  - Prefer no suggestion chips over weak generic suggestion chips.
  - Never generate low-value generic chips like "impacts and effects", "mitigation strategies", "policy and governance", "adaptation and resilience", or "public awareness and behavior".
  - Suggestions must be short, relevant, and optional. Use zero to four suggestions.
  - Do not use markdown code fences.`
        },
        ...history.map((entry) => ({
          role: entry.role,
          content: entry.content,
        })),
        {
          role: "user",
          content: [
            `Latest user message: "${message}"`,
            `Current research state: ${JSON.stringify(researchState)}`,
            `Analysis result: ${JSON.stringify(analysis)}`,
            `Year filter from: ${yearFrom || "not set"}`,
            `Year filter to: ${yearTo || "not set"}`,
            "Write the next best assistant reply based on the analysis.",
          ].join("\n"),
        },
      ],
      temperature: 0.35,
      maxTokens: 450,
      requireJson: true,
    })

    const parsed = JSON.parse(content) as Partial<ChatResponse>

    return {
      message: parsed.message?.trim() || buildResponseFromAnalysis(message, analysis, researchState).message,
      suggestions:
        Array.isArray(parsed.suggestions) && parsed.suggestions.length > 0
          ? sanitizeSuggestions(message, parsed.suggestions.map((item) => String(item).trim()).filter(Boolean)).slice(0, 5)
          : buildResponseFromAnalysis(message, analysis, researchState).suggestions,
      shouldSearch: analysis.nextAction === "search",
      refinedQuery: researchState.refinedQuery || analysis.refinedQuery || undefined,
      usedAI: true,
      researchState,
    }
  }

  async function analyzeResearchConversation(
    message: string,
    history: ChatHistoryMessage[],
    previousState: ResearchState | null,
    guidedState: GuidedState,
    yearFrom?: string,
    yearTo?: string
  ): Promise<ResearchAnalysis> {
    const content = await createTextCompletion({
      messages: [
        {
          role: "system",
          content: `You are the reasoning layer for RRL Finder.

  Your job is to analyze the whole conversation, maintain a flexible research state, detect what is already known, find contradictions, and decide the best next action.

  Think in these 4 internal modes:
  1. UNDERSTAND: extract topic, objective, variables, population, context, study type, and problem from messy user input.
  2. DECIDE: determine whether information is missing, conflicting, repeated, or already enough for literature search.
  3. RESPOND: choose one best next action only: ask, clarify, or search.
  4. CONTROL: stop asking once the study is clear enough for RRL and avoid deep irrelevant questions.

  Return valid JSON only in this exact shape:
  {
    "cleanSummary": "clean academic summary",
    "topic": "main study topic",
    "objective": "research objective",
    "variables": ["variable 1", "variable 2"],
    "population": "target respondents or population",
    "context": "school, place, department, or study context",
    "studyType": "study type if known",
    "problem": "manual problem or issue being solved",
    "implementationFocus": "specific workflow or process being digitized or examined",
    "missingFields": ["field1", "field2"],
    "inconsistencies": ["issue 1"],
    "nextAction": "ask",
    "nextQuestion": "best next message to the user",
    "suggestions": ["short chip 1", "short chip 2"],
    "refinedQuery": "best search-ready query when enough info exists",
    "confidence": "medium"
  }

  Rules:
  - Read the whole recent conversation, not just the latest message.
  - Build a coherent research state from messy student input.
  - Use the previous structured research state when it is helpful, but correct it if the new conversation shows something more accurate.
  - Treat the heuristic fields as hints only, not strict requirements. If the conversation suggests a better interpretation, prefer the conversation.
  - Infer topics, variables, and objectives semantically even when the topic is unfamiliar. Do not limit them to any known keyword catalog.
  - If the user uses a novel research term, preserve that term in clear academic wording instead of forcing it into a familiar label.
  - Do not ask for information that is already clear from the conversation.
  - For context, capture the most specific available school level, strand, department, school type, institution, and location when they are mentioned.
  - Treat broad scope answers like "in general", "overall", or "not specific to one subject" as valid clarifications when they answer a scope question.
  - If the user gives a broad but valid scope, do not repeat the same clarification question. Accept it and move forward.
  - If later information conflicts with earlier information, set nextAction to "clarify".
  - If enough information exists to search for literature, set nextAction to "search".
  - If key information is still missing, set nextAction to "ask".
  - Ask only one best next question at a time.
  - Treat topic + focus/variable as enough to begin RRL search in many cases. Population is helpful but optional.
  - Sound natural and human, not scripted.
  - Rewrite the study cleanly in academic English.
  - For system-development studies, pay attention to users, manual process, digitized workflow, efficiency, usability, and monitoring.
  - For non-system studies, pay attention to variables, target population, scope, and likely study design.
  - When the user replies with a simple affirmation like "yes", do not repeat the same generic question. Narrow the choice.
  - When the user replies with a short phrase like "Time management" or "Procrastination", treat it as a selected aspect and move to the next meaningful step.
  - If the user asks you to suggest or recommend an option, recommend the best next option instead of asking the same question again.
  - Do not over-refine after the user has already chosen a clear variable or focus.
  - Do not ask about UI design, gamification mechanics, rewards, leaderboards, or detailed methodology unless the user explicitly wants methodology.
  - Prefer summarizing and moving to related literature instead of interrogating the user.
  - If the title already sounds like an objective, preserve that understanding.
  - Prefer no suggestion chips over weak generic chips.
  - Never generate generic suggestion chips like "impacts and effects", "mitigation strategies", "policy and governance", "adaptation and resilience", or "public awareness and behavior".
  - Keep suggestions short and tightly relevant. Use zero to four suggestions.`
        },
        ...history.map((entry) => ({
          role: entry.role,
          content: entry.content,
        })),
        {
          role: "user",
          content: [
            `Latest message: "${message}"`,
            `Previous research state: ${JSON.stringify(previousState ?? createEmptyResearchState())}`,
            `Heuristic topic: ${guidedState.topic || "unknown"}`,
            `Heuristic objective: ${guidedState.objective || "unknown"}`,
            `Heuristic population: ${guidedState.respondents || "unknown"}`,
            `Heuristic study type: ${guidedState.studyType || "unknown"}`,
            `Heuristic implementation focus: ${guidedState.implementationFocus || "unknown"}`,
            `Year filter from: ${yearFrom || "not set"}`,
            `Year filter to: ${yearTo || "not set"}`,
            "Decide the best next action: ask, clarify, or search.",
          ].join("\n"),
        },
      ],
      temperature: 0.2,
      maxTokens: 900,
      requireJson: true,
    })

    const parsed = JSON.parse(content) as Partial<ResearchAnalysis>

    return {
      cleanSummary: parsed.cleanSummary?.trim() || "",
      topic: parsed.topic?.trim() || "",
      objective: parsed.objective?.trim() || "",
      variables:
        Array.isArray(parsed.variables) && parsed.variables.length > 0
          ? parsed.variables.map((item) => String(item).trim()).filter(Boolean)
          : [],
      population: parsed.population?.trim() || "",
      context: parsed.context?.trim() || "",
      studyType: parsed.studyType?.trim() || "",
      problem: parsed.problem?.trim() || "",
      implementationFocus: parsed.implementationFocus?.trim() || "",
      missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields.map((item) => String(item).trim()).filter(Boolean) : [],
      inconsistencies: Array.isArray(parsed.inconsistencies) ? parsed.inconsistencies.map((item) => String(item).trim()).filter(Boolean) : [],
      nextAction:
        parsed.nextAction === "ask" || parsed.nextAction === "clarify" || parsed.nextAction === "search"
          ? parsed.nextAction
          : "ask",
      nextQuestion: parsed.nextQuestion?.trim() || "",
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.map((item) => String(item).trim()).filter(Boolean) : [],
      refinedQuery: parsed.refinedQuery?.trim() || "",
      confidence:
        parsed.confidence === "low" || parsed.confidence === "medium" || parsed.confidence === "high"
          ? parsed.confidence
          : previousState?.confidence || "medium",
    }
  }

  function extractDirectSearchRequest(message: string) {
    const raw = message.trim()
    const normalized = normalizeInput(raw)
    const wantsDirectSearch =
      normalized.includes("just search") ||
      normalized.includes("search directly") ||
      normalized.includes("direct search") ||
      normalized.includes("no suggestions") ||
      normalized.includes("search this topic")

    if (!wantsDirectSearch) {
      return null
    }

    const cleaned = raw
      .replace(/\bcan you\b/gi, " ")
      .replace(/\bplease\b/gi, " ")
      .replace(/\blook for rrl for\b/gi, " ")
      .replace(/\blook for rrl about\b/gi, " ")
      .replace(/\blook for rrl on\b/gi, " ")
      .replace(/\blook for\b/gi, " ")
      .replace(/\brrl for\b/gi, " ")
      .replace(/\brrl about\b/gi, " ")
      .replace(/\brrl on\b/gi, " ")
      .replace(/\bjust search\b/gi, " ")
      .replace(/\bsearch all of the topics directly\b/gi, " ")
      .replace(/\ball of the topics directly\b/gi, " ")
      .replace(/\ball the topics directly\b/gi, " ")
      .replace(/\ball of the topics\b/gi, " ")
      .replace(/\ball the topics\b/gi, " ")
      .replace(/\bsearch directly\b/gi, " ")
      .replace(/\bdirect search\b/gi, " ")
      .replace(/\bno suggestions?\b/gi, " ")
      .replace(/\bsearch this topic\b/gi, " ")
      .replace(/[?]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()

    return cleaned || raw
  }

  export async function POST(req: NextRequest) {
    try {
      const body = await req.json()
      const {
        message,
        history = [],
        yearFrom,
        yearTo,
        researchState,
      }: {
        message?: string
        history?: ChatHistoryMessage[]
        yearFrom?: string
        yearTo?: string
        researchState?: ResearchState | null
      } = body

      if (!message?.trim()) {
        return NextResponse.json({ error: "Missing message" }, { status: 400 })
      }

      const currentResearchState = coerceResearchState(researchState)

      const directSearchTopic = extractDirectSearchRequest(message)
      if (directSearchTopic) {
        const nextResearchState: ResearchState = {
          ...(currentResearchState ?? createEmptyResearchState()),
          topic: currentResearchState?.topic || directSearchTopic,
          refinedQuery: directSearchTopic,
          approvedForSearch: true,
          lastUnresolvedClarification: "",
          nextBestAction: "search",
          cleanSummary: currentResearchState?.cleanSummary || directSearchTopic,
        }

        return NextResponse.json({
          ...buildReadyToSearchReply(message, directSearchTopic),
          researchState: nextResearchState,
        })
      }

      if (isCasualGreeting(message)) {
        return NextResponse.json({
          message: "Hello! I'm RRL Finder, your research assistant. Tell me your topic, research title, or problem statement, and I'll help you refine it or search for sources.",
          suggestions: [],
          shouldSearch: false,
          usedAI: true,
          researchState: currentResearchState,
        })
      }

      try {
        const safeHistory = Array.isArray(history)
          ? history
              .filter((entry): entry is ChatHistoryMessage => {
                return Boolean(
                  entry &&
                    (entry.role === "user" || entry.role === "assistant") &&
                    typeof entry.content === "string" &&
                    entry.content.trim()
                )
              })
              .slice(-MAX_HISTORY_MESSAGES)
          : []

        const affirmativeClarification = buildAffirmativeClarification(safeHistory, message)
        if (affirmativeClarification) {
          return NextResponse.json({
            ...affirmativeClarification,
            researchState: currentResearchState,
          })
        }

        const suggestionRequest = buildSuggestionRequestResponse(safeHistory, message, currentResearchState)
        if (suggestionRequest) {
          return NextResponse.json(suggestionRequest)
        }

        const guidedState = inferGuidedState(safeHistory, message)
        const analysis = await analyzeResearchConversation(message, safeHistory, currentResearchState, guidedState, yearFrom, yearTo)
        const nextResearchState = buildResearchStateFromAnalysis(currentResearchState, guidedState, analysis, safeHistory, message)
        const stabilized = stabilizeAnalysis(message, safeHistory, analysis, nextResearchState)

        try {
          const reply = await generateResearchReply(message, safeHistory, stabilized.analysis, stabilized.researchState, yearFrom, yearTo)
          return NextResponse.json(reply)
        } catch {
          return NextResponse.json(buildResponseFromAnalysis(message, stabilized.analysis, stabilized.researchState))
        }
      } catch {
        const safeHistory = Array.isArray(history)
          ? history
              .filter((entry): entry is ChatHistoryMessage => {
                return Boolean(
                  entry &&
                    (entry.role === "user" || entry.role === "assistant") &&
                    typeof entry.content === "string" &&
                    entry.content.trim()
                )
              })
              .slice(-MAX_HISTORY_MESSAGES)
          : []
        const fallbackState = inferGuidedState(safeHistory, message)
        const fallbackAnalysis = buildFallbackAnalysis(fallbackState)
        const nextResearchState = buildResearchStateFromAnalysis(currentResearchState, fallbackState, fallbackAnalysis, safeHistory, message)
        const stabilized = stabilizeAnalysis(message, safeHistory, fallbackAnalysis, nextResearchState)
        return NextResponse.json(buildResponseFromAnalysis(message, stabilized.analysis, stabilized.researchState))
      }
    } catch {
      return NextResponse.json({ error: "Internal server error" }, { status: 500 })
    }
  }
