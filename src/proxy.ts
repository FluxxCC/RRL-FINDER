import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { REMEMBER_SESSION_COOKIE, sanitizeNextPath } from "@/lib/auth/session-preferences"
import { applySessionCookieOptions } from "@/lib/cookies"
import { getPublicSupabaseEnv } from "@/lib/supabase/server-config"

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })
  const config = getPublicSupabaseEnv()
  const rememberSession = request.cookies.get(REMEMBER_SESSION_COOKIE)?.value !== "0"

  if (!config) {
    return supabaseResponse
  }

  const supabase = createServerClient(
    config.url,
    config.anonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options: cookieOptions }) =>
            supabaseResponse.cookies.set(
              name,
              value,
              applySessionCookieOptions(cookieOptions, rememberSession)
            )
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  const pathname = request.nextUrl.pathname
  const isAdminRoute = pathname.startsWith("/admin/dashboard") || pathname.startsWith("/dashboard")
  const isProtectedWorkspaceRoute =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/search") ||
    pathname.startsWith("/gap-finder") ||
    pathname.startsWith("/account")

  if (!user && (isProtectedWorkspaceRoute || isAdminRoute)) {
    const url = request.nextUrl.clone()
    url.pathname = isAdminRoute ? "/admin/login" : "/login"
    url.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`)
    return NextResponse.redirect(url)
  }

  if (user && (request.nextUrl.pathname === "/login" || request.nextUrl.pathname === "/register")) {
    return NextResponse.redirect(
      new URL(sanitizeNextPath(request.nextUrl.searchParams.get("next"), "/search"), request.url)
    )
  }

  return supabaseResponse
}

export const config = {
  matcher: ["/admin/:path*", "/dashboard/:path*", "/search/:path*", "/gap-finder/:path*", "/account/:path*", "/login", "/register"],
}
