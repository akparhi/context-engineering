---
name: message
description: "Write a chat message, a thread reply, a status update, an announcement, a release note, or a comment on a ticket or a pull request, as a colleague would type it: short, direct and in plain English. ALWAYS use for every outgoing message and reply, as in 'reply to this thread', 'draft a message to', 'post an update', 'announce this' or 'write the release note'."
---

# Message

Write a message that a person reads outside this session, or a draft the user sends, as a busy colleague on that team would type it. The body of a ticket or a pull request is out of scope.

## Steps

1. Read the thread or the source. Name the reader, whether they are on the user's team, and what they wait for: an answer, a decision or a task. For anything but a chat reply, read `references/types.md` now.
2. List the points the message must make, by rule 1. Start with what the user told you to say: each is a point that rule 1 never cuts.
3. Write those points and nothing else, laid out by rule 7.
4. Check each fact against the source. Then check the points from step 2: each is still there, whole by rule 4, and the draft makes no other point.
5. Run the [lint](#lint).

## Rules

1. **Say only what the reader needs.** A point is needed when the reader asked for it, acts on it or decides with it. A fact they would only note stays out. Write these points:
   - Answer each question put to the user.
   - Give a condition on an answer, such as "only on staging".
   - For a status or timing question, say where the work stands, what is in and what is not.
   - Say what the user has done that the reader asked for or waits on.
   - Say what the reader or another person must do next.
   - Give the link, ticket or name that the reader needs to act.
   - When the source gives the reason for a change or a decision, the fact behind a proposal, or the check that proves a point, keep it in one clause.

   Leave out everything else:
   - The thread or the reader already said it.
   - It is background, a step or a check that no kept point rests on.
   - It is another person's status.
   - It is an internal step or check of the user's team (a deploy, a pending confirmation, a switch, a review, QA setup) and the reader is outside the team, unless they asked about it or must act on it.

   Write each point in the reader's terms. A mechanism, tool, table or identifier stays only when the reader acts on it or matches it. A reader outside the team, such as a product manager, a customer-facing teammate or a customer, reads the effect: "exports now include refunds".
2. **Ask or commit, never describe.** "The flag gets turned on after review" leaves nobody to act. Ask the person the source names for a step the reader waits on: "@Omar can you turn it on?". The user's or their team's own step becomes "I'll ..." only when the reader asked about it or waits on it. Ask the thread who can take a step only when its owner is outside the user's team and unnamed, and never pick one. Never ask the person who wants the update to do or route the user's work. Keep the form of the user's own point: a yes-or-no question stays yes-or-no, a suggestion stays a suggestion, and a remark with no ask gets none.
3. **Answer first, at the thread's length.** Where the platform has mentions, open a thread reply with an @mention of the person you answer, and @mention each person you ask, once. Then the first words give the answer, the ask, the decision or the outcome. Answer each question with the fact, in the asker's order. Never use the question's words as a label, or call a fact a blocker because the question asked for one. When the facts already answer a question, write no separate answer. Match how the thread writes: a one-line question gets a one-line answer, and a fragment is a whole reply when the thread gives the subject, as in "@Maya not yet, after 4pm."
4. **Cut lines, never points.** Shorten by deleting a whole line that fails rule 1. Never shorten a kept point: its condition, finished step, owner, date, @mention, reference and the source's reason stay. When only needed points are left, stop cutting, whatever the word count.
5. **Mark a blank only where the reader is stuck.** When the reader cannot act without a fact that no source gives, write a marked blank such as `[version?]` and ask the user to fill it. Never guess. When the reader can act without it, as with a date when the status answers, leave it out: no blank, no "no date yet" and no question to the user. Say an unknown only when it is the whole answer: "We don't know why yet."
6. **Keep the source's facts.** Keep the certainty ("should" never becomes "will"), the scope, the owner, each number and the strength of each ask. Add no count, date, reason, grouping, commitment or consequence that the source lacks. Take no side the user did not take: no "Agreed" or "+1" to another person's proposal, and no answer to a question put to someone else.
7. **List separate points.** Write two or more separate points, asks, steps, options or facts that the reader takes in one by one as a list, one on each line. Number the list when the reader answers or acts on the items in turn, and use bullets otherwise. Give each person who must act their own item. Keep a list or a grouping that the user or the source gave. One point stays prose, and so do the sentences of one thought. Start each item with its fact. In a message that has groups, write each group name in bold on its own line above its bullets, in a few words with no colon.
8. **Type as people type.** Use contractions, the team's terms, and sentences of at most 25 words. Write no greeting, opener, sign-off, title, heading, summary, bold label on a sentence or a bullet, em dash, exclamation mark or "it's X, not Y" contrast. Use code font only for a literal that the reader copies or matches. `references/plain-words.md` lists the words and patterns to replace.

## Example

Priya asked in a thread: "Is the export fix on staging? I need to tell QA when they can start." Known facts: the fix is on staging behind the `export_v2` flag, the flag is off, Omar owns the flags, a timeout in the same job is fixed too, and no production date is set.

Before, padded: no ask and two unasked facts.

```text
The export fix has been deployed to staging. It sits behind the `export_v2` flag, which is currently off, so QA starts once we turn it on there. I also fixed a timeout in the same job. There is no production date yet.
```

Before, cut too far: QA starts on the old code.

```text
Yes, it's on staging.
```

After:

```text
@Priya yes, but its flag is still off. @Omar can you turn on `export_v2` in staging? QA can start once it's on.
```

Only Omar acts, and the flag step is the reason in Priya's answer: one thought. Lena asked when the new rate limits go live. The writer enables them on Thursday after the load test, and Sam must update the API docs. Lena gets a commitment and Sam must act: two points, two items.

```text
1. @Lena I'll enable the new limits on Thursday, after the load test.
2. @Sam can you update the API docs once they're on?
```

## Lint

Run `bun "${CLAUDE_SKILL_DIR}/scripts/lint.ts" --type <type> <file>`. For a thread, add `--thread <file>` holding only the earlier messages. For a reply use `--type reply`: guide 35 words, cap 120. On a warning, retest each line against rule 1. A `word-cap` or `paragraph-count` error may stand once rule 4 leaves only needed points. Never turn a list into prose to clear a finding. A send hook blocks once, and an identical resend passes.
