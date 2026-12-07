import type { MigrationDown, MigrationUp } from '@/persistence/types'

// A document read before this column existed counts as read whole and with its one read: nothing
// says otherwise, and re-reading every stored document would bill each one again.
export const up: MigrationUp = async (tx) => {
  await tx.execute('ALTER TABLE macro_documents ADD COLUMN complete INTEGER NOT NULL DEFAULT 1')
  await tx.execute('ALTER TABLE macro_documents ADD COLUMN reads INTEGER NOT NULL DEFAULT 1')
}

// A document still owed a read is then read for good, as every partial read was before.
export const down: MigrationDown = async (tx) => {
  await tx.execute('ALTER TABLE macro_documents DROP COLUMN reads')
  await tx.execute('ALTER TABLE macro_documents DROP COLUMN complete')
}
