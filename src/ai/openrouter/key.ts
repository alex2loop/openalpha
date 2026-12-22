import { z } from 'zod'

import type { ResolvedConfig } from '@/core/config/resolve'
import { resolveModelHost } from '@/ai/catalog'
import { withoutBorrowedKey } from '@/ai/client'
import { OPENROUTER_HOSTS } from '@/ai/openrouter/feed'
import { httpRequest } from '@/core/http-client'
import { hostOfUrl } from '@/core/utils/url'

const KEY_HOSTS: ReadonlySet<string | undefined> = new Set(OPENROUTER_HOSTS.map(hostOfUrl))
const KEY_PATH = '/api/v1/key'
const KEY_FETCH_TIMEOUT_MS = 5_000
const UNAUTHORIZED_STATUS = 401

const KeyResponseSchema = z.object({
  data: z.object({
    limit: z.number().nullish(),
    limit_remaining: z.number().nullish(),
    limit_reset: z.string().nullish(),
    expires_at: z.string().nullish(),
  }),
})

interface OpenRouterKey {
  readonly env: string
  readonly apiKey: string
}

export interface OpenRouterKeyLimit {
  readonly usd: number
  readonly remainingUsd: number
  /** The limit refills by itself (daily, weekly or monthly) instead of being spent for good. */
  readonly resets: boolean
}

export type OpenRouterKeyStatus =
  | { readonly kind: 'refused' }
  | {
      readonly kind: 'active'
      readonly limit?: OpenRouterKeyLimit
      /** Epoch ms. */
      readonly expiresAt?: number
    }

/** Every distinct key the model chain and its tiers send to OpenRouter. An entry whose `base_url`
 *  points elsewhere is left out, so a proxy's key never reaches OpenRouter. */
export function listOpenRouterKeys(
  config: Pick<ResolvedConfig, 'models' | 'modelTiers'>
): readonly OpenRouterKey[] {
  const models = [...config.models, ...Object.values(config.modelTiers).flat()]
  const keys = new Map<string, OpenRouterKey>()

  for (const model of models.map(withoutBorrowedKey)) {
    const { apiKey, apiKeyEnv } = model

    if (apiKey !== undefined && apiKeyEnv !== undefined && KEY_HOSTS.has(resolveModelHost(model))) {
      keys.set(apiKey, { env: apiKeyEnv, apiKey })
    }
  }

  return [...keys.values()]
}

/** What OpenRouter says of a key: free to ask, and it makes no model call. Only a 401 reads as
 *  refused; any other failure throws, since it says nothing about the key. */
export async function readOpenRouterKeyStatus(
  apiKey: string,
  signal: AbortSignal
): Promise<OpenRouterKeyStatus> {
  const res = await httpRequest({
    hosts: OPENROUTER_HOSTS,
    path: KEY_PATH,
    headers: { authorization: `Bearer ${apiKey}` },
    errorBodyStatuses: [UNAUTHORIZED_STATUS],
    timeoutMs: KEY_FETCH_TIMEOUT_MS,
    signal,
  })

  if (res.status === UNAUTHORIZED_STATUS) {
    return { kind: 'refused' }
  }

  const { data } = KeyResponseSchema.parse(JSON.parse(res.text))
  const limit = toKeyLimit(data)
  const expiresAt = Date.parse(data.expires_at ?? '')

  return {
    kind: 'active',
    ...(limit === undefined ? {} : { limit }),
    ...(Number.isNaN(expiresAt) ? {} : { expiresAt }),
  }
}

function toKeyLimit(
  data: z.infer<typeof KeyResponseSchema>['data']
): OpenRouterKeyLimit | undefined {
  const { limit, limit_remaining: remaining, limit_reset: reset } = data

  if (typeof limit !== 'number' || typeof remaining !== 'number') {
    return undefined
  }

  return { usd: limit, remainingUsd: remaining, resets: typeof reset === 'string' }
}
