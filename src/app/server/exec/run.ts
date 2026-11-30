import type { ExecTerminal } from '@/app/server/exec/terminal'
import type { CliApp } from '@/cli/api'
import type { App } from '@/core/container'
import { reloadUserAgents } from '@/app/agent-registry'
import {
  isForwardable,
  preflightCommand,
  resolveCliCommands,
  resolveCommandPath,
  runCli,
  toTerminalWriters,
  withTerminal,
} from '@/cli/api'
import { formatErrForLog } from '@/core/security/credentials'

// The daemon reads user agents at start and on a reload, and `agent add` checks that registry, so a
// write made here reloads it as an in-process write would find the folder.
const AGENT_WRITE_COMMANDS: ReadonlySet<string> = new Set([
  'agent add',
  'agent edit',
  'agent remove',
])

/**
 * The terminal's own test (`forwardCommand`) repeated where it counts: a hand-built `exec` frame
 * must not start a command that needs its own process, such as `start` or `db reset`.
 */
export async function isExecForwardable(app: App, argv: readonly string[]): Promise<boolean> {
  const preflight = await preflightCommand(argv, app.resolve('extraCliCommands'))

  return preflight.kind === 'ready' && isForwardable(preflight.needs)
}

/**
 * Runs one forwarded command against the connection's terminal and sends its exit code. Logs the
 * command path, its exit code and duration, never argv values, prompt answers, edits or output.
 */
export async function runExec(
  app: App,
  terminal: ExecTerminal,
  argv: readonly string[]
): Promise<number> {
  const startedAt = performance.now()
  const logger = app.resolve('logger')
  const execApp = toExecApp(app, terminal)
  let command = ''
  let exitCode: number | undefined

  try {
    const commands = resolveCliCommands(execApp, app.resolve('extraCliCommands'))

    command = (await resolveCommandPath(argv, commands)).join(' ')
    logger.info('api.exec_started', { command })

    // The whole command runs inside its terminal, so color, width and prompts read the connection.
    const code = await withTerminal(terminal, () => runCli(execApp, argv, commands))

    if (code === 0 && AGENT_WRITE_COMMANDS.has(command)) {
      await reloadAgents(app)
    }

    if (terminal.exit(code)) {
      exitCode = code
    }

    return code
  } finally {
    logger.info('api.exec_finished', {
      command,
      durationMs: Math.round(performance.now() - startedAt),
      ...(exitCode === undefined ? {} : { exitCode }),
    })
  }
}

/** The daemon's app, seen through the connection: its signal also ends when the terminal goes. No
 *  `configProbe` (the daemon is booted) and no `abortDaemon` (a command never stops the daemon). */
function toExecApp(app: App, terminal: ExecTerminal): CliApp {
  return {
    config: app.config,
    configPath: app.configPath,
    resolve: app.resolve,
    has: app.has,
    signal: AbortSignal.any([app.signal, terminal.aborted]),
    keyFile: app.resolve('keyFile'),
    // The same object runExec passes to withTerminal: isOwnTerminal compares identity.
    terminal,
    ...toTerminalWriters(terminal),
  }
}

/** A failed reload leaves the registry as it was; the command itself succeeded. */
async function reloadAgents(app: App): Promise<void> {
  try {
    await reloadUserAgents(app)
  } catch (err: unknown) {
    app.resolve('logger').warn('api.exec_agent_reload_failed', { err: formatErrForLog(err) })
  }
}
