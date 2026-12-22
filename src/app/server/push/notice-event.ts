import type { DaemonNoticeKind } from '@/app/events'
import type { WireEvent } from '@/app/server/wire/events'
import type { TradingNotice } from '@/trading/api'
import { APP_SOURCE } from '@/app/server/channel'
import { toInstrumentWire } from '@/app/server/mappers/trading'
import { WIRE_NORMALIZERS } from '@/app/server/ws/wire-events'
import { outcomeVerdictOf, parseExitLevel } from '@/trading/api'

type Payload = TradingNotice['payload']
type AlertPayload = Extract<Payload, { readonly kind: 'price-alert' | 'exit-alert' }>

function alertEvent(payload: AlertPayload, text: string): WireEvent {
  const { alert } = payload
  const level = payload.kind === 'exit-alert' ? parseExitLevel(alert.origin) : null

  return {
    v: 1,
    kind: level === 'stop' ? 'stop_breached' : 'alert_fired',
    weight: level === 'stop' ? 'interrupt' : 'nudge',
    wake: true,
    source: APP_SOURCE,
    note: text,
    alert: {
      alertId: alert.id,
      instrument: toInstrumentWire(alert.instrument),
      condition: alert.condition,
      threshold: alert.threshold,
      observedPrice: alert.observedPrice,
      ...(level === null ? {} : { level }),
    },
  }
}

function moverEvent(
  payload: Extract<Payload, { readonly kind: 'screener-alert' }>,
  text: string
): WireEvent {
  const { alert, session } = payload

  return {
    v: 1,
    kind: 'mover',
    weight: 'nudge',
    source: APP_SOURCE,
    note: text,
    mover: {
      instrument: toInstrumentWire(alert.instrument),
      condition: alert.condition,
      observedPrice: alert.observedPrice,
      ...(session === undefined ? {} : { movePct: session.movePct }),
      ...(session?.benchmark === undefined ? {} : { benchmark: { ...session.benchmark } }),
    },
  }
}

/** The operator's own call is a nudge from the app; an own agent's focus call is quiet, named by
 *  the agent, for the page feed alone. */
export function toCallScoredEvent(
  payload: Extract<Payload, { readonly kind: 'call-scored' }>,
  text: string,
  agentId?: string
): WireEvent {
  const { benchmark } = payload

  return {
    v: 1,
    kind: 'call_scored',
    weight: agentId === undefined ? 'nudge' : 'quiet',
    source: agentId === undefined ? APP_SOURCE : { ...APP_SOURCE, agentId },
    note: text,
    call: {
      suggestionId: payload.suggestionId,
      ticker: payload.instrument.ticker,
      market: payload.instrument.market,
      action: payload.action,
      status: payload.status,
      verdict: outcomeVerdictOf(payload),
      returnPct: payload.returnPct,
      ...(benchmark === undefined
        ? {}
        : { benchmark: { ticker: benchmark.instrument.ticker, returnPct: benchmark.returnPct } }),
      focusKey: payload.focusKey,
      day: payload.day,
    },
  }
}

/** A notice that asks for the operator (a delivery turned off, a restated series, news on a
 *  holding). Its kind rides along so a page can place it; a held name and an index move carry what
 *  the page pins it on. */
function noticeEvent(payload: Payload, text: string): WireEvent {
  return {
    v: 1,
    kind: 'notice',
    weight: 'nudge',
    source: APP_SOURCE,
    note: text,
    noticeKind: payload.kind,
    ...(payload.kind === 'held-news'
      ? {
          instrument: toInstrumentWire(payload.instrument),
        }
      : {}),
    ...(payload.kind === 'index-drop' ? { movePct: payload.movePct } : {}),
  }
}

/** A typed notice becomes its own event; anything else still reaches the app as the text a chat
 *  would have got, so no notice is lost for want of a dedicated kind. A filled exit is the one
 *  notice with no event of its own: the fill listener sends `order_filled` for every fill, and a
 *  second event for the same sale would show it twice. */
export function toWireEvent(message: {
  readonly text: string
  readonly notice?: TradingNotice
  readonly daemonNotice?: DaemonNoticeKind
}): WireEvent | undefined {
  if (message.daemonNotice !== undefined) {
    return WIRE_NORMALIZERS.daemon_notice({
      text: message.text,
      at: Date.now(),
      kind: message.daemonNotice,
    })
  }

  const payload = message.notice?.payload

  // A result with no typed notice is a scheduled run's: it pops up once and the bell keeps it.
  if (payload === undefined) {
    return {
      v: 1,
      kind: 'schedule_result',
      weight: 'sneak',
      source: APP_SOURCE,
      note: message.text,
    }
  }

  switch (payload.kind) {
    case 'exit-filled':
      return undefined

    case 'price-alert':
    case 'exit-alert':
      return alertEvent(payload, message.text)

    case 'screener-alert':
      return moverEvent(payload, message.text)

    case 'brief':
      return {
        v: 1,
        kind: 'brief_ready',
        weight: 'nudge',
        source: APP_SOURCE,
        note: message.text,
        brief: { snapshotId: payload.snapshot.id, day: payload.snapshot.asOf },
      }

    case 'call-scored':
      return toCallScoredEvent(payload, message.text)

    default:
      return noticeEvent(payload, message.text)
  }
}
