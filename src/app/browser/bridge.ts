import type { BrowserKeyring } from '@/app/browser/keys'
import type { BrowserRoot, OpenedRoot } from '@/app/browser/root'
import type { ApiError } from '@/app/server/wire/errors'
import type { ClientFrame } from '@/app/server/wire/socket'
import type { DbOpenOutcome, WorkerCall, WorkerReply } from '@/app/server/wire/worker'
import type { FrameSink } from '@/app/server/ws/frame-sink'
import type { ResolvedConfig } from '@/core/config/resolve'
import type { Logger } from '@/core/logging/logger'
import type { Locale } from '@/core/types/locale'
import { type DbFileVerdict, toDbFileVerdict, toRollbackJournal } from '@/app/browser/db-file'
import { findMissingKeyProvider } from '@/app/browser/keys'
import { renderModelKeyNeeded, researchRefusalOf } from '@/app/browser/research-gate'
import { openBrowserRoot, restoreDatabase } from '@/app/browser/root'
import { handleHttp } from '@/app/server/http/dispatch'
import { clearScreenCache } from '@/app/server/routes/screen-cache'
import { API_ERROR_STATUS } from '@/app/server/wire/errors'
import { closeChatClient, followChatBus } from '@/app/server/ws/chat-client'
import { handleChatFrame } from '@/app/server/ws/frames'
import { toLaneTag } from '@/app/server/ws/runs'
import { commandHeadOf, RESEARCH_COMMAND } from '@/commands/api'
import { formatErrForLog } from '@/core/security/credentials'
import { t } from '@/i18n'
import { StorageFullError } from '@/persistence/api'

/** A request reaches the same route table the daemon serves; only the host of its URL is made up. */
const REQUEST_ORIGIN = 'http://worker.invalid'

const VERDICT_OUTCOME: Record<Exclude<DbFileVerdict, 'ok'>, DbOpenOutcome> = {
  invalid: 'invalid',
  'newer-schema': 'newer-schema',
  'from-installed': 'from-installed',
  failed: 'failed',
}

/** What a started worker holds between calls. `root` is absent until `start` opens the database and
 *  again after the page is told it lost it. */
interface BridgeState {
  root?: BrowserRoot | undefined
  stopFeed?: (() => void) | undefined
  locale: Locale
  /** The last lifecycle operation; the next one waits on it. Replaced, never appended to. */
  tail: Promise<void>
  /** One per request in flight, keyed by the page's id and removed when the request settles. */
  readonly controllers: Map<string, AbortController>
}

interface BridgeContext {
  readonly post: (reply: WorkerReply) => void
  readonly keyring: BrowserKeyring
  readonly logger: Logger
  readonly wasmUrl: string
  readonly state: BridgeState
}

export function createBridgeContext(
  options: Pick<BridgeContext, 'post' | 'keyring' | 'logger' | 'wasmUrl'> & { locale: Locale }
): BridgeContext {
  const state: BridgeState = {
    locale: options.locale,
    tail: Promise.resolve(),
    controllers: new Map(),
  }

  return {
    post: options.post,
    keyring: options.keyring,
    logger: options.logger,
    wasmUrl: options.wasmUrl,
    state,
  }
}

/** One message from the page. Never rejects: a call that fails is answered or logged, so a worker
 *  with a bad call keeps serving the good ones. */
export async function handleWorkerCall(call: WorkerCall, ctx: BridgeContext): Promise<void> {
  try {
    await dispatchCall(call, ctx)
  } catch (err: unknown) {
    ctx.logger.error('browser.call_failed', { kind: call.kind, err: formatErrForLog(err) })
  }
}

async function dispatchCall(call: WorkerCall, ctx: BridgeContext): Promise<void> {
  const { state } = ctx

  switch (call.kind) {
    case 'start':
      ctx.keyring.update(call.keys)

      return enqueue(state, async () => {
        state.locale = call.locale

        await start(ctx, call.steal)
      })
    case 'keys':
      ctx.keyring.update(call.keys)

      return
    case 'locale':
      // The config the engine runs on is frozen at start, so a new language is a new start.
      return enqueue(state, async () => {
        state.locale = call.locale

        if (state.root !== undefined) {
          await start(ctx, false)
        }
      })
    case 'wake':
      // No root yet, or one just released: the start that follows runs its own first pass.
      state.root?.wake()

      return
    case 'http':
      return serveHttp(ctx, call)
    case 'frame':
      return serveFrame(ctx, call.frame)
    case 'export-db':
      return enqueue(state, () => serveExport(ctx, call.id))
    case 'open-db':
      return enqueue(state, () => serveOpen(ctx, call.id, new Uint8Array(call.bytes)))
    case 'abort':
      // An id nobody holds (settled, or never sent) is ignored.
      state.controllers.get(call.id)?.abort()

      return
    default: {
      const exhaustive: never = call
      return exhaustive
    }
  }
}

// Lifecycle operations run one at a time, so a restart tears the old root down fully before the
// new one asks for the lock, and a second start never meets the first one's lock.
function enqueue(state: BridgeState, operation: () => Promise<void>): Promise<void> {
  const next = state.tail.then(operation)

  state.tail = next.catch(() => undefined)

  return next
}

async function start(ctx: BridgeContext, steal: boolean): Promise<void> {
  await serve(ctx, await openRoot(ctx, steal))
}

async function openRoot(ctx: BridgeContext, steal: boolean): Promise<OpenedRoot> {
  const { state } = ctx

  await releaseRoot(state, ctx.logger)

  return openBrowserRoot({
    locale: state.locale,
    steal,
    keyring: ctx.keyring,
    logger: ctx.logger,
    wasmUrl: ctx.wasmUrl,
    broadcast: (event) => ctx.post({ kind: 'frame', frame: { type: 'wire_event', ...event } }),
  })
}

async function serve(ctx: BridgeContext, opened: OpenedRoot): Promise<void> {
  const { state } = ctx

  if (opened.kind === 'refused') {
    ctx.post({ kind: 'refused', reason: opened.reason })

    return
  }

  const { root } = opened

  state.root = root
  state.stopFeed = followChatBus({ sink: createSink(ctx), client: root.chat })
  watchLoss(ctx, root)
  ctx.post({ kind: 'ready', capabilities: root.capabilities })
}

// Another tab took the database: this one stops serving and says so; nothing it held is lost.
function watchLoss(ctx: BridgeContext, root: BrowserRoot): void {
  root.lost
    .then(() =>
      enqueue(ctx.state, async () => {
        if (ctx.state.root === root) {
          await releaseRoot(ctx.state, ctx.logger)
          ctx.post({ kind: 'refused', reason: 'taken-over' })
        }
      })
    )
    .catch((err: unknown) => {
      ctx.logger.error('browser.loss_handling_failed', { err: formatErrForLog(err) })
    })
}

// Cleanup logs and goes on: a failure here must not stop the next start from opening the lock.
async function releaseRoot(state: BridgeState, logger: Logger): Promise<void> {
  const { root, stopFeed } = state

  state.root = undefined
  state.stopFeed = undefined
  clearScreenCache()

  for (const controller of state.controllers.values()) {
    controller.abort()
  }

  try {
    stopFeed?.()

    if (root !== undefined) {
      closeChatClient(root.chat)
      await root.close()
    }
  } catch (err: unknown) {
    logger.error('browser.release_failed', { err: formatErrForLog(err) })
  }
}

async function serveHttp(
  ctx: BridgeContext,
  call: Extract<WorkerCall, { readonly kind: 'http' }>
): Promise<void> {
  const { root, controllers } = ctx.state

  if (root === undefined) {
    ctx.post(errorReply(call.id, 'unavailable'))

    return
  }

  // An id already in flight belongs to that request: answering it would settle the wrong caller.
  if (controllers.has(call.id)) {
    ctx.logger.warn('browser.http_duplicate_id', { path: call.path })

    return
  }

  const controller = new AbortController()

  controllers.set(call.id, controller)

  try {
    const response = await handleHttp(buildRequest(call, controller.signal), root.route)

    ctx.post({ kind: 'http', id: call.id, status: response.status, body: await response.text() })
  } catch (err: unknown) {
    ctx.logger.error('browser.http_failed', { path: call.path, err: formatErrForLog(err) })
    ctx.post(errorReply(call.id, 'internal'))
  } finally {
    controllers.delete(call.id)
  }
}

// On the lifecycle queue, so the read never meets a start or a restart half-done; the database
// serializes it behind its own statements.
async function serveExport(ctx: BridgeContext, id: string): Promise<void> {
  const { root } = ctx.state
  let bytes: ArrayBuffer | null = null

  try {
    const file = await root?.files.exportBytes()

    bytes = file === undefined ? null : toArrayBuffer(file)
  } catch (err: unknown) {
    ctx.logger.error('browser.db_export_failed', { err: formatErrForLog(err) })
  }

  ctx.post({ kind: 'db-exported', id, bytes })
}

// A file is judged in a scratch copy first; only a good one is swapped in, and then the engine
// starts again over it, the way a locale change does. A refusal, a failed swap or a start that
// cannot serve the new file leaves the database and the engine as they were. The old content goes
// back before the page hears anything, so a file that does not start never reads as a refusal.
async function serveOpen(ctx: BridgeContext, id: string, bytes: Uint8Array): Promise<void> {
  const { outcome, previous, swapFailed } = await replaceDatabase(ctx, bytes)
  let final = outcome

  if (previous !== undefined) {
    const opened = await openRoot(ctx, false)

    if (opened.kind === 'opened') {
      await serve(ctx, opened)
    } else {
      await restoreOld(ctx, previous)
      final = 'failed'
    }
  } else if (swapFailed === true) {
    // The swap may have left the connection closed and the storage sealed: start over the file as
    // it now is rather than keep serving through that handle.
    await start(ctx, false)
  }

  ctx.post({ kind: 'db-opened', id, outcome: final })
}

interface Replacement {
  readonly outcome: DbOpenOutcome
  /** The content the swap replaced; present only when the swap happened. */
  readonly previous?: Uint8Array
  /** The swap itself threw, so the root's connection cannot be trusted. */
  readonly swapFailed?: true
}

async function replaceDatabase(ctx: BridgeContext, bytes: Uint8Array): Promise<Replacement> {
  const { root } = ctx.state

  if (root === undefined) {
    return { outcome: 'failed' }
  }

  const file = toRollbackJournal(bytes)
  const verdict = await toDbFileVerdict(root.files, file, ctx.logger)

  if (verdict !== 'ok') {
    return { outcome: VERDICT_OUTCOME[verdict] }
  }

  try {
    return { outcome: 'opened', previous: await root.files.replaceWith(file) }
  } catch (err: unknown) {
    ctx.logger.error('browser.db_open_failed', { err: formatErrForLog(err) })

    return {
      outcome: err instanceof StorageFullError ? 'storage-full' : 'failed',
      swapFailed: true,
    }
  }
}

// The new file did not start: the old content goes back and the old database starts again.
async function restoreOld(ctx: BridgeContext, previous: Uint8Array): Promise<void> {
  try {
    if (!(await restoreDatabase(ctx, previous))) {
      ctx.logger.error('browser.db_restore_locked', {})
    }
  } catch (err: unknown) {
    ctx.logger.error('browser.db_restore_failed', { err: formatErrForLog(err) })
  }

  await start(ctx, false)
}

// The engine's export is a fresh copy nobody else holds, so an exactly sized one is handed over
// as it is; a view into a larger or shared buffer is copied.
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const { buffer } = bytes

  if (
    buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === buffer.byteLength
  ) {
    return buffer
  }

  return bytes.slice().buffer
}

function buildRequest(
  call: Extract<WorkerCall, { readonly kind: 'http' }>,
  signal: AbortSignal
): Request {
  // The page's request already carries its content-type (a string body always gets one), so the
  // headers go through as sent.
  const init: RequestInit = {
    method: call.method,
    signal,
    headers: call.headers,
    ...(call.body === undefined ? {} : { body: call.body }),
  }

  return new Request(new URL(call.path, REQUEST_ORIGIN).toString(), init)
}

function errorReply(id: string, code: 'unavailable' | 'internal'): WorkerReply {
  return {
    kind: 'http',
    id,
    status: API_ERROR_STATUS[code],
    body: JSON.stringify({ error: { code } } satisfies ApiError),
  }
}

async function serveFrame(ctx: BridgeContext, frame: ClientFrame): Promise<void> {
  const { root } = ctx.state

  if (frame.type === 'hello') {
    return
  }

  const sink = createSink(ctx)

  // The database is reopening: a line sent now would otherwise vanish and leave the page waiting.
  if (root === undefined) {
    if (frame.type === 'chat' || frame.type === 'steer') {
      refuse(sink, frame, t(ctx.state.locale, 'ui.office.error.unavailable'))
    }

    return
  }

  if (frame.type === 'chat' || frame.type === 'steer') {
    const refusal = keyRefusalOf(ctx, frame.message, root.app.config)

    if (refusal !== undefined) {
      refuse(sink, frame, refusal)

      return
    }
  }

  await handleChatFrame(frame, sink, root.chat)
}

/** A steer belongs to a turn still running, which the refusal must not end. */
function refuse(
  sink: FrameSink,
  frame: Extract<ClientFrame, { readonly type: 'chat' | 'steer' }>,
  text: string
): void {
  if (frame.type === 'steer') {
    sink.send({ type: 'chat', kind: 'steer_dropped', text, ...toLaneTag(frame.id) })

    return
  }

  sink.send({
    type: 'chat',
    kind: 'error',
    code: 'unavailable',
    message: text,
    ...toLaneTag(frame.id),
  })
}

// A line that calls the model with no key would fail, and `/research` with no search key would
// plan a run whose every search comes back empty, so each is answered here, before any call. Other
// commands read local data.
function keyRefusalOf(
  ctx: BridgeContext,
  message: string,
  config: ResolvedConfig
): string | undefined {
  const { keyring, state } = ctx

  if (isResearchLine(message)) {
    return researchRefusalOf(keyring, config, state.locale)
  }

  if (message.trim().startsWith('/')) {
    return undefined
  }

  const missing = findMissingKeyProvider(keyring.env(), config)

  return missing === undefined ? undefined : renderModelKeyNeeded(state.locale, missing)
}

function isResearchLine(message: string): boolean {
  return commandHeadOf(message.trim()) === RESEARCH_COMMAND
}

/** Where a run's frames go: to the page, until the worker no longer holds a database to run on. */
function createSink(ctx: BridgeContext): FrameSink {
  return {
    send: (frame) => ctx.post({ kind: 'frame', frame }),
    get closed(): boolean {
      return ctx.state.root === undefined
    },
  }
}
