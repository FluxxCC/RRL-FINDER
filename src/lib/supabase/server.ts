import { createServerClient } from "@supabase/ssr"
import { createClient as createSupabaseClient } from "@supabase/supabase-js"
import { cookies } from "next/headers"
import { getRememberSessionPreferenceFromCookieString } from "@/lib/auth/session-preferences"
import { applySessionCookieOptions } from "@/lib/cookies"
import { getPublicSupabaseEnv, getServiceSupabaseEnv } from "@/lib/supabase/server-config"

type ServerClientOptions = {
  rememberSession?: boolean
}

export async function createClient(options?: ServerClientOptions) {
  const cookieStore = await cookies()
  const config = getPublicSupabaseEnv()

  if (!config) {
    throw new Error("Supabase environment variables are missing.")
  }

  const rememberSession =
    options?.rememberSession ??
    getRememberSessionPreferenceFromCookieString(
      cookieStore
        .getAll()
        .map(({ name, value }) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
        .join("; "),
      true
    )

  return createServerClient(
    config.url,
    config.anonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options: cookieOptions }) =>
              cookieStore.set(name, value, applySessionCookieOptions(cookieOptions, rememberSession))
            )
          } catch {
            // Server Component - cookies can only be set in middleware.
          }
        },
      },
    }
  )
}

export function createServiceClient() {
  const config = getServiceSupabaseEnv()

  if (!config) {
    throw new Error("Supabase service role environment variables are missing.")
  }

  return createSupabaseClient(config.url, config.serviceRoleKey)
}
