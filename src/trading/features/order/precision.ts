import type { ExitLevels, InstrumentLimits } from '@/trading/features/order/types'
import type { OrderSide } from '@/trading/kernel/venue/spot-adapter'
import { OrderError } from '@/trading/features/order/types'
import { roundToStep, STEP_DIGITS } from '@/trading/kernel/instrument'

/** The finest step that arithmetic can settle on, and the floor the ledger's dust epsilon sits
 *  below. A venue quoting finer would round every order to a size nobody asked for and leave
 *  residues the book reads as flat. */
const MINIMUM_STEP = 10 ** -STEP_DIGITS

interface RoundedOrder {
  readonly quantity: number
  readonly limitPrice?: number
}

interface LimitTerms {
  readonly price: number
  readonly side: OrderSide
}

interface RoundInput {
  readonly limits: InstrumentLimits
  readonly quantity: number
  readonly limit?: LimitTerms
}

/** Runs before pricing, before caps and before the operator sees anything, so the drift check, the
 *  notional, the prompt and the submitted `sz` are all the same number. */
export function roundToInstrument(input: RoundInput): RoundedOrder {
  assertStepsRepresentable(input.limits)

  const quantity = roundToStep(input.quantity, input.limits.lotSize, 'down')

  if (quantity < input.limits.minimumSize) {
    throw new OrderError(
      'order.below_minimum',
      `${input.limits.symbol} minimum order size is ${input.limits.minimumSize}`
    )
  }

  // Toward the operator: a buy never pays above the typed limit, a sell never takes below it.
  const limitPrice =
    input.limit === undefined
      ? undefined
      : roundToStep(
          input.limit.price,
          input.limits.tickSize,
          input.limit.side === 'buy' ? 'down' : 'up'
        )

  assertLimitAboveMinimum(input.limits, quantity, limitPrice)

  return { quantity, ...(limitPrice === undefined ? {} : { limitPrice }) }
}

/** `minimumSize` prices the venue's value floor at the last trade, so a limit under it can pass the
 *  size check and still be refused at the exchange. Settled at the step precision, as the venue
 *  multiplies decimals. */
function assertLimitAboveMinimum(
  limits: InstrumentLimits,
  quantity: number,
  limitPrice: number | undefined
): void {
  const { minimumLimitNotional } = limits

  if (limitPrice === undefined || minimumLimitNotional === undefined) {
    return
  }

  if (Number((quantity * limitPrice).toFixed(STEP_DIGITS)) < minimumLimitNotional) {
    throw new OrderError(
      'order.below_minimum',
      `${limits.symbol} minimum order value is ${minimumLimitNotional}`
    )
  }
}

/** A venue refuses a trigger off its price grid, and a coarser grid than the plan's is common. Each
 *  level rounds away from the price, so neither can cross it and fire the moment it rests: the
 *  cost is a stop at most one step wider, which still guards the position a refused one would not. */
export function roundExitLevels(limits: InstrumentLimits, exit: ExitLevels): ExitLevels {
  const stopLoss =
    exit.stopLoss === undefined ? undefined : roundToStep(exit.stopLoss, limits.tickSize, 'down')

  // A stop finer than the tick rounds to zero, which a venue refuses only after the entry filled.
  if (stopLoss !== undefined && !(stopLoss > 0)) {
    throw new OrderError('order.rejected', `${limits.symbol} stop rounds to no price`)
  }

  return {
    ...(exit.takeProfit === undefined
      ? {}
      : { takeProfit: roundToStep(exit.takeProfit, limits.tickSize, 'up') }),
    ...(stopLoss === undefined ? {} : { stopLoss }),
  }
}

/** An exit's size and levels as the venue will see them, refused while its stop leg is under the
 *  venue minimum. */
export function roundExitOrder(
  limits: InstrumentLimits,
  input: { readonly quantity: number; readonly exit: ExitLevels }
): { readonly rounded: RoundedOrder; readonly exit: ExitLevels } {
  const rounded = roundToInstrument({ limits, quantity: input.quantity })
  const exit = roundExitLevels(limits, input.exit)

  assertExitAboveMinimum(limits, rounded.quantity, exit)

  return { rounded, exit }
}

/** A stop leg the venue would refuse is caught before anything is sent: an entry would fill and
 *  then sit unprotected, a standalone exit would reach the exchange as a raw rejection. Refused,
 *  never resized: the size is the operator's call. Judged on the rounded size and price, which are
 *  what the venue sees. */
export function assertExitAboveMinimum(
  limits: InstrumentLimits,
  quantity: number,
  exit: ExitLevels | undefined
): void {
  const { minimumNotional } = limits

  if (exit?.stopLoss === undefined || minimumNotional === undefined) {
    return
  }

  if (quantity * exit.stopLoss < minimumNotional) {
    throw new OrderError('order.exit_below_minimum', 'stop leg below venue minimum')
  }
}

/** Refused rather than rounded: an instrument quoted finer than the arithmetic below can hold would
 *  silently trade a different size, and its residue would sit under the dust epsilon that decides a
 *  position is closed. */
function assertStepsRepresentable(limits: InstrumentLimits): void {
  if (limits.lotSize < MINIMUM_STEP || limits.tickSize < MINIMUM_STEP) {
    throw new OrderError(
      'order.rejected',
      `${limits.symbol} quotes steps finer than ${MINIMUM_STEP}`
    )
  }
}
