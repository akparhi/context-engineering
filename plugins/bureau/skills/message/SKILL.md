---
name: message
description: "Write a chat message, a thread reply, or a comment on a ticket or a pull request: clear, structured and in plain, everyday English. ALWAYS use for every outgoing message and reply."
---

# Message

Write a message that a person reads outside this session: a chat post, a thread reply, a direct message, an announcement, a status update, an issue or review comment, a release note, or a draft that the user sends. It does not cover the body of a ticket or a pull request. The reader may stop after the first sentence, and may read English as a second language.

## Steps

1. Read the thread or the source text. Name the reader and the question that the reader still has.
2. Answer that question first. Then keep what the reader needs to understand or act, and delete what the thread already says.
3. Compare each fact with the source for who, what, when, how sure and how wide. Check that every @mention, link and reference survived. Then read the message as the reader does tomorrow, with only the message and the thread: every pronoun, acronym and ID must resolve.
4. For anything longer than a simple reply, read `references/types.md`. Then run the [lint](#lint). Never clear a finding by turning a list into prose.

## Rules

1. **Keep the facts.** Keep every fact as the source has it: who, what, when, how sure, how wide, how strong the ask, plus every @mention, link and reference. Add nothing the source lacks, such as a count, a grouping, a deadline or a placeholder.
2. **Point first.** The first sentence states the ask, the decision, the answer or the outcome.
3. **Length follows content.** A short message stays short, and a long document keeps every fact that the reader acts on. Cut the wrapping: repeated summaries, restated context and decoration.
4. **Asks and people.** A message has one purpose. When several people must act, each person gets one ask next to their name. Keep the source's cc line, its praise and any thanks that name a person or the work.
5. **Times.** Use the team's usual time format, with a date or a timezone when its absence could confuse someone. Convert a log or alert time to the team's time zone, and never write UTC in chat.
6. **Paragraphs.** Keep related sentences together, up to about 3 short ones. The ask or the answer can stand alone as the first paragraph.
7. **Lists.** Use a list for parallel items, with one line per bullet where possible. Nest only one sub-level, under a numbered step. Keep the source's groups, its numbered steps and its one line per person. Never flatten a list that reads well.
8. **Formatting.** Use only bullets, numbered lists and a little bold on key words. A long post may put the source's group names in bold, with no colon, above each group. Keep code font for text that the reader copies or matches, such as a command or a path, in at most two spans.
9. **Plain sentences.** Write full sentences of at most 25 words, in the simplest familiar words that keep the meaning. When a sentence or a paragraph is too long, cut words. Never split one thought to fit a limit.
10. **Unknowns.** Say an unknown plainly, as in "We don't know why yet." Never promise a time that you cannot back.
11. **No AI tells.** Write no opener, preamble, title line, sign-off, added praise, em dash or rhetorical contrast such as "it's X, not Y". Delete a line that only labels, restates or counts generic items, such as "Status by area:" or "Five things slow us down:". A lead-in that says something the items don't is fine. `references/plain-words.md` has the full list.

## Voice

Write the way a competent colleague types in chat: plain, direct and calm. Use normal contractions such as "don't", "isn't" and "we'll", and keep "do not" for a warning that needs weight. Use everyday words, as in "we don't need to change anything by hand". Use one natural "please" on a direct request, and never "kindly". State a surprise as a fact, with no drama, no exclamation mark and no praise that the source lacks. Apologise only when an apology is owed.

## Example

A thread post asked for a review under 6 bold headings and 40 numbered bullets. Known facts: Maya is the reviewer, 38 checks passed, AC-3.2 failed because the CSV has no currency column, and AC-5.1 was not run because the staging mail server is down.

Before, cut short:

```text
**Acceptance criteria: bulk export**

**0. Setup**
- AC-0.1 The feature flag is on in staging. Pass.
- AC-0.2 The test account has the admin role. Pass.
```

After:

```text
Maya, please review the bulk export results.

These two checks did not pass:
- `AC-3.2`: the CSV has no currency column.
- `AC-5.1`: not tested yet, the staging mail server is down.
```

## Lint

Run `bun "${CLAUDE_SKILL_DIR}/scripts/lint.ts" --type <type> <file>`, or pipe the text to it. The lint checks structure only: headings, label lines, counted lead-ins, list length and nesting, sentence count and length, dashes, code spans and a first line that is only a greeting. The facts, the words and the fit to the reader stay your job. A hook runs the same lint on common send tools and blocks a send once. An identical resend goes through.

`references/sources.md` maps each rule and number to its source. You never need it to write a message.
