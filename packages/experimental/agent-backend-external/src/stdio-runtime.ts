/** Line-delimited JSON bridge to a Pi or ZCode stdio server process. */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { EXTERNAL_RUNTIME_UPSTREAMS, formatRuntimeRequest, parseRuntimeFrame, type ExternalRuntimeId } from '@deepseek-ai/dsh-agent-preset-registry'

export interface StdioRuntimeBridge {
  start(): Promise<void>
  stop(): Promise<void>
  request(method: string, params?: unknown): Promise<unknown>
}

let requestCounter = 0

/** Spawn one upstream runtime and speak its stdio JSONL protocol. */
export function createStdioRuntimeBridge(id: ExternalRuntimeId, command?: string): StdioRuntimeBridge {
  const upstream = EXTERNAL_RUNTIME_UPSTREAMS[id]
  let child: ChildProcessWithoutNullStreams | undefined
  let buffer = ''
  const pending = new Map<string | number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

  const onLine = (line: string): void => {
    const frame = parseRuntimeFrame(line)
    if (frame === undefined || frame.kind === 'notification') return
    if (frame.kind === 'error') {
      const waiter = pending.get(frame.id)
      if (waiter !== undefined) {
        pending.delete(frame.id)
        waiter.reject(new Error(frame.error.message))
      }
      return
    }
    if (frame.kind === 'response') {
      const waiter = pending.get(frame.id)
      if (waiter !== undefined) {
        pending.delete(frame.id)
        waiter.resolve(frame.result)
      }
    }
  }

  return {
    async start(): Promise<void> {
      if (child !== undefined) return
      child = spawn(command ?? upstream.command, [...upstream.args], { stdio: ['pipe', 'pipe', 'pipe'] })
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        buffer += chunk
        let index = buffer.indexOf('\n')
        while (index !== -1) {
          onLine(buffer.slice(0, index))
          buffer = buffer.slice(index + 1)
          index = buffer.indexOf('\n')
        }
      })
      const rejectPending = (error: Error): void => {
        for (const waiter of pending.values()) waiter.reject(error)
        pending.clear()
      }
      child.on('error', (error) => {
        rejectPending(error instanceof Error ? error : new Error(String(error)))
      })
      child.on('exit', () => {
        rejectPending(new Error('external runtime exited'))
        child = undefined
      })
    },
    async stop(): Promise<void> {
      if (child === undefined) return
      for (const waiter of pending.values()) {
        waiter.reject(new Error('external runtime stopped'))
      }
      pending.clear()
      child.kill()
      child = undefined
    },
    request(method: string, params?: unknown): Promise<unknown> {
      const proc = child
      if (proc === undefined || proc.stdin === null) {
        return Promise.reject(new Error('external runtime is not started'))
      }
      const id = ++requestCounter
      const frame = formatRuntimeRequest({ kind: 'request', id, method, ...(params === undefined ? {} : { params }) })
      proc.stdin.write(frame)
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
      })
    },
  }
}