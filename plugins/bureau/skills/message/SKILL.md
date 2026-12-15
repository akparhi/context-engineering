---
name: message
description: "Write a chat message, a thread reply, or a comment on a ticket or a pull request: clear, structured and in plain, everyday English. ALWAYS use for every outgoing message and reply."
---

# Message

Write a message that a person reads outside this session: a chat post, a thread reply, an announcement, a status update, an issue or review comment, a release note, or a draft the user sends. It excludes the body of a ticket or a pull request. The reader may stop after the first sentence, and may read English as a second language.

## Steps

1. Read the thread or the source. Name the reader and the question they still have.
2. Answer that question first, and keep only what the reader needs to understand or act.
3. Compare each fact with the source, and again after every cut. Check that every @mention, link and reference survived. Read each sentence against its neighbours and each bullet against its lead-in: where two say the same thing, keep only the one with the needed detail. Then read it as tomorrow's reader, with only the message and the thread: every pronoun, acronym and ID must resolve.
4. For anything longer than a simple reply, read `references/types.md`. Then run the [lint](#lint). For a thread, add `--thread <file>` holding only the earlier messages, never the draft. Never clear a finding by turning a list into prose.

## Rules

1. **Needed facts, once.** Keep each fact that the reader needs to act, decide or judge risk, once and as the source has it: who, what, when, how sure, how wide, how strong the ask, plus every @mention, link and reference. Add nothing the source lacks: no count, grouping, deadline or placeholder. A placeholder that the source has stays.
2. **Point first.** The first sentence states the ask, the decision, the answer or the outcome. A lead-in before a list does the same, and never summarises the items below. A digest with no single point, such as a weekly update, opens with what it is and its period or scope, and never with one item.
3. **Say each thing once.** When the point is also a list item, the opening names it in a few words and only the list carries the detail. Delete what the thread says, what the reader can see, and any line that restates another: a short claim followed by a sentence that states the same fact with more detail, or a qualifier that the word before it implies ("a hypothesis we haven't confirmed"). Leave out any sentence without which the reader would know and do the same. Shorten by deleting whole lines, never by compressing a kept fact. Never cut an action, an owner, a date, a status, a blocking finding, a condition, a scope or certainty word ("target", "likely", "proposed"), or a list item the reader needs. Over the type's word cap, cut in this order: repeats, what the thread or the reader already knows, narration and closed checks, then background the reader does not act on. If that is still over the cap, send it as it is.
4. **Asks and people.** A message has one purpose. When several people must act, each gets one ask next to their name. Keep the source's cc line, its praise and any thanks that name a person or the work.
5. **Times.** Use the team's usual time format, with a date or a time zone when its absence could confuse. Convert a log or alert time to the team's time zone when you know it. Otherwise keep the source's time and zone as written, UTC included, and never guess a zone.
6. **Paragraphs.** Write one thought per paragraph, in 1 to 3 sentences, 4 at most, within 60 words. A reply or a review has at most 4 prose paragraphs and any other message 5, or rule 3's cut order applies. The ask or answer can stand alone as the first paragraph.
7. **Lists.** Use a list for parallel items, one line per bullet where possible. Nest one sub-level at most, and only where the source nests the same items. Keep the source's groups, its numbered steps and its one line per person. Start each bullet with its fact, never with a bold label. Never flatten a list that reads well.
8. **Formatting.** Use only bullets, numbered lists and a little bold on key words. A long post may put the source's group names in bold, with no colon, above each group, and a reply or a review only above a list. Use code font for a literal that the reader must match or copy, such as an identifier, a path, a command or an error string, and leave ordinary names plain.
9. **Plain sentences.** Write full sentences of at most 25 words, in the simplest words that keep the meaning. Aim for 15 words, and at 21 to 25 look for cuts. Never split one thought to fit a limit.
10. **Unknowns.** Say an unknown plainly and keep it, as in "We don't know why yet." Shorten only its explanation. Never promise a time you can't back.
11. **No AI tells.** Write no opener, preamble, title line, sign-off, added praise, em dash or rhetorical contrast such as "it's X, not Y". Delete a line that only labels, restates, counts generic items or points at the list, such as "Status by area:", "Five things slow us down:" or "The logs show this:". A lead-in that says something the items don't is fine. `references/plain-words.md` has the full list.

## Voice

Write as a competent colleague types in chat: plain, direct and calm. Use contractions such as "don't" and "we'll", and keep "do not" for a warning that needs weight. Use one "please" on a direct request, and never "kindly". State a surprise as a fact, with no exclamation mark. Apologise only when one is owed.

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

Run `bun "${CLAUDE_SKILL_DIR}/scripts/lint.ts" --type <type> <file>`, or pipe the text in. The lint checks structure only: headings, labels, lead-ins, lists, paragraphs, sentence length, word count, word-for-word repeats, dashes, code spans and a greeting-only first line. A clean lint clears no rule on facts or words. An error fails it, and a warning asks for another look. A `word-cap` or `paragraph-count` error may stand once rule 3's cut order is done. Without `--type` the word cap is 250. A hook runs it on send tools and blocks once, and an identical resend passes.

`references/sources.md` maps each rule and number to its source, and no message needs it.
