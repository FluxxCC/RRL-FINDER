function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export function looksLikeStructuredSearchQuery(value: string) {
  const trimmed = value.trim()

  if (!trimmed) {
    return false
  }

  return trimmed.includes("((") || (trimmed.includes("\"") && /\b(AND|OR|NOT)\b/.test(trimmed))
}

export function formatTopicLabel(value: string, fallback = "this topic") {
  const trimmed = value.trim()

  if (!trimmed) {
    return fallback
  }

  if (!looksLikeStructuredSearchQuery(trimmed)) {
    return trimmed
  }

  const segments = trimmed
    .replace(/[()]/g, " ")
    .split(/\bAND\b|\bOR\b|\bNOT\b/gi)
    .map((segment) => segment.replace(/["']/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)

  const uniqueSegments = Array.from(new Set(segments))

  if (uniqueSegments.length === 0) {
    return trimmed
  }

  return uniqueSegments
    .map((segment) => {
      const normalized = segment.toLowerCase()
      return normalized.charAt(0).toUpperCase() + normalized.slice(1)
    })
    .join(", ")
}

export function replaceTopicLabelInText(value: string, rawTopic: string, cleanTopic: string) {
  if (!value || !rawTopic || !cleanTopic || rawTopic.trim() === cleanTopic.trim()) {
    return value
  }

  return value.replace(new RegExp(escapeRegExp(rawTopic.trim()), "g"), cleanTopic.trim())
}

