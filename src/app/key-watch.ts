import type { DeliveryHub } from '@/app/delivery'
import type { DaemonNoticeKind } from '@/app/events'
import type { App, TaskPassListener } from '@/core/container'
import type { Logger } from '@/core/logging/logger'
import { isDaemonNotice } from '@/app/activity/daemon-notice'
import { readKeyFindings } from '@/cli/api'
import { reportPass } from '@/core/container'
import { createPeriodicPass } from '@/core/periodic-pass'
import { formatErrForLog } from '@/core/security/credentials'
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from '@/core/utils/time'

// More often than the notice, so a check missed offline or asleep is made up the same day.
const KEY_WATCH_INTERVAL_MS = 6 * MS_PER_HOUR
const KEY_WATCH_PASS = { name: 'keys.watch', everyMs: KEY_WATCH_INTERVAL_MS }
// The margin keeps a check every KEY_WATCH_INTERVAL_MS from sliding the notice past a day.
const KEY_NOTICE_GAP_MS = MS_PER_DAY - KEY_WATCH_INTERVAL_MS
const KEY_NOTICE_SCAN = 50
// One stuck send must not hold the pass, and with it every later check.
const KEY_NOTICE_SEND_TIMEOUT_MS = MS_PER_MINUTE
const KEY_WARNING: DaemonNoticeKind = 'key-warning'

interface KeyWatchOptions {
  readonly delivery: DeliveryHub
  readonly logger: Logger
  readonly onTaskPass: TaskPassListener
}

/** Asks OpenRouter about the model keys now and every few hours, and says at most once a day that
 *  one is refused, about to expire or nearly spent. The returned stop ends a check in flight. */
export function startKeyWatch(app: App, options: KeyWatchOptions): () => Promise<void> {
  const { logger, onTaskPass } = options
  const controller = new AbortController()
  const { signal } = controller
  const periodic = createPeriodicPass({
    everyMs: KEY_WATCH_INTERVAL_MS,
    pass: () => reportPass(onTaskPass, KEY_WATCH_PASS, () => watchKeys(app, options, signal)),
    onError: (err) => {
      if (!signal.aborted) {
        logger.warn('keys.watch_failed', { err: formatErrForLog(err) })
      }
    },
  })

  return async () => {
    controller.abort()
    await periodic.stop()
  }
}

async function watchKeys(app: App, options: KeyWatchOptions, signal: AbortSignal): Promise<void> {
  const findings = await readKeyFindings(app.config, signal)
  const warnings = findings.filter((finding) => finding.status !== 'ok')

  if (warnings.length === 0 || (await isRecentlyWarned(app))) {
    return
  }

  await sendWarning(options, warnings.map((finding) => finding.detail).join('\n'), signal)
}

/** Read from the bell, so a restart does not repeat the warning. */
async function isRecentlyWarned(app: App): Promise<boolean> {
  const now = Date.now()
  const rows = await app
    .resolve('noticeStore')
    .listOfKind('daemon_notice', { fromMs: now - KEY_NOTICE_GAP_MS, toMs: now }, KEY_NOTICE_SCAN)

  return rows.some((row) => isDaemonNotice(row, KEY_WARNING))
}

/** To the operator's chat, which files it to the bell as well; to the bell alone without one. */
async function sendWarning(
  options: KeyWatchOptions,
  text: string,
  signal: AbortSignal
): Promise<void> {
  const { delivery, logger } = options
  const message = { text, daemonNotice: KEY_WARNING }
  const target = delivery.defaultRecipient()

  if (target !== undefined) {
    const outcome = await delivery
      .sendAcknowledged(target, message, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(KEY_NOTICE_SEND_TIMEOUT_MS)]),
      })
      .catch((err: unknown) => formatErrForLog(err))

    if (outcome === 'accepted') {
      return
    }

    logger.warn('keys.notice_failed', { channel: target.channel, outcome })
  }

  delivery.post(message)
}
