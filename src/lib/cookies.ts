export type CookieLikeOptions = {
  domain?: string
  expires?: Date | string
  httpOnly?: boolean
  maxAge?: number
  partitioned?: boolean
  path?: string
  priority?: "low" | "medium" | "high"
  sameSite?: boolean | "lax" | "strict" | "none" | "Lax" | "Strict" | "None"
  secure?: boolean
}

export function parseCookieString(cookieString: string) {
  if (!cookieString.trim()) {
    return [] as Array<{ name: string; value: string }>
  }

  return cookieString
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const separatorIndex = part.indexOf("=")
      const rawName = separatorIndex >= 0 ? part.slice(0, separatorIndex) : part
      const rawValue = separatorIndex >= 0 ? part.slice(separatorIndex + 1) : ""

      return {
        name: decodeURIComponent(rawName),
        value: decodeURIComponent(rawValue),
      }
    })
}

export function serializeCookie(name: string, value: string, options: CookieLikeOptions = {}) {
  const segments = [`${encodeURIComponent(name)}=${encodeURIComponent(value)}`]

  if (options.maxAge !== undefined) {
    segments.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`)
  }

  if (options.domain) {
    segments.push(`Domain=${options.domain}`)
  }

  if (options.path) {
    segments.push(`Path=${options.path}`)
  }

  if (options.expires) {
    const expires =
      options.expires instanceof Date ? options.expires.toUTCString() : new Date(options.expires).toUTCString()

    segments.push(`Expires=${expires}`)
  }

  if (options.httpOnly) {
    segments.push("HttpOnly")
  }

  if (options.secure) {
    segments.push("Secure")
  }

  if (options.partitioned) {
    segments.push("Partitioned")
  }

  if (options.priority) {
    segments.push(`Priority=${options.priority}`)
  }

  if (options.sameSite) {
    const sameSite =
      typeof options.sameSite === "string"
        ? options.sameSite.charAt(0).toUpperCase() + options.sameSite.slice(1).toLowerCase()
        : "Strict"

    segments.push(`SameSite=${sameSite}`)
  }

  return segments.join("; ")
}

export function applySessionCookieOptions<T extends CookieLikeOptions>(options: T, rememberSession: boolean) {
  if (rememberSession || options.maxAge === 0) {
    return options
  }

  const nextOptions = { ...options }
  delete nextOptions.maxAge
  delete nextOptions.expires

  return nextOptions as T
}
