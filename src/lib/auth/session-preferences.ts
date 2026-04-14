import { parseCookieString, serializeCookie } from "@/lib/cookies"

export const REMEMBER_SESSION_COOKIE = "rrl-remember-session"

const DEFAULT_NEXT_PATH = "/search"
const REMEMBER_SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

function normalizeRememberValue(value: string | null | undefined, fallback = true) {
  if (value === "1" || value === "true") {
    return true
  }

  if (value === "0" || value === "false") {
    return false
  }

  return fallback
}

export function sanitizeNextPath(nextPath: string | null | undefined, fallback = DEFAULT_NEXT_PATH) {
  const trimmed = nextPath?.trim() || ""

  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback
  }

  if (
    trimmed.startsWith("/login") ||
    trimmed.startsWith("/register") ||
    trimmed.startsWith("/auth/callback")
  ) {
    return fallback
  }

  return trimmed
}

export function buildLoginHref(nextPath: string) {
  return `/login?next=${encodeURIComponent(sanitizeNextPath(nextPath))}`
}

export function getRememberSessionPreferenceFromCookieString(cookieString: string, fallback = true) {
  const cookie = parseCookieString(cookieString).find((entry) => entry.name === REMEMBER_SESSION_COOKIE)
  return normalizeRememberValue(cookie?.value, fallback)
}

export function getRememberSessionPreferenceFromDocument(fallback = true) {
  if (typeof document === "undefined") {
    return fallback
  }

  return getRememberSessionPreferenceFromCookieString(document.cookie, fallback)
}

export function persistRememberSessionPreference(rememberSession: boolean) {
  if (typeof document === "undefined") {
    return
  }

  document.cookie = serializeCookie(REMEMBER_SESSION_COOKIE, rememberSession ? "1" : "0", {
    path: "/",
    sameSite: "lax",
    secure: window.location.protocol === "https:",
    ...(rememberSession ? { maxAge: REMEMBER_SESSION_COOKIE_MAX_AGE } : {}),
  })
}
