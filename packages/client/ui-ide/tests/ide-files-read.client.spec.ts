/** The IDE file port reconstructs the exact file text from paginated reads. */
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createFilesPort, type IdeFilesRemote } from '../src/client/ide-files.ts'

const SESSION = 'ide-read-session' as SessionId

describe('the IDE file port read', () => {
  it.each([true, false])('preserves the final-newline state (%s)', async trailingNewline => {
    const read = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        absolutePath: '/work/a.ts', version: 'v1', text: 'first\nsecond', lines: 2,
        eof: true, trailingNewline,
      },
    })
    const port = createFilesPort({ workspaceFiles: { read } } as unknown as IdeFilesRemote)
    await expect(port.read(SESSION, '/work/a.ts', new AbortController().signal)).resolves.toEqual({
      content: `first\nsecond${trailingNewline ? '\n' : ''}`,
      truncated: false,
      version: 'v1',
    })
    expect(read).toHaveBeenCalledOnce()
  })

  it('joins non-EOF pages and appends the newline reported by the final page', async () => {
    const read = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        value: { absolutePath: '/work/a.ts', version: 'v1', text: 'first', lines: 1, eof: false },
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { absolutePath: '/work/a.ts', version: 'v1', text: 'second', lines: 1, eof: true, trailingNewline: true },
      })
    const port = createFilesPort({ workspaceFiles: { read } } as unknown as IdeFilesRemote)
    await expect(port.read(SESSION, '/work/a.ts', new AbortController().signal)).resolves.toEqual({
      content: 'first\nsecond\n', truncated: false, version: 'v1',
    })
    expect(read.mock.calls.map(call => call[2])).toEqual([{ offset: 1, limit: 5000 }, { offset: 2, limit: 5000 }])
  })
})
