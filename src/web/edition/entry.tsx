import { computed, effect, signal, untracked } from '@preact/signals'
import { useEffect } from 'preact/hooks'

import { bootOffice, canRunPage, renderPage } from '@/web/boot'
import { openConsentDialog } from '@/web/edition/consent-dialog'
import { startDataStatus } from '@/web/edition/data-status'
import { startFileSave } from '@/web/edition/file-save'
import { EditionFooter } from '@/web/edition/guide/footer'
import { openConnectFailed } from '@/web/edition/keys-panel'
import { holdKey, OPENROUTER, watchKeyStorage, workerKeys } from '@/web/edition/keys-store'
import { type ConnectResult, finishOpenRouterConnect } from '@/web/edition/openrouter-oauth'
import { askToKeepData } from '@/web/edition/persistence'
import { Refused } from '@/web/edition/refused'
import { type EditionPhase, editionPhase, startEdition } from '@/web/edition/worker-link'
import { declareWebEdition } from '@/web/state/edition'
import { locale, state } from '@/web/state/session'
import { tr } from '@/web/text/tr'
import { ModalHost } from '@/web/ui/kit/modal'
import { openSettings } from '@/web/ui/settings/settings'
import { App } from '@/web/ui/shell/app'
import { StatusLine } from '@/web/ui/shell/status-line'

// What OpenRouter handed back, until the office has opened its dialog for it.
const connectResult = signal<ConnectResult | undefined>(undefined)

if (canRunPage()) {
  const lifetime = new AbortController()

  finishOpenRouterConnect(lifetime.signal)
    .then((result) => {
      connectResult.value = result
    })
    // A failed exchange already answers as `{ failed }`; nothing that reaches here can be shown.
    .catch(() => undefined)

  const stopEdition = startEdition(workerKeys)
  // Compared by value: a second `ready` after a restart must not boot the office twice.
  const phaseKind = computed(() => editionPhase.value.kind)

  declareWebEdition()
  watchKeyStorage(lifetime.signal)
  askToKeepData()
  // The page is announced in the language it shows, also before the office runs and when it refuses.
  effect(() => {
    document.documentElement.lang = locale.value
  })

  renderPage(<EditionShell />)
  addEventListener(
    'pagehide',
    () => {
      lifetime.abort()
      stopEdition()
    },
    { once: true }
  )
  // The office runs while the worker serves it; a restart or a refusal ends it, and the next ready
  // starts it again over a fresh read of the session.
  effect(() => {
    if (phaseKind.value !== 'ready') {
      return undefined
    }

    const stopOffice = untracked(() => bootOffice({}))
    const stopDataStatus = startDataStatus()
    const stopSave = startFileSave()

    return () => {
      stopSave()
      stopOffice()
      stopDataStatus()
      state.value = undefined
    }
  })
}

// The footer is under every phase, so its links work on a refusal and while the office loads. The
// office mounts its own dialog host once it has a session; until then the shell holds one.
function EditionShell() {
  const phase = editionPhase.value
  const isOfficeLoaded = phase.kind === 'ready' && state.value !== undefined
  const connect = connectResult.value

  return (
    <div class="edition-shell">
      <EditionApp phase={phase} />
      {!isOfficeLoaded && <ModalHost />}
      {isOfficeLoaded && connect !== undefined && <ConnectDialog result={connect} />}
      <EditionFooter />
    </div>
  )
}

function EditionApp({ phase }: { readonly phase: EditionPhase }) {
  switch (phase.kind) {
    case 'starting':
      return <StatusLine text={tr('ui.office.loading')} isBusy />
    case 'restarting':
      return <StatusLine text={tr('ui.office.edition.restarting')} isBusy />
    case 'refused':
      return <Refused reason={phase.reason} />
    case 'ready':
      return <App />
  }
}

// Opens the dialog for what OpenRouter handed back. A passive effect runs after the commit that
// unmounted the shell's host (which closes whatever it holds), so the dialog lands in the office's.
function ConnectDialog({ result }: { readonly result: ConnectResult }) {
  useEffect(() => {
    connectResult.value = undefined
    showConnect(result)
  }, [result])

  return null
}

// A key OpenRouter handed over is held as the visitor chose before leaving, and sent to nobody until
// the visitor agrees to it.
function showConnect(result: ConnectResult): void {
  if ('failed' in result) {
    openConnectFailed()

    return
  }

  holdKey('ai', { provider: OPENROUTER, key: result.key, remembered: result.isRemembered })
  openConsentDialog('ai', OPENROUTER, { onBack: () => openSettings('providers') })
}
