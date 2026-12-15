#!/usr/bin/env bun
/**
 * Structure lint for a message that a person reads. It checks headings, label lines, counted lead-ins, list length and nesting,
 * sentence count and length, dashes, code spans and a first line that is only a greeting. It skips fenced
 * code and quoted lines. It does not judge words, facts or readability, which the skill's prose owns.
 *
 * Usage: bun lint.ts [--json] [--type <type>] [file]    Reads stdin when no file is given.
 * Exit 0 clean, 1 findings, 2 usage error. A word-default warning does not change the exit code.
 */
import { readFileSync } from 'node:fs'

/** Upper guide in words for each short message type. `references/sources.md` gives the source of each number. */
export const WORD_DEFAULTS = { reply: 60, request: 125, status: 100, announcement: 100, review: 60, comment: 100 } as const
export type MessageType = keyof typeof WORD_DEFAULTS
export const isMessageType = (value: string): value is MessageType => value in WORD_DEFAULTS

export const MAX_SENTENCE_WORDS = 25
export const MAX_SENTENCES = 3
export const MAX_BULLETS = 10
export const MAX_CODE_SPANS = 2
export const MAX_LABEL_WORDS = 4
export const MAX_GROUP_NAME_WORDS = 6

export type Rule =
  | 'heading' | 'bold-label' | 'label-line' | 'count-lead' | 'list-length' | 'list-nesting'
  | 'paragraph-length' | 'sentence-length' | 'em-dash' | 'code-spans' | 'greeting-only' | 'word-default'
export type Finding = { line: number; rule: Rule; severity: 'error' | 'warning'; message: string }

type Segment = { line: number; text: string }
type Unit = { kind: 'paragraph' | 'bullet'; segments: Segment[] }

const FENCE = /^\s*(```|~~~)/
const QUOTE = /^\s*(>|&gt;)/
const HEADING = /^\s{0,3}#{1,6}\s+\S/
/** A list item. A letter marker such as "a." counts only when indented, as a sub-step. */
const BULLET = /^(\s*)(?:[-*+•◦▪‣·]|\d+[.)]|(?<=\s{2})[a-z][.)])\s+(\S.*)$/
const NUMBERED = /^\s*\d+[.)]\s/
const INLINE_CODE = /`[^`\n]+`/g
/** A whole line in bold or italics that does not end a sentence. "*Do not deploy.*" is emphasis, not a heading. */
const WHOLE_LINE_BOLD = /^\s*(\*\*|__|\*)(\S.*?)\1:?\s*$/
const BOLD_LABEL = /^\s*(?:(?:[-*+•◦▪‣·]|\d+[.)])\s+)?(\*\*|__)[^*_]+?(?::\1|\1:)/
const GREETING = /^\s*(?:hi|hello|hey|greetings|good (?:morning|afternoon|evening))(?:\s+[@\w.'-]+){0,2}\s*[,!.:]*\s*$/i
/** An em dash, a spaced double hyphen, or a spaced hyphen between two lowercase words. "A - B" and "Acme - FZCO" are names or ranges. */
const DASH = /—|\S\s+--\s+\S|[a-z,]\s+-\s+[a-z]/
/** A count that can announce a list: two to twelve. A larger number is a fact, not a count of the bullets below. */
const COUNT = '(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[2-9]|1[0-2])'
/** A noun that only names the list. */
const GENERIC = '(?:things|items|points|parts|ways|reasons|areas|steps|options|issues|questions|problems|changes|categories|groups|kinds|types|notes|updates)'
const OPENER = '(?:(?:the|these|those|all|here are|there are|we have|i have)\\s+)?'
/**
 * A lead-in that counts generic items and says nothing else: "Five things slow us down:", "This affects you in two ways:".
 * A count on a specific noun names the items ("These two checks did not pass:") and is a fact, so it never fires.
 */
const COUNT_LEADS = [
  new RegExp(`^${OPENER}${COUNT}\\s+(?:(?!(?:of|[ap]m)\\b)[a-z-]+\\s+)?${GENERIC}\\b`, 'i'),
  new RegExp(`\\b(?:in|into|are|have|has|these|those|the|following)\\s+${COUNT}\\s+(?:[a-z-]+\\s+)?${GENERIC}\\s*[:.]?\\s*$`, 'i'),
  new RegExp(`^(?:(?:there are|here are|we have|i have)\\s+)?(?:a couple of|a few|several)\\s+(?:[a-z-]+\\s+)?${GENERIC}\\b`, 'i'),
]
const lastSentence = (line: string): string => line.trim().replace(ABBREVIATION, '$1').split(/(?<=[.!?])\s+/).at(-1) ?? ''
const countsItsList = (line: string): boolean => COUNT_LEADS.some((pattern) => pattern.test(lastSentence(line)))
/** A full stop after one of these does not end a sentence. */
const ABBREVIATION = /\b(Dr|Mr|Mrs|Ms|Prof|vs|approx|e\.g|i\.e)\./gi

const countWords = (text: string): number => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

/** Splits a paragraph or a bullet into sentences, and keeps the line where each sentence starts. */
function sentencesOf(segments: Segment[]): Segment[] {
  const sentences: Segment[] = []
  let current = ''
  let startLine = segments[0]?.line ?? 1
  for (const { line, text } of segments) {
    for (const piece of text.trim().replace(ABBREVIATION, '$1').split(/(?<=[.!?])\s+/)) {
      if (current === '') startLine = line
      current = current === '' ? piece : `${current} ${piece}`
      if (/[.!?]$/.test(piece)) {
        sentences.push({ line: startLine, text: current })
        current = ''
      }
    }
  }
  if (current !== '') sentences.push({ line: startLine, text: current })
  return sentences
}

export function lint(text: string, type?: MessageType): Finding[] {
  const findings: Finding[] = []
  const error = (line: number, rule: Rule, message: string) => findings.push({ line, rule, severity: 'error', message })

  let fenced = false
  let words = 0
  let codeSpans = 0
  let greetingChecked = false
  let startsParagraph = true
  let unit: Unit | null = null
  let list: { start: number; indent: number; bullets: number; nested: boolean; gap: boolean; underStep: boolean; subIndent: number | null } | null = null

  const closeUnit = () => {
    if (!unit) return
    const sentences = sentencesOf(unit.segments)
    const first = sentences[0]
    if (first && sentences.length > MAX_SENTENCES) {
      error(first.line, 'paragraph-length', `This ${unit.kind} has ${sentences.length} sentences. Keep it to about ${MAX_SENTENCES}.`)
    }
    for (const sentence of sentences) {
      const count = countWords(sentence.text)
      if (count > MAX_SENTENCE_WORDS) error(sentence.line, 'sentence-length', `This sentence has ${count} words. The limit is ${MAX_SENTENCE_WORDS}.`)
    }
    unit = null
  }
  const closeList = () => {
    if (list && list.bullets > MAX_BULLETS) error(list.start, 'list-length', `This list has ${list.bullets} bullets. Split it only where the source already has groups. Otherwise keep it as it is.`)
    list = null
  }

  const lines = text.split(/\r?\n/)
  lines.forEach((raw, index) => {
    const line = index + 1
    if (FENCE.test(raw)) {
      fenced = !fenced
      closeUnit()
      return
    }
    if (fenced || QUOTE.test(raw)) return closeUnit()
    if (raw.trim() === '') {
      closeUnit()
      startsParagraph = true
      if (list) list.gap = true
      return
    }
    const opensParagraph = startsParagraph
    startsParagraph = false

    const spansBefore = codeSpans
    codeSpans += raw.match(INLINE_CODE)?.length ?? 0
    if (spansBefore <= MAX_CODE_SPANS && codeSpans > MAX_CODE_SPANS) {
      error(line, 'code-spans', `More than ${MAX_CODE_SPANS} code spans. Keep code font for a command, code, a path or an exact error string.`)
    }

    const visible = raw.replace(INLINE_CODE, 'code')
    words += countWords(visible)
    if (!greetingChecked) {
      greetingChecked = true
      if (GREETING.test(visible)) error(line, 'greeting-only', 'The first line is only a greeting. Start with the ask, decision, answer or outcome.')
    }
    if (DASH.test(visible)) error(line, 'em-dash', 'Dash between clauses. End the sentence or use a comma.')

    const bold = WHOLE_LINE_BOLD.exec(visible)
    const boldHeading = bold?.[1] && bold[2] && !bold[2].includes(bold[1]) && !/[.!?]$/.test(bold[2])
    const aboveBullet = BULLET.test(lines[index + 1] ?? '')
    // A long post may name its groups: a few bold words, no colon, directly above the group's list.
    if (boldHeading && aboveBullet && !visible.includes(':') && countWords(visible) <= MAX_GROUP_NAME_WORDS) {
      closeUnit()
      closeList()
      return
    }
    if (HEADING.test(visible) || boldHeading) {
      closeUnit()
      closeList()
      return error(line, 'heading', `Heading. A message has no headings. Delete a heading that stands above prose. In a long post whose source has groups, keep each list as bullets under the source's group name in bold, at most ${MAX_GROUP_NAME_WORDS} words with no colon, on the line directly above the list.`)
    }
    if (BOLD_LABEL.test(visible)) error(line, 'bold-label', 'Bold label with a colon. Write the label into the sentence.')

    const bullet = BULLET.exec(visible)
    if (bullet) {
      closeUnit()
      const indent = bullet[1]?.length ?? 0
      list ??= { start: line, indent, bullets: 0, nested: false, gap: false, underStep: false, subIndent: null }
      list.gap = false
      if (indent <= list.indent + 1) {
        list.bullets += 1
        list.underStep = NUMBERED.test(visible)
        list.subIndent = null
      } else {
        // One sub-level is allowed, and only under a numbered step.
        list.subIndent ??= indent
        const allowed = list.underStep && indent <= list.subIndent + 1
        if (!allowed && !list.nested) {
          list.nested = true
          error(line, 'list-nesting', 'Nested bullet. A list has one level, plus one sub-level under a numbered step.')
        }
      }
      unit = { kind: 'bullet', segments: [{ line, text: bullet[2] ?? '' }] }
      return
    }

    const endsInColon = /:\s*$/.test(visible)
    if ((endsInColon || aboveBullet) && countsItsList(visible)) {
      error(line, 'count-lead', 'This line only counts the items below. The list stays a list, and only this line changes. Delete it, or name the items and what they share. A number that is a fact from the source stays: send the identical text again and it goes through.')
    } else if (opensParagraph && countWords(visible) <= MAX_LABEL_WORDS && (endsInColon || (aboveBullet && !/[.!?,;]\s*$/.test(visible)))) {
      error(line, 'label-line', `Label line. The list below stays a list, and only this line changes. Delete it, or write a full lead-in sentence that says something the items do not, as in "Please check these with the vendor:". In a long post whose source has groups, write the source's group name in bold instead, at most ${MAX_GROUP_NAME_WORDS} words with no colon, directly above the list.`)
    }
    const continuesBullet = list !== null && !list.gap && /^\s{2,}/.test(raw)
    if (list && !continuesBullet) {
      closeUnit()
      closeList()
    }
    unit ??= { kind: 'paragraph', segments: [] }
    unit.segments.push({ line, text: visible })
  })
  closeUnit()
  closeList()

  if (type && words > WORD_DEFAULTS[type]) {
    findings.push({ line: 1, rule: 'word-default', severity: 'warning', message: `This message has ${words} words. The guide for a ${type} is ${WORD_DEFAULTS[type]}. Keep every fact the reader acts on.` })
  }
  return findings.sort((a, b) => a.line - b.line)
}

export const hasErrors = (findings: Finding[]): boolean => findings.some((finding) => finding.severity === 'error')
export const format = ({ line, rule, severity, message }: Finding): string =>
  `line ${line}: ${rule}: ${severity === 'warning' ? 'warning: ' : ''}${message}`

const USAGE = `Usage: bun lint.ts [--json] [--type <type>] [file]

Checks the structure of a message that a person reads. Reads stdin when no file is given.

  --type <type>  Warn when the message is longer than the type's guide: ${Object.keys(WORD_DEFAULTS).join(', ')}.
  --json         Print the findings as JSON.
  --help         Print this text.

Exit 0 clean, 1 findings, 2 usage error. A warning does not change the exit code.`

function main(args: string[]): number {
  let json = false
  let type: MessageType | undefined
  let file: string | undefined
  const usageError = (message: string): number => {
    console.error(`lint: ${message}\n\n${USAGE}`)
    return 2
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? ''
    if (arg === '--help' || arg === '-h') {
      console.log(USAGE)
      return 0
    }
    if (arg === '--json') json = true
    else if (arg === '--type' || arg.startsWith('--type=')) {
      const value = arg === '--type' ? (args[++i] ?? '') : arg.slice('--type='.length)
      if (!isMessageType(value)) return usageError(`unknown type "${value}"`)
      type = value
    } else if (arg.startsWith('-')) return usageError(`unknown option "${arg}"`)
    else if (file !== undefined) return usageError('more than one file')
    else file = arg
  }
  if (file === undefined && process.stdin.isTTY) return usageError('no file and no text on stdin')

  let text: string
  try {
    text = readFileSync(file ?? 0, 'utf8')
  } catch {
    return usageError(`cannot read ${file ?? 'stdin'}`)
  }

  const findings = lint(text, type)
  if (json) console.log(JSON.stringify({ findings }, null, 2))
  else for (const finding of findings) console.log(format(finding))
  return hasErrors(findings) ? 1 : 0
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2))
