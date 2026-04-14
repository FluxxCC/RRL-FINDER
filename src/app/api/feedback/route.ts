import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import {
  sanitizeFeedbackAttachmentBucket,
  sanitizeFeedbackAttachmentName,
  sanitizeFeedbackAttachmentPath,
  sanitizeFeedbackAttachmentSize,
  sanitizeFeedbackAttachmentType,
} from "@/lib/feedback-attachments"

const VALID_CATEGORIES = new Set(["general", "feature", "bug", "recommendation"])

function sanitizePathname(value: unknown) {
  if (typeof value !== "string") {
    return null
  }

  const trimmed = value.trim()
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null
  }

  return trimmed.slice(0, 255)
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const category = typeof body.category === "string" ? body.category.trim().toLowerCase() : ""
    const message = typeof body.message === "string" ? body.message.trim() : ""
    const recommendation = typeof body.recommendation === "string" ? body.recommendation.trim() : ""
    const pagePath = sanitizePathname(body.pagePath)
    const attachmentBucket = sanitizeFeedbackAttachmentBucket(body.attachmentBucket)
    const attachmentPath = sanitizeFeedbackAttachmentPath(user.id, body.attachmentPath)
    const attachmentName = sanitizeFeedbackAttachmentName(body.attachmentName)
    const attachmentType = sanitizeFeedbackAttachmentType(body.attachmentType)
    const attachmentSize = sanitizeFeedbackAttachmentSize(body.attachmentSize)
    const hasAttachmentPayload = [
      body.attachmentBucket,
      body.attachmentPath,
      body.attachmentName,
      body.attachmentType,
      body.attachmentSize,
    ].some((value) => value !== undefined && value !== null && value !== "")

    if (!VALID_CATEGORIES.has(category)) {
      return NextResponse.json({ error: "Invalid feedback type." }, { status: 400 })
    }

    if (message.length < 10 || message.length > 3000) {
      return NextResponse.json({ error: "Feedback must be between 10 and 3000 characters." }, { status: 400 })
    }

    if (recommendation.length > 1500) {
      return NextResponse.json({ error: "Recommendation must be 1500 characters or less." }, { status: 400 })
    }

    if (
      hasAttachmentPayload &&
      !(attachmentBucket && attachmentPath && attachmentName && attachmentType && attachmentSize)
    ) {
      return NextResponse.json({ error: "Invalid screenshot attachment." }, { status: 400 })
    }

    const profileName =
      typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim()
        ? user.user_metadata.name.trim()
        : null

    const { data, error } = await supabase
      .from("user_feedback")
      .insert({
        user_id: user.id,
        email: user.email ?? null,
        name: profileName,
        category,
        message,
        recommendation: recommendation || null,
        page_path: pagePath,
        attachment_bucket: attachmentBucket,
        attachment_path: attachmentPath,
        attachment_name: attachmentName,
        attachment_type: attachmentType,
        attachment_size: attachmentSize,
      })
      .select("id")
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ id: data.id })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error"
    const status = message.includes("Supabase environment variables are missing") ? 503 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
