/** Strict parsing for model-produced tool arguments. */

import { LlmError } from '@deepseek-ai/dsh-llm'
import type { JsonValue } from '@earendil-works/pi-ai'

/**
 * Parse a tool call's JSON object without silently changing invalid input.
 * @param raw - JSON text emitted by the model.
 * @param toolName - Tool name used in the failure message.
 * @returns The decoded JSON object.
 */
export function parseToolArguments(raw: string, toolName: string): Record<string, JsonValue> {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error: unknown) {
    throw new LlmError(`Tool "${toolName}" emitted invalid JSON arguments`, 'INVALID_ARGS', { cause: error })
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new LlmError(`Tool "${toolName}" arguments must be a JSON object`, 'INVALID_ARGS')
  }
  return parsed as Record<string, JsonValue>
}
