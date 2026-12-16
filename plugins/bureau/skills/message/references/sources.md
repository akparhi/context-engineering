# Sources

This file maps each rule and number in `SKILL.md`, `references/types.md`, `references/plain-words.md` and `scripts/lint.ts` to its source. You never need it to write a message.

- **Study.** Someone measured it.
- **Practitioner.** A published standard or an organisation's written rule.
- **Judgment.** A choice made for this skill, with no direct source.

## Steps and rules

The steps and the numbered rules of `SKILL.md`.

| Rule | Source | Strength |
|---|---|---|
| Step 1. Name whether the reader is on the user's team | None. Rule 1 leaves out the team's internal steps for a reader outside it, so the writer settles this first. | Judgment |
| Step 1. Every message but a chat reply reads `references/types.md` first | None. A type defines some of the needed points. A reply needs only `SKILL.md`, which holds the list rule. | Judgment |
| Step 2. The points start with what the user told you to say, and rule 1 never cuts those | None. In the fifteenth eval round, drafts dropped the user's own point, such as a stance, an admission or the second half of a point, because it failed the test of what the reader needs. | Judgment, from our eval data |
| Step 4. Check each fact against the source | None. In the eighth eval round, writers cut needed facts to fit a cap: rewrites that a judge marked for lost or invented facts rose from 18 to 34 of 109. | Judgment, from our eval data |
| Step 4. Each point from step 2 is still there, whole by rule 4, and the draft makes no other point | None. In the fifteenth eval round, drafts dropped half of a point or added a point. | Judgment, from our eval data |
| 1. Say only what the reader needs | One team's tickets: about 4% of sentences restate the title, known background or narration, against about 22% in other teams' tickets (10 tickets each, hand count). | Judgment, with a small sample |
| 1. A point is needed when the reader asked for it, acts on it or decides with it, and a fact they would only note stays out | None. In the fifteenth eval round, the earlier test, that the reader would have to ask again, let in every status fact. | Judgment, from our eval data |
| 1. For a status or timing question, where the work stands, what is in and what is not | None. | Judgment |
| 1. The source's reason, the fact behind a proposal or the check that proves a point stays, in one clause | None. In the fifteenth eval round, most dropped points were the clause that a kept point rests on: the purpose of a change, the reason for a design, the state behind a proposal or the writer's own check. | Judgment, from our eval data |
| 1. Another person's status stays out | None. The fifteenth eval round found that a list of what never goes protected a fact by its kind and not by need, which kept other people's status in replies. | Judgment, from our eval data |
| 1. A finished step only when the reader asked for it or waits on it | None. | Judgment |
| 1. An internal step or check of the user's team stays out of a message to a reader outside the team, unless they asked about it or must act on it | None. In the fifteenth eval round, replies to a reader outside the team reported the team's own deploys, reviews and pending confirmations. | Judgment, from our eval data |
| 1. Each point in the reader's terms, and a mechanism, tool, table or identifier only when the reader acts on it or matches it | None. In the fifteenth eval round, replies gave a reader outside the team internal names where that reader needed the effect. | Judgment, from our eval data |
| 2. A step the reader waits on is a request to the person the source names, by @mention | Doist, GitLab handbook, Slack etiquette guide. | Practitioner |
| 2. The user's or their team's own step becomes "I'll ..." only when the reader asked about it or waits on it, and the person who wants the update never gets the user's work | None. | Judgment |
| 2. Ask the person the source names, never pick an owner, and keep the form of the user's point | None. In the fifteenth eval round, drafts turned a yes-or-no question into a "why" question, a suggestion into an ask to a named person and a remark into an ask, and moved a step to a person the source did not name. | Judgment, from our eval data |
| 3. A thread reply opens with an @mention of the person it answers, where the platform has mentions | None. In the fifteenth eval round, a reply with no ask dropped the @mention, because only a person who must act had one. | Judgment, from our eval data |
| 3. One @mention for each person asked | None. | Judgment |
| 3. The first words give the answer, the ask, the decision or the outcome | US Army AR 25-50 (bottom line up front). Doist. Nielsen Norman Group measured concise text as 58% more usable with 81 users. | Practitioner, and a study of web pages |
| 3. Each question answered with the fact, in the asker's order, with no label from the question's words | None. | Judgment |
| 3. Match how the thread writes, and a fragment is a whole reply | None. The fifteenth eval round found that "write full sentences" and an average of 15 words a sentence padded chat fragments into formal prose. | Judgment, from our eval data |
| 4. Shorten by deleting whole lines, never by shortening a kept point | None. In the seventh eval round, rewrites with a serious fact problem rose from 8 to 20 of 109, nearly all among the rewrites cut hardest. | Judgment, from our eval data |
| 4. A kept point keeps its condition, finished step, owner, date, @mention, reference and the source's reason | None. In the fifteenth eval round, drafts cut the reason of a kept point while shortening. | Judgment, from our eval data |
| 4 and Lint. Stop cutting when only needed points are left, and a `word-cap` or `paragraph-count` error may then stand | None. In the eighth eval round, writers cut needed facts to fit a cap: rewrites that a judge marked for lost or invented facts rose from 18 to 34 of 109, and rewrites marked too short rose from 3 to 9. | Judgment, from our eval data |
| 5. A marked blank only when the reader cannot act without the fact, and otherwise no blank, no gap line and no question to the user | None. In the fifteenth eval round, replies carried a blank or a "no date yet" line for a fact that the reader could act without. | Judgment, from our eval data |
| 5. Never a guess for what no source gives | None. | Judgment |
| 5. Say an unknown when it is the whole answer | Atlassian incident handbook and PagerDuty incident response guide ask for a stated unknown. The limit to the whole answer is ours. | Practitioner, and judgment |
| 6. Keep the certainty, the scope, the owner, each number and the strength of each ask, and add nothing | None. In the twelfth eval round, most lost facts were kept sentences that a cut had hardened. | Judgment, from our eval data |
| 6. No added commitment or consequence, and no side that the user did not take | None. In the fifteenth eval round, "would" became "I'll", and most unsupported claims were an opening "Agreed" or "+1", an answer to a question put to someone else, or a consequence that the source lacks. | Judgment, from our eval data |
| 7. Two or more separate points take a list in every type, a chat reply too, each person who must act gets an item, and one thought stays prose | None. In the fifteenth eval round, replies ran separate points and asks to different people into one paragraph, because the list rule sat in a file that a reply skipped. | Judgment, from our eval data |
| 7. One item on each line | Slack's formatting guide, Nielsen Norman Group, GOV.UK, Google developer style. | Practitioner |
| 7. A numbered list when the reader answers or acts on the items in turn | Google developer style, ASD-STE100. | Practitioner |
| 7. A list or a grouping that the user or the source gave stays | None. In the tenth eval round, a judge marked 16 of 109 rewrites for a flattened list. | Judgment, from our eval data |
| 7. An item starts with its fact | None. In the sixth eval round, 11 rewrites had two or more bullets with a bold lead-in, and a judge objected to 8 of them. | Judgment, from our eval data |
| 7. A bold group name on its own line above its bullets, in a few words with no colon | None. | Judgment |
| Opening and 8. The register of a colleague in chat | Google and Microsoft ask for a friendly voice. The chat register is ours. | Judgment |
| 8. Contractions | Microsoft and Google ask for common contractions. GOV.UK avoids negative ones. | Practitioner, with sources that disagree |
| 8. At most 25 words in a sentence | Australian Government Style Manual (25 at most), GOV.UK (25), ASD-STE100 (20 and 25, through secondary sources). In a sample of 60 typed Slack messages at one company, the 90th percentile sentence has 17 words. | Practitioner, and a small sample |
| 8. No greeting, opener, sign-off or "it's X, not Y" contrast | Wikipedia's "Signs of AI writing". | Practitioner |
| 8. No title, heading, summary or bold label on a sentence or a bullet | None. | Judgment |
| 8. No em dash | Wikipedia now calls the em dash an unreliable sign. | Judgment |
| 8. No exclamation mark | Google developer style on tone for a global audience. | Practitioner |
| 8. Code font only for a literal that the reader copies or matches | Google developer style puts code font on code, commands and paths, by meaning and with no limit. | Practitioner |

## Types

The sections of `references/types.md`.

| Rule | Source | Strength |
|---|---|---|
| The type follows the first test that fits: pull request, ticket, answer, own question | None. | Judgment |
| The type follows what the message does for its reader, and a long document is linted with no type wherever it is posted | None. In the ninth eval round, with every post in a thread typed as a reply or a review, documents failed the cap of 120 words every time, and all three writers named it their main problem. Before that rule, in the eighth eval round, 24 of 54 rewrites in two parts were linted with no type, and 3 thread replies as a status or with none. | Judgment, from our eval data |
| A log or alert time in the team's time zone when it is known | None. Google developer style asks for dates that cannot be misread. | Judgment |
| An unknown time zone leaves the time and zone as written | None. Writers in the ninth eval round guessed a zone to follow this rule, and the tenth round showed that "never write UTC" contradicted it. | Judgment, from our eval data |
| Short types. Guides of 35 words for a reply and a request, 40 for a status | A sample of 60 typed Slack messages at one company, 15 of each type, from 15 June to 15 December 2026. The 90th percentile is 32 words for a reply, 26 for a request and 28 for a status, and the guides add room for context. A study of workplace Slack at one IT organisation found a mean of 16.4 words in project channels and 23.0 in support channels. | Study of one organisation, and a small hand-counted sample |
| Short types. Guides of 60 words for a review and a comment, 80 for an announcement | None. | Judgment |
| Short types. Caps of 120, 200 and 250 words, and 250 with no type | None. The owner's 100-word edit of a review reply passes, and the 248-word draft of it fails. | Judgment, tested on one pair |
| Short types. At most 4 paragraphs in a reply or a review | None. The limit is fitted to the owner's edit of one review reply, which has 4 prose paragraphs and must pass. In a sample of 60 typed Slack messages at one company, a reply has a median of 2 sentences and 15 words, so 4 is far above the usual reply. | Judgment, from our Slack sample |
| Short types. At most 5 paragraphs in any other type | None. In the sixth eval round, 9 rewrites had 6 or more prose paragraphs, and a judge marked 7 of them as too many. | Judgment, from our eval data |
| Request. At most 3 questions | Boomerang, 37signals. | Study by an interested party, and practitioner |
| Request. The goal, what was tried and what was ruled out | dontasktoask.com, xyproblem.info, nohello.net. | Practitioner |
| Status. Where things stand, what changed, who does what next, and a next update only when someone committed to one | Atlassian incident handbook, PagerDuty incident response guide. | Practitioner |
| Status. Another person's step in progress stays | None. | Judgment |
| Announcement. The change, the people and the action | how2.sh, Sourcegraph handbook. | Practitioner |
| Announcement. The reason in one clause, and no praise | None. In the fifteenth eval round, "leave out why the change is good" cut the purpose of the change from posts. | Judgment, from our eval data |
| Review comment. About the code, with no @mention | Google engineering practices, Conventional Comments. Leaving out the @mention is ours. | Practitioner, and judgment |
| Review comment. An observation that asks for no change stays an observation | None. In the fifteenth eval round, drafts added an ask to a review remark. | Judgment, from our eval data |
| Issue comment. The finding first, and no path to it except the check that proves it | Linear Method, Google on change descriptions. The exception for the check is ours. | Practitioner, and judgment |
| One fact for two readers. A reply leans on the thread, and an announcement names each thing in full | None. | Judgment |
| Lists. One sub-level at most | None. In the tenth eval round, writers said that the earlier limit, a sub-level only under a numbered step, made them flatten links per item, sub-groups and two-level lists. | Judgment, from our eval data |
| Lists. A lead-in says something that the items do not | None. In the seventh eval round, 13 of 15 rewrites that a judge marked as redundant in two parts opened with a summary line that the list repeated. | Judgment, from our eval data |
| Lists. Only the open checks of a full checklist | None. | Judgment |
| Lists. A two-item list stays a list, and only a source heading above bare references becomes one bullet | None. In the fifteenth eval round, the earlier wording, which folded every heading with one or two bullets into a line, turned two-item lists into prose. | Judgment, from our eval data |
| Long documents. The skeletons | None. Atlassian and PagerDuty shape the incident summary. | Judgment |
| Long documents. Each item once, an opening that names a listed point in a few words, and a digest that opens with what it is and its period | None. In the ninth eval round, rewrites that a judge marked as repeating rose from 37 to 57 of 109. Most had an opening that stated an item which the list below stated again, and 9 weekly updates opened with one item picked from the list. | Judgment, from our eval data |
| Long documents. A reason only where the reader acts on it, and a known issue with its owner is a needed point | None. | Judgment |
| Long documents. The source's groups are named by rule 7, and no group that the source lacks | None. | Judgment |
| Long documents. Credits and thanks that name a person stay | None. | Judgment |

## Plain words

The sections of `references/plain-words.md`.

| Rule | Source | Strength |
|---|---|---|
| The simplest familiar word that keeps the meaning | Google developer style and Kohl prefer one-word verbs. Keeping the meaning first is ours. | Practitioner, and judgment |
| The terms that the team and the thread already use stay | None. The fifteenth eval round found that replacing idioms and phrasal verbs that colleagues type made drafts read less like a person. | Judgment, from our eval data |
| Words to replace. A phrase whose words do not mean what they say one by one | Martinez and Murphy (2010): second-language readers overrate their understanding of idiomatic text. Microsoft, Google, GOV.UK. | Study of second-language readers, and practitioner |
| Openers and sign-offs, inflated words, rhetorical contrast, groups of three, trailing "-ing" clauses, stacked transitions | Wikipedia's "Signs of AI writing". Kobak and others (2024) measured the excess vocabulary in 15 million abstracts. | Practitioner. The word lists are a study. |
| A title that opens a short message, sentences about the message, label and count lines, stiff asks | None. | Judgment |
| Process sentences | None. The pattern applies rule 2 of `SKILL.md`. | Judgment |
| Question echoes | None. The pattern applies rule 3 of `SKILL.md`. | Judgment |
| Internal names and internal status for a reader outside the team | None. The patterns apply rule 1 of `SKILL.md`. | Judgment |
| Gap lines | None. The pattern applies rule 5 of `SKILL.md`. | Judgment |
| Formal padding | None. The fifteenth eval round found that full sentences padded chat fragments into formal prose. | Judgment, from our eval data |
| Restating lines | Microsoft style guide ("prune every excess word"), Orwell's third rule. In this skill's sixth eval round, 21 of 109 rewrites restated their own lead, against 6 of the originals. | Practitioner, and our eval data |
| A reason on every fact. Add no reason that the source lacks, and keep the one it gives | None. In the fifteenth eval round, the earlier wording let a writer cut a reason that the source gives. | Judgment, from our eval data |
| Format. No heading, italics or table, ordinary names plain, and a bold group name above its list stays | None. | Judgment |
| Format. No emoji that stands for a status | Google developer style on tone for a global audience. | Practitioner |

## Lint

The checks and numbers of `scripts/lint.ts` that the prose does not state.

| Check | Source | Strength |
|---|---|---|
| A line of only a cc or @mentions is no sentence and no paragraph | None. Writers in the twelfth eval round reported a sentence length error on a long cc line. | Judgment |
| A paragraph or a bullet of more than 4 sentences or 60 words is a warning | Doist and the GitLab handbook ask for 1 to 3 sentences. The allowance fits the owner's edit of a review reply, whose main paragraph has 4 sentences and 56 words. | Practitioner. The allowance is judgment. |
| A reply or a review never has a group name above a paragraph | None. In the seventh eval round, 6 replies put bold group names above prose. | Judgment, from our eval data |
| A bold group name above a paragraph only in a message of more than 150 words | None. | Judgment |
| A group name of at most 6 words, and a label line of at most 4 | None. | Judgment |
| Over a cap or a paragraph limit, the message says what to delete and what a kept point keeps, with no exemption | None. In the seventh eval round, 41 of 108 rewrites kept a word cap finding by calling themselves full reports. | Judgment, from our eval data |
| With the thread, a line repeats it on a shared run of 5 words with 3 that carry a fact, and never on a ticket ID alone | None. In the tenth eval round, most of the repeats left in replies restated the parent message, which the lint could not see. The check finds only word-for-word runs, so a line that restates the thread in other words passes, and a clean lint does not clear "Restating lines" in `references/plain-words.md`. A name of several words that the thread uses also fires, which the message allows to stand. | Judgment, from our eval data |
| A later line repeats the opening on a shared ticket ID in a list item or under a group name, or on a shared run of 5 words with 3 that carry a fact | None. The ninth eval round's repeats had an opening and a list item that cited the same ticket or shared a phrase. The numbers are ours. | Judgment, from our eval data |
| A list of more than 10 bullets is a warning | None. It was an error until the eleventh eval round. Its message ends "Otherwise keep it as it is", so writers kept an error that they were told to keep. | Judgment |
| A warning from the third code span outside a review, and a repeat of 6 or more words | None. | Judgment |
| A pointer line is a warning, and an ask lead-in is no label | None. The seventh eval round had lines such as "That needs these:", and writers reported the lint flagging "Can you please:". | Judgment, from our eval data |

## Links

- AR 25-50, through https://en.wikipedia.org/wiki/BLUF_(communication)
- Nielsen Norman Group: https://www.nngroup.com/articles/concise-scannable-and-objective-how-to-write-for-the-web/
- Doist: https://async.twist.com/writing-at-work/
- Slack: https://slack.com/blog/collaboration/etiquette-tips-in-slack and https://slack.com/blog/collaboration/designing-and-formatting-messages-in-slack
- PagerDuty: https://docs.pagerduty.com/ops-guides/incident-response-guide/external-comms
- Boomerang: https://blog.boomerangapp.com/2016/02/7-tips-for-getting-more-responses-to-your-emails-with-data/
- Google review comments: https://google.github.io/eng-practices/review/reviewer/comments.html
- Conventional Comments: https://conventionalcomments.org/
- Linear Method: https://linear.app/method/write-issues-not-user-stories
- Change announcements: https://how2.sh/posts/how-to-write-change-announcements-engineers-actually-read/
- Australian Government Style Manual: https://www.stylemanual.gov.au/writing-and-designing-content/clear-language-and-writing-style/sentences
- Workplace Slack study: https://arxiv.org/html/1906.01756v5
- ASD-STE100, through https://en.wikipedia.org/wiki/Simplified_Technical_English
- Martinez and Murphy (2010): https://www.lextutor.ca/tests/levels/recognition/phrasal/martinez_murphy_2010.pdf
- Wikipedia, "Signs of AI writing": https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
- Kobak and others: https://arxiv.org/html/2406.07016v1
