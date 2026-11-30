# Notice

The files under `references/` come from [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official). They are Anthropic's work, under the Apache License 2.0. `references/LICENSE` and `references/description-optimization/LICENSE.txt` hold the licence text. bureau's own files in this skill (`SKILL.md`, `scripts/sync.ts`, this file) are under bureau's MIT licence.

## Sources

| Folder | Source | Version |
|---|---|---|
| `references/skill-development/` | `plugins/plugin-dev/skills/skill-development/` | plugin-dev 0.1.2 |
| `references/agent-development/` | `plugins/plugin-dev/skills/agent-development/` | plugin-dev 0.1.2 |
| `references/description-optimization/` | `plugins/skill-creator/skills/skill-creator/` | marketplace checkout of 1 Dec 2026 |

## Changes

`scripts/sync.ts` makes every change.

- Each `plugin-dev` `SKILL.md` is renamed `guide.md`.
- `references/description-optimization/guide.md` is one section of `skill-creator`'s `SKILL.md`, "Description Optimization", under a comment that says bureau cut it. The folder holds only the files that section runs: `assets/eval_review.html` and six of the files under `scripts/`.
- `.DS_Store` files are left out.

No other text differs from the source.
