import { describe, expect, it } from 'vitest'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { parseToolArguments } from '../src/tool-arguments.ts'

describe('parseToolArguments', () => {
  it.each(['{"text":"hello"}', '{}'])('accepts JSON object %s', raw => {
    expect(parseToolArguments(raw, 'record')).toEqual(JSON.parse(raw))
  })

  it.each(['{"text":', 'null', '[]', '"text"', '42'])('rejects invalid tool input %s', raw => {
    expect(() => parseToolArguments(raw, 'record')).toThrow(LlmError)
    try {
      parseToolArguments(raw, 'record')
    } catch (error: unknown) {
      expect(error).toMatchObject({ code: 'INVALID_ARGS' })
    }
  })
})
