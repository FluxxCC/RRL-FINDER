import { createBrowserClient } from "@supabase/ssr"
import { getRememberSessionPreferenceFromDocument } from "@/lib/auth/session-preferences"
import { applySessionCookieOptions, parseCookieString, serializeCookie } from "@/lib/cookies"
import { getPublicSupabaseEnv } from "@/lib/supabase/client-config"

type PublicSupabaseConfig = {
  url: string
  anonKey: string
}

type BrowserClientOptions = {
  rememberSession?: boolean
}

const browserClients = new Map<string, ReturnType<typeof createBrowserClient>>()

function getBrowserCookies() {
  if (typeof document === "undefined") {
    return [] as Array<{ name: string; value: string }>
  }

  return parseCookieString(document.cookie)
}

export function createClient(configOverride?: PublicSupabaseConfig | null, options?: BrowserClientOptions) {
  const config = configOverride ?? getPublicSupabaseEnv()

  if (!config) {
    return null
  }

  const rememberSession = options?.rememberSession ?? getRememberSessionPreferenceFromDocument(true)
  const cacheKey = `${config.url}:${rememberSession ? "persistent" : "session"}`
  const cachedClient = browserClients.get(cacheKey)

  if (cachedClient) {
    return cachedClient
  }

  const client = createBrowserClient(config.url, config.anonKey, {
    isSingleton: false,
    cookies: {
      getAll() {
        return getBrowserCookies()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options: cookieOptions }) => {
          document.cookie = serializeCookie(
            name,
            value,
            applySessionCookieOptions(cookieOptions, rememberSession)
          )
        })
      },
    },
  })

  browserClients.set(cacheKey, client)
  return client
}
