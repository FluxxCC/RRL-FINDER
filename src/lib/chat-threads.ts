"use client"

import type {
  Chapter2WritingMode,
  PaperFinding,
  QualityCheckNote,
  ResearchMap,
  SynthesisCluster,
  SynthesisConfidence,
} from "@/types/chapter2"
import type { Paper } from "@/types/paper"
import type { ResearchState } from "@/types/research-state"
import { createClient } from "@/lib/supabase/client"

export type SearchSourceValue = number | null

export type SearchSources = {
  semanticScholar: SearchSourceValue
  openAlex: SearchSourceValue
  crossref: SearchSourceValue
  arxiv: SearchSourceValue
  core: SearchSourceValue
  doaj: SearchSourceValue
  pubmed: SearchSourceValue
  europePmc: SearchSourceValue
  zenodo: SearchSourceValue
  figshare: SearchSourceValue
  hal: SearchSourceValue
  osf: SearchSourceValue
}

export type SearchSourceAlerts = Partial<Record<keyof SearchSources, string>>

export type ConversationMessage = {
  id: string
  role: "user" | "assistant"
  content: string
  yearFrom?: string
  yearTo?: string
  suggestions?: string[]
  pendingSearchQuery?: string
  searchMode?: "topic" | "doi" | "title" | "url"
  exactPaperDoi?: string
  sourceSummary?: SearchSources | null
  sourceAlerts?: SearchSourceAlerts | null
  searchMeta?: {
    query: string
    databaseMatchesTotal: number
    relevantTotal: number
    displayedTotal: number
  }
}

export type StoredChatThread = {
  id: string
  title: string
  updatedAt: string
  query: string
  yearFrom: string
  yearTo: string
  conversation: ConversationMessage[]
  papers: Paper[]
  selectedIds: string[]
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
  researchMap: ResearchMap | null
  paperFindings: PaperFinding[]
  synthesisClusters: SynthesisCluster[]
  synthesisConfidence: SynthesisConfidence
}

type ChatThreadRow = {
  id: string
  title: string
  updated_at: string
  query: string | null
  year_from: string | null
  year_to: string | null
  conversation: ConversationMessage[] | null
  papers: Paper[] | null
  selected_ids: string[] | null
  rrl: string | null
  reference_list: string[] | null
  assistant_message: string | null
  suggested_themes: string[] | null
  research_gaps: string[] | null
  next_step: string | null
  used_ai: boolean | null
  research_state: unknown
}

type StoredChapter2Snapshot = {
  writingMode?: Chapter2WritingMode
  researchMap?: ResearchMap | null
  paperFindings?: PaperFinding[]
  synthesisClusters?: SynthesisCluster[]
  synthesisConfidence?: SynthesisConfidence
  qualityChecks?: QualityCheckNote[]
}

type StoredResearchStatePayload = {
  core?: ResearchState | null
  chapter2?: StoredChapter2Snapshot | null
}

export const THREADS_UPDATED_EVENT = "rrl-threads-updated"
export const THREAD_DELETED_EVENT = "rrl-thread-deleted"

const CHAT_THREAD_SELECT_WITH_RESEARCH_STATE = `
  id,
  title,
  updated_at,
  query,
  year_from,
  year_to,
  conversation,
  papers,
  selected_ids,
  rrl,
  reference_list,
  assistant_message,
  suggested_themes,
  research_gaps,
  next_step,
  used_ai,
  research_state
`

const CHAT_THREAD_SELECT_LEGACY = `
  id,
  title,
  updated_at,
  query,
  year_from,
  year_to,
  conversation,
  papers,
  selected_ids,
  rrl,
  reference_list,
  assistant_message,
  suggested_themes,
  research_gaps,
  next_step,
  used_ai
`

function dispatchThreadsUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(THREADS_UPDATED_EVENT))
  }
}

function dispatchThreadDeleted(threadId: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(THREAD_DELETED_EVENT, { detail: { threadId } }))
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function parseStoredResearchState(value: unknown): {
  core: ResearchState | null
  chapter2: StoredChapter2Snapshot | null
} {
  if (!isRecord(value)) {
    return {
      core: null,
      chapter2: null,
    }
  }

  if ("core" in value || "chapter2" in value) {
    const payload = value as StoredResearchStatePayload
    const chapter2 = isRecord(payload.chapter2) ? (payload.chapter2 as StoredChapter2Snapshot) : null

    return {
      core: isRecord(payload.core) ? (payload.core as ResearchState) : null,
      chapter2,
    }
  }

  return {
    core: value as ResearchState,
    chapter2: null,
  }
}

function mapRowToThread(row: ChatThreadRow): StoredChatThread {
  const parsedState = parseStoredResearchState(row.research_state)

  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updated_at,
    query: row.query ?? "",
    yearFrom: row.year_from ?? "",
    yearTo: row.year_to ?? "",
    conversation: Array.isArray(row.conversation) ? row.conversation : [],
    papers: Array.isArray(row.papers) ? row.papers : [],
    selectedIds: Array.isArray(row.selected_ids) ? row.selected_ids : [],
    rrl: row.rrl ?? "",
    references: Array.isArray(row.reference_list) ? row.reference_list : [],
    assistantMessage: row.assistant_message ?? "",
    suggestedThemes: Array.isArray(row.suggested_themes) ? row.suggested_themes : [],
    researchGaps: Array.isArray(row.research_gaps) ? row.research_gaps : [],
    qualityChecks: Array.isArray(parsedState.chapter2?.qualityChecks) ? parsedState.chapter2.qualityChecks : [],
    nextStep: row.next_step ?? "",
    usedAI: Boolean(row.used_ai),
    researchState: parsedState.core,
    writingMode: parsedState.chapter2?.writingMode ?? "thematic",
    researchMap: parsedState.chapter2?.researchMap ?? null,
    paperFindings: Array.isArray(parsedState.chapter2?.paperFindings) ? parsedState.chapter2.paperFindings : [],
    synthesisClusters: Array.isArray(parsedState.chapter2?.synthesisClusters)
      ? parsedState.chapter2.synthesisClusters
      : [],
    synthesisConfidence: parsedState.chapter2?.synthesisConfidence ?? "low",
  }
}

async function getAuthenticatedSupabase() {
  const supabase = createClient()

  if (!supabase) {
    return null
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return null
  }

  return { supabase, user }
}

export function createThreadId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }

  return `thread-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export async function getStoredThreads(): Promise<StoredChatThread[]> {
  const auth = await getAuthenticatedSupabase()

  if (!auth) {
    return []
  }

  const withState = await auth.supabase
    .from("chat_threads")
    .select(CHAT_THREAD_SELECT_WITH_RESEARCH_STATE)
    .order("updated_at", { ascending: false })
    .limit(20)

  if (withState.error || !withState.data) {
    const legacy = await auth.supabase
      .from("chat_threads")
      .select(CHAT_THREAD_SELECT_LEGACY)
      .order("updated_at", { ascending: false })
      .limit(20)

    if (legacy.error || !legacy.data) {
      return []
    }

    return legacy.data.map((row: ChatThreadRow) => mapRowToThread(row))
  }

  return withState.data.map((row: ChatThreadRow) => mapRowToThread(row))
}

export async function getStoredThread(threadId: string) {
  const auth = await getAuthenticatedSupabase()

  if (!auth) {
    return null
  }

  const withState = await auth.supabase
    .from("chat_threads")
    .select(CHAT_THREAD_SELECT_WITH_RESEARCH_STATE)
    .eq("id", threadId)
    .maybeSingle()

  if (withState.error || !withState.data) {
    const legacy = await auth.supabase
      .from("chat_threads")
      .select(CHAT_THREAD_SELECT_LEGACY)
      .eq("id", threadId)
      .maybeSingle()

    if (legacy.error || !legacy.data) {
      return null
    }

    return mapRowToThread(legacy.data as ChatThreadRow)
  }

  return mapRowToThread(withState.data as ChatThreadRow)
}

export async function saveStoredThread(thread: StoredChatThread) {
  const auth = await getAuthenticatedSupabase()

  if (!auth) {
    return
  }

  const basePayload = {
    id: thread.id,
    user_id: auth.user.id,
    title: thread.title,
    query: thread.query,
    year_from: thread.yearFrom || null,
    year_to: thread.yearTo || null,
    conversation: thread.conversation,
    papers: thread.papers,
    selected_ids: thread.selectedIds,
    rrl: thread.rrl || null,
    reference_list: thread.references,
    assistant_message: thread.assistantMessage || null,
    suggested_themes: thread.suggestedThemes,
    research_gaps: thread.researchGaps,
    next_step: thread.nextStep || null,
    used_ai: thread.usedAI,
    updated_at: thread.updatedAt,
  }

  const withState = await auth.supabase.from("chat_threads").upsert(
    {
      ...basePayload,
      research_state: {
        core: thread.researchState,
        chapter2: {
          writingMode: thread.writingMode,
          researchMap: thread.researchMap,
          paperFindings: thread.paperFindings,
          synthesisClusters: thread.synthesisClusters,
          synthesisConfidence: thread.synthesisConfidence,
          qualityChecks: thread.qualityChecks,
        },
      },
    },
    { onConflict: "id" }
  )

  if (withState.error) {
    await auth.supabase.from("chat_threads").upsert(basePayload, { onConflict: "id" })
  }

  dispatchThreadsUpdated()
}

export async function deleteStoredThread(threadId: string) {
  const auth = await getAuthenticatedSupabase()

  if (!auth) {
    return
  }

  await auth.supabase.from("chat_threads").delete().eq("id", threadId)
  dispatchThreadsUpdated()
  dispatchThreadDeleted(threadId)
}
