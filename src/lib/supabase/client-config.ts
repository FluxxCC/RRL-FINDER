function readBodyDataset(name: "supabaseUrl" | "supabaseAnonKey") {
  if (typeof document === "undefined") {
    return ""
  }

  const value = document.body?.dataset[name]
  return typeof value === "string" ? value.trim() : ""
}

function readPublicKey() {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY?.trim() ||
    readBodyDataset("supabaseAnonKey")
  )
}

export function hasPublicSupabaseEnv() {
  return Boolean(
    (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || readBodyDataset("supabaseUrl")) &&
    readPublicKey()
  )
}

export function getPublicSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || readBodyDataset("supabaseUrl")
  const anonKey = readPublicKey()

  if (!url || !anonKey) {
    return null
  }

  return {
    url,
    anonKey,
  }
}
