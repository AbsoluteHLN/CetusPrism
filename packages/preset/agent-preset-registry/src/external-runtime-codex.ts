/**
 * The Codex external-runtime adapter: `codex app-server --stdio` over JSON-RPC.
 *
 * Execution follows the same app-server contract as {@link @deepseek-ai/dsh-subagent-codex}
 * (`CodexAppServerWire`): initialize/initialized, ephemeral thread, turn/start,
 * unattended approval responses on the wire. CetusPrism drives the official
 * protocol shape without embedding Codex's account or workspace storage.
 *
 * The protocol client is resolved at start time rather than imported
 * statically: the upstream Codex package reaches this package back through
 * the subagent graph, so a static import would close a cycle and would pull
 * the upstream's TypeScript sources into this build. The package stays a
 * runtime dependency, and a deployment without it reports the runtime as
 * unavailable instead of failing to load.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import {
  awaitRuntimeIdle,
  EXTERNAL_RUNTIME_UPSTREAMS,
  raceAbortSignal,
  runtimeAbortError,
  type ExternalRuntimeAdapter,
  type ExternalRuntimeCapabilities,
  type ExternalRuntimeEvent,
} from './external-runtime.ts'
import { quoteForCmd } from './external-runtime-transport.ts'

/** The upstream package that owns the Codex app-server protocol client. */
const CODEX_PROTOCOL_PACKAGE = '@deepseek-ai/dsh-subagent-codex'

/** One content block the Codex app-server returns for a finished turn. */
interface CodexTurnBlock {
  /** The block kind; the adapter reads the text blocks. */
  readonly type: string
  /** The block text, for a text block. */
  readonly text?: string
}

/** The result of one Codex turn. */
interface CodexTurnResult {
  /** The blocks the turn produced. */
  readonly output: readonly CodexTurnBlock[]
}

/** The Codex app-server protocol client this adapter drives. */
interface CodexProtocolWire {
  /** Begin reading the app-server's notifications. */
  start(): void
  /** Complete the initialize handshake. */
  initialize(signal: AbortSignal): Promise<unknown>
  /** Open the ephemeral thread the turn runs in. */
  startThread(cwd: string, signal: AbortSignal): Promise<unknown>
  /** Run one turn and resolve with its output blocks. */
  runTurn(input: readonly unknown[], signal: AbortSignal): Promise<CodexTurnResult>
  /** Interrupt the running turn. */
  interrupt(): void
}

/** The upstream package's public surface this adapter uses. */
interface CodexProtocolModule {
  /** The app-server protocol client. */
  readonly CodexAppServerWire: new (
    stdout: NodeJS.ReadableStream,
    stdin: NodeJS.WritableStream,
    permissionMode: string,
  ) => CodexProtocolWire
  /** The packaged argv that starts the app-server. */
  readonly codexAppServerArgv: () => string[]
  /** The unattended permission mode the app-server is started with. */
  readonly DEFAULT_CODEX_PERMISSION_MODE: string
}

/**
 * Narrow the loaded module to the protocol surface this adapter drives.
 * @param value - the loaded module namespace.
 * @returns true when every member this adapter calls is present.
 */
function isCodexProtocolModule(value: unknown): value is CodexProtocolModule {
  if (typeof value !== 'object' || value === null) return false
  if (!('CodexAppServerWire' in value) || typeof value.CodexAppServerWire !== 'function') return false
  if (!('codexAppServerArgv' in value) || typeof value.codexAppServerArgv !== 'function') return false
  if (!('DEFAULT_CODEX_PERMISSION_MODE' in value) || typeof value.DEFAULT_CODEX_PERMISSION_MODE !== 'string') return false
  return true
}

/**
 * Load the upstream Codex protocol package.
 * @returns the protocol surface this adapter drives.
 * @throws when the package is absent or does not carry the protocol client.
 */
async function loadCodexProtocol(): Promise<CodexProtocolModule> {
  // The specifier is held in a widened variable on purpose: a literal
  // would be resolved at build time and would pull the upstream's sources
  // into this package's program.
  const specifier: string = CODEX_PROTOCOL_PACKAGE
  const loaded: unknown = await import(specifier)
  if (!isCodexProtocolModule(loaded)) {
    throw new Error('Codex runtime protocol package is unavailable')
  }
  return loaded
}

/** Construction options for the Codex adapter. */
export interface CodexRuntimeAdapterOptions {
  /** An explicit executable; defaults to the upstream `codex` command on PATH. */
  readonly command?: string
  /** An explicit version, from the probe that admitted this runtime. */
  readonly version?: string
  /** Extra environment for the runtime process. */
  readonly env?: Record<string, string>
  /** Workspace directory for `thread/start`; defaults to `process.cwd()`. */
  readonly cwd?: string
  /** Streaming sink for Codex stderr diagnostics. */
  readonly onDiagnostics?: (chunk: string) => void
}

/** Capabilities for unattended stdio app-server mode (permissions handled on the wire). */
const CODEX_CAPABILITIES: ExternalRuntimeCapabilities = {
  streaming: false,
  steering: false,
  followUp: false,
  hostPermission: false,
  hostUserInput: false,
  hostSideToolExecution: false,
}

/** ONE adapter every Codex app-server stdio runtime is driven through. */
export class CodexRuntimeAdapter implements ExternalRuntimeAdapter {
  readonly runtimeId = 'codex' as const
  readonly runtimeVersion: string
  private readonly options: CodexRuntimeAdapterOptions
  private child: ChildProcess | undefined
  private wire: CodexProtocolWire | undefined
  private readonly listeners = new Set<(event: ExternalRuntimeEvent) => void>()
  private threadReady = false

  constructor(options: CodexRuntimeAdapterOptions = {}) {
    this.options = options
    this.runtimeVersion = options.version ?? EXTERNAL_RUNTIME_UPSTREAMS.codex.minVersion
  }

  /** @inheritdoc */
  capabilities(): ExternalRuntimeCapabilities {
    return CODEX_CAPABILITIES
  }

  /** @inheritdoc */
  async start(): Promise<void> {
    if (this.child !== undefined) return
    const protocol = await loadCodexProtocol()
    const spawnSpec = resolveCodexSpawn(this.options.command, protocol.codexAppServerArgv())
    const child = spawnCodexChild(spawnSpec.command, spawnSpec.args, this.options.env)
    this.child = child
    const stdin = child.stdin
    const stdout = child.stdout
    if (stdin === null || stdout === null) {
      this.child = undefined
      throw new Error('Codex runtime did not expose stdio pipes')
    }
    const wire = new protocol.CodexAppServerWire(stdout, stdin, protocol.DEFAULT_CODEX_PERMISSION_MODE)
    this.wire = wire
    wire.start()
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => { this.options.onDiagnostics?.(chunk) })
    child.on('exit', () => { this.onExit() })
    child.on('error', (error) => { this.onProcessError(error) })
    const signal = new AbortController().signal
    await raceAbortSignal(wire.initialize(signal), signal)
  }

  /** @inheritdoc */
  async stop(): Promise<void> {
    const child = this.child
    this.child = undefined
    this.wire = undefined
    this.threadReady = false
    if (child === undefined) return
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => { child.kill('SIGKILL') }, 1500)
      timer.unref?.()
      child.once('exit', () => { clearTimeout(timer); resolve() })
      child.stdin?.end()
    })
  }

  /** @inheritdoc */
  request(_method: string, _params?: unknown): Promise<unknown> {
    return Promise.reject(new Error('Codex stdio adapter does not expose generic request; use runTurn'))
  }

  /** @inheritdoc */
  subscribe(listener: (event: ExternalRuntimeEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** @inheritdoc */
  async runTurn(input: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) throw runtimeAbortError(signal)
    const wire = this.wire
    if (wire === undefined) throw new Error('Codex runtime is not running')
    const cwd = this.options.cwd ?? process.cwd()
    this.emit({ type: 'run_started' })
    const settled = this.awaitIdle(signal)
    settled.catch(() => {})
    try {
      if (!this.threadReady) {
        await raceAbortSignal(wire.startThread(cwd, signal), signal)
        this.threadReady = true
      }
      const result = await raceAbortSignal(wire.runTurn([input], signal), signal)
      const text = result.output
        .filter(block => block.type === 'text')
        .map(block => block.text)
        .join('')
      if (text.length > 0) {
        this.emit({ type: 'message_delta', delta: text, kind: 'text' })
      }
      this.emit({ type: 'idle', aborted: false })
      await settled
    } catch (error: unknown) {
      if (!signal.aborted) {
        const detail = error instanceof Error ? error.message : String(error)
        this.emit({ type: 'notice', level: 'error', message: `Codex turn failed: ${detail}` })
        this.emit({ type: 'idle', aborted: false, failure: detail })
      }
      throw error
    }
  }

  /** @inheritdoc */
  async abortTurn(): Promise<void> {
    this.wire?.interrupt()
  }

  private awaitIdle(signal: AbortSignal): Promise<void> {
    return awaitRuntimeIdle({ subscribe: listener => this.subscribe(listener), signal, runtimeName: 'Codex' })
  }

  private emit(event: ExternalRuntimeEvent): void {
    for (const listener of this.listeners) listener(event)
  }

  private onProcessError(error: Error): void {
    this.emit({ type: 'notice', level: 'error', message: `Codex runtime failed to start: ${error.message}` })
  }

  private onExit(): void {
    if (this.child === undefined) return
    this.child = undefined
    this.wire = undefined
    this.threadReady = false
    this.emit({ type: 'idle', aborted: true })
  }
}

/**
 * Resolve spawn argv for Codex app-server.
 *
 * An unnamed deployment uses the packaged `@openai/codex` entry the subagent
 * already pins; a named executable is started as `command app-server --stdio`.
 * @param command - the operator's executable, when the deployment names one.
 * @param packagedArgv - the packaged argv from the upstream protocol package.
 * @returns the command and the arguments the child process starts with.
 */
function resolveCodexSpawn(
  command: string | undefined,
  packagedArgv: readonly string[],
): { command: string; args: string[] } {
  const trimmed = command?.trim() ?? ''
  if (trimmed.length === 0) {
    // The packaged argv is [node, codex-bin, 'app-server', '--stdio']; the
    // binary is the element the child process starts, the rest its argv.
    const [binary, ...rest] = packagedArgv
    if (binary === undefined) throw new Error('Codex app-server command is unavailable')
    return { command: binary, args: rest }
  }
  return { command: trimmed, args: ['app-server', '--stdio'] }
}

function spawnCodexChild(
  command: string,
  args: readonly string[],
  env: Record<string, string> | undefined,
): ChildProcess {
  const childEnv = { ...process.env, ...env }
  const stdio: ['pipe', 'pipe', 'pipe'] = ['pipe', 'pipe', 'pipe']
  const child = spawn(command, [...args], { env: childEnv, stdio })
  if (child.pid !== undefined || process.platform !== 'win32') return child
  child.on('error', () => {})
  const commandLine = [command, ...args].map(quoteForCmd).join(' ')
  return spawn('cmd.exe', ['/d', '/s', '/c', `"${commandLine}"`], {
    env: childEnv,
    stdio,
    windowsVerbatimArguments: true,
  })
}
