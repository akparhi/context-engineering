# Message types

Each short type has a skeleton and an upper guide for length. The guide never justifies dropping a fact. The name in code font is the value that the lint takes as `--type`. Each example has a **Known facts** line, and its after text uses only those facts.

## Keeping what the source has

Check each of these against the source before you send.

- **Tense and certainty.** "Will be deployed" stays future, and "likely" or "proposed" stays. A proposal is not current practice, and an intent is not a finished action.
- **Scope.** "One corporate" stays one corporate, and an unassessed scope stays unassessed.
- **Owners.** "Tested" does not become "I tested", and each follow-up keeps its owner.
- **Strength of the ask.** "Rework this report" does not become advice for the next report. Urgency never becomes a deadline.
- **People and credits.** An @mention stays an @mention of the same people, and `@channel` or `@here` stays. Keep the cc line, the praise that the author wrote, and thanks that name a person or the work.
- **References.** A link, a ticket, a doc or a named source stays. Never write a placeholder such as `<link>`.
- **Structure.** Steps and priorities stay numbered, and items per person stay one line each. Add no count and no grouping of your own.

## Short types

- **Reply (`reply`).** Give the answer, then what the reader needs to act on it. "Already fixed" is complete when the thread gives the subject. Up to about 60 words.
- **Request (`request`).** Ask directly, and name a person only when it's unclear who should answer. Then give the goal, what was tried and what was ruled out. Up to about 125 words and 3 questions.
- **Status (`status`).** State the current state and its impact, what changed since the last update and what happens next. Mention a next update only when someone committed to one. Up to about 100 words.
- **Announcement (`announcement`).** Say what changes, who is affected and what they do, with the date when the source has one. Up to about 100 words.
- **Review comment (`review`).** Say what to change and why. Write about the code and leave the author out. Use a label such as "nit" only when the team does. Up to about 60 words.
- **Issue comment (`comment`).** State the finding or the decision, then the evidence or a link to it, then what's still open. Up to about 100 words.

### Reply

**Known facts.** Someone asked in the thread whether they can reset the staging database. Nina's load test is using it until 4pm. It can be reset after that.

Before:

```text
Great question! So I checked and it looks like the staging database is actually still in use — Nina is running her load test on it until 4pm, so it's probably best to hold off for now. Hope that helps, let me know if you have any other questions!
```

After:

```text
Not yet. Nina's load test is using it until 4pm, so reset it after that.
```

### Request

**Known facts.** The writer wants Leo's help. The report query filters on created_at and takes 9 seconds. EXPLAIN shows a sequential scan, so the planner ignores the index orders_created_at_idx. The writer ran ANALYZE orders and the plan did not change. The query has to run in under 1 second before Tuesday's release.

Before:

```text
Hi team
Any Postgres experts around? Quick question about indexes.
```

After:

```text
Leo, do you know why the query planner ignores `orders_created_at_idx`?

The report query filters on created_at and takes 9 seconds. EXPLAIN shows a sequential scan.

I ran `ANALYZE orders` and the plan didn't change. The query has to run in under 1 second before Tuesday's release.
```

### Status

**Known facts.** About 1 in 5 card payments have failed since 9:40 this morning. Nobody knows why yet. Reverting the 9:30 release didn't help. Sam is checking the payment provider's logs. The writer will post again in the thread, at no set time.

Before:

```text
Quick update!! We're still digging into the checkout issue, lots of moving parts here. Hopefully we'll have it sorted out soon, will circle back ASAP.
```

After:

```text
About 1 in 5 card payments have failed since 9:40 this morning. We don't know why yet.

Reverting the 9:30 release didn't help. Sam is checking the payment provider's logs now. I'll post an update here.
```

### Announcement

**Known facts.** Static API tokens stop working at 6pm on 2 June. A service that calls the billing API with a static token must switch to a rotating token before then. The command is `tokens rotate --service <name>`.

Before:

```text
📣 **Exciting news!** As part of our ongoing security journey, we're thrilled to share some important changes to how API tokens work. Going forward, we'll be moving away from static tokens, so please make sure you're on the new flow at your earliest convenience!
```

After:

```text
Static API tokens stop working at 6pm on 2 June.

If your service calls the billing API with a static token, run `tokens rotate --service <name>` before then to switch to a rotating one.
```

### Review comment

**Known facts.** The change reads 200 files with a thread pool in 40 ms. In the benchmark, a plain loop reads the same files in 40 ms.

Before:

```text
Why did you use threads here when there's obviously no benefit?
```

After:

```text
Can we use a plain loop? In the benchmark it reads the same 200 files in 40 ms too.
```

### Issue comment

**Known facts.** The retry job creates the duplicate invoices. It sends a second request after a timeout while the first one still completes. The log for INV-2041 shows both requests at 14:02 UTC. The team works in India time, where that is 7:32pm. The writer has not checked the other job types.

Before:

```text
Hey, so I spent some time on this today. First I checked the logs, then I tried to reproduce it locally, which didn't work at first, so I went back to the logs again and noticed something odd. Anyway, I think it might possibly be the cache, or maybe the retry job?
```

After:

```text
The retry job creates the duplicate invoices.

It sends a second request after a timeout while the first one still completes. The log for INV-2041 shows both requests at 7:32pm. I haven't checked the other job types.
```

## One fact for two readers

**Known facts.** This morning's failed imports need no resubmit. The importer retries them automatically.

Someone in a thread asks whether the failed imports need a resubmit. The thread names the imports, so the reply can use "them".

Reply:

```text
No. The importer retries them automatically.
```

An announcement goes to readers who did not see the thread, so it names the imports.

Announcement:

```text
This morning's failed imports retry automatically, so you don't need to resubmit them.
```

## A checklist posted for review

When a post holds a full checklist, give the ask and only the checks that are open. The example in `SKILL.md` shows this pair.

## A list of pull requests

The post had 4 bold headings with 2 bullets each. The list already reads well by area, so it stays a list.

**Known facts.** The saved filters pull requests are ready for review: api#412, api#415, web#1203, web#1207, mobile#88 and mobile#91. Backend merges first. Mobile needs a new build.

Before:

```text
**Backend**
- api#412
- api#415

**Web**
- web#1203
- web#1207

**Mobile**
- mobile#88
- mobile#91

**Notes**
- Merge backend first
- Mobile needs a new build
```

After:

```text
The saved filters PRs are ready for review:
- Backend: api#412, api#415
- Web: web#1203, web#1207
- Mobile (needs a new build): mobile#88, mobile#91

Merge backend first.
```

## Long documents

A release note, an incident summary, a test report, a runbook, a roadmap and a bug report have no word guide, so run the lint without `--type`. Keep every change, step, number, owner, date and open item. Cut the opener, the repeated summaries and the "why this matters" prose. State the point first. When the source already has groups, as in a weekly update, a timeline or meeting notes, put its group name in bold on its own line above each list: a few words, no colon. Never write a sentence that acts as a heading, and never add a group that the source lacks.

- **Release note.** What ships and when, the changes, the reader's action, the known issues with their owners, the credits.
- **Incident summary.** The impact with its times and numbers, a numbered timeline, the cause with the source's certainty, the fix, the follow-ups one line per owner.
- **Test report.** The verdict and the counts, the failed checks, the untested checks apart from them, the build, who retests.
- **Runbook.** When to use it, what you need, numbered steps with one action each and each command in a code block, how to check, how to undo.
- **Roadmap.** The period and the main change, numbered priorities with the owner and date that the source gives, what moved out.
- **Bug report.** What is broken and for whom, numbered steps to reproduce, the expected result and then the actual result, what's ruled out.

**Known facts.** The source is the payments weekly update for 3 to 7 March, with the groups Shipped, Blocked on QA and Next week. Asha shipped refund retries and Tom shipped the settlement report. Card-limit changes are waiting for a test device, which QA expects on Wednesday. Next week the team starts the dry run of the ledger migration, and Tom is out on Monday and Tuesday.

Before, cut short:

```text
# 📊 Payments Weekly Update — 3 to 7 March

## ✅ Shipped
Here are the things we shipped this week:
- Refund retries (Asha)
```

After:

```text
Payments update for 3 to 7 March: card-limit changes are still blocked on QA.

**Shipped**
- Refund retries (Asha)
- Settlement report (Tom)

**Blocked on QA**
- Card-limit changes are waiting for a test device. QA expects it on Wednesday.

**Next week**
- We start the dry run of the ledger migration.
- Tom is out on Monday and Tuesday.
```

**Known facts.** Version 4.2 will be deployed on Thursday at 8pm. After the deploy, admins have to turn the weekly email report back on. CSV exports get a currency column, saved filters become shared with the whole team, and the importer retries a failed row up to 3 times. Saved filters don't sync to mobile yet, Priya's team is working on that, and there is no date. Omar and Lina tested the release.

Before, cut short:

```text
# 🚀 Release 4.2 is here!

## Why this matters
Exports are a critical part of every finance workflow.
```

After:

```text
Version 4.2 will be deployed on Thursday at 8pm with these changes:
- CSV exports include a currency column.
- Saved filters are shared with your whole team.
- The importer retries a failed row up to 3 times.

Admins, please turn the weekly email report back on after the deploy.

Saved filters don't sync to mobile yet. Priya's team is working on it, and there's no date so far.

Omar and Lina tested the release.
```
