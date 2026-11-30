import type { TickSizePolicy } from '@/trading/kernel/instrument'

export type TickRounding = 'nearest' | 'down' | 'up'

// Binary division leaves a price a hair under its own tick multiple; the tolerance keeps a
// directional round from stepping a whole tick away for a value that is already on the grid.
const TICK_STEP_EPSILON = 1e-9
const MAXIMUM_TICK_DECIMALS = 12

export function roundToTick(price: number, policy: TickSizePolicy, rounding: TickRounding): number {
  const tick = tickSizeFor(price, policy)

  if (!(tick > 0)) {
    return price
  }

  const steps = price / tick
  const rounded = roundSteps(steps, rounding)

  // Multiplying back reintroduces binary drift, so the result is snapped to the tick's own
  // decimal precision instead of being handed on as 49.900000000000006.
  return Number((rounded * tick).toFixed(tickDecimals(tick)))
}

/** Tiered bands are ordered low to high; the open-ended band applies above every stated ceiling. */
export function tickSizeFor(price: number, policy: TickSizePolicy): number {
  for (const band of policy.bands) {
    if (band.maximumPriceExclusive === undefined || price < band.maximumPriceExclusive) {
      return band.tickSize
    }
  }

  return policy.bands[policy.bands.length - 1]?.tickSize ?? 0
}

function roundSteps(steps: number, rounding: TickRounding): number {
  if (rounding === 'nearest') {
    return Math.round(steps)
  }

  return rounding === 'down'
    ? Math.floor(steps + TICK_STEP_EPSILON)
    : Math.ceil(steps - TICK_STEP_EPSILON)
}

function tickDecimals(tick: number): number {
  const [mantissa, exponent] = tick.toExponential().split('e')
  const fractionDigits = (mantissa?.split('.')[1] ?? '').length

  return Math.min(MAXIMUM_TICK_DECIMALS, Math.max(0, fractionDigits - Number(exponent ?? '0')))
}
