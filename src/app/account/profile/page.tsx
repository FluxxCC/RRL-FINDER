"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import type { User } from "@supabase/supabase-js"
import { Loader2, UserCircle2 } from "lucide-react"

import { createClient } from "@/lib/supabase/client"
import { ChatLayout } from "@/components/workspace/chat-layout"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"

function getDisplayName(user: User | null) {
  const metadataName = typeof user?.user_metadata?.name === "string" ? user.user_metadata.name.trim() : ""

  if (metadataName) {
    return metadataName
  }

  if (user?.email) {
    return user.email.split("@")[0]
  }

  return "Researcher"
}

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null)
  const [name, setName] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true

    const loadPage = async () => {
      const supabase = createClient()

      if (!supabase) {
        if (active) {
          setLoading(false)
        }
        return
      }

      const { data: authData } = await supabase.auth.getUser()

      if (!active) {
        return
      }

      const currentUser = authData.user
      setUser(currentUser)
      setName(getDisplayName(currentUser))

      setLoading(false)
    }

    void loadPage()

    return () => {
      active = false
    }
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const supabase = createClient()

    if (!supabase || !user) {
      return
    }

    setSaving(true)
    const { error } = await supabase.auth.updateUser({
      data: {
        name,
      },
    })

    if (error) {
      toast.error(error.message)
    } else {
      toast.success("Profile updated.")
    }

    setSaving(false)
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-slate-700" />
      </div>
    )
  }

  return (
    <ChatLayout activePage="account">
      <div className="mx-auto flex min-h-full w-full max-w-3xl items-center px-4 py-10 sm:px-6">
        <div className="w-full rounded-[24px] border border-slate-200/80 bg-white p-6 shadow-[0_12px_32px_rgba(15,23,42,0.06)] sm:p-8">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/20">
              <UserCircle2 className="h-7 w-7" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950">Profile</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              Manage your account details for your RRL Finder workspace.
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-5">
            <div className="rounded-xl border border-slate-200/80 bg-gradient-to-br from-slate-50/80 to-indigo-50/30 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">
                Account details
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Keep your display name updated so the workspace and saved drafts feel more personal and organized.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">Full name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-12 rounded-xl border-slate-200 bg-slate-50 focus:border-indigo-300 focus:ring-indigo-100"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                value={user?.email ?? ""}
                readOnly
                className="h-12 rounded-xl border-slate-200 bg-slate-100 text-slate-500"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <Button type="submit" className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/30 transition-shadow border-0" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
              <Button type="button" variant="outline" className="rounded-xl" asChild>
                <Link href="/search">Back to workspace</Link>
              </Button>
            </div>
          </form>
        </div>
      </div>
    </ChatLayout>
  )
}
