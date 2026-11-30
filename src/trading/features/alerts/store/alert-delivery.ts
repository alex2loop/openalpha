import type { LeaseToken } from '@/trading/features/alerts/types'
import type { DeliveryErrorCode } from '@/trading/kernel/caveat'
import type { AlertId } from '@/trading/kernel/operator/alert'
import type { StoreDeps } from '@/trading/kernel/store/store-row'
import { assertNotAborted } from '@/core/errors'

export interface MarkFiredOptions {
  readonly alertId: AlertId
  readonly leaseToken: LeaseToken
  readonly firedAt: number
  readonly signal: AbortSignal
}

export interface DeferAlertOptions {
  readonly alertId: AlertId
  readonly leaseToken: LeaseToken
  readonly nextDueAt: number
  readonly errorCode: DeliveryErrorCode
  readonly signal: AbortSignal
}

export interface DisableClaimedAlertOptions {
  readonly alertId: AlertId
  readonly leaseToken: LeaseToken
  readonly disabledAt: number
  readonly errorCode: DeliveryErrorCode
  readonly signal: AbortSignal
}

export interface ReleaseAlertOptions {
  readonly alertId: AlertId
  readonly leaseToken: LeaseToken
  readonly now: number
  readonly wasAttempted: boolean
}

/** Every post-claim transition carries `AND lease_token = ?`: a stale worker whose lease expired
 *  and was re-claimed writes nothing and gets `false`, so it cannot overwrite the newer claim. */
export async function markFired(deps: StoreDeps, options: MarkFiredOptions): Promise<boolean> {
  assertNotAborted(options.signal)

  const p = deps.dialect.param
  const result = await deps.db.execute(
    `UPDATE alerts SET state = 'fired', fired_at = ${p(1)}, lease_token = NULL, ` +
      `lease_until = NULL ` +
      `WHERE id = ${p(2)} AND state = 'delivering' AND lease_token = ${p(3)}`,
    [options.firedAt, options.alertId, options.leaseToken]
  )

  return result.changes === 1
}

/** The claim already incremented `attempts`; deferring must not count the same try twice. */
export async function deferDelivery(deps: StoreDeps, options: DeferAlertOptions): Promise<boolean> {
  assertNotAborted(options.signal)

  const p = deps.dialect.param
  const result = await deps.db.execute(
    `UPDATE alerts SET state = 'triggered', next_due_at = ${p(1)}, last_error_code = ${p(2)}, ` +
      `lease_token = NULL, lease_until = NULL ` +
      `WHERE id = ${p(3)} AND state = 'delivering' AND lease_token = ${p(4)}`,
    [options.nextDueAt, options.errorCode, options.alertId, options.leaseToken]
  )

  return result.changes === 1
}

/** Gives up the claimed row for good, with the code that marks it exhausted. */
export async function disableClaimed(
  deps: StoreDeps,
  options: DisableClaimedAlertOptions
): Promise<boolean> {
  assertNotAborted(options.signal)

  const p = deps.dialect.param
  const result = await deps.db.execute(
    `${buildDisableUpdate(p)} ` +
      `WHERE id = ${p(3)} AND state = 'delivering' AND lease_token = ${p(4)}`,
    [options.disabledAt, options.errorCode, options.alertId, options.leaseToken]
  )

  return result.changes === 1
}

export async function release(deps: StoreDeps, options: ReleaseAlertOptions): Promise<boolean> {
  const p = deps.dialect.param
  const result = await deps.db.execute(
    `UPDATE alerts SET state = 'triggered', next_due_at = ${p(1)}, attempts = attempts - ${p(2)}, ` +
      'lease_token = NULL, lease_until = NULL ' +
      `WHERE id = ${p(3)} AND state = 'delivering' AND lease_token = ${p(4)}`,
    [options.now, options.wasAttempted ? 0 : 1, options.alertId, options.leaseToken]
  )

  return result.changes === 1
}

/** The update both disables share, so an operator's and a spent delivery's row read alike. Its
 *  params are 1 (`disabled_at`) and 2 (`last_error_code`). */
export function buildDisableUpdate(p: StoreDeps['dialect']['param']): string {
  return (
    `UPDATE alerts SET state = 'disabled', disabled_at = ${p(1)}, last_error_code = ${p(2)}, ` +
    'lease_token = NULL, lease_until = NULL, next_due_at = NULL'
  )
}
