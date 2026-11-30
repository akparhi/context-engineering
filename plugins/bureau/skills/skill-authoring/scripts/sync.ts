#!/usr/bin/env bun
/**
 * Refresh the guides under ../references from a checkout of anthropics/claude-plugins-official.
 * Usage: bun sync.ts [<checkout>/plugins]
 *
 * A source SKILL.md becomes guide.md so that no skill scanner loads it. GUIDES are copied whole. EXCERPT
 * takes one section of a SKILL.md and the files that section runs. Exits 1 when the section's bounds are
 * not found exactly once, which means upstream reworded them. ../references changes only when every step
 * passes.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const REFERENCES = join(import.meta.dir, '../references')
const STAGING = `${REFERENCES}.next`
const upstream = process.argv[2] ?? join(homedir(), '.claude/plugins/marketplaces/claude-plugins-official/plugins')

const GUIDES = [
  { from: 'plugin-dev/skills/skill-development', to: 'skill-development' },
  { from: 'plugin-dev/skills/agent-development', to: 'agent-development' },
] as const
const LICENSE = 'plugin-dev/LICENSE'

const EXCERPT = {
  from: 'skill-creator/skills/skill-creator',
  to: 'description-optimization',
  start: '## Description Optimization\n',
  before: '\n---\n\n### Package and Present',
  files: [
    'LICENSE.txt',
    'assets/eval_review.html',
    'scripts/__init__.py',
    'scripts/run_loop.py',
    'scripts/run_eval.py',
    'scripts/improve_description.py',
    'scripts/generate_report.py',
    'scripts/utils.py',
  ],
} as const
const EXCERPTED =
  "<!-- An excerpt of skill-creator's SKILL.md, cut by bureau. NOTICE.md in the skill-authoring skill lists the changes. -->\n\n"

function fail(message: string): never {
  console.error(`sync: ${message}`)
  process.exit(1)
}

function once(text: string, needle: string): number {
  const at = text.indexOf(needle)
  if (at === -1 || text.indexOf(needle, at + 1) !== -1) fail(`${EXCERPT.from}/SKILL.md: ${JSON.stringify(needle)} is not there exactly once`)
  return at
}

if (!existsSync(join(upstream, LICENSE))) fail(`${upstream} is not the plugins/ folder of claude-plugins-official`)

rmSync(STAGING, { recursive: true, force: true })
process.on('exit', () => rmSync(STAGING, { recursive: true, force: true }))

for (const { from, to } of GUIDES) {
  const dest = join(STAGING, to)
  cpSync(join(upstream, from), dest, { recursive: true, filter: (path) => !path.endsWith('.DS_Store') })
  renameSync(join(dest, 'SKILL.md'), join(dest, 'guide.md'))
}
cpSync(join(upstream, LICENSE), join(STAGING, 'LICENSE'))

const source = readFileSync(join(upstream, EXCERPT.from, 'SKILL.md'), 'utf8')
const section = source.slice(once(source, EXCERPT.start), once(source, EXCERPT.before))
for (const file of EXCERPT.files) {
  const dest = join(STAGING, EXCERPT.to, file)
  mkdirSync(dirname(dest), { recursive: true })
  cpSync(join(upstream, EXCERPT.from, file), dest)
}
writeFileSync(join(STAGING, EXCERPT.to, 'guide.md'), `${EXCERPTED}${section}\n`)

rmSync(REFERENCES, { recursive: true, force: true })
renameSync(STAGING, REFERENCES)

const { version } = JSON.parse(readFileSync(join(upstream, 'plugin-dev/.claude-plugin/plugin.json'), 'utf8'))
console.log(`synced from plugin-dev ${version} and skill-creator. Record the version and today's date in NOTICE.md.`)
