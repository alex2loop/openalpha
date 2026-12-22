import type { OpenRouterKeyLimit, OpenRouterKeyStatus } from '@/ai/api'
import type { ResolvedConfig } from '@/core/config/resolve'
import { listOpenRouterKeys, readOpenRouterKeyStatus } from '@/ai/api'
import { formatSpendOfCap } from '@/cli/ui/format'
import { BRAND } from '@/core/brand'
import { setEnvCommand } from '@/core/config/operator-errors'
import { MS_PER_DAY } from '@/core/utils/time'
import { t } from '@/i18n'
import { formatInstant } from '@/trading/api'

import type { DoctorFinding } from './commands/doctor/types'

/** One finding per OpenRouter key the config uses: `fail` for a refused key, `warn` for one that is
 *  about to expire or has nearly spent its limit. Throws when OpenRouter cannot be asked. */
export async function readKeyFindings(
  config: ResolvedConfig,
  signal: AbortSignal
): Promise<readonly DoctorFinding[]> {
  return await Promise.all(
    listOpenRouterKeys(config).map(async ({ env, apiKey }) =>
      toKeyFinding(config, env, await readOpenRouterKeyStatus(apiKey, signal))
    )
  )
}

/** The same findings for a command the operator is reading: a failed read is a line of its own. */
export async function describeKeys(
  config: ResolvedConfig,
  signal: AbortSignal
): Promise<readonly DoctorFinding[]> {
  try {
    return await readKeyFindings(config, signal)
  } catch {
    return [{ status: 'warn', detail: t(config.locale.language, 'cli.openRouterKeyUnreadable') }]
  }
}

function toKeyFinding(
  config: ResolvedConfig,
  env: string,
  status: OpenRouterKeyStatus
): DoctorFinding {
  const locale = config.locale.language
  const renew = t(locale, 'cli.openRouterKeyRenew', {
    command: setEnvCommand(env),
    brand: BRAND.name,
  })

  if (status.kind === 'refused') {
    return {
      status: 'fail',
      detail: `${t(locale, 'cli.openRouterKeyRefused', { env })} ${renew}`,
    }
  }

  const advice = [
    ...(isLimitLow(status.limit, config.budget.softWarnRatio)
      ? [t(locale, 'cli.openRouterKeyRaise')]
      : []),
    ...(isExpiring(status.expiresAt, config.notices.keyExpiryDays) ? [renew] : []),
  ]

  return {
    status: advice.length === 0 ? 'ok' : 'warn',
    detail: [formatKeyLine(config, env, status), ...advice].join(' '),
  }
}

function formatKeyLine(
  config: ResolvedConfig,
  env: string,
  status: Extract<OpenRouterKeyStatus, { readonly kind: 'active' }>
): string {
  const { language: locale, timezone } = config.locale
  const { limit, expiresAt } = status

  return t(locale, 'cli.openRouterKeyLine', {
    env,
    usage:
      limit === undefined
        ? t(locale, 'cli.openRouterKeyNoLimit')
        : t(locale, 'cli.openRouterKeyUsed', {
            spent: formatSpendOfCap(locale, limit.usd - limit.remainingUsd, limit.usd),
          }),
    expiry:
      expiresAt === undefined
        ? t(locale, 'cli.openRouterKeyNoExpiry')
        : t(locale, 'cli.openRouterKeyExpires', {
            expires: formatInstant(locale, expiresAt, timezone),
          }),
  })
}

/** A limit that resets comes back by itself, so only one spent for good is worth a warning. */
function isLimitLow(limit: OpenRouterKeyLimit | undefined, warnRatio: number): boolean {
  return (
    limit !== undefined && !limit.resets && limit.usd - limit.remainingUsd >= limit.usd * warnRatio
  )
}

function isExpiring(expiresAt: number | undefined, warnDays: number): boolean {
  return warnDays > 0 && expiresAt !== undefined && expiresAt - Date.now() <= warnDays * MS_PER_DAY
}
