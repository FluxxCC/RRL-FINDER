import type { Paper } from "@/types/paper"
import { PDFParse } from "pdf-parse"

export type FullTextEvidenceAvailability = "fulltext" | "landing" | "none"

export type FullTextEvidenceConfidence = "high" | "moderate" | "low"

export type FullTextEvidence = {
  paperId: string
  sourceUrl: string | null
  availability: FullTextEvidenceAvailability
  extractionConfidence: FullTextEvidenceConfidence
  sectionSignals: string[]
  snippet: string
  note: string
}

const SECTION_KEYWORDS = [
  "results",
  "findings",
  "discussion",
  "conclusion",
  "conclusions",
  "implications",
  "analysis",
]

function normalizeText(value: string) {
  return value.replace(/\s+/g, " ").trim()
}

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x2019;/gi, "'")
    .replace(/&#x201c;/gi, '"')
    .replace(/&#x201d;/gi, '"')
}

function stripMarkup(value: string) {
  return normalizeText(
    decodeHtmlEntities(
      value
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
        .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
        .replace(/<[^>]+>/g, " ")
    )
  )
}

function extractSnippetAroundKeyword(text: string, keyword: string, radius = 500) {
  const normalized = text.toLowerCase()
  const index = normalized.indexOf(keyword.toLowerCase())

  if (index === -1) {
    return ""
  }

  const start = Math.max(0, index - Math.floor(radius / 2))
  const end = Math.min(text.length, index + radius)
  return normalizeText(text.slice(start, end))
}

function dedupeStrings(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)))
}

function buildRelevantSnippet(text: string) {
  const sectionSignals = dedupeStrings(
    SECTION_KEYWORDS.filter((keyword) => text.toLowerCase().includes(keyword))
  )
  const snippets = sectionSignals
    .map((keyword) => extractSnippetAroundKeyword(text, keyword))
    .filter(Boolean)

  if (snippets.length > 0) {
    return {
      sectionSignals,
      snippet: normalizeText(snippets.join(" ").slice(0, 1800)),
    }
  }

  return {
    sectionSignals: [],
    snippet: normalizeText(text.slice(0, 1600)),
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 6000) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timeoutId)
  }
}

async function extractTextFromPdfBuffer(buffer: Uint8Array) {
  const parser = new PDFParse({ data: buffer })

  try {
    const result = await parser.getText()
    return normalizeText(result.text || "")
  } finally {
    await parser.destroy()
  }
}

function inferConfidence(args: {
  url: string
  availability: FullTextEvidenceAvailability
  sectionSignals: string[]
  snippetLength: number
}) {
  const { url, availability, sectionSignals, snippetLength } = args

  if (availability === "none") {
    return "low" as FullTextEvidenceConfidence
  }

  if (
    sectionSignals.length >= 2 &&
    snippetLength >= 500 &&
    (/europepmc\.org/i.test(url) || /pmc/i.test(url))
  ) {
    return "high" as FullTextEvidenceConfidence
  }

  if (sectionSignals.length > 0 && snippetLength >= 400) {
    return "moderate" as FullTextEvidenceConfidence
  }

  return availability === "fulltext" ? "moderate" as FullTextEvidenceConfidence : "low" as FullTextEvidenceConfidence
}

function isPdfUrl(url: string, contentType: string) {
  return /\.pdf(?:$|\?)/i.test(url) || contentType.toLowerCase().includes("pdf")
}

function buildEmptyEvidence(paper: Paper, note: string): FullTextEvidence {
  return {
    paperId: paper.id,
    sourceUrl: paper.url,
    availability: "none",
    extractionConfidence: "low",
    sectionSignals: [],
    snippet: "",
    note,
  }
}

export async function fetchFullTextEvidenceForPaper(paper: Paper): Promise<FullTextEvidence> {
  if (!paper.url || (!paper.openAccess && paper.source !== "europe_pmc" && paper.source !== "arxiv")) {
    return buildEmptyEvidence(paper, "No open full-text source was available for extraction.")
  }

  try {
    const res = await fetchWithTimeout(paper.url, {
      headers: {
        "User-Agent": "RRLFinder/1.0 (mailto:support@rrlfinder.app)",
        Accept: "application/pdf,text/html,application/xhtml+xml,application/xml,text/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
    }, 7000)

    if (!res.ok) {
      return buildEmptyEvidence(paper, `The open-text source returned HTTP ${res.status}.`)
    }

    const contentType = res.headers.get("content-type") || ""

    if (isPdfUrl(paper.url, contentType)) {
      const pdfBuffer = new Uint8Array(await res.arrayBuffer())
      const parsedPdfText = await extractTextFromPdfBuffer(pdfBuffer)

      if (!parsedPdfText || parsedPdfText.length < 250) {
        return {
          paperId: paper.id,
          sourceUrl: paper.url,
          availability: "landing",
          extractionConfidence: "low",
          sectionSignals: [],
          snippet: "",
          note: "An open PDF was found, but readable text could not be extracted reliably from it.",
        }
      }

      const { snippet, sectionSignals } = buildRelevantSnippet(parsedPdfText)
      const availability = snippet.length >= 500 ? "fulltext" : "landing"

      return {
        paperId: paper.id,
        sourceUrl: paper.url,
        availability,
        extractionConfidence: inferConfidence({
          url: paper.url,
          availability,
          sectionSignals,
          snippetLength: snippet.length,
        }),
        sectionSignals,
        snippet,
        note:
          availability === "fulltext"
            ? "Open-access PDF text was extracted and included in reasoning."
            : "Open-access PDF text was extracted, but only a shorter snippet was usable for reasoning.",
      }
    }

    const body = await res.text()
    const stripped = stripMarkup(body)

    if (!stripped || stripped.length < 250) {
      return {
        paperId: paper.id,
        sourceUrl: paper.url,
        availability: "landing",
        extractionConfidence: "low",
        sectionSignals: [],
        snippet: "",
        note: "The page was reachable, but not enough readable body text was extracted.",
      }
    }

    const { snippet, sectionSignals } = buildRelevantSnippet(stripped)
    const availability = snippet.length >= 500 ? "fulltext" : "landing"

    return {
      paperId: paper.id,
      sourceUrl: paper.url,
      availability,
      extractionConfidence: inferConfidence({
        url: paper.url,
        availability,
        sectionSignals,
        snippetLength: snippet.length,
      }),
      sectionSignals,
      snippet,
      note:
        availability === "fulltext"
          ? "Open-access text was extracted from the paper URL and included in reasoning."
          : "Only a shorter landing-page text snippet was extracted from the available source.",
    }
  } catch {
    return buildEmptyEvidence(paper, "The full-text source could not be fetched within the timeout window.")
  }
}

export async function fetchFullTextEvidenceForPapers(papers: Paper[]) {
  const evidenceList = await Promise.all(papers.map((paper) => fetchFullTextEvidenceForPaper(paper)))
  return new Map(evidenceList.map((evidence) => [evidence.paperId, evidence]))
}
