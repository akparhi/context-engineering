# Sources

This file maps each rule and number in `SKILL.md` to its source. You never need it to write a message.

- **Study.** Someone measured it.
- **Practitioner.** A published standard or an organisation's written rule.
- **Judgment.** A choice made for this skill, with no direct source.

## Rules

| Rule | Source | Strength |
|---|---|---|
| 1. Each fact the reader needs, once, as the source has it, and nothing added | One team's tickets: about 4% of sentences restate the title, known background or narration, against about 22% in other teams' tickets (10 tickets each, hand count). | Judgment, with a small sample |
| 1. A placeholder that the source has stays | None. Writers in the seventh eval round reported sources that already held one. | Judgment |
| 2. A lead-in before a list never summarises its items | None. In the seventh eval round, 13 of 15 rewrites that a judge marked as redundant in two parts opened with a summary line that the list repeated. | Judgment, from our eval data |
| 2 and 3. Each fact lives in one place, and a digest opens with what it is | None. In the ninth eval round, rewrites that a judge marked as repeating rose from 37 to 57 of 109. Most had an opening that stated an item which the list below stated again, and 9 weekly updates opened with one item picked from the list. | Judgment, from our eval data |
| 2. The first sentence states the point | US Army AR 25-50 (bottom line up front). Doist. Nielsen Norman Group measured concise text as 58% more usable with 81 users. | Practitioner, and a study of web pages |
| 3. Say each thing once, and delete each sentence in turn | Microsoft style guide ("prune every excess word"), Orwell's third rule. In this skill's sixth eval round, 21 of 109 rewrites restated their own lead, against 6 of the originals. | Practitioner, and our eval data |
| 3. Of two neighbours that say the same thing, keep the one with the detail (step 3), and the two named patterns | None. In the eleventh eval round, the rewrites that repeat themselves rose from 24 to 40 of 109 for one judge, and from 42 to 61 for a second. 82 of the second judge's 93 repeat spans were inside the rewrite itself. Most were a short claim next to a sentence that explains it, or a qualifier that the word before it implies. The lint finds only word-for-word repeats, so it catches none of these. | Judgment, from our eval data |
| 3. No per-sentence check of certainty, scope, tense and condition against the source (step 3) | None. The check was added after the twelfth eval round, where most lost facts were kept sentences that a cut had hardened. In the thirteenth round it made rewrites longer, with more repeats and no fewer serious fact changes, so it was reverted. | Judgment, from our eval data |
| A line of only a cc or @mentions is no sentence and no paragraph for the lint | None. Writers in the twelfth eval round reported a sentence length error on a long cc line. | Judgment |
| 3. Shorten by deleting whole lines, never by compressing a kept fact | None. In the seventh eval round, rewrites with a serious fact problem rose from 8 to 20 of 109, nearly all among the rewrites cut hardest. | Judgment, from our eval data |
| 3. A cut order over the cap, a list of what never goes, and no exemption | None. In the seventh eval round, 41 of 108 rewrites kept a word cap finding by calling themselves full reports. In the eighth, with that exemption narrowed, writers cut needed facts to fit: rewrites that a judge marked for lost or invented facts rose from 18 to 34 of 109, and rewrites marked too short rose from 3 to 9. | Judgment, from our eval data |
| Step 3. Compare each kept fact with the source again after a cut | None. The same eighth round figures. | Judgment, from our eval data |
| 4. One purpose, and a named person next to each ask | Doist, GitLab handbook, Slack etiquette guide. | Practitioner |
| 4. One ask per person, and the cc line, thanks and praise stay | None. | Judgment |
| 5. The team's usual time format, and its time zone when it is known | None. Google developer style asks for dates that cannot be misread. | Judgment |
| 5. An unknown time zone leaves the source's time and zone as written, UTC included | None. Writers in the ninth eval round guessed a zone to follow this rule, and the tenth round showed that "never write UTC" contradicted it. | Judgment, from our eval data |
| 6. One thought in 1 to 3 sentences, 4 at most, within 60 words | Doist and the GitLab handbook ask for 1 to 3 sentences. The allowance fits the owner's edit of a review reply, whose main paragraph has 4 sentences and 56 words. | Practitioner. The allowance is judgment. |
| 6. At most 4 prose paragraphs in a reply or a review | None. The limit is fitted to the owner's edit of one review reply, which has 4 prose paragraphs and must pass. In a sample of 60 typed Slack messages at one company, a reply has a median of 2 sentences and 15 words, so 4 is far above the usual reply. | Judgment, from our Slack sample |
| 6. At most 5 prose paragraphs in any other message | None. In the sixth eval round, 9 rewrites had 6 or more prose paragraphs, and a judge marked 7 of them as too many. | Judgment, from our eval data |
| 6. The ask or the answer alone in the first paragraph | None. | Judgment |
| 7. Parallel items in a list, short bullets | Slack's formatting guide, Nielsen Norman Group, GOV.UK, Google developer style. | Practitioner |
| 7. Numbered steps | Google developer style, ASD-STE100. | Practitioner |
| 7. The source's groups stay, with one sub-level where the source nests the same items | None. In the tenth eval round, a judge marked 16 of 109 rewrites for a flattened list. Writers said that the earlier limit, a sub-level only under a numbered step, made them flatten links per item, sub-groups and two-level lists. | Judgment, from our eval data |
| 7. A bullet starts with its fact, never a bold label | None. In the sixth eval round, 11 rewrites had two or more bullets with a bold lead-in, and a judge objected to 8 of them. | Judgment, from our eval data |
| 8. Only bullets, numbered lists and a little bold | None. | Judgment |
| 8. Code font for a literal that the reader must match or copy, and ordinary names plain | Google developer style puts code font on code, commands and paths, by meaning and with no limit. | Practitioner |
| 8. No group name above a paragraph in a reply or a review | None. In the seventh eval round, 6 replies put bold group names above prose. | Judgment, from our eval data |
| 9. At most 25 words in a sentence, and about 15 on average | Australian Government Style Manual (15 on average, 25 at most), GOV.UK (25), ASD-STE100 (20 and 25, through secondary sources). In a sample of 60 typed Slack messages at one company, the 90th percentile sentence has 17 words. | Practitioner, and a small sample |
| 9. Full sentences | ASD-STE100, Microsoft global tips, Kohl's Global English Style Guide. | Practitioner |
| 9. No idioms | Martinez and Murphy (2010): second-language readers overrate their understanding of idiomatic text. Microsoft, Google, GOV.UK. | Study of second-language readers, and practitioner |
| 9. The simplest words that keep the meaning | Google developer style and Kohl prefer one-word verbs. Keeping the meaning first is ours. | Practitioner, and judgment |
| 9. Cut words, never split a thought to fit | None. | Judgment |
| 10. State unknowns, promise no time you cannot back | Atlassian incident handbook, PagerDuty incident response guide. | Practitioner |
| 11. Openers, sign-offs, praise, rhetorical contrast, groups of three | Wikipedia's "Signs of AI writing". Kobak and others (2024) measured the excess vocabulary in 15 million abstracts. | Practitioner. The word lists are a study. |
| 11. Label lines, counted lead-ins, preambles, title lines, stiff asks, "because" on every fact | None. | Judgment |
| 11. Pointer lines, and an ask lead-in is not a label | None. The seventh eval round had lines such as "That needs these:", and writers reported the lint flagging "Can you please:". | Judgment, from our eval data |
| 11. No em dash | Wikipedia now calls the em dash an unreliable sign. | Judgment |

## Voice

| Choice | Source | Strength |
|---|---|---|
| Normal contractions, "do not" for a warning | Microsoft and Google ask for common contractions. GOV.UK avoids negative ones. | Practitioner, with sources that disagree |
| One "please" on a direct request, never "kindly" | None. GOV.UK and Google drop "please". | Judgment |
| No exclamation marks, no emoji, no added praise | Google developer style on tone for a global audience. | Practitioner |
| The register of a colleague in chat | Google and Microsoft ask for a friendly voice. The chat register is ours. | Judgment |

## Type guides

| Guide | Source | Strength |
|---|---|---|
| Guides of 35 words for a reply and a request, 40 for a status | A sample of 60 typed Slack messages at one company, 15 of each type, from 15 June to 15 December 2026. The 90th percentile is 32 words for a reply, 26 for a request and 28 for a status, and the guides add room for context. A study of workplace Slack at one IT organisation found a mean of 16.4 words in project channels and 23.0 in support channels. | Study of one organisation, and a small hand-counted sample |
| Guides of 60 words for a review and a comment, 80 for an announcement | None. | Judgment |
| Caps of 120, 200 and 250 words, and 250 with no type | None. The owner's 100-word edit of a review reply passes, and the 248-word draft of it fails. | Judgment, tested on one pair |
| The type follows what the message does for its reader, and a document is a long document wherever it is posted | None. In the ninth eval round, with every post in a thread typed as a reply or a review, documents failed the cap of 120 words every time, and all three writers named it their main problem. Before that rule, in the eighth eval round, 24 of 54 rewrites in two parts were linted with no type, and 3 thread replies as a status or with none. | Judgment, from our eval data |
| At most 3 questions | Boomerang, 37signals. | Study by an interested party, and practitioner |
| Request gives the goal and what was tried | dontasktoask.com, xyproblem.info, nohello.net. | Practitioner |
| Status skeleton | Atlassian incident handbook, PagerDuty. | Practitioner |
| Announcement gives the change, the people and the action | how2.sh, Sourcegraph handbook. | Practitioner |
| Review comment is about the code | Google engineering practices, Conventional Comments. | Practitioner |
| Issue comment states the finding first | Linear Method, Google on change descriptions. | Practitioner |
| Long document skeletons | None. Atlassian and PagerDuty shape the incident summary. | Judgment |
| A bold group name above a paragraph only in a message of more than 150 words | None. | Judgment |
| With the thread, a line repeats it on a shared run of 5 words with 3 that carry a fact, and never on a ticket ID alone | None. In the tenth eval round, most of the repeats left in replies restated the parent message, which the lint could not see. The check finds only word-for-word runs, so a line that restates the thread in other words passes, and a clean lint does not clear rule 3. A name of several words that the thread uses also fires, which the message allows to stand. | Judgment, from our eval data |
| A later line repeats the opening on a shared ticket ID in a list item or under a group name, or on a shared run of 5 words with 3 that carry a fact | None. The ninth eval round's repeats had an opening and a list item that cited the same ticket or shared a phrase. The numbers are ours. | Judgment, from our eval data |
| A list of more than 10 bullets is a warning | None. It was an error until the eleventh eval round. Its message ends "Otherwise keep it as it is", so writers kept an error that they were told to keep. | Judgment |
| A warning from the third code span outside a review, and a repeat of 6 or more words | None. | Judgment |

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
