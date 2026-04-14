"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import Image from "next/image"
import type { User } from "@supabase/supabase-js"
import { ImagePlus, Loader2, X } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  createFeedbackAttachmentPath,
  FEEDBACK_ATTACHMENT_ALLOWED_TYPES,
  FEEDBACK_ATTACHMENT_BUCKET,
  FEEDBACK_ATTACHMENT_MAX_SIZE,
  validateFeedbackAttachmentFile,
} from "@/lib/feedback-attachments"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"

const FEEDBACK_CATEGORIES = [
  { value: "general", label: "General feedback" },
  { value: "feature", label: "Feature request" },
  { value: "bug", label: "Bug report" },
  { value: "recommendation", label: "Recommendation" },
] as const

type FeedbackDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: User | null
}

export function FeedbackDialog({ open, onOpenChange, user }: FeedbackDialogProps) {
  const pathname = usePathname()
  const [category, setCategory] = useState<(typeof FEEDBACK_CATEGORIES)[number]["value"]>("general")
  const [message, setMessage] = useState("")
  const [recommendation, setRecommendation] = useState("")
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null)
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const canSubmit = useMemo(
    () => message.trim().length >= 10 && !submitting && !uploadingImage,
    [message, submitting, uploadingImage]
  )

  useEffect(() => {
    if (!attachmentFile) {
      setAttachmentPreviewUrl("")
      return
    }

    const objectUrl = URL.createObjectURL(attachmentFile)
    setAttachmentPreviewUrl(objectUrl)

    return () => {
      URL.revokeObjectURL(objectUrl)
    }
  }, [attachmentFile])

  useEffect(() => {
    if (!open) {
      setCategory("general")
      setMessage("")
      setRecommendation("")
      setAttachmentFile(null)
      setAttachmentPreviewUrl("")
      setSubmitting(false)
      setUploadingImage(false)

      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }, [open])

  const clearAttachment = () => {
    setAttachmentFile(null)
    setAttachmentPreviewUrl("")

    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const handleAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]

    if (!file) {
      clearAttachment()
      return
    }

    const validationError = validateFeedbackAttachmentFile(file)

    if (validationError) {
      clearAttachment()
      toast.error(validationError)
      return
    }

    setAttachmentFile(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const trimmedMessage = message.trim()
    const trimmedRecommendation = recommendation.trim()

    if (trimmedMessage.length < 10) {
      toast.error("Please enter at least 10 characters so the feedback is useful.")
      return
    }

    setSubmitting(true)
    let uploadedAttachmentPath: string | null = null

    try {
      const supabase = createClient()

      if (!supabase) {
        throw new Error("Supabase is not configured for feedback uploads.")
      }

      let attachmentPayload: {
        attachmentBucket: string
        attachmentPath: string
        attachmentName: string
        attachmentType: string
        attachmentSize: number
      } | null = null

      if (attachmentFile) {
        const validationError = validateFeedbackAttachmentFile(attachmentFile)

        if (validationError) {
          throw new Error(validationError)
        }

        if (!user?.id) {
          throw new Error("Please sign in again before uploading a screenshot.")
        }

        setUploadingImage(true)
        uploadedAttachmentPath = createFeedbackAttachmentPath(user.id, attachmentFile)

        const { error: uploadError } = await supabase.storage
          .from(FEEDBACK_ATTACHMENT_BUCKET)
          .upload(uploadedAttachmentPath, attachmentFile, {
            cacheControl: "3600",
            contentType: attachmentFile.type,
            upsert: false,
          })

        if (uploadError) {
          throw new Error(uploadError.message || "Screenshot upload failed.")
        }

        attachmentPayload = {
          attachmentBucket: FEEDBACK_ATTACHMENT_BUCKET,
          attachmentPath: uploadedAttachmentPath,
          attachmentName: attachmentFile.name,
          attachmentType: attachmentFile.type,
          attachmentSize: attachmentFile.size,
        }
      }

      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          category,
          message: trimmedMessage,
          recommendation: trimmedRecommendation,
          pagePath: pathname,
          ...attachmentPayload,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Feedback submission failed.")
      }

      toast.success("Thanks for the feedback. Your response was saved.")
      onOpenChange(false)
    } catch (error) {
      if (uploadedAttachmentPath) {
        const supabase = createClient()

        if (supabase) {
          await supabase.storage.from(FEEDBACK_ATTACHMENT_BUCKET).remove([uploadedAttachmentPath])
        }
      }

      const message = error instanceof Error ? error.message : "Feedback submission failed."
      toast.error(message)
    } finally {
      setUploadingImage(false)
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-hidden rounded-[28px] border border-slate-200 bg-white p-0 text-slate-900 shadow-[0_22px_56px_rgba(15,23,42,0.14)] sm:max-w-[820px]">
        <form className="flex max-h-[calc(100vh-2rem)] flex-col" onSubmit={handleSubmit}>
          <div className="min-h-0 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">
            <DialogHeader className="gap-3 border-b border-slate-100 pb-5">
              <DialogTitle className="text-2xl font-semibold tracking-tight text-slate-950">
                Share feedback
              </DialogTitle>
              <DialogDescription className="max-w-2xl break-words text-sm leading-6 text-slate-500">
                Tell us what is working, what feels confusing, or what you want improved.
                {user?.email ? ` Signed in as ${user.email}.` : ""}
              </DialogDescription>
            </DialogHeader>

            <div className="mt-6">
              <div className="space-y-2">
                <Label htmlFor="feedback-category" className="text-sm font-medium text-slate-700">
                  Feedback type
                </Label>
                <select
                  id="feedback-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as (typeof FEEDBACK_CATEGORIES)[number]["value"])}
                  className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none transition focus:border-slate-300 focus:ring-2 focus:ring-slate-200"
                >
                  {FEEDBACK_CATEGORIES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="feedback-message" className="text-sm font-medium text-slate-700">
                  Your feedback
                </Label>
                <p className="text-xs text-slate-400">{message.length}/3000</p>
              </div>
              <textarea
                id="feedback-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={7}
                maxLength={3000}
                placeholder="Describe the issue, suggestion, or experience you want to share."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-300 focus:ring-2 focus:ring-slate-200"
                required
              />
            </div>

            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="feedback-recommendation" className="text-sm font-medium text-slate-700">
                  Recommendation
                </Label>
                <p className="text-xs text-slate-400">{recommendation.length}/1500</p>
              </div>
              <textarea
                id="feedback-recommendation"
                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value)}
                rows={4}
                maxLength={1500}
                placeholder="Optional: suggest the change you would like to see."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-300 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="feedback-attachment" className="text-sm font-medium text-slate-700">
                  Screenshot
                </Label>
                <p className="text-xs text-slate-400">Optional</p>
              </div>

              <div className="rounded-[24px] border border-dashed border-slate-200 bg-slate-50/70 p-4">
                <input
                  ref={fileInputRef}
                  id="feedback-attachment"
                  type="file"
                  accept={FEEDBACK_ATTACHMENT_ALLOWED_TYPES.join(",")}
                  className="sr-only"
                  onChange={handleAttachmentChange}
                />

                {attachmentFile ? (
                  <div className="space-y-4">
                    {attachmentPreviewUrl ? (
                      <Image
                        src={attachmentPreviewUrl}
                        alt="Screenshot preview"
                        width={720}
                        height={360}
                        unoptimized
                        className="h-44 w-full rounded-2xl border border-slate-200 bg-white object-cover"
                      />
                    ) : null}

                    <div className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{attachmentFile.name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {(attachmentFile.size / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={clearAttachment}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-slate-900">
                        Add a screenshot if it helps explain the issue.
                      </p>
                      <p className="text-xs leading-5 text-slate-500">
                        PNG, JPG, or WEBP only. Max {(FEEDBACK_ATTACHMENT_MAX_SIZE / (1024 * 1024)).toFixed(0)} MB.
                      </p>
                    </div>
                    <label
                      htmlFor="feedback-attachment"
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <ImagePlus className="h-4 w-4" />
                      Choose image
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="shrink-0 rounded-b-[28px] border-slate-200 bg-white">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" className="rounded-full" disabled={!canSubmit}>
              {uploadingImage ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Uploading image...
                </>
              ) : submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                "Send feedback"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
