---
name: skill-authoring
description: Write or change a Claude Code skill or agent file to bureau's standard. Use for all skill authoring work: "write a skill", "create an agent", "update this skill", "improve this skill's description", or "this skill doesn't trigger". Also when editing a SKILL.md, its references or scripts, or an agent definition, even when the request never says "skill".
---

# Skill authoring

Write or change a skill or an agent file through a writer subagent and an independent reviewer. You own the skill's voice.

## Steps

1. Spawn a subagent on the `skill authoring` role in [Bureau Models](#bureau-models) to write the prose: `SKILL.md`, its references and playbooks, and agent files. Point it at [Bureau rules](#bureau-rules) and [Guides](#guides) in this file. It skips these steps.
2. Validate the skill: frontmatter has `name` and `description`, referenced files exist, cross-skill links resolve.
3. Test cases if structural. Skip if subjective.
4. Spawn a second subagent on the same role to review that prose against the same rules. Do not reuse the subagent that wrote it.

## Bureau rules

These win wherever a guide disagrees.

- When in doubt, delete. Keep only prose that changes a decision.
- State the rule and skip the reason. Explain only when the rule is confusing without one.
- Match tone to scope.
- Point at structural sources (types, READMEs, config) per the **encode-lessons-in-structure** principle skill.
- Delegate to other skills by path. Don't restate them.
- Run the **unslop** skill on every line you add.
- A description says what the skill does, then when to use it, with the phrases a user types. Keep it one YAML scalar, quoted when its punctuation needs it.
- Frontmatter has no `version` field.
- Where a guide says command or `commands/`, write a skill. A skill that only the user starts sets `disable-model-invocation: true`.
- An agent file's frontmatter needs only `name` and `description`. Add `model`, `tools` or `color` when the agent needs one. `<example>` blocks in the description are optional.
- Propose a new skill for a workflow you keep hitting that no skill captures.

## Guides

- `{SKILLBASE}/references/skill-development/guide.md` for a skill's layout: what goes in `SKILL.md`, `references/`, `examples/` and `scripts/`, and the checklist before it ships.
- `{SKILLBASE}/references/agent-development/guide.md` for an agent file: frontmatter, description triggers, system prompt.
- `{SKILLBASE}/references/description-optimization/guide.md` for a description that fails to trigger: 20 should-trigger and should-not-trigger queries run through `claude -p`, and the description rewritten until it triggers. Run its `python -m scripts.run_loop` as `python3 -m scripts.run_loop` from that folder. The loop scores a temporary copy, and a call to the installed skill of the same name counts as a miss, so read its scores as a lower bound for a skill that is already installed.

Paths inside a guide are relative to that guide's folder.

- Skip `validate-agent.sh` on bureau agents. It rejects an agent with only `name` and `description`.
- The skill guide names a `skill-reviewer` agent and sibling skills (`../hook-development/` and others) that bureau does not have. Step 4's reviewer replaces the agent.
