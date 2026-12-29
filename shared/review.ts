export type ReviewKind = 'language' | 'effect' | 'custom'

export interface ReviewItem {
  id: string
  scene: string
  text: string
  params?: string
  format?: string
  page?: string
  media?: string
  /** Developer-only location. Never included in the shared response. */
  source?: string
}

export interface ReviewInput {
  title: string
  description: string
  kind: ReviewKind
  items: ReviewItem[]
  html?: string
}

export interface ReviewAnswer {
  /** Earlier language replies without a resolution use the key workflow. */
  resolution?: 'key' | 'hide' | 'pending'
  key?: string
  text?: string
  params?: string
  comment?: string
  decision?: 'pass' | 'change'
  data?: Record<string, unknown>
}

export type LanguageResolution = NonNullable<ReviewAnswer['resolution']>

export function languageResolutionOf(answer?: Pick<ReviewAnswer, 'resolution'> | null): LanguageResolution {
  return answer?.resolution ?? 'key'
}

export function languageAnswerStatus(answer?: Pick<ReviewAnswer, 'resolution' | 'key' | 'text'> | null) {
  const resolution = languageResolutionOf(answer)
  if (resolution === 'hide') return 'hide' as const
  if (resolution === 'pending') return 'pending' as const
  return answer?.key?.trim() && answer?.text?.trim() ? 'filled' as const : 'todo' as const
}

export interface ReviewRevision {
  revision: number
  author: string
  submitted: boolean
  answers: Record<string, ReviewAnswer>
  updatedAt: string
  version: number
}

/** Fractional bounds within the image, measured from the top left. */
export interface ReviewMark {
  id: string
  x: number
  y: number
  width: number
  height: number
}

export interface ReviewScreenshot {
  image: string
  marks: ReviewMark[]
}

export interface PublicReview extends ReviewInput, ReviewRevision {
  screenshots?: ReviewScreenshot[]
  readOnly: boolean
}

export interface ReviewSummary extends Omit<ReviewRevision, 'answers'> {
  id: string
  title: string
  kind: ReviewKind
  readOnly: boolean
  link: string | null
  expiresAt: string | null
  completed: number
  total: number
}

export interface AdminReview extends ReviewSummary, ReviewInput {
  screenshots?: ReviewScreenshot[]
  answers: Record<string, ReviewAnswer>
  history: ReviewRevision[]
  checks: Record<string, string>
  cacheTime: string | null
}

export interface ReviewList {
  tasks: ReviewSummary[]
  addresses: string[]
  bind: string | null
  warning: string | null
}
