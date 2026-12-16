# Message types

The rules in `SKILL.md` hold for every type, except where this file says a type keeps something. In every type, convert a log or alert time to the team's time zone when you know it, or keep the time and zone as written. Pick the type by the first test that fits. On a pull request it is a `review`. On a ticket it is a `comment`. Elsewhere, a message that answers someone is a `reply`, and one that opens with your own question is a `request`. Any other message takes the type below that matches what it does for its reader. The name in code font is the value that the lint takes as `--type`.

## Short types

Each type has a word guide and a cap. Over the guide, test each line against rule 1 once more. Over the cap, the lint fails, and rule 4 decides what stays. A reply and a review comment hold at most 4 paragraphs, and any other type at most 5.

- **Reply (`reply`).** The rules in `SKILL.md` cover it. Guide 35 words, cap 120.
- **Request (`request`).** Ask the question itself in the first line, to a named person when you know who can answer. Then give what the answerer needs to avoid a wasted round: the goal, what you tried and what you ruled out. Guide 35 words, cap 250, at most 3 questions.
- **Status (`status`).** State where things stand and who is affected, then only what changed since the last update, then who does what next. Promise a next update only when someone committed to one. Guide 40 words, cap 200.
- **Announcement (`announcement`).** The readers did not see the thread, so name each thing in full. Say what changes, who is affected and what they must do, with the date and the reason when the source has them. Give the reason in one clause, and leave out praise for the change. Guide 80 words, cap 200.
- **Review comment (`review`).** Say what to change and the evidence for it, as a question or a plain suggestion. An observation that asks for no change stays an observation. Write about the code, with no @mention: the author is the reader. Use a label such as "nit" only when the team does. Guide 60 words, cap 120.
- **Issue comment (`comment`).** State the finding or the decision, then the evidence or a link to it, then what is still open. Leave out the path to the finding, except the check that proves it. Guide 60 words, cap 200.

### Request

**Known facts.** The writer wants Leo's help. The report query filters on created_at and takes 9 seconds. EXPLAIN shows a sequential scan, so the planner ignores the index orders_created_at_idx. The writer ran ANALYZE orders and the plan did not change. The query must run in under 1 second before Tuesday's release.

Before:

```text
Hi team
Any Postgres experts around? Quick question about indexes.
```

After:

```text
@Leo why does the planner ignore `orders_created_at_idx`?

The report query filters on created_at, takes 9 seconds and must run in under 1 before Tuesday's release. EXPLAIN still shows a sequential scan after I ran `ANALYZE orders`.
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

A status update reports work in progress, so "Sam is checking" stays here. In a reply, another person's step stays only when the question is about it.

### Announcement

**Known facts.** Static API tokens stop working at 6pm on 2 June, because two of them leaked in build logs this year. A service that calls the billing API with a static token must switch to a rotating token before then. The command is `tokens rotate --service <name>`.

Before:

```text
📣 **Exciting news!** As part of our ongoing security journey, we're thrilled to share some important changes to how API tokens work. Going forward, we'll be moving away from static tokens, so please make sure you're on the new flow at your earliest convenience!
```

After:

```text
Static API tokens stop working at 6pm on 2 June, because two of them leaked in build logs this year.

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

**Known facts.** The retry job creates the duplicate invoices. It sends a second request after a timeout while the first one still completes. The log for INV-2041 shows both requests at 14:02 UTC. The team works in Berlin time, where that is 3:02pm. The writer has not checked the other job types.

Before:

```text
Hey, so I spent some time on this today. First I checked the logs, then I tried to reproduce it locally, which didn't work at first, so I went back to the logs again and noticed something odd. Anyway, I think it might possibly be the cache, or maybe the retry job?
```

After:

```text
The retry job creates the duplicate invoices.

It sends a second request after a timeout while the first one still completes. The log for INV-2041 shows both requests at 3:02pm. I haven't checked the other job types.
```

## One fact for two readers

**Known facts.** This morning's failed imports need no resubmit. The importer retries them automatically.

Dana asks in a thread whether the failed imports need a resubmit. The thread names the imports, so the reply says "them". Without the retry, the asker would have to ask what happens to the imports, so it stays.

```text
@Dana no, the importer retries them automatically.
```

An announcement goes to readers who did not see the thread, so it names the imports.

```text
This morning's failed imports retry automatically, so you don't need to resubmit them.
```

## Lists

Rule 7 in `SKILL.md` says when a message takes a list and how to name its groups. Nest one sub-level at most. A lead-in line says something that the items do not, and never only counts them or labels them: "Three problems:" goes, and "These two checks did not pass:" stays.

When a post holds a full checklist, give the ask and only the checks that are open.

**Known facts.** Maya is the reviewer of the bulk export results. Of 40 checks, 38 passed. AC-3.2 failed because the CSV has no currency column. AC-5.1 was not run because the staging mail server is down.

```text
@Maya please review the bulk export results.

These two checks did not pass:
- AC-3.2: the CSV has no currency column.
- AC-5.1: not tested yet, the staging mail server is down.
```

A list that already reads well stays a list, at two items too. When the source puts a heading above bare references alone, such as pull request numbers, write each heading and its references as one bullet.

**Known facts.** The saved filters pull requests are ready for review: api#412, api#415, web#1203, web#1207, mobile#88 and mobile#91. Backend merges first. Mobile needs a new build.

```text
The saved filters PRs are ready for review:
- Backend: api#412, api#415
- Web: web#1203, web#1207
- Mobile (needs a new build): mobile#88, mobile#91

Merge backend first.
```

## Long documents

A release note, an incident summary, a test report, a runbook, a roadmap, a plan, a weekly update and meeting notes have no word guide. Run the lint without `--type` wherever you post one, in a thread too. Over its cap of 250 words, rule 4 decides what stays.

Keep each change, step, number, owner, date and open item that the reader acts on, once. Cut the opener, the summaries and the "why this matters" prose. Keep a reason only where the reader acts on it. State the point first. When the point is also a list item, the opening names it in a few words and the list carries the detail. A digest with no single point, such as a weekly update, opens with what it is and its period. Name the source's groups by rule 7, and add no group that the source lacks.

- **Release note.** What ships and when, the changes, the reader's action, the known issues with their owners, the credits.
- **Incident summary.** The impact with its times and numbers, a numbered timeline, the cause with the source's certainty, the fix, the follow-ups one line per owner.
- **Test report.** The verdict and the counts, the failed checks, the untested checks apart from them, the build, who retests.
- **Runbook.** When to use it, what you need, numbered steps with one action each and each command in a code block, how to check, how to undo.
- **Roadmap.** The period and the main change, numbered priorities with the owner and date that the source gives, what moved out.

**Known facts.** The source is the payments weekly update for 3 to 7 March, with the groups Shipped, Blocked on QA and Next week. Asha shipped refund retries and Tom shipped the settlement report. Card-limit changes are waiting for a test device, which QA expects on Wednesday. Next week the team starts the dry run of the ledger migration, and Tom is out on Monday and Tuesday.

```text
Payments update for 3 to 7 March.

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

```text
Version 4.2 will be deployed on Thursday at 8pm with these changes:
- CSV exports include a currency column.
- Saved filters are shared with your whole team.
- The importer retries a failed row up to 3 times.

Admins, please turn the weekly email report back on after the deploy.

Saved filters don't sync to mobile yet. Priya's team is working on it, and there's no date so far.

Omar and Lina tested the release.
```

In a release note, a known issue with its owner is a needed point, and so is its missing date when the source states it: the reader plans around both. Keep the source's credits and its thanks that name a person.
