import type { DaemonNoticeKind } from '@/app/events'
import type { NoticeRow } from '@/persistence/api'

/** Whether a bell row is the daemon's own notice of this kind. */
export function isDaemonNotice(row: NoticeRow, kind: DaemonNoticeKind): boolean {
  if (row.kind !== 'daemon_notice') {
    return false
  }

  const event: unknown = JSON.parse(row.event)

  return (
    typeof event === 'object' &&
    event !== null &&
    'noticeKind' in event &&
    event.noticeKind === kind
  )
}
