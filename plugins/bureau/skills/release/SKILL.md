---
name: release
description: "Cut a release of one plugin in this marketplace: bump its version in the plugin manifest and marketplace.json, check they match, run its tests, and prepare the release commit. Use when the user says cut a release, cut the release, release a plugin, release bureau, or bump a plugin's version."
---

# Release

Versions live in the plugin manifest and in the marketplace entry. A plugin's `package.json` also moves when it already tracked the version. The repo has no changelog and no git tags. The commit subject is the release note.

Script: `plugins/bureau/skills/release/scripts/release.ts`. Run it from the repo root.

## Steps

1. Name the plugin and the version.
   - Plugin: from the request. Ambiguous or missing: ask one question.
   - Version: the user's number if given. Otherwise the next patch of the current version. Past bureau releases were patch bumps, including ones with features.
2. Check the tree: `git status --short` for the plugin's directory.
   - Uncommitted files under the plugin are not part of the release. Report them in one line. Do not stage them.
3. Confirm the versions match before you touch anything: `bun plugins/bureau/skills/release/scripts/release.ts check`. Exit 1 means fix the mismatch first.
4. Bump: `bun plugins/bureau/skills/release/scripts/release.ts bump <plugin> <x.y.z>`. The script prints each file it wrote.
5. Run the plugin's tests. Find the `test` script in the plugin's `package.json`, and run it. Switchboard: `bun run test` in `plugins/switchboard`. No test script: say so.
6. Run `release.ts check` again. It must print `versions in sync`.
7. Review `git diff`. A bump-only release shows version lines and nothing else. Run `bureau:deslop` on the diff if the release includes code changes.
8. Commit only with an explicit ask to commit. Commits on `main` need that ask every time.
   - Stage the named files only: the files the script wrote, plus any release changes. Never `git add -A`, because the tree may hold unrelated work.
   - Bump only: `chore(<plugin>): <x.y.z> release`
   - With changes: `<type>(<plugin>): <x.y.z> <summary>`, for example `feat(aberrant): 0.3.1 adds HTML pages`.
   - End the message with the attribution trailer from the system reminder.
9. Push or open a PR only with an explicit ask.
10. Load the release into the local Claude Code cache only when the user wants it live here: `bun run reinstall <plugin>` from the repo root. Restart open sessions afterward. Claude Code skips a plugin whose version did not change, so the bump is required.

## Report

One line per step that ran, with the outcome. Stop after step 7 if the user did not ask to commit. Say the release is ready and uncommitted.
