import { expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hasErrors, lint } from './lint.ts'

const skill = join(import.meta.dir, '..')
const read = (path: string) => readFileSync(join(skill, path), 'utf8')

/** Every `text` block in a skill file is an example message. A block under a "Before" line is a bad one. */
function examples(path: string): { label: string; text: string }[] {
  const lines = read(path).split('\n')
  const found: { label: string; text: string }[] = []
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== '```text') continue
    const end = lines.indexOf('```', i + 1)
    const label = lines.slice(0, i).findLast((line) => line.trim() !== '') ?? ''
    found.push({ label: `${path}:${i + 1} ${label}`, text: lines.slice(i + 1, end).join('\n') })
    i = end
  }
  return found
}

const all = [...examples('SKILL.md'), ...examples('references/types.md')]
const good = all.filter(({ label }) => !/ Before/.test(label))

test('the skill files hold examples to check', () => {
  expect(good.length).toBeGreaterThanOrEqual(12)
  expect(all.length - good.length).toBeGreaterThanOrEqual(10)
})

test.each(good)('$label passes', ({ text }) => {
  expect(lint(text)).toEqual([])
})

test.each(readdirSync(join(skill, 'scripts/fixtures')))('fixture %s fails', (name) => {
  expect(hasErrors(lint(read(`scripts/fixtures/${name}`)))).toBe(true)
})

test('the fixtures report their own faults', () => {
  const rules = new Set(lint(read('scripts/fixtures/bad-checklist.md')).map((finding) => finding.rule))
  expect([...rules].sort()).toEqual(['greeting-only', 'heading'])
  expect(lint(read('scripts/fixtures/bad-pr-list-plain.md')).map((finding) => finding.rule)).toEqual(['label-line', 'label-line', 'label-line', 'label-line'])
  expect(lint(read('scripts/fixtures/bad-labels.md')).map((finding) => finding.rule)).toEqual(['label-line', 'label-line', 'code-spans'])
  expect(lint(read('scripts/fixtures/bad-count-lead.md')).map((finding) => finding.rule)).toEqual(['count-lead', 'count-lead', 'count-lead'])
})

test('code and quoted lines are not checked', () => {
  expect(lint("The fix is in.\n\n```\n# heading — `a` `b` `c`\n```\n> # quoted — one\nRun `a — b` now.")).toEqual([])
})

test('each rule fires', () => {
  const rulesOf = (text: string) => lint(text).map((finding) => finding.rule)
  expect(rulesOf("I can't reproduce it.\n\n*Do not deploy.*\n\nAsk Dr. Rao. She has the logs, e.g. the 3.5 MB one. Use A - B vs. C.")).toEqual([])
  expect(rulesOf('Alekos Exploration - FZCO paid.\n\nAlready fixed')).toEqual([])
  expect(rulesOf('# Status')).toEqual(['heading'])
  expect(rulesOf('**Status:** The job failed.')).toEqual(['bold-label'])
  expect(rulesOf('The update for this week is short.\n\n**Shipped**\n- Refund retries\n\n**Blocked on QA**\n- Card limits')).toEqual([])
  expect(rulesOf('__Next week__\n1. Start the dry run.')).toEqual([])
  expect(rulesOf('**Shipped:**\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('**Shipped**:\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('**Shipped**\n\nRefund retries went out.')).toEqual(['heading'])
  expect(rulesOf('**Everything that the team shipped this week**\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('**Open items for the payments team**\n- Refund retries')).toEqual([])
  expect(rulesOf('**Open items for the whole payments team**\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('*Shipped*\n- Refund retries')).toEqual([])
  expect(rulesOf('*Shipped:*\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('_Shipped_\n- Refund retries')).toEqual(['label-line'])
  expect(rulesOf('The parts are these.\n- One.\n  - Two.')).toEqual(['list-nesting'])
  expect(rulesOf('Run these steps in order.\n1. Stop the worker.\n   a. Drain the queue.\n   b. Check that it is empty.\n2. Deploy.\n   - Watch the logs.')).toEqual([])
  expect(rulesOf('Run these steps in order.\n1. Stop the worker.\n   - Drain the queue.\n     - Check each shard.')).toEqual(['list-nesting'])
  expect(rulesOf('Run these steps in order.\n1. Stop the worker.\n- Deploy.\n  - Watch the logs.')).toEqual(['list-nesting'])
  expect(rulesOf('The job failed — again.')).toEqual(['em-dash'])
  expect(rulesOf('The job failed -- again.')).toEqual(['em-dash'])
  expect(rulesOf('The job failed - again.')).toEqual(['em-dash'])
  expect(rulesOf('Rows 3 - 5 of the import failed:\n- The well-known one.\n- Run `a - b`.')).toEqual([])
  expect(rulesOf('One fails. Two fails. Three fails.')).toEqual([])
  expect(rulesOf('One fails. Two fails. Three fails. Four fails.')).toEqual(['paragraph-length'])
  expect(rulesOf('The export has these open parts:\n- One fails. Two fails. Three fails. Four fails.')).toEqual(['paragraph-length'])
  expect(rulesOf(`The export has these open parts:\n- ${'word '.repeat(26)}end.`)).toEqual(['sentence-length'])
  expect(rulesOf(`The export has these open parts:\n${'- One.\n'.repeat(10)}\nRun these steps in order:\n1. One.\n2. Two.`)).toEqual([])
  expect(rulesOf(`The export has these open parts:\n${'- One.\n'.repeat(11)}`)).toEqual(['list-length'])
  expect(rulesOf(`Run these steps in order:\n${[1, 2, 3, 4, 5, 6].map((step) => `${step}. Stop the worker.\n${'   - Drain the queue.\n'.repeat(3)}`).join('')}`)).toEqual([])
  expect(rulesOf(`Run these steps in order:\n${'1. Stop the worker.\n   - Drain the queue.\n'.repeat(11)}`)).toEqual(['list-length'])
  expect(rulesOf('Run `a` and then `b`.')).toEqual([])
  expect(rulesOf('Run `a`, `b` and `c`.')).toEqual(['code-spans'])
  expect(rulesOf('The checks are done.\n\nStatus by area:\n- Export passes.')).toEqual(['label-line'])
  expect(rulesOf('Maya, please review.\nStill failing:\n- AC-3.2')).toEqual([])
  expect(rulesOf(`${'word '.repeat(26)}end.`)).toEqual(['sentence-length'])
  expect(lint(`${'Two words. Two words.\n\n'.repeat(20)}`, 'reply')).toMatchObject([{ rule: 'word-default', severity: 'warning' }])
})

const leads = (text: string) => lint(`${text}\n- The first item.\n- The second item.`).map((finding) => finding.rule)

test.each([
  'Five things change in this release:',
  'This affects you in two ways:',
  'Five things slow us down:',
  'Four action items, each with an owner and priority:',
  'Three open questions remain.',
  'There are 3 issues:',
  'A couple of things to flag:',
  'There are a few issues:',
  'Several things slow us down:',
])('count-lead fires on "%s"', (line) => {
  expect(leads(line)).toEqual(['count-lead'])
})

test.each([
  'These two checks did not pass:',
  'The 3 PRs are ready:',
  'The two PRs for this change are ready for review:',
  'The first five cover intake and planning:',
  'One check failed and one is still untested:',
  'Two tickets are still open:',
  'Both services and 3 accounts are affected:',
  'INS-4012 is fixed:',
  'PR #1234 changes:',
  'PR 1234 changes these files:',
  'Deploy at 3:',
  'Deploy at 3 pm with these changes:',
  'v2 adds:',
  'Version 2 adds these fields:',
  'The 2 June release adds these fields:',
  'Retry the import 3 times with these flags:',
  'The PRs for saved filters are ready for review:',
  'Refunds for the last 7 days are stuck:',
  'Plan for the next two weeks:',
  'The last 7 business days were slow for these teams:',
  'Can you check the other 2 accounts too?',
  'Sprint 12 goals are locked:',
  'Phase 2 tasks are done:',
  'Node 22 builds fail on these repos:',
  'We tested on iOS 17 devices:',
  '38 of 40 checks passed:',
  '38 of 40 checks passed. These failed:',
  '38 checks passed and these are still open:',
  'The fix needs 2 approvals before merge, from:',
  'We hit the limit of 50 requests per second on:',
  'This takes 5 business days:',
  'It was down for 24 hrs. Affected:',
  'One of the reviewers approved and one asked for changes:',
  'Two of the 40 checks failed:',
])('count-lead stays quiet on "%s"', (line) => {
  expect(leads(line).filter((rule) => rule === 'count-lead')).toEqual([])
})

test('a count that is the fact in a full sentence is not a lead-in', () => {
  expect(lint('Two of the 40 checks failed.')).toEqual([])
  expect(lint('Two of the 40 checks failed. Sam is fixing both.\n\nThe five reports are in the ticket.')).toEqual([])
})

const cli = (args: string[], stdin: string) => Bun.spawnSync(['bun', join(skill, 'scripts/lint.ts'), ...args], { stdin: Buffer.from(stdin) })

test('the command exits 0 clean, 1 on findings and 2 on a usage error', () => {
  expect(cli([], 'The deploy is done.').exitCode).toBe(0)
  expect(cli(['--type', 'reply'], 'Two words. Two words.\n\n'.repeat(20)).exitCode).toBe(0)
  expect(cli([], '# Status').exitCode).toBe(1)
  expect(cli(['--json'], '# Status').stdout.toString()).toContain('"rule": "heading"')
  expect(cli(['--type', 'memo'], 'x').exitCode).toBe(2)
  expect(cli(['--help'], '').exitCode).toBe(0)
})

const hookTmp = mkdtempSync(join(tmpdir(), 'message-lint-test-'))
const hook = (stdin: string) =>
  Bun.spawnSync(['bun', join(skill, '../../hooks/message-lint.ts')], { stdin: Buffer.from(stdin), env: { ...process.env, TMPDIR: hookTmp } })
const send = (tool_input: Record<string, unknown>, tool_name = 'mcp__slack__slack_send_message') =>
  hook(JSON.stringify({ session_id: 'session-1', tool_name, tool_input }))

test('the hook blocks a message with findings once, then lets the identical text through', () => {
  const message = read('scripts/fixtures/bad-pr-list.md')
  const first = send({ channel_id: 'C1', message })
  expect(first.exitCode).toBe(2)
  expect(first.stderr.toString()).toContain('line 1: heading')
  expect(first.stderr.toString()).toContain('identical text again')
  expect(send({ channel_id: 'C1', message }).exitCode).toBe(0)
  expect(send({ channel_id: 'C1', message: `${message}\n# More` }).exitCode).toBe(2)
})

test('the hook allows a clean message, a tool with no text, and input it cannot read', () => {
  const allowed = [send({ body: 'The deploy is done.' }), send({ file_path: '/tmp/a' }, 'Read'), hook('{not json'), hook('')]
  for (const result of allowed) {
    expect(result.exitCode).toBe(0)
    expect(result.stderr.toString()).toBe('')
  }
})

test('a bullet item whose count is the fact is not a lead-in, with any bullet marker', () => {
  const item = 'Four unauthorised transactions totalling AED 23,310.12 were approved at MercadoLivre. Three attempts were declined.'
  for (const marker of ['-', '•', '◦', '▪', '‣', '·']) {
    expect(lint(`The card was blocked after these events:\n${marker} ${item}\n${marker} Three cards were replaced.`)).toEqual([])
  }
})
