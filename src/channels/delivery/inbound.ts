import type { FinalAnswer } from '@/channels/delivery/answer'
import type { InboundHandlerDeps } from '@/channels/delivery/types'
import type { ChannelCallbackQuery, InboundMessage } from '@/channels/types'
import type { AgentId, SessionId } from '@/core/ids'
import type { SessionRouteLease } from '@/core/types/session'
import { COMMAND_CALLBACK_ACTION } from '@/channels/delivery/callbacks'
import {
  handleControlCallback,
  handleSessionControl,
  handleTypedChoice,
} from '@/channels/delivery/control'
import { resolveSlashRunRequest, roleOf, type SlashRunRequest } from '@/channels/delivery/slash'
import { commandHeadOf, UPGRADE_CHAT_COMMAND } from '@/commands/api'
import { observe } from '@/core/events'
import { agentId as brandAgentId, DEFAULT_AGENT_ID } from '@/core/ids'
import { formatErrForLog } from '@/core/security/credentials'
import { isEntryAgent } from '@/engine/api'

import '@/channels/events'

const SLASH_PREFIX = '/'

export interface InboundHandler {
  handleMessage(msg: InboundMessage): Promise<void>
  handleCallback(query: ChannelCallbackQuery): Promise<void>
  /** Sends the final message of a run that finished but could not deliver it. Never runs the agent. */
  redeliver(answer: FinalAnswer): Promise<void>
  dispose(): void
}

interface ResolveRunRequestOptions {
  readonly deps: InboundHandlerDeps
  readonly msg: InboundMessage
  readonly sessionId: Parameters<typeof resolveSlashRunRequest>[0]['sessionId']
  readonly routeLease: Parameters<typeof resolveSlashRunRequest>[0]['route']
}

export function createInboundHandler(deps: InboundHandlerDeps): InboundHandler {
  observe(deps.bus, 'chat_session_reset', {
    signal: deps.signal,
    fn: (event) => {
      if (event.channel === deps.channelId) {
        deps.slashRuns.abortChat(event.chatId)
      }
    },
  })

  return {
    handleMessage: (msg) => route(deps, msg),
    handleCallback: (query) => routeCallback(deps, query),
    redeliver: (answer) => deps.redeliver(answer),
    dispose: () => deps.slashRuns.abortAll(),
  }
}

/** A button tap is untrusted input - a client may send any `callback_data` - so a command payload
 *  re-enters the path a typed message takes rather than reaching a handler directly: the same
 *  admission, the same role gate, the same rate window, the same session. */
async function routeCallback(deps: InboundHandlerDeps, query: ChannelCallbackQuery): Promise<void> {
  const text = commandOf(query)

  if (text === null) {
    await handleControlCallback(deps, query)

    return
  }

  await route(deps, {
    channel: deps.channelId,
    chatId: query.chatId ?? '',
    userId: query.from,
    text,
    messageId: callbackMessageId(query),
    tapId: query.id,
    receivedAt: Date.now(),
    ...(query.isGroup === undefined ? {} : { isGroup: query.isGroup }),
    // A tap is addressed to the bot by construction; it is the bot's own keyboard.
    addressedToBot: true,
  })
}

/** The message id an exchange started by this tap is filed under. */
export function callbackMessageId(query: ChannelCallbackQuery): string {
  return query.messageId ?? query.id
}

/** The command a `cmd:` payload names, or `null` for anything else - including a payload that does
 *  not name a command at all, which a control handler answers for. */
function commandOf(query: ChannelCallbackQuery): string | null {
  if (query.chatId === undefined || !query.data.startsWith(COMMAND_CALLBACK_ACTION)) {
    return null
  }

  const text = query.data.slice(COMMAND_CALLBACK_ACTION.length).trim()

  return text.startsWith(SLASH_PREFIX) ? text : null
}

async function route(deps: InboundHandlerDeps, msg: InboundMessage): Promise<void> {
  // Before the mention rule: a code minted in this chat is addressed to the bot by construction.
  if (await handleTypedChoice(deps, msg)) {
    return
  }

  if (msg.isGroup && deps.settings.requireMention && !msg.addressedToBot) {
    return
  }

  if (await deps.gate.operatorCommand(msg)) {
    return
  }

  if ((await deps.gate.admit(msg)) !== 'admit') {
    return
  }

  await offerOperatorNotice(deps, msg)

  const routeLease = await deps.sessionQueue.acquireRoute({
    channel: deps.channelId,
    chatId: msg.chatId,
    userId: msg.userId,
  })

  try {
    const sessionId = await deps.gate.activeSessionId(msg.chatId, msg.userId)
    const request = await resolveRunRequest({ deps, msg, sessionId, routeLease })

    if (request === null) {
      return
    }

    // A plain message lands in the session's active run at its next turn boundary; only when no
    // run accepts it does it queue as a new exchange. Slash commands and replies always queue: a
    // steered message carries its text only, so a reply would lose the message it answers.
    if (
      !isSlashLine(msg.text) &&
      msg.replyTo === undefined &&
      deps.runRegistry.steer(sessionId, msg.chatId, request.text)
    ) {
      return
    }

    await enqueueRequest(deps, { msg, sessionId, request, routeLease })
  } finally {
    routeLease.release()
  }
}

interface EnqueueInput {
  readonly msg: InboundMessage
  readonly sessionId: SessionId
  readonly request: SlashRunRequest
  readonly routeLease: SessionRouteLease
}

async function enqueueRequest(deps: InboundHandlerDeps, input: EnqueueInput): Promise<void> {
  const { msg, sessionId, request, routeLease } = input
  const agentId = request.agentId ?? (await resolveAgentId(deps, msg.chatId))
  const receipt = deps.queue.enqueueInbound({
    sessionId,
    msg: { ...msg, text: request.text },
    ...(request.typedText === undefined ? {} : { typedText: request.typedText }),
    run: (combined, typedText) =>
      deps.runExchange({
        combined,
        sessionId,
        agentId,
        ...(typedText === undefined ? {} : { typedText }),
      }),
    route: routeLease.register(),
  })

  routeLease.release()
  await receipt
}

/** A reminder never blocks an answer, so a failure to produce or send one is logged and dropped. */
async function offerOperatorNotice(deps: InboundHandlerDeps, msg: InboundMessage): Promise<void> {
  if (
    msg.isGroup === true ||
    roleOf(deps, msg) !== 'operator' ||
    // The answer to /upgrade already carries the notice.
    commandHeadOf(msg.text) === UPGRADE_CHAT_COMMAND
  ) {
    return
  }

  try {
    const text = await deps.operatorNotices.take({ channel: deps.channelId, chatId: msg.chatId })

    if (text !== null) {
      await deps.sendText(msg.chatId, text)
    }
  } catch (err: unknown) {
    deps.logger.warn('channel.operator_notice_failed', {
      channel: deps.channelId,
      err: formatErrForLog(err),
    })
  }
}

async function resolveRunRequest(
  options: ResolveRunRequestOptions
): Promise<SlashRunRequest | null> {
  const { deps, msg, sessionId, routeLease } = options

  // Stopping a run is session control, not a slash command: it works with slash commands off.
  if (await handleSessionControl({ deps, msg, sessionId })) {
    return null
  }

  if (!(deps.settings.slashCommands && isSlashLine(msg.text))) {
    return { text: msg.text }
  }

  return resolveSlashRunRequest({
    deps,
    msg: { ...msg, text: msg.text.trim() },
    sessionId,
    route: routeLease,
    resolveAgentId: (chatId) => resolveAgentId(deps, chatId),
  })
}

function isSlashLine(text: string): boolean {
  return text.trimStart().startsWith(SLASH_PREFIX)
}

async function resolveAgentId(deps: InboundHandlerDeps, chatId: string): Promise<AgentId> {
  const binding = await deps.bindings.get(deps.channelId, chatId)

  if (binding !== null && isEntryAgent(deps.agents.get(binding.agentId))) {
    return binding.agentId
  }

  if (binding !== null) {
    await deps.bindings.remove(deps.channelId, chatId)
    deps.logger.warn('channel.binding_stale', {
      channel: deps.channelId,
      chatId,
      agentId: binding.agentId,
    })
  }

  return deps.settings.agent ? brandAgentId(deps.settings.agent) : DEFAULT_AGENT_ID
}
