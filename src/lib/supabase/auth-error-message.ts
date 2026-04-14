type AuthErrorLike = {
  message?: string | null
  code?: string | null
  status?: number | null
}

export function getReadableAuthErrorMessage(error: AuthErrorLike | null | undefined) {
  const message = error?.message?.trim() || ""
  const normalized = message.toLowerCase()

  if (
    normalized.includes("unsupported provider") ||
    normalized.includes("provider is not enabled")
  ) {
    return "Google sign-in is not enabled in your Supabase project yet. Enable the Google provider in Supabase Auth and add your callback URL first."
  }

  return message || "Authentication failed. Please try again."
}
