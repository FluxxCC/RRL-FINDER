import "server-only"

type PublicSupabaseEnv = {
  url: string
  anonKey: string
}

type ServiceSupabaseEnv = {
  url: string
  serviceRoleKey: string
}

function readPublicUrl() {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || ""
}

function readPublicKey() {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY?.trim() ||
    ""
  )
}

function readServiceKey() {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    ""
  )
}

export function getPublicSupabaseEnv(): PublicSupabaseEnv | null {
  const url = readPublicUrl()
  const anonKey = readPublicKey()

  if (!url || !anonKey) {
    return null
  }

  return {
    url,
    anonKey,
  }
}

export function getServiceSupabaseEnv(): ServiceSupabaseEnv | null {
  const url = readPublicUrl()
  const serviceRoleKey = readServiceKey()

  if (!url || !serviceRoleKey) {
    return null
  }

  return {
    url,
    serviceRoleKey,
  }
}
