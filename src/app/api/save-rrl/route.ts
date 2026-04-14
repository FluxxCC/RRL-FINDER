import { NextRequest, NextResponse } from "next/server"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { getServiceSupabaseEnv } from "@/lib/supabase/server-config"
import { Paper } from "@/types/paper"
import { formatTopicLabel } from "@/lib/topic-label"

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const { topic, rrl_text, reference_list, used_ai, papers }: {
      topic: string
      rrl_text: string
      reference_list: string[]
      used_ai: boolean
      papers: Paper[]
    } = body
    const cleanTopic = formatTopicLabel(topic, topic)

    if (!cleanTopic || !rrl_text) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    // Save the RRL (user-scoped, uses anon client with RLS)
    const { data: rrl, error: rrlError } = await supabase
      .from("saved_rrls")
      .insert({
        user_id: user.id,
        topic: cleanTopic,
        rrl_text,
        reference_list,
        used_ai,
        paper_count: papers.length,
      })
      .select("id")
      .single()

    if (rrlError) {
      return NextResponse.json({ error: rrlError.message }, { status: 500 })
    }

    const warnings: string[] = []
    const serviceConfig = getServiceSupabaseEnv()

    if (!serviceConfig && papers.length > 0) {
      warnings.push(
        "Paper catalog sync is disabled because the Supabase service role key is not configured."
      )
    }

    if (serviceConfig && papers.length > 0) {
      try {
        const serviceClient = createServiceClient()
        const paperRows = papers.map((p) => ({
          external_id: p.id,
          source: p.source,
          title: p.title,
          authors: p.authors,
          year: p.year,
          abstract: p.abstract,
          doi: p.doi,
          url: p.url,
          open_access: p.openAccess,
          citation_count: p.citationCount ?? 0,
          journal: p.journal ?? null,
        }))

        const { data: upsertedPapers, error: papersError } = await serviceClient
          .from("papers")
          .upsert(paperRows, { onConflict: "external_id,source" })
          .select("id, external_id")

        if (papersError) {
          throw new Error(papersError.message)
        }

        if (upsertedPapers && upsertedPapers.length > 0) {
          const junctionRows = upsertedPapers.map((p: { id: string }) => ({
            rrl_id: rrl.id,
            paper_id: p.id,
          }))

          const { error: junctionError } = await serviceClient
            .from("saved_rrl_papers")
            .insert(junctionRows)

          if (junctionError) {
            throw new Error(junctionError.message)
          }
        }
      } catch (paperSyncError) {
        console.error("Paper catalog sync failed while saving RRL", paperSyncError)
        warnings.push("RRL saved, but paper catalog sync could not be completed.")
      }
    }

    return NextResponse.json({
      id: rrl.id,
      warnings,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error"
    const status = message.includes("Supabase environment variables are missing") ? 503 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
