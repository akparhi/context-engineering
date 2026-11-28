/** `bun copy-views.ts` brings sign-off's changes into this skill's copies of its views, styling, UI parts and layout code. Each copy
 *  carries hand edits for a lone artifact's static page, so it never overwrites one: it three-way merges sign-off's file as of
 *  `synced.json`'s commit (base), the copy here (ours) and sign-off's file now (theirs), with every import pointed at this skill's
 *  `kit.tsx` and `inputs.ts`. A clash is left as conflict markers to resolve by hand. It then records sign-off's commit and each
 *  file's hash in `synced.json`, which `test/synced.test.ts` checks. It fails if sign-off's copied files are not committed, or if a
 *  copy still imports a sign-off plan-layer file. */
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

export const SIGN_OFF = resolve(import.meta.dir, "../../sign-off")
const ARTIFACTS = resolve(import.meta.dir, "..")
export const SYNCED = join(import.meta.dir, "synced.json")

const VIEWS = ["components", "decisions", "endpoints", "erd", "figures", "grant", "prose", "prs", "risks", "screens", "spec", "statechart", "trace", "units"]
const UI = ["badge", "button", "collapsible", "hover-card", "popover", "table", "tabs", "tooltip"]

/** Each copy, from sign-off to this skill, with the import paths it rewrites. */
export const COPIES: { from: string; to: string; imports: Record<string, string> }[] = [
  ...VIEWS.map((v) => ({
    from: `viewer/src/views/${v}.tsx`, to: `viewer/src/views/${v}.tsx`,
    imports: {
      "../parts.tsx": "../kit.tsx",
      "../../../scripts/views.ts": "../inputs.ts", "../../../scripts/manifest.ts": "../inputs.ts", "../../../scripts/model.ts": "../inputs.ts",
      "../plan.ts": "../inputs.ts", "../views.tsx": "../inputs.ts",
    },
  })),
  { from: "viewer/src/copy.ts", to: "viewer/src/copy.ts", imports: { "../../scripts/model.ts": "./inputs.ts", "./plan.ts": "./inputs.ts", "../../scripts/views.ts": "./inputs.ts" } },
  ...["full-size.ts", "theme.ts", "index.css"].map((f) => ({ from: `viewer/src/${f}`, to: `viewer/src/${f}`, imports: {} })),
  ...UI.map((u) => ({ from: `viewer/src/components/ui/${u}.tsx`, to: `viewer/src/components/ui/${u}.tsx`, imports: {} })),
  { from: "viewer/tsconfig.json", to: "viewer/tsconfig.json", imports: {} },
  { from: "viewer/.gitignore", to: "viewer/.gitignore", imports: {} },
  { from: "scripts/order.ts", to: "scripts/order.ts", imports: {} },
  ...readdirSync(join(SIGN_OFF, "scripts/layout")).map((f) => ({
    from: `scripts/layout/${f}`, to: `scripts/layout/${f}`,
    imports: { "../model.ts": "../../viewer/src/inputs.ts", "../views.ts": "../../viewer/src/inputs.ts" },
  })),
]

export type Synced = { commit: string; files: Record<string, string> }
export const hashOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16)

const PLAN_LAYER = /from "[^"]*\/(?:parts|part|views|adapter|review|plan|changed|codec|model|manifest|build)\.tsx?"/

const git = (...args: string[]) => {
  const r = Bun.spawnSync(["git", "-C", SIGN_OFF, ...args])
  return { ok: r.exitCode === 0, out: r.stdout.toString() }
}
const pointed = (text: string, imports: Record<string, string>) =>
  Object.entries(imports).reduce((t, [old, now]) => t.replaceAll(`from "${old}"`, `from "${now}"`), text)

/** The copy with sign-off's change from `base` to `theirs` applied, and whether it clashed with a hand edit. */
function merge(ours: string, base: string, theirs: string) {
  const dir = Bun.spawnSync(["mktemp", "-d"]).stdout.toString().trim()
  const [o, b, t] = ["ours", "base", "theirs"].map((n) => join(dir, n))
  writeFileSync(o!, ours); writeFileSync(b!, base); writeFileSync(t!, theirs)
  const r = Bun.spawnSync(["git", "merge-file", "-p", "-L", "artifacts", "-L", "synced", "-L", "sign-off", o!, b!, t!])
  return { text: r.stdout.toString(), clashed: r.exitCode !== 0 }
}

if (import.meta.main) {
  const paths = COPIES.map((c) => c.from)
  if (git("status", "--porcelain", "--", ...paths).out.trim()) throw new Error("commit sign-off's copied files first: synced.json records a commit")
  const synced: Synced | null = existsSync(SYNCED) ? JSON.parse(readFileSync(SYNCED, "utf8")) : null
  const commit = git("rev-parse", "HEAD").out.trim()
  const files: Record<string, string> = {}
  const clashes: string[] = [], merged: string[] = []
  for (const { from, to, imports } of COPIES) {
    const raw = readFileSync(join(SIGN_OFF, from), "utf8")
    files[from] = hashOf(raw)
    const theirs = pointed(raw, imports)
    const left = theirs.match(PLAN_LAYER)
    if (left) throw new Error(`${to} still imports sign-off's plan layer: ${left[0]}`)
    const target = join(ARTIFACTS, to)
    if (synced?.files[from] === files[from] && existsSync(target)) continue
    const old = synced && git("show", `${synced.commit}:./${from}`)
    mkdirSync(dirname(target), { recursive: true })
    if (!existsSync(target) || !old?.ok) { writeFileSync(target, theirs); merged.push(to); continue }
    const { text, clashed } = merge(readFileSync(target, "utf8"), pointed(old.out, imports), theirs)
    writeFileSync(target, text)
    ;(clashed ? clashes : merged).push(to)
  }
  writeFileSync(SYNCED, `${JSON.stringify({ commit, files } satisfies Synced, null, 1)}\n`)
  console.log(`synced with sign-off ${commit.slice(0, 7)}: ${merged.length ? `merged ${merged.join(", ")}` : "nothing changed"}`)
  if (clashes.length) { console.error(`resolve the conflict markers in ${clashes.join(", ")}`); process.exit(1) }
}
