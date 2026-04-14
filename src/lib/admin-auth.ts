import "server-only"

import type { User } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"

type QueryErrorLike = {
  code?: string | null
  message?: string | null
} | null | undefined

type AdminRecord = {
  id: string
  email: string
  full_name: string | null
  is_active: boolean
}

export type AdminSessionResult =
  | {
      ok: false
      status: 401 | 403
      error: string
    }
  | {
      ok: true
      user: User
      admin: AdminRecord
      supabase: Awaited<ReturnType<typeof createClient>>
    }

export function isMissingRelationError(error: QueryErrorLike) {
  if (!error) {
    return false
  }

  const message = `${error.code || ""} ${error.message || ""}`.toLowerCase()
  return (
    message.includes("does not exist") ||
    message.includes("could not find the table") ||
    message.includes("relation") ||
    message.includes("schema cache")
  )
}

export async function getAdminSession(): Promise<AdminSessionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized",
    }
  }

  const adminResult = await supabase
    .from("admin_users")
    .select("id, email, full_name, is_active")
    .eq("id", user.id)
    .maybeSingle()

  const adminError = adminResult.error
  const adminData = adminResult.data

  if (isMissingRelationError(adminError) || !adminData?.is_active) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden",
    }
  }

  if (adminError) {
    throw new Error(adminError.message || "Unable to verify admin access.")
  }

  return {
    ok: true,
    user,
    admin: adminData,
    supabase,
  }
}
