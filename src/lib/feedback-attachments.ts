export const FEEDBACK_ATTACHMENT_BUCKET = "feedback-attachments"
export const FEEDBACK_ATTACHMENT_MAX_SIZE = 5 * 1024 * 1024
export const FEEDBACK_ATTACHMENT_ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"] as const

export type FeedbackAttachmentMimeType = (typeof FEEDBACK_ATTACHMENT_ALLOWED_TYPES)[number]

function createRandomId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function sanitizeNameSegment(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
}

function getFileExtension(fileName: string, mimeType: string) {
  const extensionFromName = fileName.split(".").pop()?.toLowerCase()

  if (extensionFromName && ["png", "jpg", "jpeg", "webp"].includes(extensionFromName)) {
    return extensionFromName === "jpg" ? "jpeg" : extensionFromName
  }

  if (mimeType === "image/png") return "png"
  if (mimeType === "image/webp") return "webp"
  return "jpeg"
}

export function isAllowedFeedbackAttachmentType(value: string): value is FeedbackAttachmentMimeType {
  return FEEDBACK_ATTACHMENT_ALLOWED_TYPES.includes(value as FeedbackAttachmentMimeType)
}

export function validateFeedbackAttachmentFile(file: File) {
  if (!isAllowedFeedbackAttachmentType(file.type)) {
    return "Please upload a PNG, JPG, or WEBP image."
  }

  if (file.size <= 0 || file.size > FEEDBACK_ATTACHMENT_MAX_SIZE) {
    return "Image size must be 5 MB or less."
  }

  return null
}

export function createFeedbackAttachmentPath(userId: string, file: Pick<File, "name" | "type">) {
  const extension = getFileExtension(file.name, file.type)
  const baseName = sanitizeNameSegment(file.name.replace(/\.[^.]+$/, "")) || "attachment"

  return `${userId}/${Date.now()}-${createRandomId()}-${baseName}.${extension}`
}

export function sanitizeFeedbackAttachmentBucket(value: unknown) {
  return value === FEEDBACK_ATTACHMENT_BUCKET ? FEEDBACK_ATTACHMENT_BUCKET : null
}

export function sanitizeFeedbackAttachmentPath(userId: string, value: unknown) {
  if (typeof value !== "string") {
    return null
  }

  const trimmed = value.trim()

  if (!trimmed) {
    return null
  }

  if (!trimmed.startsWith(`${userId}/`) || trimmed.includes("..") || trimmed.length > 512) {
    return null
  }

  return /^[a-zA-Z0-9/_\-.]+$/.test(trimmed) ? trimmed : null
}

export function sanitizeFeedbackAttachmentName(value: unknown) {
  if (typeof value !== "string") {
    return null
  }

  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, 255) : null
}

export function sanitizeFeedbackAttachmentType(value: unknown) {
  return typeof value === "string" && isAllowedFeedbackAttachmentType(value) ? value : null
}

export function sanitizeFeedbackAttachmentSize(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return null
  }

  return value > 0 && value <= FEEDBACK_ATTACHMENT_MAX_SIZE ? value : null
}

