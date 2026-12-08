# Channels

For developers adding or changing a channel. Setting one up as an operator? See [Channels](../channels.md).

The engine never learns which channel a message arrived on. A channel answers four questions and gets
out of the way:

- Is this person allowed in?
- Is the message written somewhere durable before we tell the upstream API we have it?
- Is it a slash command, or something for an agent?
- How do I render the answer so it survives this transport?

Everything else (agent loop, command catalog, cost ledger, persistence) sits behind
[src/channels/api.ts](../../../src/channels/api.ts) and is not a channel's business. That line keeps a
new transport cheap and keeps a transport bug away from the ledger.

## Identity and registration

`ChannelId` is a branded, validated string, not a closed union. Build one with `channelId(value)`, so a
new channel never means editing a central list.

[src/channels/registry.ts](../../../src/channels/registry.ts) is the registry, bound as the `channels`
service by `channelsProvider`. It starts with the built-ins (`telegram`, `zalo`, `zalo_personal`), then
merges:

1. executable `ChannelDefinition` contributions from trusted bundled plugins;
2. declarative channel sources from installed plugins, limited to the base definition's
   `safeConfigOverrides`.

A contributed definition needs the registered id and the full definition shape. Invalid definitions and
unsafe declarative overrides are skipped with a scrubbed reason in the log (`channel.definition_skipped`,
`channel.declarative_skipped`). Duplicate executable ids are rejected when plugins merge. Embedders can
also pass definitions through the `channels` option of `boot` ([Extending](./extending.md)).

## Channel definition

```ts
interface ChannelDefinition<T extends ChannelDeliveryConfig = ChannelDeliveryConfig> {
  readonly id: ChannelId
  readonly safeConfigOverrides?: readonly string[]
  readonly apiHosts?: readonly string[]
  resolveConfig(raw: unknown): T
  isEnabled(config: T): boolean
  admission(config: T): ChannelAdmission
  create(config: T, context: ChannelContext): ChannelAdapter
}
```

A definition handles two things: this transport's config and creating the adapter. Generic delivery
settings are normalized once by `resolveChannelSettings`. Declarative plugins may change only the fields
in `safeConfigOverrides`; absent means none. Telegram and Zalo allow `SAFE_DELIVERY_OVERRIDE_FIELDS`
(`markdown`, `mid_stream_updates`, `typing_indicator`, `use_reactions`, `notify_max_per_minute`);
Zalo Personal allows none. `apiHosts` names the hosts its adapter sends to, which `/v1/outbound` lists for a started
channel; it is absent when the transport's hosts are not the channel's own to name.

`createChannel(def)` is the author-time factory. It brands the id, rejects unknown keys and checks the
adapter functions exist.

`create` receives a `ChannelContext`: `logger`, `pollOffsets`, `inbox` (the durable inbox), `env` (injected;
resolve `token_env` against it, never `process.env`) and `dataDir` (write on-disk state here, never under
`$HOME`).

## The adapter contract

```ts
interface ChannelAdapter {
  readonly id: ChannelId
  readonly capabilities: ChannelCapabilities
  readonly renderer: ChannelRenderer
  start(handlers: AdapterHandlers, signal: AbortSignal): Promise<void>
  send(out: ChannelOutbound, options?: { readonly signal?: AbortSignal }): Promise<SentRef>
  dispose(): Promise<void>
  edit?(req: EditRequest): Promise<void>
  chatAction?(chatId: string, action: 'typing'): Promise<void>
  setReaction?(req: ReactionRequest): Promise<void>
}
```

- `start` resolves once the channel is **up**: credentials verified, handlers armed. It does not stay
  pending for the channel's life. The receive loop runs detached and stops on `signal`, so boot fails
  fast on a bad token while a mid-life fault only marks the status unhealthy.
- `dispose` is idempotent and tears down every listener, timer and in-flight call the adapter owns.
- `AdapterHandlers` gives you `onMessage`, `onCallback`, `setStatus`, and optionally `canAdmit` (false
  for a chat or user no admission rule could ever let in; absent means store everything) and
  `commandsForMenu`.
- `renderer` owns markup: `chunk` encodes and splits raw text (escaping before it encodes twice and
  shows up as visible backslashes), `escape` is only for fragments that bypass `chunk`, and
  `normalizeTables` rewrites tables.

A channel declares what it can do, and delivery branches on that, never on the channel's name:

```ts
interface ChannelCapabilities {
  readonly inlineButtons: boolean
  readonly callbackDataMaxBytes?: number
  readonly markdown: 'none' | 'markdownv2'
  readonly typing: boolean
  readonly reactions: boolean
  readonly canEdit: boolean
  readonly maxTextLen: number
}
```

Declare these honestly. Claiming `canEdit` when you cannot is how a live progress line turns into forty
duplicate messages.

A channel with `inlineButtons` must also set `callbackDataMaxBytes` (the most bytes a button's callback
payload may carry); without it the channel is offered typed lines instead of buttons.

### Typed choices

A channel without `inlineButtons` cannot show a keyboard, so `delivery/choices.ts` mints one four-digit
code per button (`/4821`), keyed by chat, and the approval prompt and the plan review append them as
lines. `handleTypedChoice` runs first in `route`, before the mention rule, and turns a live code into
the same `ChannelCallbackQuery` a tap makes, through the same admission (`gate.admitCallback`).
Nothing consumes a code:

- The resolver that owns the prompt answers a repeat "already answered or expired", so an answer it
  did not take (a member who is not the operator, a prompt still landing) leaves the code live.
- Each entry carries the prompt's own `expiresAt`. Past it the code is kept as expired, so an admitted
  operator typing it hears so, while four digits never handed out in that chat pass through as
  ordinary text.
- A new code is never one the chat still remembers, and the LRU bounds memory.

### Button payloads

`callback_data` is `action:rest`. Besides `abort` and the approval and plan decisions, `cmd:` carries a
slash command that a message offered as a button. Telegram caps `callback_data` at 64 bytes
(`TELEGRAM_CALLBACK_DATA_MAX_BYTES`); a longer payload degrades to a text line.

Treat a `cmd:` payload as hostile input: a client can send any `callback_data` it likes. It does not
reach a handler directly. It re-enters the same path a typed message takes, with the same admission,
role gate, rate window and session, using `query.from` as the user and carrying `query.isGroup`. A
payload that names no slash command goes to the control callbacks instead.

## What a message carries

Inbound (`InboundMessage`): `channel`, `chatId`, `userId`, `messageId`, `text`, an epoch-ms `receivedAt`,
and optional `reactionRef`, `isGroup` and `addressedToBot`. Outbound (`ChannelOutbound`): `channel`,
`chatId`, `text`, and optional `replyToMessageId`, `buttons`, `useMarkup`, `silent` and `surfaceText`.
`surfaceText` marks text the trading surface wrote (a trading command's answer, a brief, an alert) as
opposed to a model's reply or a core or plugin command's answer: a plain channel strips exactly the
markers the surface writes (`toPlainText`, the CLI's stripper: bold, quote and the backticks around an
inline command, so a citation keeps its label and a fold keeps its indent) and every other text with the
general markdown stripper, which keeps a link as `label (url)`. A command is the surface's own when it
lists under a `/help` group.

Ids are opaque strings above the adapter. Numeric Telegram ids are normalized to strings before any
admission check, so `12345` and `"12345"` cannot disagree about who you are.

A forwarded message carries text the operator did not write. Before storage that text is wrapped in
`<pasted_content id="...">` tags with a random id, and the chat agent's prompt treats the contents as
data unless the operator's own words ask it to act. The wrapped text does not start with `/`, so a
forwarded command does not run.

## Admission

```ts
interface ChannelAdmission {
  readonly mode: 'allowlist' | 'pairing'
  readonly allowedIds: readonly string[]
  readonly operatorUserIds: readonly string[]
}
```

| Mode | Behavior |
|---|---|
| `allowlist` | Only configured chat or user ids are admitted |
| `pairing` | Configured ids are admitted; unknown chats get a one-time pairing code |

There is no open mode: every admitted chat acts as the single local operator, so an unrestricted channel
would expose that operator's ledger, profile and memory to any sender. Config can also disable a channel
before an admission mode is created.

Telegram pairs when `pairing = true` and defaults to pairing only when no allowlist exists. Zalo reads
`dm_policy = pairing | allowlist | disabled`, defaulting to pairing. Zalo Personal is allowlist only.

Pairing fails closed:

- a configured operator can list, approve, deny or revoke pairings;
- a paired chat cannot pair other chats;
- repeated unknown messages do not mint unlimited codes;
- a storage failure rejects admission;
- pending codes expire under the pairing store's policy.

The API reads the same store: `GET /v1/pairing` lists pending codes and, per channel, at most 200 paired chats in chat id order (`PairingStore.listPaired`, a `LIMIT` in SQL, beside the `LIMIT 2` of `lonePairedChat`), and `DELETE /v1/pairing/:channel/:chatId` calls `revoke`, answering whether anything was revoked.

## From arrival to answer

Polling adapters write the normalized message or callback to the inbox (`InboundInbox`, through
`acceptInbound`) **before** advancing the upstream offset. A crash between the two replays the message; a
crash in the other order would lose it. An update from a chat or user that no admission rule could let in
(`canAdmit` is false) is not stored, so a stranger cannot grow the inbox. Under `pairing` everything is
stored.

The drain then works through the inbox:

- `claimPending` takes a lease on entries; `renewClaims` keeps a live run's lease while an approval
  pauses its deadline.
- `recoverStalled` requeues entries whose lease expired (the run duration cap plus 5 minutes), so a dead
  daemon's work is picked up again.
- A failed attempt retries until `inboxMaxAttempts` (3), then the entry is dead-lettered and logged as
  `channel.inbox_dead_lettered`. A requeued entry carries `retry_at` (10 s, doubling per attempt, capped
  at 5 minutes) and both claim statements skip an entry not yet due, so a network blip does not burn every
  attempt in under a second.

Delivery is at-least-once, but a finished run is never executed twice. When the final write of an answer
fails, the inbox keeps that answer on the entry (`answer`), and the retry sends only the final message,
not the live progress, instead of running the agent and its tools again. A message folded into one reply
with others sends it once; its siblings complete without a reply. Two cases still re-run: the daemon dies
while the final write is in flight, and the answer is too large to keep (over 256 KiB,
`MAX_STORED_ANSWER_CHARS`).

Once admitted:

1. control and pairing commands are handled;
2. slash commands go through the canonical dispatcher;
3. ordinary text is debounced and routed to the selected agent and session;
4. the per-session queue and the daily and monthly budget gates run before anything new executes;
5. stream events update the live response, and the final result is delivered.

Session keys include channel and chat identity, so two transports never share transcript state.

## Sending the answer back

Delivery owns:

- transport-safe escaping and chunking;
- typing and reaction feedback where supported;
- live progress edits when `mid_stream_updates` and `canEdit` are both true;
- slash-command menus where the adapter supports them;
- localized completion and error copy, and the cost footer;
- outbound notification rate and queue bounds (`ChannelSettings`: debounce, edit throttle and queue sizes
  are fixed, `notifyMaxPerMinute` defaults to 3).

A channel never reads raw tool arguments. The engine decides what is safe to show and emits it as
`tool_execution_start` and `tool_progress` events, so no adapter has to be trusted with a shell
command's text.

### What the bot remembers it sent

Each channel runtime keeps a bounded in-memory map from `(chat, message id)` to the kind of thing the
bot sent there: an answer chunk (and whether the run footer is on it) or a notice (and its label). It
holds ids, kinds and labels, never message text, it holds up to 2,000 entries, and it is gone after a
restart. A message that is not in the map, whether pushed out, sent before a restart, slash output, or a
footer that went out as a chunk of its own, is simply unknown, and the reader of the map degrades to a
pointer rather than the text.

### Reply context

On a Telegram or Zalo Personal direct chat, a message that replies to one of the bot's own messages carries `replyTo` (the
replied message's id and text, and the `quote` the operator selected). Group chats never set it: the
sent-message map is per chat, not per user, so one member's reply could otherwise pull another member's
answer into their session. Zalo Personal fills it from `data.quote` when `quote.ownerId` is the bot's own
id, with `globalMsgId` as the replied message's id (what `send` returns and the map records). The Zalo
Bot API sends no quote.

`runExchange` turns it into a lead with `toReplyLead`:

- for an answer, the replied text (or the selected quote, if it lies inside the answer body) wrapped as
  pasted content and cut to a fixed length;
- for a notice, only its label;
- for anything else, a one-line pointer.

The run footer (LLM cost, tokens, model calls) is hidden from models like an operator figure: it is cut off
the replied text, and a quote that touches it falls back to the whole footer-less body. A footer that went
out as a message of its own is never filed, so a reply to it gets the pointer. A replayed inbox entry
keeps `replyTo` and meets an empty map after a restart, so it too gets the pointer.

A reply is never steered into a run that is still going: it waits for that run and gets its own, so it
carries its lead. A burst of messages batched into one run keeps only the reply of its last message.

### Quiet-gap note

The gap is measured from the newest `session_messages` row the model reads
(`SessionActivity.lastModelMessageAt`, display-only rows left out), never `sessions.last_activity_at`, which
slash commands also touch. When that row is older than
`gap_note_ms`, the lead opens with one line saying how long the chat was quiet and that earlier prices
may be out of date. A failed read logs `channel.gap_note_lookup_failed` and skips the note, so it never fails
the turn. The key is in `deliveryFields` but not in `SAFE_DELIVERY_OVERRIDE_FIELDS`, so a declarative plugin
channel cannot override it.

### The lead is never stored

`runExchange` passes the gap note and the reply lead as `RunInput.lead`, once per run. The engine appends it
as a transient user message just ahead of the operator's text, as it does for the restored todo list: the
model reads it for that run, and `history show` and `/v1` chat history show only what the operator typed.
The session, its route and its history do not change, and `/new` stays the explicit fresh start.

## Where a terminal-armed notice goes

`TradingNoticeSender.resolveRecipient(origin)` answers an alert or brief arming. A routable origin comes
back as is. The terminal (`LOCAL_CHANNEL_ID`) resolves to the daemon's live default recipient when
channels are attached, and otherwise to `resolveDefaultRecipient` (`channels/recipient.ts`): the first
enabled definition in registry order with a fallback chat or, in pairing mode, exactly one paired chat
(`PairingStore.lonePairedChat`). `resolveFallbackChat` is the
one rule for a channel's fallback chat (`fallback_chat_id`, else a lone allowed id) and `start.ts` uses it
too. `AlertService.create` and the brief's `scheduleOf` resolve once, so no surface does.

## Watching for a channel that stays down

Channels report status only through `setStatus`, with no bus event, so `app/channel-watch.ts` runs one
five-minute loop over `delivery.snapshots()` (the view `/health` shows) while the daemon runs. A channel
whose `toHealthCode` is not `ok` for `CHANNEL_DOWN_GRACE_MS` (15 minutes, by `performance.now()`) gets one
announcement on the first other up channel in `DeliveryHub.recipients()` (each started channel's own default
chat, from `resolveFallbackChat`), and one `watchUp` when it returns; state is one map bounded by the
configured channels. A channel whose start failed is not in the snapshots: the boot `degraded` list already
names it. A changed down set goes to `DaemonStartOptions.onHealth`, and `runDaemon` rewrites the ready file
with the boot list plus the channel entries.

## Startup and shutdown

`startChannels` resolves and validates every registered definition, creates each enabled adapter and
starts them with `Promise.allSettled`, so one stale token cannot stop the others. A start failure is
never fatal: a channel whose `start()` throws is disposed and dropped, so it never listens and admits
nobody. An `OperatorConfigError` (token missing or rejected) logs `channel.start_skipped` and comes
back in `StartChannelsResult.skipped` for the daemon to report; anything else logs
`channel.start_failed`. A problem found while building a runtime (an unknown agent, a bad value) still
throws before any channel starts. If none start, CLI-only operation is valid.

Only a token the provider refuses counts as configuration: HTTP 401 or 403 from Telegram, and 401 from
Zalo, whose own error table lists 403 as a server fault. Each adapter's `start()` makes one `getMe` bounded by
the request timeout, so a slow network never holds `startChannels` (and the scheduler, trading loops and API
behind it). A refused token throws from `start()`; any other failure is transport, reported as
`connected: false` with `lastError: get_me_failed`, and the poll loop takes over with its own backoff. Telegram's
restart loop fetches the bot identity again while it is unknown and installs the command menu from there,
detached from polling and awaited by the loop on exit; a failed install retries on the loop's next restart.
Zalo Personal has no token to refuse; it retries its login in the background (5 seconds initial, 5 minutes
maximum).

`startChannels` returns `{ stop, snapshots, skipped, notifier?, defaultRecipient, isDeliverable }`: shutdown, health
snapshots, the channels left down, an outbound sender that routes to the runtime owning a channel (`AcknowledgedRouter`), and a default
proactive recipient. That recipient is the channel's `fallback_chat_id`, its only allowed id when it
has exactly one, or its one paired chat (`createChannelRecipient`).

Every send asks `isDeliverable`:

- A chat `pair revoke` revoked (its row keeps `revoked_at` rather than being deleted) is refused with
  `revoked`, so alerts and briefs switch off rather than retry. `resolveRecipient` no longer returns
  it, so the system arming passes arm nothing for that chat.
- A failed pairing read answers `unavailable` and waits on the retry ladder, switching nothing off.
- A chat that never paired, such as a group admitted through its operator, still receives.

The paired chat is read at start and again whenever the gate admits a paired chat that is not yet the
recipient, since `pair approve` writes from another process. `stop` settles every runtime disposal and
never lets one failed cleanup block the rest.

A channel has two lifetimes. The daemon's shutdown signal is its intake signal (`intakeSignal`): it cuts a
start short and ends polling, the inbox drain and the admission of new work, so a message not yet claimed stays
pending for the next start and a run the drain cuts hands its claim back (`releaseClaim`, no attempt spent) after editing its placeholder to a short "restarting, I'll answer this when I'm back" line instead of the generic error. A
turn that meets the closed intake (a burst that fires after it, or a refusal from the paused session queue)
rejects instead of answering "queue full" or returning, so its entry is released rather than completed.
Delivery outlives it: each runtime owns its outbound signal and ends it only in `stop`, so the runs the daemon
drains can still deliver. The final notice drain comes first: the notifier makes one bounded attempt
(`notifyDrainTimeoutMs`, 500 ms) at each notice still queued while the adapter's transport is live, and only
then is delivery aborted and the adapter closed. An adapter's `start` signal is the intake one, so `send`,
`edit` and the rest must keep working after it, until `dispose`. A second stop signal exits the process, so
nothing waits on it.

The notifier retries a failed send up to `notifyMaxAttempts`, except a `PermanentChannelError`: a refusal the
platform repeats on every attempt (a Telegram or Zalo client error other than 408, 429 and Zalo's 403, which
counts as a server fault, or a text over the platform limit). That one is dropped on the first failure. A 429 is
a plain `ChannelError` and keeps honoring its retry-after. The inbox applies the same rule through `isPermanentChannelError`, which also looks
through a wrapper such as `AnswerUndelivered`: an entry whose reply the platform refuses for good is
dead-lettered at once instead of being retried up to `inboxMaxAttempts`.

## Adding a channel

1. Implement a `ChannelDefinition` and a `ChannelAdapter` behind `channels/api.ts`, in
   `channels/adapters/<name>/`.
2. Keep transport parsing, rendering and credentials inside that folder.
3. Declare truthful capabilities and enforce `maxTextLen` in the renderer.
4. Accept the `start` signal before arming listeners or polling; it ends intake only, and sends keep working until `dispose`.
5. Register the definition at composition, normally through a trusted bundled plugin.
6. Add config and doctor validation through the definition's schema path.

If you are about to add a per-channel `if` to delivery, command, approval or persistence code, the
capability you need is missing from `ChannelCapabilities`. Add it there.

## Source map

- [src/channels/api.ts](../../../src/channels/api.ts): the module's public surface
- [src/channels/types.ts](../../../src/channels/types.ts): `ChannelDefinition`, `ChannelAdapter`, `ChannelCapabilities`, `InboundInbox`
- [src/channels/define.ts](../../../src/channels/define.ts): `createChannel`
- [src/channels/registry.ts](../../../src/channels/registry.ts): registration and plugin merge
- [src/channels/schema.ts](../../../src/channels/schema.ts): `resolveChannelSettings`, delivery config keys
- [src/channels/start.ts](../../../src/channels/start.ts): `startChannels`
- [src/channels/delivery/](../../../src/channels/delivery/): admission gate, inbox drain, queue, streaming, replies
- [src/channels/adapters/](../../../src/channels/adapters/): `telegram`, `zalo`, `zalo-personal`
- [Extending](./extending.md), [Internals](./internals.md)
