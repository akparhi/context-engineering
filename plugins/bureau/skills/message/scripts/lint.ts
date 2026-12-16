#!/usr/bin/env bun
/**
 * Structure lint for a message that a person reads. It checks headings, label lines, pointer lines, bold labels on bullets, counted lead-ins,
 * list length and nesting, paragraph count and length, sentence length, word count, repeated sentences, a repeat of the opening, dashes, code spans and
 * a first line that is only a greeting. It skips fenced code and quoted lines. It does not judge words, facts or readability,
 * which the skill's prose owns.
 *
 * Usage: bun lint.ts [--json] [--type <type>] [--thread <file>] [file]    Reads stdin when no file is given.
 * Exit 0 clean, 1 findings, 2 usage error. A warning does not change the exit code.
 */
import { readFileSync } from 'node:fs'

/** Words above which the lint asks for one shorter draft. `references/sources.md` gives the source of each number. */
export const WORD_GUIDES = { reply: 35, request: 35, status: 40, review: 60, comment: 60, announcement: 80 } as const
export type MessageType = keyof typeof WORD_GUIDES
export const isMessageType = (value: string): value is MessageType => value in WORD_GUIDES
/** Words above which the lint fails. */
export const WORD_CAPS: Record<MessageType, number> = { reply: 120, review: 120, request: 250, status: 200, comment: 200, announcement: 200 }
export const UNTYPED_WORD_CAP = 250

export const MAX_SENTENCE_WORDS = 25
export const MAX_SENTENCES = 4
export const MAX_PARAGRAPH_WORDS = 60
export const MAX_PARAGRAPHS = 5
/** The paragraph limit for a reply or a review. */
export const MAX_SHORT_TURN_PARAGRAPHS = 4
export const MAX_BULLETS = 10
export const MAX_CODE_SPANS = 2
export const MAX_LABEL_WORDS = 4
export const MAX_GROUP_NAME_WORDS = 6
/** A message longer than this may put a bold group name above a paragraph, not only above a list, except a reply or a review. */
export const GROUP_NAME_ABOVE_PROSE_WORDS = 150
export const MIN_REPEAT_WORDS = 6
/** A later line repeats the opening when both hold the same run of this many words. */
export const LEAD_REPEAT_WORDS = 5

export type Rule =
  | 'heading' | 'bold-label' | 'label-line' | 'count-lead' | 'list-length' | 'list-nesting'
  | 'paragraph-length' | 'paragraph-count' | 'sentence-length' | 'em-dash' | 'code-spans' | 'greeting-only'
  | 'bold-lead' | 'repeat' | 'lead-repeat' | 'pointer-line' | 'word-default' | 'word-cap'
export type Finding = { line: number; rule: Rule; severity: 'error' | 'warning'; message: string }

type Segment = { line: number; text: string }
/** `literal` holds the same lines as `segments` with each code span kept as written, for the repeat check. */
type Unit = { kind: 'paragraph' | 'bullet'; segments: Segment[]; literal: Segment[]; underGroupName: boolean }

const FENCE = /^\s*(```|~~~)/
const QUOTE = /^\s*(>|&gt;)/
const HEADING = /^\s{0,3}#{1,6}\s+\S/
/** A list item. A letter marker such as "a." counts only when indented, as a sub-step. */
/** A tab indents a bullet by one level, which is deeper than the 1 space that a level tolerates. */
const TAB_INDENT = '    '
const BULLET = /^(\s*)(?:[-*+•◦▪‣·]|\d+[.)]|(?<=\s{2})[a-z][.)])\s+(\S.*)$/
const INLINE_CODE = /`[^`\n]+`/g
/** A whole line in bold or italics that does not end a sentence. "*Do not deploy.*" is emphasis, not a heading. */
const WHOLE_LINE_BOLD = /^\s*(\*\*|__|\*)(\S.*?)\1:?\s*$/
/** A bullet that opens with a bold label: "- **Label.** prose" or "- **Label:** prose". */
const BOLD_LEAD = /^\s*(?:[-*+•◦▪‣·]|\d+[.)])\s+(\*\*|__)[^*_]+?(?:[.:]\1|\1[.:])\s+\S/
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
/** A lead-in that only points at the list below it: "That needs these:", "The logs show this:". */
const POINTER = /\b(?:these|this|the following|below|as follows):\s*$/i
/** "Please note", "please see" and "please find" ask for nothing. */
const PLEASE = 'please(?!\\s+(?:note|see|find)\\b)'
const ASK = new RegExp(`\\b${PLEASE}\\b|\\bcan you\\b|\\bcould you\\b|\\?`, 'i')
/** A short lead-in that opens with an ask, with or without a greeting word and a name before it: "Can you please:", "Hi Maya, please check:". */
const ASK_OPENER = new RegExp(`^\\s*(?:(?:hi|hello|hey)\\s+)?(?:[@\\w.'-]+,?\\s+)?(?:${PLEASE}|can you|could you)\\b`, 'i')
/** A full stop after one of these does not end a sentence. */
const ABBREVIATION = /\b(Dr|Mr|Mrs|Ms|Prof|vs|approx|e\.g|i\.e)\./gi

const countWords = (text: string): number => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

/** Whitespace inside a code span, so that a span stays one token when a line splits into sentences and words. */
const SPAN_SPACE = '\uE000'
const keepSpansWhole = (line: string): string => line.replace(INLINE_CODE, (span) => span.replace(/\s/g, SPAN_SPACE))
/** Folds case, whitespace and punctuation in prose. Code spans, numbers with their signs and apostrophes stay as written. */
const repeatKey = (sentence: string): string =>
  sentence
    .split(/(`[^`]+`)/)
    .map((part, index) => (index % 2 === 1 ? part : part.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}\s'%](?!\d)/gu, ' ')))
    .join('')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')

/** A ticket ID such as "ABC-123". A standard such as "UTF-8" has the same shape and is not one. */
const TICKET_ID = /\b(?!(?:UTF|SHA|ISO|TLS|HTTP|RHEL)-)[A-Z]{2,}-\d+\b/g
const ticketIds = (text: string): string[] => text.match(TICKET_ID) ?? []
/** Words that carry no fact. A shared run counts only when it holds enough other words, so "by the end of the week" is not a repeat. */
const STOP_WORDS = new Set('a an the of to in on at by for with from into over and or but so if then than as is are was were be been it its this that these those there here we i you they he she our your their will would can could should may has have had do does did not no all any still also just up out after before until when which who what'.split(' '))
const MIN_RUN_CONTENT_WORDS = 3
/** A line that holds only links or mentions. It addresses the message and is not its opening. */
const LINK_OR_MENTION_ONLY = /^\s*(?:(?:<?https?:\/\/\S+>?|\[[^\]]*\]\([^)]*\)|<[@#!][^>]+>|@[\w.-]+)[\s,]*)+$/
/** Every run of `LEAD_REPEAT_WORDS` words that states something, with case and punctuation folded. */
function wordRuns(text: string): string[] {
  const words = text.toLowerCase().split(/\s+/).map((word) => word.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean)
  return words
    .slice(0, Math.max(0, words.length - LEAD_REPEAT_WORDS + 1))
    .map((_, start) => words.slice(start, start + LEAD_REPEAT_WORDS))
    .filter((run) => run.filter((word) => !STOP_WORDS.has(word)).length >= MIN_RUN_CONTENT_WORDS)
    .map((run) => run.join(' '))
}

/** Splits a paragraph or a bullet into sentences, and keeps the line where each sentence starts. */
const MENTIONS_ONLY = /^\s*(?:(?:<[@!][^>]+>|@[\w./-]+)[\s,]*)+$/
const CC_PREFIX = /^\s*\(?\/?cc\b:?\s/i
const SENTENCE_END_INSIDE = /[.!?]\s+\S/
/** A line of only @mentions, or a line that starts with "cc" and holds no ask and no second sentence. It is no sentence and no paragraph. */
const isCcLine = (text: string) => MENTIONS_ONLY.test(text) || (CC_PREFIX.test(text) && !ASK.test(text) && !SENTENCE_END_INSIDE.test(text))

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

/** A reply and a review never take a group name above a paragraph. */
const isShortTurn = (type?: MessageType): boolean => type === 'reply' || type === 'review'
/** What to do with a message that is over a limit. The limit starts the cutting and never forces a needed point out. */
const CUT_ORDER = "Delete each whole line that fails rule 1: what the thread or the reader already said, background that no kept point rests on, another person's status, a gap nobody asked about."
const NEVER_CUT = "Never shorten a kept point: its condition, finished step, owner, date, @mention, reference and the source's reason stay."
const SEND_AS_IS = 'If everything left is needed, send it as it is.'

/** `thread` is the earlier messages of the thread that the message answers, never the message itself. With it, a line that repeats the thread is a finding. */
export function lint(text: string, type?: MessageType, thread?: string): Finding[] {
  const findings: Finding[] = []
  const error = (line: number, rule: Rule, message: string) => findings.push({ line, rule, severity: 'error', message })
  const warn = (line: number, rule: Rule, message: string) => findings.push({ line, rule, severity: 'warning', message })
  const headingMessage = `Heading. A message has no headings. Delete it, or write the source's group name in bold, at most ${MAX_GROUP_NAME_WORDS} words with no colon, on the line directly above its list. ${isShortTurn(type) ? `A ${type} never has a group name above a paragraph.` : `A group name may stand above a paragraph only in a message of more than ${GROUP_NAME_ABOVE_PROSE_WORDS} words.`}`

  let fenced = false
  let words = 0
  let codeSpans = 0
  let boldLeads = 0
  const paragraphLines: number[] = []
  const groupNamesAboveProse: number[] = []
  const firstLineOf = new Map<string, number>()
  /** The ticket IDs and word runs of the first paragraph. Undefined until the opening is found, and null when the message opens with a list. */
  let opening: { ids: Set<string>; runs: Set<string> } | null | undefined
  // A ticket ID alone is no repeat of the thread: a reply names the ticket that it is about.
  const threadRuns = new Set((thread ?? '').split(/\r?\n/).flatMap((line) => wordRuns(keepSpansWhole(line))))
  let greetingChecked = false
  let startsParagraph = true
  let underGroupName = false
  const lines = text.split(/\r?\n/)
  /** A paragraph that leads into a list: the list starts on the next line, or after a blank line when the paragraph ends in a colon. */
  const leadsIntoList = (last: Segment): boolean => {
    if (BULLET.test(lines[last.line] ?? '')) return true
    const nextText = lines.slice(last.line).find((candidate) => candidate.trim() !== '') ?? ''
    return /:\s*$/.test(last.text) && BULLET.test(nextText)
  }
  let unit: Unit | null = null
  let list: { start: number; indent: number; bullets: number; nested: boolean; gap: boolean; subIndent: number | null } | null = null

  const closeUnit = () => {
    if (!unit) return
    const fromThread = unit.literal.find(({ text }) => wordRuns(text).some((run) => threadRuns.has(run)))
    if (fromThread) warn(fromThread.line, 'lead-repeat', `Line ${fromThread.line} repeats the thread. Delete it, or keep only what is new. A name that the thread uses may stand.`)
    if (opening === undefined) {
      const lines = unit.literal.filter(({ text }) => !LINK_OR_MENTION_ONLY.test(text))
      if (lines.length > 0) opening = unit.kind === 'paragraph' ? { ids: new Set(lines.flatMap(({ text }) => ticketIds(text))), runs: new Set(lines.flatMap(({ text }) => wordRuns(text))) } : null
    } else if (opening) {
      const { ids, runs } = opening
      // A ticket ID that runs through the prose is the subject. In a list item or under a group name it is an item that the opening already gave.
      const isItem = unit.kind === 'bullet' || unit.underGroupName
      const repeat = unit.literal.find(({ text }) => wordRuns(text).some((run) => runs.has(run)) || (isItem && ticketIds(text).some((id) => ids.has(id))))
      if (repeat) warn(repeat.line, 'lead-repeat', `Line ${repeat.line} repeats the opening. Keep the fact in one place.`)
    }
    const sentences = sentencesOf(unit.segments.filter(({ text }) => !isCcLine(text)))
    const first = sentences[0]
    const last = unit.segments.at(-1)
    if (unit.kind === 'paragraph' && first && last && !unit.underGroupName && !leadsIntoList(last)) paragraphLines.push(first.line)
    const unitWords = sentences.reduce((sum, sentence) => sum + countWords(sentence.text), 0)
    if (first && (sentences.length > MAX_SENTENCES || unitWords > MAX_PARAGRAPH_WORDS)) {
      warn(first.line, 'paragraph-length', `This ${unit.kind} has ${sentences.length} sentences and ${unitWords} words. Keep a ${unit.kind} within ${MAX_SENTENCES} sentences and ${MAX_PARAGRAPH_WORDS} words.`)
    }
    for (const sentence of sentences) {
      const count = countWords(sentence.text)
      if (count > MAX_SENTENCE_WORDS) error(sentence.line, 'sentence-length', `This sentence has ${count} words. The limit is ${MAX_SENTENCE_WORDS}. Cut words that carry no fact, or split it where a second thought starts.`)
    }
    for (const sentence of sentencesOf(unit.literal)) {
      if (countWords(sentence.text) < MIN_REPEAT_WORDS) continue
      const key = repeatKey(sentence.text)
      const firstLine = firstLineOf.get(key)
      if (firstLine === undefined) firstLineOf.set(key, sentence.line)
      else warn(sentence.line, 'repeat', `This sentence is also on line ${firstLine}. Say it once.`)
    }
    unit = null
  }
  const closeList = () => {
    if (list && list.bullets > MAX_BULLETS) warn(list.start, 'list-length', `This list has ${list.bullets} bullets. Split it only where the source already has groups. Otherwise keep it as it is.`)
    list = null
  }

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
    if (type !== 'review' && spansBefore <= MAX_CODE_SPANS && codeSpans > MAX_CODE_SPANS) {
      warn(line, 'code-spans', `This message has more than ${MAX_CODE_SPANS} code spans. Use code font for a literal that the reader must match or copy: an identifier, a path, a command or an error string. Leave ordinary names plain.`)
    }

    const visible = raw.replace(INLINE_CODE, 'code')
    const literal = keepSpansWhole(raw)
    words += countWords(BULLET.exec(visible)?.[2] ?? visible)
    if (!greetingChecked) {
      greetingChecked = true
      if (GREETING.test(visible)) error(line, 'greeting-only', 'The first line is only a greeting. Start with the ask, decision, answer or outcome.')
    }
    if (DASH.test(visible)) error(line, 'em-dash', 'Dash between clauses. End the sentence or use a comma.')

    const bold = WHOLE_LINE_BOLD.exec(visible)
    const boldHeading = bold?.[1] && bold[2] && !bold[2].includes(bold[1]) && !/[.!?]$/.test(bold[2])
    const next = lines[index + 1] ?? ''
    const aboveBullet = BULLET.test(next)
    if (boldHeading && !visible.includes(':') && countWords(visible) <= MAX_GROUP_NAME_WORDS && (aboveBullet || (next.trim() !== '' && !HEADING.test(next) && !QUOTE.test(next) && !FENCE.test(next)))) {
      closeUnit()
      closeList()
      underGroupName = !aboveBullet
      if (!aboveBullet) groupNamesAboveProse.push(line)
      return
    }
    if (HEADING.test(visible) || boldHeading) {
      closeUnit()
      closeList()
      return error(line, 'heading', headingMessage)
    }
    if (BOLD_LABEL.test(visible)) error(line, 'bold-label', 'Bold label with a colon. Write the label into the sentence.')

    const bullet = BULLET.exec(visible)
    if (bullet) {
      closeUnit()
      if (BOLD_LEAD.test(visible) && ++boldLeads === 2) warn(line, 'bold-lead', 'Two or more bullets open with a bold label. Start each bullet with its fact.')
      const indent = (bullet[1] ?? '').replaceAll('\t', TAB_INDENT).length
      list ??= { start: line, indent, bullets: 0, nested: false, gap: false, subIndent: null }
      list.gap = false
      if (indent <= list.indent + 1) {
        list.bullets += 1
        list.subIndent = null
      } else {
        list.subIndent ??= indent
        if (indent > list.subIndent + 1 && !list.nested) {
          list.nested = true
          error(line, 'list-nesting', 'Second sub-level. A list has one sub-level at most, and only where the source nests the same items.')
        }
      }
      unit = { kind: 'bullet', segments: [{ line, text: bullet[2] ?? '' }], literal: [{ line, text: BULLET.exec(literal)?.[2] ?? '' }], underGroupName: false }
      return
    }

    const endsInColon = /:\s*$/.test(visible)
    if (MENTIONS_ONLY.test(visible)) {
      // Rule 3 opens a reply with the @mention, so a line of mentions above a list is no lead-in.
    } else if ((endsInColon || aboveBullet) && countsItsList(visible)) {
      error(line, 'count-lead', 'This line only counts the items below. The list stays a list, and only this line changes. Delete it, or name the items and what they share. A number that is a fact from the source stays: send the identical text again and it goes through.')
    } else if (opensParagraph && !ASK_OPENER.test(visible) && countWords(visible) <= MAX_LABEL_WORDS && (endsInColon || (aboveBullet && !/[.!?,;]\s*$/.test(visible)))) {
      error(line, 'label-line', `Label line. The list below stays a list, and only this line changes. Delete it, or write a full lead-in sentence that says something the items do not, as in "Please check these with the vendor:". When the source has groups, write the source's group name in bold instead, at most ${MAX_GROUP_NAME_WORDS} words with no colon, directly above the list.`)
    } else if (POINTER.test(visible) && !ASK.test(visible) && leadsIntoList({ line, text: visible })) {
      warn(line, 'pointer-line', 'This line only points at the list below. Delete it, or say what the reader does with the list.')
    }
    const continuesBullet = list !== null && !list.gap && /^(?:\t|\s{2,})/.test(raw)
    if (list && !continuesBullet) {
      closeUnit()
      closeList()
    }
    unit ??= { kind: 'paragraph', segments: [], literal: [], underGroupName }
    underGroupName = false
    unit.segments.push({ line, text: visible })
    unit.literal.push({ line, text: literal })
  })
  closeUnit()
  closeList()

  if (isShortTurn(type) || words <= GROUP_NAME_ABOVE_PROSE_WORDS) for (const line of groupNamesAboveProse) error(line, 'heading', headingMessage)
  const maxParagraphs = isShortTurn(type) ? MAX_SHORT_TURN_PARAGRAPHS : MAX_PARAGRAPHS
  const overLimit = paragraphLines[maxParagraphs]
  if (overLimit !== undefined) {
    error(overLimit, 'paragraph-count', `This ${type ?? 'message'} has ${paragraphLines.length} prose paragraphs. The limit is ${maxParagraphs}. ${CUT_ORDER} Then keep the sentences of one thought together. ${NEVER_CUT} ${SEND_AS_IS}`)
  }
  const cap = type ? WORD_CAPS[type] : UNTYPED_WORD_CAP
  if (words > cap) {
    error(1, 'word-cap', `This ${type ?? 'message'} has ${words} words. The cap is ${cap}. ${CUT_ORDER} ${NEVER_CUT} ${SEND_AS_IS}`)
  } else if (type && words > WORD_GUIDES[type]) {
    warn(1, 'word-default', `This ${type} has ${words} words. The guide is ${WORD_GUIDES[type]}. Try one shorter draft: cut repeated context, narration and closed checks first.`)
  }
  return findings.sort((a, b) => a.line - b.line)
}

export const hasErrors = (findings: Finding[]): boolean => findings.some((finding) => finding.severity === 'error')
export const format = ({ line, rule, severity, message }: Finding): string =>
  `line ${line}: ${rule}: ${severity === 'warning' ? 'warning: ' : ''}${message}`

const USAGE = `Usage: bun lint.ts [--json] [--type <type>] [--thread <file>] [file]

Checks the structure of a message that a person reads. Reads stdin when no file is given.

  --type <type>  Warn when the message is longer than the type's word guide, and fail when it is longer than
                 the type's cap: ${Object.keys(WORD_GUIDES).join(', ')}. Without a type the cap is ${UNTYPED_WORD_CAP} words.
                 A reply or a review also fails on a bold group name above a paragraph, and a review
                 gets no code span warning. A reply or a review has a limit of ${MAX_SHORT_TURN_PARAGRAPHS} prose paragraphs, and
                 any other message ${MAX_PARAGRAPHS}.
  --thread <file>  The earlier messages of the thread that the message answers, and never the message
                 itself. Warn on a line that repeats them word for word.
  --json         Print the findings as JSON.
  --help         Print this text.

Exit 0 clean, 1 findings, 2 usage error. A warning does not change the exit code.`

function main(args: string[]): number {
  let json = false
  let type: MessageType | undefined
  let file: string | undefined
  let threadFile: string | undefined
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
    } else if (arg === '--thread' || arg.startsWith('--thread=')) {
      threadFile = arg === '--thread' ? (args[++i] ?? '') : arg.slice('--thread='.length)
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

  if (threadFile !== undefined && text.trim() === '') return usageError('no message to check. --thread names the earlier messages, and the message comes from a file or stdin')

  let thread: string | undefined
  try {
    if (threadFile !== undefined) thread = readFileSync(threadFile, 'utf8')
  } catch {
    return usageError(`cannot read the thread file ${threadFile}`)
  }

  const findings = lint(text, type, thread)
  if (json) console.log(JSON.stringify({ findings }, null, 2))
  else for (const finding of findings) console.log(format(finding))
  return hasErrors(findings) ? 1 : 0
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2))
