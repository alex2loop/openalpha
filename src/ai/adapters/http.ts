import type { LLMErrorCode } from '@/core/llm'
import {
  classifyHttpError,
  classifyNetworkError,
  REFUSED_USAGE,
  unwrapOpenRouterBody,
} from '@/ai/adapters/errors'
import { isAbortError, LLMError } from '@/core/errors'
import { parseRetryAfterMs } from '@/core/http-client'
import { RETRY_MAX_DELAY_MS } from '@/core/utils/retry'

const ERROR_BODY_CAP_BYTES = 4096

// Only a code the chain waits on can spend the header. `rate` is the one that always carries it:
// a 429 states when the window reopens, and reading it is what keeps the cooldown honest.
const RETRY_AFTER_CODES: ReadonlySet<LLMErrorCode> = new Set(['transient', 'rate'])

interface OpenSseStreamOptions {
  readonly now?: () => number
}

// LLM endpoints are boot-time trusted config (the frozen catalog, or an operator's `[[models]]
// base_url`), never a URL an agent or a document can steer. They are the same trust class as
// core/net/http-client's fixed hosts, so they intentionally skip NetworkPolicy.guardedFetch: that
// guard exists for untrusted URLs and would reject the API-key header as an outbound secret leak
// and refuse the http://localhost endpoints that ollama, lmstudio and vllm serve on. A provider
// API does not redirect a POST, so a redirect is never followed: a fetch drops only `Authorization`
// across origins, so `x-api-key` and `x-goog-api-key` would go on to wherever it points. It fails
// as a network error.
export async function openSseStream(
  url: string,
  init: RequestInit,
  options: OpenSseStreamOptions = {}
): Promise<ReadableStream<Uint8Array>> {
  const response = await fetchOrThrow(url, init)

  if (!response.ok) {
    const body = await readErrorBody(response)

    throw toRefusalError({
      status: response.status,
      body,
      retryAfter: response.headers.get('retry-after'),
      nowMs: (options.now ?? Date.now)(),
    })
  }

  if (!response.body) {
    throw new LLMError('fatal', `response has no body (HTTP ${response.status})`)
  }

  return response.body
}

interface Refusal {
  readonly status: number
  readonly body: string
  readonly retryAfter: string | null
  readonly nowMs: number
}

// A request the provider answered with a refusal, as the chain's error: the verdict from the status
// and the (unwrapped) body, and the Retry-After only where the code is one the chain waits on.
export function toRefusalError(refusal: Refusal): LLMError {
  const err = classifyHttpError(
    refusal.status,
    unwrapOpenRouterBody(refusal.body.slice(0, ERROR_BODY_CAP_BYTES))
  )
  const retryAfterMs = RETRY_AFTER_CODES.has(err.code)
    ? parseRetryAfterMs(refusal.retryAfter, refusal.nowMs, RETRY_MAX_DELAY_MS)
    : undefined

  return new LLMError(err.code, err.message, {
    cause: err,
    usage: REFUSED_USAGE,
    usageSource: 'estimated',
    ...(err.fallbackAllowed ? { fallbackAllowed: true } : {}),
    ...(err.answeredByProvider ? { answeredByProvider: true } : {}),
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  })
}

async function fetchOrThrow(url: string, init: RequestInit): Promise<Response> {
  try {
    return await globalThis.fetch(url, { ...init, redirect: 'error' })
  } catch (err: unknown) {
    // The caller's abort is their own signal coming back — it is not a provider failure.
    if (isAbortError(err)) {
      throw err
    }

    throw classifyNetworkError(err)
  }
}

// A hostile or broken endpoint can stream an unbounded error body; read only what we will log.
// Bytes are capped exactly and decoded once — a per-chunk decode caps UTF-16 code units instead.
async function readErrorBody(response: Response): Promise<string> {
  if (!response.body) {
    return ''
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0

  try {
    while (bytes < ERROR_BODY_CAP_BYTES) {
      const { value, done } = await reader.read()

      if (done) {
        break
      }

      const kept = value.subarray(0, ERROR_BODY_CAP_BYTES - bytes)
      bytes += kept.byteLength
      chunks.push(kept)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }

  return new Blob(chunks).text()
}
