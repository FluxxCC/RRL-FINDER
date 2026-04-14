type ChatMessage = {
  role: "system" | "user" | "assistant"
  content: string
}

type ChatCompletionOptions = {
  messages: ChatMessage[]
  temperature?: number
  maxTokens?: number
  requireJson?: boolean
  timeoutMs?: number
  providerMode?: "sequential" | "parallel"
}

type CompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | Array<{ text?: string }>
    }
  }>
}

const AI_PROVIDER_TIMEOUT_MS = Math.max(
  5000,
  Number.parseInt(process.env.AI_PROVIDER_TIMEOUT_MS?.trim() || "20000", 10) || 20000
)

type ProviderCaller = {
  name: "cloudflare" | "openrouter" | "openai"
  invoke: (options: ChatCompletionOptions) => Promise<string>
}

class AIProviderError extends Error {
  provider: string
  status?: number
  retryable: boolean
  details?: string

  constructor({
    provider,
    status,
    retryable,
    details,
  }: {
    provider: string
    status?: number
    retryable: boolean
    details?: string
  }) {
    super(`${provider.toUpperCase()}_ERROR${status ? `_${status}` : ""}`)
    this.name = "AIProviderError"
    this.provider = provider
    this.status = status
    this.retryable = retryable
    this.details = details
  }
}

function isRetryableStatus(status: number) {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500
}

function extractJsonPayload(raw: string) {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const source = fenced?.[1]?.trim() || trimmed

  if (
    (source.startsWith("{") && source.endsWith("}")) ||
    (source.startsWith("[") && source.endsWith("]"))
  ) {
    return source
  }

  const objectStart = source.indexOf("{")
  const objectEnd = source.lastIndexOf("}")
  if (objectStart >= 0 && objectEnd > objectStart) {
    return source.slice(objectStart, objectEnd + 1)
  }

  const arrayStart = source.indexOf("[")
  const arrayEnd = source.lastIndexOf("]")
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    return source.slice(arrayStart, arrayEnd + 1)
  }

  throw new Error("No JSON payload detected")
}

function ensureJsonResponse(content: string, provider: string) {
  try {
    JSON.parse(extractJsonPayload(content))
    return content
  } catch {
    throw new AIProviderError({
      provider,
      retryable: true,
      details: "Provider returned malformed JSON content",
    })
  }
}

function parseCompletionContent(data: CompletionResponse, provider: string) {
  const content = data?.choices?.[0]?.message?.content

  if (typeof content === "string" && content.trim()) {
    return content.trim()
  }

  if (Array.isArray(content)) {
    const text = content
      .map((part) => {
        if (typeof part === "string") return part
        if (part && typeof part === "object" && typeof part.text === "string") return part.text
        return ""
      })
      .join("")
      .trim()

    if (text) {
      return text
    }
  }

  throw new AIProviderError({
    provider,
    retryable: false,
    details: "Empty completion content",
  })
}

async function fetchWithTimeout(input: string, init: RequestInit, provider: string, timeoutMs = AI_PROVIDER_TIMEOUT_MS) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new AIProviderError({
        provider,
        retryable: true,
        details: `Request timed out after ${timeoutMs}ms`,
      })
    }

    throw error
  } finally {
    clearTimeout(timeoutId)
  }
}

async function parseFailureDetails(res: Response) {
  const text = await res.text()

  try {
    const data = JSON.parse(text)
    if (typeof data?.error?.message === "string") return data.error.message
    if (typeof data?.errors?.[0]?.message === "string") return data.errors[0].message
    if (typeof data?.message === "string") return data.message
  } catch {
    return text
  }

  return text
}

function getCloudflareConfig() {
  return {
    accountId:
      process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ||
      process.env.CF_ACCOUNT_ID?.trim() ||
      "",
    apiToken:
      process.env.CLOUDFLARE_API_TOKEN?.trim() ||
      process.env.CLOUDFLARE_WORKERS_AI_TOKEN?.trim() ||
      process.env.CF_API_TOKEN?.trim() ||
      "",
    model:
      process.env.CLOUDFLARE_AI_MODEL?.trim() ||
      process.env.CLOUDFLARE_WORKERS_AI_MODEL?.trim() ||
      "@cf/meta/llama-3.1-8b-instruct-fast",
  }
}

async function callCloudflareWorkersAI({
  messages,
  temperature,
  maxTokens,
  requireJson,
  timeoutMs,
}: ChatCompletionOptions) {
  const { accountId, apiToken, model } = getCloudflareConfig()

  if (!accountId || !apiToken) {
    throw new AIProviderError({
      provider: "cloudflare",
      retryable: false,
      details: "Cloudflare Workers AI is not configured",
    })
  }

  const res = await fetchWithTimeout(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        ...(requireJson ? { response_format: { type: "json_object" } } : {}),
      }),
    },
    "cloudflare",
    timeoutMs
  )

  if (!res.ok) {
    const details = await parseFailureDetails(res)
    throw new AIProviderError({
      provider: "cloudflare",
      status: res.status,
      retryable: isRetryableStatus(res.status) || details.includes("3036"),
      details,
    })
  }

  const data = await res.json()
  const content = parseCompletionContent(data, "cloudflare")
  return requireJson ? ensureJsonResponse(content, "cloudflare") : content
}

async function callOpenRouter({
  messages,
  temperature,
  maxTokens,
  requireJson,
  timeoutMs,
}: ChatCompletionOptions) {
  const openRouterApiKey = process.env.OPENROUTER_API_KEY?.trim()
  const openRouterModel = process.env.OPENROUTER_MODEL?.trim() || "openrouter/free"

  if (!openRouterApiKey) {
    throw new AIProviderError({
      provider: "openrouter",
      retryable: false,
      details: "OpenRouter is not configured",
    })
  }

  const res = await fetchWithTimeout(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openRouterApiKey}`,
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "RRL Finder",
      },
      body: JSON.stringify({
        model: openRouterModel,
        messages,
        temperature,
        max_tokens: maxTokens,
        ...(requireJson ? { response_format: { type: "json_object" } } : {}),
      }),
    },
    "openrouter",
    timeoutMs
  )

  if (!res.ok) {
    const details = await parseFailureDetails(res)
    throw new AIProviderError({
      provider: "openrouter",
      status: res.status,
      retryable: isRetryableStatus(res.status),
      details,
    })
  }

  const data = await res.json()
  const content = parseCompletionContent(data, "openrouter")
  return requireJson ? ensureJsonResponse(content, "openrouter") : content
}

async function callOpenAI({
  messages,
  temperature,
  maxTokens,
  requireJson,
  timeoutMs,
}: ChatCompletionOptions) {
  const openAiApiKey = process.env.OPENAI_API_KEY?.trim()

  if (!openAiApiKey) {
    throw new AIProviderError({
      provider: "openai",
      retryable: false,
      details: "OpenAI is not configured",
    })
  }

  const res = await fetchWithTimeout(
    "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openAiApiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages,
        temperature,
        max_tokens: maxTokens,
        ...(requireJson ? { response_format: { type: "json_object" } } : {}),
      }),
    },
    "openai",
    timeoutMs
  )

  if (!res.ok) {
    const details = await parseFailureDetails(res)
    throw new AIProviderError({
      provider: "openai",
      status: res.status,
      retryable: isRetryableStatus(res.status),
      details,
    })
  }

  const data = await res.json()
  const content = parseCompletionContent(data, "openai")
  return requireJson ? ensureJsonResponse(content, "openai") : content
}

function formatProviderError(error: unknown) {
  if (error instanceof AIProviderError) {
    return `${error.provider}${error.status ? `:${error.status}` : ""}${error.details ? ` ${error.details}` : ""}`
  }

  if (error instanceof Error) {
    return error.message
  }

  return "Unknown provider error"
}

const PROVIDER_CALLERS: ProviderCaller[] = [
  { name: "cloudflare", invoke: callCloudflareWorkersAI },
  { name: "openrouter", invoke: callOpenRouter },
  { name: "openai", invoke: callOpenAI },
]

async function createSequentialCompletion(options: ChatCompletionOptions) {
  const providerErrors: string[] = []

  for (const provider of PROVIDER_CALLERS) {
    try {
      return await provider.invoke(options)
    } catch (error) {
      if (!(error instanceof AIProviderError)) {
        throw error
      }

      providerErrors.push(formatProviderError(error))

      const isNotConfigured =
        error.details === "Cloudflare Workers AI is not configured" ||
        error.details === "OpenRouter is not configured" ||
        error.details === "OpenAI is not configured"

      if (!error.retryable && !isNotConfigured) {
        throw error
      }
    }
  }

  throw new Error(providerErrors.length > 0 ? providerErrors.join(" | ") : "NO_AI_PROVIDER_CONFIGURED")
}

async function createParallelCompletion(options: ChatCompletionOptions) {
  try {
    return await Promise.any(PROVIDER_CALLERS.map((provider) => provider.invoke(options)))
  } catch (error) {
    if (error instanceof AggregateError) {
      const providerErrors = error.errors.map((providerError: unknown) => formatProviderError(providerError)).filter(Boolean)
      throw new Error(providerErrors.length > 0 ? providerErrors.join(" | ") : "NO_AI_PROVIDER_CONFIGURED")
    }

    throw error
  }
}

export async function createTextCompletion({
  messages,
  temperature = 0.4,
  maxTokens = 800,
  requireJson = false,
  timeoutMs,
  providerMode = "sequential",
}: ChatCompletionOptions) {
  const request = {
    messages,
    temperature,
    maxTokens,
    requireJson,
    timeoutMs,
  }

  if (providerMode === "parallel") {
    return createParallelCompletion(request)
  }

  return createSequentialCompletion(request)
}
