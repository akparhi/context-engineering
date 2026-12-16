import { expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hasErrors, isMessageType, lint } from './lint.ts'

const skill = join(import.meta.dir, '..')
const read = (path: string) => readFileSync(join(skill, path), 'utf8')

const TYPE_OF_SECTION: Record<string, string> = { Example: 'reply', 'Review comment': 'review', 'Issue comment': 'comment' }

/** Every `text` block in a skill file is an example message. A block under a "Before" line is a bad one. A block in a short type's section has that type. */
function examples(path: string): { label: string; text: string; type: string }[] {
  const lines = read(path).split('\n')
  const found: { label: string; text: string; type: string }[] = []
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== '```text') continue
    const end = lines.indexOf('```', i + 1)
    const label = lines.slice(0, i).findLast((line) => line.trim() !== '') ?? ''
    const section = (lines.slice(0, i).findLast((line) => line.startsWith('#')) ?? '').replace(/^#+\s*/, '')
    found.push({ label: `${path}:${i + 1} ${label}`, text: lines.slice(i + 1, end).join('\n'), type: TYPE_OF_SECTION[section] ?? section.toLowerCase() })
    i = end
  }
  return found
}

const all = [...examples('SKILL.md'), ...examples('references/types.md')]
const good = all.filter(({ label }) => !/ Before/.test(label))

test('the skill files hold examples to check', () => {
  expect(good.length).toBeGreaterThanOrEqual(12)
  expect(all.length - good.length).toBeGreaterThanOrEqual(7)
})

test.each(good)('$label passes', ({ text, type }) => {
  expect(lint(text)).toEqual([])
  if (isMessageType(type)) expect(lint(text, type)).toEqual([])
})

test('the short type examples are checked with their type', () => {
  expect(new Set(good.map(({ type }) => type).filter(isMessageType)).size).toBe(6)
})

test.each(readdirSync(join(skill, 'scripts/fixtures')).filter((name) => name.startsWith('bad-')))('fixture %s fails', (name) => {
  expect(hasErrors(lint(read(`scripts/fixtures/${name}`)))).toBe(true)
})

test('the fixtures report their own faults', () => {
  const rules = new Set(lint(read('scripts/fixtures/bad-checklist.md')).map((finding) => finding.rule))
  expect([...rules].sort()).toEqual(['greeting-only', 'heading', 'word-cap'])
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
  expect(rulesOf('Acme - FZCO paid.\n\nAlready fixed')).toEqual([])
  expect(rulesOf('# Status')).toEqual(['heading'])
  expect(rulesOf('**Status:** The job failed.')).toEqual(['bold-label'])
  expect(rulesOf('The update for this week is short.\n\n**Shipped**\n- Refund retries\n\n**Blocked on QA**\n- Card limits')).toEqual([])
  expect(rulesOf('__Next week__\n1. Start the dry run.')).toEqual([])
  expect(rulesOf('**Shipped:**\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('**Shipped**:\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('**Shipped**\n\nRefund retries went out.')).toEqual(['heading'])
  expect(rulesOf('**Shipped**\nRefund retries went out.')).toEqual(['heading'])
  expect(rulesOf(`**Shipped**\nRefund retries went out.\n\n${'Sam checks the next batch of refunds on Monday morning. '.repeat(16)}`).filter((rule) => rule === 'heading')).toEqual([])
  expect(rulesOf(`**Shipped:**\nRefund retries went out.\n\n${'Sam checks the next batch of refunds on Monday morning. '.repeat(16)}`)).toContain('heading')
  expect(rulesOf('**Everything that the team shipped this week**\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('**Open items for the payments team**\n- Refund retries')).toEqual([])
  expect(rulesOf('**Open items for the whole payments team**\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('*Shipped*\n- Refund retries')).toEqual([])
  expect(rulesOf('*Shipped:*\n- Refund retries')).toEqual(['heading'])
  expect(rulesOf('_Shipped_\n- Refund retries')).toEqual(['label-line'])
  expect(rulesOf('The parts are these.\n- One.\n  - Two.\n  - Three.\n- Four.\n  - Five.')).toEqual([])
  expect(lint('The parts are these.\n- One.\n  - Two.\n    - Three.')).toMatchObject([{ line: 4, rule: 'list-nesting', severity: 'error', message: 'Second sub-level. A list has one sub-level at most, and only where the source nests the same items.' }])
  expect(rulesOf('Run these steps in order.\n1. Stop the worker.\n   a. Drain the queue.\n   b. Check that it is empty.\n2. Deploy.\n   - Watch the logs.')).toEqual([])
  expect(rulesOf('Run these steps in order.\n1. Stop the worker.\n   - Drain the queue.\n     - Check each shard.')).toEqual(['list-nesting'])
  expect(rulesOf('Run these steps in order.\n1. Stop the worker.\n- Deploy.\n  - Watch the logs.')).toEqual([])
  expect(rulesOf('The job failed — again.')).toEqual(['em-dash'])
  expect(rulesOf('The job failed -- again.')).toEqual(['em-dash'])
  expect(rulesOf('The job failed - again.')).toEqual(['em-dash'])
  expect(rulesOf('Rows 3 - 5 of the import failed:\n- The well-known one.\n- Run `a - b`.')).toEqual([])
  expect(rulesOf('One fails. Two fails. Three fails. Four fails.')).toEqual([])
  expect(lint('One fails. Two fails. Three fails. Four fails. Five fails.')).toMatchObject([{ rule: 'paragraph-length', severity: 'warning' }])
  expect(rulesOf('The export has these open parts:\n- One fails. Two fails. Three fails. Four fails. Five fails.')).toEqual(['paragraph-length'])
  expect(rulesOf(`${'Sam checks the next batch of refunds on Monday morning. '.repeat(3)}`)).toEqual(['repeat', 'repeat'])
  expect(rulesOf(`${'word '.repeat(19)}end. ${'term '.repeat(19)}end. ${'name '.repeat(19)}end.`)).toEqual([])
  expect(rulesOf(`${'word '.repeat(19)}end. ${'term '.repeat(19)}end. ${'name '.repeat(20)}end.`)).toEqual(['paragraph-length'])
  expect(rulesOf('One.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.')).toEqual([])
  expect(lint('One.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n\nSix.')).toMatchObject([{ line: 11, rule: 'paragraph-count', severity: 'error' }])
  expect(rulesOf('One.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n\nThese checks are still open:\n- Six.\n- Seven.')).toEqual([])
  expect(rulesOf('One.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n\nThese checks are still open:\n\n- Six.\n- Seven.')).toEqual([])
  expect(rulesOf('One.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n\nSix is done.\n\n- Seven.\n- Eight.')).toEqual(['paragraph-count'])
  expect(rulesOf(`The export has these open parts:\n- ${'word '.repeat(26)}end.`)).toEqual(['sentence-length'])
  expect(rulesOf(`The export has these open parts:\n${'- One.\n'.repeat(10)}\nRun these steps in order:\n1. One.\n2. Two.`)).toEqual([])
  expect(lint(`The export has these open parts:\n${'- One.\n'.repeat(11)}`)).toEqual([{ line: 2, rule: 'list-length', severity: 'warning', message: 'This list has 11 bullets. Split it only where the source already has groups. Otherwise keep it as it is.' }])
  expect(rulesOf(`Run these steps in order:\n${[1, 2, 3, 4, 5, 6].map((step) => `${step}. Stop the worker.\n${'   - Drain the queue.\n'.repeat(3)}`).join('')}`)).toEqual([])
  expect(rulesOf(`Run these steps in order:\n${'1. Stop the worker.\n   - Drain the queue.\n'.repeat(11)}`)).toEqual(['list-length'])
  expect(rulesOf('Run `a` and then `b`.')).toEqual([])
  expect(lint('Run `a`, `b` and `c`.\n\nThen run `d`.')).toMatchObject([{ line: 1, rule: 'code-spans', severity: 'warning' }])
  expect(lint('Run `a`, `b` and `c`.', 'review')).toEqual([])
  expect(lint('These two checks did not pass:\n- **Export.** The CSV has no currency column.\n- **Email:** The mail server is down.').filter((finding) => finding.rule === 'bold-lead')).toMatchObject([{ line: 3, severity: 'warning' }])
  expect(rulesOf('These two checks did not pass:\n- **Export.** The CSV has no currency column.\n- The mail server is down.')).toEqual([])
  expect(rulesOf('These two checks did not pass:\n- The **CSV** has no currency column.\n- **Do not deploy.**')).toEqual([])
  expect(rulesOf('The checks are done.\n\nStatus by area:\n- Export passes.')).toEqual(['label-line'])
  expect(rulesOf('Maya, please review.\nStill failing:\n- AC-3.2')).toEqual([])
  expect(rulesOf(`${'word '.repeat(26)}end.`)).toEqual(['sentence-length'])
})

/** A message of exactly `count` words, at most 300, in paragraphs of 3 sentences, with nothing else for the lint to find. */
function message(count: number): string {
  const sentences = Array.from({ length: Math.ceil(count / 20) }, (_, index) => `${Array.from({ length: Math.min(20, count - index * 20) - 1 }, (_, word) => `s${index}w${word} `).join('')}end${index}.`)
  return Array.from({ length: Math.ceil(sentences.length / 3) }, (_, index) => sentences.slice(index * 3, index * 3 + 3).join(' ')).join('\n\n')
}

test('a type has a word guide that warns and a cap that fails', () => {
  const limits = { reply: [35, 120], request: [35, 250], status: [40, 200], review: [60, 120], comment: [60, 200], announcement: [80, 200] } as const
  for (const type of Object.keys(limits).filter(isMessageType)) {
    const [guide, cap] = limits[type]
    expect(lint(message(guide), type)).toEqual([])
    expect(lint(message(guide + 1), type)).toMatchObject([{ line: 1, rule: 'word-default', severity: 'warning' }])
    expect(lint(message(cap), type)).toMatchObject([{ rule: 'word-default', severity: 'warning' }])
    expect(lint(message(cap + 1), type)).toMatchObject([{ line: 1, rule: 'word-cap', severity: 'error' }])
  }
})

test('a list marker is not a word', () => {
  const steps = `Run these steps in order:\n${Array.from({ length: 10 }, (_, index) => `${index + 1}. Stop the worker.`).join('\n')}`
  expect(lint(steps, 'reply')).toEqual([])
  expect(lint(`${steps}\n   a. Wait.`, 'reply')).toMatchObject([{ rule: 'word-default', message: expect.stringContaining('has 36 words') }])
})

test('a paragraph under a bold group name is not a prose paragraph', () => {
  const sentence = (index: number) => `${Array.from({ length: 16 }, (_, word) => `s${index}w${word} `).join('')}end${index}.`
  const groups = ['Billing', 'Cards', 'Payroll', 'Reports'].map((name, index) => `**${name}**\n${sentence(index * 2)} ${sentence(index * 2 + 1)}`)
  const post = [sentence(8), ...groups, sentence(9)].join('\n\n')
  expect(lint(post)).toEqual([])
  expect(lint(post, 'announcement').map((finding) => finding.rule)).toEqual(['word-default'])
  expect(lint(post.replace(/\*\*\w+\*\*\n/g, '')).map((finding) => finding.rule)).toEqual(['paragraph-count'])
  expect(lint(post.replace('**Cards**\n', '**Cards**\n> ')).map((finding) => finding.rule)).toContain('heading')
  expect(lint(post.replace('**Cards**\n', '**Cards**\n```\n').concat('\n```')).map((finding) => finding.rule)).toContain('heading')
})

test('a reply or a review takes no group name above a paragraph', () => {
  const sentence = (index: number) => `${Array.from({ length: 16 }, (_, word) => `s${index}w${word} `).join('')}end${index}.`
  const post = `${sentence(0)}\n\n**Why it failed**\n${sentence(1)} ${sentence(2)}\n\n**Open**\n- ${sentence(3)}\n\n${[4, 5, 6, 7, 8, 9, 10].map(sentence).join('\n\n')}`
  const of = (rule: string, type?: 'reply' | 'review' | 'status') => lint(post, type).filter((finding) => finding.rule === rule)
  expect(of('heading')).toEqual([])
  expect(of('heading', 'status')).toEqual([])
  for (const type of ['reply', 'review'] as const) {
    expect(of('heading', type)).toMatchObject([{ line: 3, message: expect.stringContaining(`A ${type} never has a group name above a paragraph.`) }])
  }
})

test('a message over the word cap or the paragraph limit gets the cut order, for every type', () => {
  const neverCut = "Never shorten a kept point: its condition, finished step, owner, date, @mention, reference and the source's reason stay."
  const cutOrder = "Delete each whole line that fails rule 1: what the thread or the reader already said, background that no kept point rests on, another person's status, a gap nobody asked about."
  const sixParagraphs = Array.from({ length: 6 }, (_, index) => `Sam checks batch ${index} on Monday.`).join('\n\n')
  for (const type of [undefined, 'reply', 'review', 'request', 'status', 'comment', 'announcement'] as const) {
    const [overCap] = lint(message(251), type)
    expect(overCap).toMatchObject({ rule: 'word-cap', severity: 'error' })
    expect(overCap?.message).toContain(`${cutOrder} ${neverCut} If everything`)
    expect(overCap?.message).toEndWith('If everything left is needed, send it as it is.')
    const [overCount] = lint(sixParagraphs, type).filter((finding) => finding.rule === 'paragraph-count')
    const short = type === 'reply' || type === 'review'
    expect(overCount?.message).toBe(`This ${type ?? 'message'} has 6 prose paragraphs. The limit is ${short ? 4 : 5}. ${cutOrder} Then keep the sentences of one thought together. ${neverCut} If everything left is needed, send it as it is.`)
    expect(`${overCap?.message}${overCount?.message}`).not.toContain('exempt')
  }
})

test('a line that only points at what follows is a pointer line, unless it holds an ask', () => {
  const pointers = (line: string) => lint(`The checks are done.\n\n${line}\n- The first item.\n- The second item.`).map((finding) => finding.rule)
  for (const line of ['The card history and the sync logs show this:', 'The rollout still needs these:', 'This release changes the following:', 'The open checks are listed below:', 'The steps are as follows:']) {
    expect(pointers(line)).toEqual(['pointer-line'])
  }
  expect(lint('The checks are done.\n\nThe rollout still needs these:\n- One.')).toMatchObject([{ line: 3, severity: 'warning' }])
  for (const line of ['Please check the following:', 'Can you confirm these:', 'Could you send me the following:', 'Which of these do you want? Pick from the following:', 'These checks did not pass:']) {
    expect(pointers(line)).toEqual([])
  }
  expect(pointers('That needs these:')).toEqual(['label-line'])
  expect(pointers('Please see the open checks below:')).toEqual(['pointer-line'])
  expect(pointers('Please note the following:')).toEqual(['label-line'])
  expect(lint('The checks are done.\n\nThe rollout still needs these:\n\n- One.').map((finding) => finding.rule)).toEqual(['pointer-line'])
  expect(lint('The key is wrong.\n\nSet the key like this:\n```\nKEY=1\n```')).toEqual([])
  expect(lint('The key is wrong.\n\nThe old error looked like this:\n> timeout')).toEqual([])
  expect(lint('The key is wrong.\n\nThe old error looked like this:\n\nNo key was set.')).toEqual([])
})

test('a line of only @mentions above a list is not a label line', () => {
  const items = "1. Yes, it's on staging.\n2. Can you rerun AC-5.1?"
  for (const line of ['@Maya', '@Maya @Sam', '@Maya, @Sam', '<@U123ABC>']) expect(lint(`${line}\n${items}`)).toEqual([])
  expect(lint(`@Maya checks\n${items}`).map((finding) => finding.rule)).toEqual(['label-line'])
})

test('a short lead-in that opens with an ask is not a label line', () => {
  const labels = (line: string) => lint(`The checks are done.\n\n${line}\n- Check the logs.\n- Rerun the import.`).map((finding) => finding.rule)
  for (const line of ['Can you please:', 'Could you:', 'Please check:', 'Maya, please check:', '@maya, can you:', 'Hi Maya, please check:', '@maya please check:']) expect(labels(line)).toEqual([])
  for (const line of ['Please note:', 'Please see below:', 'Please find attached:']) expect(labels(line)).toEqual(['label-line'])
  expect(labels('Checks to run:')).toEqual(['label-line'])
})

test('a message with no type has a cap of 250 words and no guide', () => {
  expect(lint(message(250))).toEqual([])
  expect(lint(message(251))).toMatchObject([{ line: 1, rule: 'word-cap', severity: 'error' }])
})

test('a line of only a cc or @mentions is no sentence and no paragraph, and its words count', () => {
  const mentions = Array.from({ length: 30 }, (_, index) => `@person${index}`).join(' ')
  const names = Array.from({ length: 30 }, () => 'Maya, Sam').join(', ')
  const paragraphs = Array.from({ length: 4 }, (_, index) => `Sam checks batch ${index} on Monday.`).join('\n\n')
  const lowercase = Array.from({ length: 30 }, () => 'maya, sam').join(', ')
  const roles = Array.from({ length: 12 }, (_, index) => `@person${index} (design)`).join(', ')
  for (const line of [`cc ${mentions}`, `cc: ${names} and Nina`, mentions, `(cc ${mentions})`, `/cc ${mentions}`, `cc ${mentions} @org/infra`, `@org/infra ${mentions}`, `cc ${mentions} for visibility`, `cc: ${lowercase}`, `CC: ${roles}`]) {
    expect(lint(`${paragraphs}\n\n${line}`, 'reply').filter((finding) => finding.severity === 'error')).toEqual([])
    expect(lint(`${paragraphs}\n${line}`, 'reply').filter((finding) => finding.severity === 'error')).toEqual([])
  }
  expect(lint(`${paragraphs}\n\ncc ${mentions}`, 'reply')).toMatchObject([{ rule: 'word-default', message: expect.stringContaining('This reply has 55 words.') }])
  for (const request of [`cc ${mentions}, please check each batch before the release on Monday.`, `cc ${mentions} can you check each batch`, `cc ${mentions}. The batch job fails on Monday and ${mentions}`]) {
    expect(lint(`${paragraphs}\n\n${request}`, 'reply').map((finding) => finding.rule)).toContain('sentence-length')
  }
  expect(lint(`cc ${mentions}, please check each batch before the release on Monday.`).at(-1)?.message).toBe('This sentence has 40 words. The limit is 25. Cut words that carry no fact, or split it where a second thought starts.')
  expect(lint(`${paragraphs}\n\nCopying Sam on this one.`, 'reply').map((finding) => finding.rule)).toContain('paragraph-count')
})

test('a tab indents a bullet by one level', () => {
  const rulesOf = (text: string) => lint(text).map((finding) => finding.rule)
  expect(rulesOf('The parts are these.\n- One.\n\t- Two.\n\t- Three.\n- Four.')).toEqual([])
  expect(lint('The parts are these.\n- One.\n\t- Two.\n\t\t- Three.')).toMatchObject([{ line: 4, rule: 'list-nesting' }])
  expect(lint('The parts are these.\n- One.\n  - Two.\n\t\t- Three.')).toMatchObject([{ line: 4, rule: 'list-nesting' }])
  const subBullets = Array.from({ length: 11 }, (_, index) => `\t- Part ${index} of the first item.`).join('\n')
  expect(rulesOf(`The parts are these.\n- One.\n${subBullets}`)).toEqual(rulesOf(`The parts are these.\n- One.\n${subBullets.replaceAll('\t', '  ')}`))
  expect(rulesOf(`The parts are these.\n- One.\n${subBullets}`)).not.toContain('list-length')
})

test('a reply or a review has a limit of 4 prose paragraphs, and any other message 5', () => {
  const paragraphs = (count: number) => Array.from({ length: count }, (_, index) => `Sam checks batch ${index} on Monday.`).join('\n\n')
  const counts = (count: number, type?: 'reply' | 'review' | 'status') => lint(paragraphs(count), type).filter((finding) => finding.rule === 'paragraph-count')
  for (const type of ['reply', 'review'] as const) {
    expect(counts(4, type)).toEqual([])
    expect(counts(5, type)).toMatchObject([{ line: 9, severity: 'error' }])
    expect(lint(`${paragraphs(4)}\n\nThese checks are still open:\n- One.\n- Two.`, type).map((finding) => finding.rule)).toEqual([])
  }
  for (const type of [undefined, 'status'] as const) {
    expect(counts(5, type)).toEqual([])
    expect(counts(6, type)).toMatchObject([{ line: 11 }])
  }
})

test('with the thread, a line that shares a run of 5 words with it repeats the thread', () => {
  const thread = 'Maya: can we reset the staging database today?\nThe nightly export job failed on ABC-123 again.'
  const reply = 'Not yet.\n\nThe nightly export job failed on the old build, and ABC-123 has the fix.\n- Reset it after 4pm.'
  const message = 'Line 3 repeats the thread. Delete it, or keep only what is new. A name that the thread uses may stand.'
  expect(lint(reply, 'reply', thread)).toEqual([{ line: 3, rule: 'lead-repeat', severity: 'warning', message }])
  expect(lint(reply, 'reply')).toEqual([])
  expect(lint('ABC-123 has the fix.\n- ABC-123 ships after 4pm, by the end of the week.', 'reply', `${thread}\nWe ship by the end of the week.`).map((finding) => finding.message)).toEqual(['Line 2 repeats the opening. Keep the fact in one place.'])
  expect(lint('Yes, the nightly export job failed on both builds.', 'reply', thread)).toMatchObject([{ line: 1, rule: 'lead-repeat' }])
  expect(lint('Not yet.\n\n> The nightly export job failed on ABC-123 again.\n\nSam has the fix.', 'reply', thread)).toEqual([])
})

test('a later line that shares a ticket ID or a run of 5 words with the opening repeats it', () => {
  const leadRepeats = (text: string) => lint(text).filter((finding) => finding.rule === 'lead-repeat')
  expect(leadRepeats('ABC-123 is verified by QA.\n\n**With QA**\n- ABC-123: tax fields on the invoice.\n- ABC-124: refund retries.')).toEqual([{ line: 4, rule: 'lead-repeat', severity: 'warning', message: 'Line 4 repeats the opening. Keep the fact in one place.' }])
  expect(leadRepeats('The export job is done by Friday.\n\nThese are open:\n- Sam says the Export job is done, by Friday.')).toMatchObject([{ line: 4 }])
  expect(leadRepeats('The export job is done by Friday.\n\nThese are open:\n- Sam says the export job is late.')).toEqual([])
  expect(leadRepeats('The update for this week follows.\n\n- ABC-123 is verified.\n- ABC-123 needs a second check.')).toEqual([])
  expect(leadRepeats('@maya @sam\n\nABC-123 is verified by QA.\n\n- ABC-123 is with QA.')).toMatchObject([{ line: 5 }])
  expect(leadRepeats('https://example.com/ABC-123\n\nThe fix is verified by QA.\n\n- ABC-123 is with QA.')).toEqual([])
  expect(leadRepeats('ABC-123 is verified by QA.\n\n> ABC-123 is verified by QA.\n\n```\nABC-123\n```')).toEqual([])
  expect(leadRepeats('- ABC-123 is verified.\n- ABC-123 needs a second check.')).toEqual([])
  expect(leadRepeats('ABC-123 is ready for QA.\n\nThe fix for ABC-123 is in build 40.')).toEqual([])
  expect(leadRepeats('The notes are done.\n\n**Decisions**\nABC-123 ships first.\n\n**Open**\nABC-123 has no owner.')).toEqual([])
  expect(leadRepeats('ABC-123 ships first.\n\n**Decisions**\nABC-123 ships in build 40.')).toMatchObject([{ line: 4 }])
  expect(leadRepeats('Please review ABC-1 and ABC-2:\n- ABC-1 adds the export.\n- ABC-2 adds the import.')).toMatchObject([{ line: 2 }, { line: 3 }])
  expect(leadRepeats('The export writes UTF-8 with a SHA-256 sum, as ISO-8601 asks, for Q3-2026.\n\n- UTF-8 files open in the viewer.\n- SHA-256 and ISO-8601 stay, and Q3-2026 is the target.')).toEqual([])
  expect(leadRepeats('We ship the export by the end of the week.\n\n- Sam tests it by the end of the week.')).toEqual([])
  expect(leadRepeats('The export job is done by Friday.\n\n- Sam says the export\n  job is done by Friday, and the export job is done by Friday.')).toHaveLength(1)
  const roadmap = 'Roadmap for July to September: the ledger migration moves first.\n\n1. Ledger migration: Asha owns the dry run, due 14 August.\n2. Card limits: Tom, due 30 August.\n\nThe payroll export moved out.'
  expect(lint(roadmap)).toEqual([])
})

test('a sentence of 6 or more words that appears twice is a repeat', () => {
  const repeats = (text: string) => lint(text).filter((finding) => finding.rule === 'repeat')
  expect(repeats('Sam is checking the provider logs now.\n\nThe fix is in.\n- sam is  checking the provider, logs now!')).toMatchObject([{ line: 4, severity: 'warning', message: 'This sentence is also on line 1. Say it once.' }])
  expect(repeats('Sam is checking the logs.\n\nSam is checking the logs.')).toEqual([])
  expect(repeats('Retry the import 3 times on staging.\n\nRetry the import 5 times on staging.')).toEqual([])
  expect(repeats('The latency rose to 3.5 seconds today.\n\nThe latency rose to 35 seconds today.')).toEqual([])
  expect(repeats('We can deploy this on Friday evening.\n\nWe can\'t deploy this on Friday evening.')).toEqual([])
  expect(repeats('Run `Deploy` on the staging box first.\n\nRun `deploy` on the staging box first.')).toEqual([])
  expect(repeats('Run `make deploy` on the staging box.\n\nRun `make deploy` on the staging box.')).toHaveLength(1)
  expect(repeats('Sam is checking the provider logs now.\n\n> Sam is checking the provider logs now.\n\n```\nSam is checking the provider logs now.\n```')).toEqual([])
})

test('the 100-word review reply passes and the 248-word draft of it fails on the cap', () => {
  const short = lint(read('scripts/fixtures/review-short.md'), 'review')
  expect(short.map((finding) => finding.rule)).toEqual(['word-default'])
  expect(hasErrors(short)).toBe(false)
  expect(lint(read('scripts/fixtures/review-long.md'), 'review').filter((finding) => finding.severity === 'error')).toMatchObject([{ rule: 'word-cap' }])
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
  'ABC-123 is fixed:',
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
  expect(cli(['--type', 'reply'], 'Two words. Two words.\n\n'.repeat(4)).exitCode).toBe(0)
  expect(cli(['--type', 'reply'], message(40)).stdout.toString()).toContain('line 1: word-default: warning: This reply has 40 words. The guide is 35.')
  expect(cli(['--type', 'reply'], message(40)).exitCode).toBe(0)
  expect(cli(['--type', 'reply'], message(121)).exitCode).toBe(1)
  expect(cli([], '# Status').exitCode).toBe(1)
  expect(cli(['--json'], '# Status').stdout.toString()).toContain('"rule": "heading"')
  expect(cli(['--type', 'memo'], 'x').exitCode).toBe(2)
  const threadFile = join(hookTmp, 'thread.md')
  writeFileSync(threadFile, 'The nightly export job failed on the old build.')
  expect(cli(['--thread', threadFile], 'Yes, the nightly export job failed twice.').stdout.toString()).toBe('line 1: lead-repeat: warning: Line 1 repeats the thread. Delete it, or keep only what is new. A name that the thread uses may stand.\n')
  expect(cli(['--thread', threadFile], 'Yes, the nightly export job failed twice.').exitCode).toBe(0)
  expect(cli([], 'Yes, the nightly export job failed twice.').stdout.toString()).toBe('')
  expect(cli(['--thread', join(hookTmp, 'missing.md')], 'x').exitCode).toBe(2)
  expect(cli(['--thread', threadFile], '').exitCode).toBe(2)
  expect(cli(['--thread', threadFile], ' \n').exitCode).toBe(2)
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

test('the hook blocks a message of more than 250 words once', () => {
  const first = send({ channel_id: 'C1', message: message(255) })
  expect(first.exitCode).toBe(2)
  expect(first.stderr.toString()).toContain('line 1: word-cap: This message has 255 words. The cap is 250.')
  expect(send({ channel_id: 'C1', message: message(255) }).exitCode).toBe(0)
  expect(send({ channel_id: 'C1', message: message(250) }).exitCode).toBe(0)
})

test('the hook allows a clean message, a tool with no text, and input it cannot read', () => {
  const allowed = [send({ body: 'The deploy is done.' }), send({ file_path: '/tmp/a' }, 'Read'), hook('{not json'), hook('')]
  for (const result of allowed) {
    expect(result.exitCode).toBe(0)
    expect(result.stderr.toString()).toBe('')
  }
})

test('a bullet item whose count is the fact is not a lead-in, with any bullet marker', () => {
  const item = 'Four unauthorised transactions totalling USD 4,210.50 were approved at Northwind Books. Three attempts were declined.'
  for (const marker of ['-', '•', '◦', '▪', '‣', '·']) {
    expect(lint(`The card was blocked after these events:\n${marker} ${item}\n${marker} Three cards were replaced.`)).toEqual([])
  }
})
