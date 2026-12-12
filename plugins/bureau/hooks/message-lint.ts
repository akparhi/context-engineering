#!/usr/bin/env bun
/**
 * PreToolUse hook for tools that send a message to a person. It runs the message skill's structure lint on
 * the text and blocks the send once. An identical resend goes through, so the lint never has the last word.
 * Every failure of the hook itself allows the send. The matcher in hooks.json decides which tools reach it.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { format, hasErrors, lint } from '../skills/message/scripts/lint.ts'

const TEXT_FIELDS = ['message', 'text', 'body', 'markdown', 'comment'] as const

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function messageText(toolInput: unknown): string | undefined {
  if (!isRecord(toolInput)) return undefined
  for (const field of TEXT_FIELDS) {
    const value = toolInput[field]
    if (typeof value === 'string' && value.trim() !== '') return value
  }
  return undefined
}

function run(stdin: string): number {
  const event: unknown = JSON.parse(stdin)
  if (!isRecord(event)) return 0
  const text = messageText(event.tool_input)
  if (text === undefined) return 0

  const findings = lint(text).filter((finding) => finding.severity === 'error')
  if (!hasErrors(findings)) return 0

  const session = typeof event.session_id === 'string' ? event.session_id.replace(/[^\w-]/g, '_') : 'no-session'
  const dir = join(tmpdir(), 'bureau-message-lint', session)
  const seen = join(dir, createHash('sha256').update(text).digest('hex'))
  if (existsSync(seen)) return 0
  mkdirSync(dir, { recursive: true })
  writeFileSync(seen, '')

  console.error(
    [
      'The message lint found these problems. The rules are in the bureau `message` skill.',
      ...findings.map(format),
      'Fix the message and send it again. If the message is right as written, send the identical text again and it goes through.',
    ].join('\n')
  )
  return 2
}

let exitCode = 0
try {
  exitCode = run(await Bun.stdin.text())
} catch {
  exitCode = 0
}
process.exit(exitCode)
