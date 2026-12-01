---
name: skill-authoring
description: Write or change a Claude Code skill or agent file to bureau's standard. Use for all skill authoring work: "write a skill", "create an agent", "update this skill", "improve this skill's description", or "this skill doesn't trigger". Also when editing a SKILL.md, its references or scripts, or an agent definition, even when the request never says "skill".
---

# Skill authoring

Write or change a skill or an agent file through a writer subagent and an independent reviewer. You own the skill's voice.

## Steps

1. Spawn a subagent on the `skill authoring` role in [Bureau Models](#bureau-models) to write the prose: `SKILL.md`, its references and playbooks, and agent files. Point it at [Bureau rules](#bureau-rules), [Skill prose style](#skill-prose-style) and [Guides](#guides) in this file. It skips these steps.
2. Validate the skill: frontmatter has `name` and `description`, referenced files exist, cross-skill links resolve.
3. Test cases if structural. Skip if subjective.
4. Spawn a second subagent on the same role to review that prose against [Bureau rules](#bureau-rules) and [Skill prose style](#skill-prose-style). Do not reuse the subagent that wrote it.

## Bureau rules

These rules and [Skill prose style](#skill-prose-style) win wherever a guide or the **unslop** skill disagrees.

- When in doubt, delete. Keep only prose that changes a decision.
- State the rule and skip the reason. Explain only when the rule is confusing without one.
- Match tone to scope.
- Point at structural sources (types, READMEs, config) per the **encode-lessons-in-structure** principle skill.
- Delegate to other skills. Don't restate them. Name a bureau skill in bold without its `principle-` prefix, as in the **unslop** skill or the **prove-it-works** principle skill. Name a file by its path.
- Run the **unslop** skill on every line you add.
- A description says what the skill does, then when to use it, with the phrases a user types. Keep it one YAML scalar, quoted when its punctuation needs it.
- Frontmatter has no `version` field.
- Where a guide says command or `commands/`, write a skill. A skill that only the user starts sets `disable-model-invocation: true`.
- An agent file's frontmatter needs only `name` and `description`. Add `model`, `tools` or `color` when the agent needs one. `<example>` blocks in the description are optional.
- Propose a new skill for a workflow you keep hitting that no skill captures.

## Skill prose style

Apply these rules to every line you add. Where they leave a choice, match the voice and layout of the file you change.

- **Sentences.** Write whole sentences with their articles. Give instructions in the imperative mood and state facts in the present tense. Address the reader as "you".
- **Opening.** Make the h1 the skill's name in sentence case, as in `# Blast radius`. Follow it with a short paragraph whose first sentence says what the skill does. Do not bold it, and do not put a heading before it.
- **Headings.** Write each h2 in sentence case, as in `## Edit scope`. When a skill has one numbered procedure, name it `## Workflow` or `## Steps`. When each phase needs its own section, name them as in `## Phase A: Frame`. Prefer `## Guardrails` for the limits and `## Output` for the format of the result.
- **Lists.** Number the items of a sequence and bullet all other lists. Write each item as a full sentence, except a list of bare names. When a bullet starts with a label for what it covers, bold the label and end it with a period, as this list does.
- **Length.** Write each paragraph and list item on one line. Keep a new `SKILL.md` under 100 lines and move the excess to `references/`. Do not lengthen a file that is already over.
- **Tables.** Use a table only for a lookup that maps one column to another. Write anything else as a list or prose.
- **Principle skills.** Set `user-invocable: false`. Open the description with "Apply" and the trigger, as in "Apply when" or "Apply before", and add the rule as a second sentence if the trigger does not imply it. Write the h1 in title case, as in `# Attack the Premise`, and state the principle in the sentence after it. Use no h2, and keep the file under 35 lines. A bold label that opens a paragraph or introduces a list takes a colon, as in `**Why:**`, `**Pattern:**` and `**The test:**`.
- **Agent files.** Open with an h1 that is the agent's name, then state its role. Address the agent as "you", unless the agent is a persona that speaks as "I". When you change an agent file, keep its grammatical person and its persona's voice.

## Guides

- `{SKILLBASE}/references/skill-development/guide.md` for a skill's layout: what goes in `SKILL.md`, `references/`, `examples/` and `scripts/`, and the checklist before it ships.
- `{SKILLBASE}/references/agent-development/guide.md` for an agent file: frontmatter, description triggers, system prompt.
- `{SKILLBASE}/references/description-optimization/guide.md` for a description that fails to trigger: 20 should-trigger and should-not-trigger queries run through `claude -p`, and the description rewritten until it triggers. Run its `python -m scripts.run_loop` as `python3 -m scripts.run_loop` from that folder. The loop scores a temporary copy, and a call to the installed skill of the same name counts as a miss, so read its scores as a lower bound for a skill that is already installed.

Paths inside a guide are relative to that guide's folder.

- Skip `validate-agent.sh` on bureau agents. It rejects an agent with only `name` and `description`.
- The skill guide names a `skill-reviewer` agent and sibling skills (`../hook-development/` and others) that bureau does not have. Step 4's reviewer replaces the agent.
