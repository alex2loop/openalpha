import { dirname } from 'node:path'

import { ensurePrivateDirectory, replacePrivateFileAtomic } from '@/core/security/private-files'

/** Creates the file or replaces it whole: a reader never sees half of it. */
export async function writePrivateText(path: string, content: string): Promise<void> {
  await ensurePrivateDirectory(dirname(path))
  await replacePrivateFileAtomic({ path, content })
}
