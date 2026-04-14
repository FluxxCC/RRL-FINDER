import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import {
  getRememberSessionPreferenceFromCookieString,
  sanitizeNextPath,
} from "@/lib/auth/session-preferences"

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get("code")
  const safeNext = sanitizeNextPath(requestUrl.searchParams.get("next"), "/search")
  const rememberSession =
    requestUrl.searchParams.get("remember") === null
      ? getRememberSessionPreferenceFromCookieString(request.headers.get("cookie") || "", true)
      : requestUrl.searchParams.get("remember") !== "0"

  if (code) {
    const supabase = await createClient({ rememberSession })
    await supabase.auth.exchangeCodeForSession(code)
  }

  return NextResponse.redirect(new URL(safeNext, requestUrl.origin))
}
