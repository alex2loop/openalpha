import type { OkxRow, OkxTransportDeps } from '@/trading/venues/okx/transport'
import { OrderError } from '@/trading/features/order/types'
import { optionalNumber } from '@/trading/venues/okx/receipt'
import { privateRequest, SPOT_INST_TYPE } from '@/trading/venues/okx/transport'

const ALGO_PENDING_PATH = '/api/v5/trade/orders-algo-pending'
const TRAILING_STOP_KIND = 'move_order_stop'
// The two kinds the app's TP/SL and OCO screens place, in the one combination the endpoint accepts
// in a single call; a trailing stop is its own kind and needs a call of its own. A plain trigger
// order is left out: without the price beside it, a sell trigger cannot be told from a take-profit.
export const TP_SL_ORDER_KINDS = 'conditional,oco'
const STOP_ORDER_KINDS = Object.freeze([TP_SL_ORDER_KINDS, TRAILING_STOP_KIND] as const)
export const SELL_SIDE = 'sell'
const PAGE_SIZE = 100
// A walk that has not ended by now is a cursor the venue ignored, not an account with 2,000 exits.
const MAXIMUM_PAGES = 20

/** The size each symbol carries live sell stops on, summed over its orders. A trailing stop is a
 *  stop by kind; a TP/SL or OCO order is one only where it names a stop trigger. */
export async function listStopSizes(
  deps: OkxTransportDeps,
  signal: AbortSignal
): Promise<ReadonlyMap<string, number>> {
  const pages = await Promise.all(
    STOP_ORDER_KINDS.map((ordType) => walkPendingAlgo(deps, ordType, signal))
  )

  const sizes = new Map<string, number>()

  for (const row of pages.flat()) {
    if (row.side === SELL_SIDE && isStop(row) && row.instId) {
      sizes.set(row.instId, (sizes.get(row.instId) ?? 0) + optionalNumber(row.sz, 0))
    }
  }

  return sizes
}

/** Every live trigger order of one kind. OKX lists them without a symbol, newest first, so every
 *  page is walked: a list cut at the first page would call the account clean. */
export async function walkPendingAlgo(
  deps: OkxTransportDeps,
  ordType: string,
  signal: AbortSignal
): Promise<readonly OkxRow[]> {
  const rows: OkxRow[] = []
  let after: string | undefined

  for (let page = 0; page < MAXIMUM_PAGES; page += 1) {
    const batch = await privateRequest(deps, {
      method: 'GET',
      path: ALGO_PENDING_PATH,
      query: {
        instType: SPOT_INST_TYPE,
        ordType,
        limit: String(PAGE_SIZE),
        ...(after === undefined ? {} : { after }),
      },
      signal,
    })

    rows.push(...batch)

    const next = batch.at(-1)?.algoId

    if (batch.length < PAGE_SIZE || next === undefined || next === '') {
      return rows
    }

    // A cursor that does not move repeats one page forever; the list is incomplete, so it refuses
    // rather than returning what it has.
    if (next === after) {
      break
    }

    after = next
  }

  throw new OrderError('order.network', 'the pending trigger orders did not end')
}

function isStop(row: OkxRow): boolean {
  return row.ordType === TRAILING_STOP_KIND || (row.slTriggerPx ?? '') !== ''
}
