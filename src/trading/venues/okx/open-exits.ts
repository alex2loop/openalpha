import type { OpenExit } from '@/trading/kernel/venue/spot-adapter'
import type { OkxRow, OkxTransportDeps } from '@/trading/venues/okx/transport'
import { isHashedClientOrderId } from '@/trading/venues/client-order-id'
import { optionalNumber } from '@/trading/venues/okx/receipt'
import { SELL_SIDE, TP_SL_ORDER_KINDS, walkPendingAlgo } from '@/trading/venues/okx/stops'
import { CLIENT_ORDER_ID_LENGTH } from '@/trading/venues/okx/transport'

/** The live trigger orders placed under this tree's client id shape. */
export async function listOpenExits(
  deps: OkxTransportDeps,
  signal: AbortSignal
): Promise<readonly OpenExit[]> {
  const rows = await walkPendingAlgo(deps, TP_SL_ORDER_KINDS, signal)

  return rows.flatMap((row) => {
    const exit = toOpenExit(row)

    return exit === undefined ? [] : [exit]
  })
}

function toOpenExit(row: OkxRow): OpenExit | undefined {
  const { algoId, algoClOrdId, instId } = row

  if (
    row.side !== SELL_SIDE ||
    !algoId ||
    !instId ||
    !algoClOrdId ||
    !isHashedClientOrderId(algoClOrdId, CLIENT_ORDER_ID_LENGTH)
  ) {
    return undefined
  }

  const takeProfit = optionalNumber(row.tpTriggerPx, 0)
  const stopLoss = optionalNumber(row.slTriggerPx, 0)

  return {
    symbol: instId,
    exitId: algoId,
    exitClientId: algoClOrdId,
    size: optionalNumber(row.sz, 0),
    ...(takeProfit > 0 ? { takeProfit } : {}),
    ...(stopLoss > 0 ? { stopLoss } : {}),
  }
}
