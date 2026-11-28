/** `artifacts render <file>` checks one artifact and writes one self-contained HTML page that draws it. It writes no image: the
 *  caller's display tool turns the page into pixels. For a diagram wider than a default page, it prints the width the diagram
 *  needs, so the caller can pick a viewport. */
import { randomUUID } from "node:crypto";
import { closeSync, existsSync, fchmodSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { adapt, type Drawn, type PageData } from "../viewer/src/adapt.ts";
import { check, line, tally } from "./check.ts";
import { artifactReader } from "./fileref.ts";
import { layoutChart, type RunLayout } from "./layout/chart.ts";
import { layoutErd } from "./layout/erd.ts";
import { type DataOf, isTypeName, type TypeName } from "./registry.ts";

export const USAGE = "usage: artifacts render <file> [--out <path>] [--theme light|dark] [--width <px>] [--expand]   (writes one HTML page with only the main part open, or every section with --expand; exits 1 if the check fails)";

export const DATA_BLOCK = '<script type="application/json" id="artifact-data"></script>';
const TEMPLATE = join(import.meta.dir, "../viewer/page.gen.html");

const NETWORK = /(?:\b(?:src|href|action|srcset|poster)\s*=\s*["']?|url\(\s*["']?|@import\s+["']?)(?:https?:)?\/\/[^"'\s)>]+/gi;
/** Every URL the page would fetch from another origin. */
export const networkLoads = (html: string) => [...new Set(html.match(NETWORK) ?? [])];

const UNSAFE = /[<>&\u2028\u2029]/g;
/** JSON that stays inside its `<script>` block: no `</script>`, comment opener or line separator survives. */
const inlineJson = (value: unknown) => JSON.stringify(value).replace(UNSAFE, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** What the page puts around a view: the main padding and the card's side padding, both sides, plus room for a classic vertical
 *  scrollbar (15 to 17 px) and a fraction of a pixel. */
const PAGE_CHROME = 2 * 16 + 2 * 24 + 20;
/** The pull-request lanes' minimum width in `views/prs.tsx`: the repo label column and each stage column, inside the lanes' padding. */
const PR_LANES = { label: 128, stage: 192, pad: 2 * 16 };
/** The chart's own padding around the drawing in `views/statechart.tsx`, then its frame's padding, both sides. */
const CHART_PAD = 2 * 12 + 2 * 12;

/** How many columns the merge order needs: the longest chain of `after`. */
function stages(prs: { id: string; after?: string[] }[]): number {
  const after = new Map(prs.map((p) => [p.id, p.after ?? []]));
  const depth = (id: string, seen: Set<string>): number =>
    1 + Math.max(0, ...(after.get(id) ?? []).filter((a) => after.has(a) && !seen.has(a)).map((a) => depth(a, new Set(seen).add(a))));
  return Math.max(1, ...prs.map((p) => depth(p.id, new Set([p.id]))));
}

/** The graph `views/statechart.tsx` draws for a run: the path of its focus rule, else the chart with no bug path. */
const drawnGraph = (run: RunLayout) =>
  run.graphs[run.focus !== undefined && Object.hasOwn(run.pick.rules, run.focus) ? run.pick.rules[run.focus] : run.pick.none];

/** The CSS width, in px, the page needs to show every diagram it draws open, or null for a view that wraps to any width. A
 *  compact page draws only the first statechart run open. */
function contentWidth(drawn: Drawn, expand: boolean): number | null {
  switch (drawn.view) {
    case "erd": {
      const d = drawn.layout?.drawing;
      return d ? Math.ceil(d.width) + PAGE_CHROME : null;
    }
    case "statechart": {
      const layout = drawn.layout ?? {};
      const ids = drawn.input.runs.length ? drawn.input.runs.map((run) => run.id) : Object.keys(layout);
      const open = ids.slice(0, expand ? undefined : 1).flatMap((id) => Object.hasOwn(layout, id) ? [layout[id]!] : []);
      const widths = open.map((run) => drawnGraph(run).width + CHART_PAD);
      return widths.length ? Math.ceil(Math.max(...widths)) + PAGE_CHROME : null;
    }
    case "prs": return PR_LANES.label + stages(drawn.input.prs) * PR_LANES.stage + PR_LANES.pad + PAGE_CHROME;
    default: return null;
  }
}

type Options = { out?: string; theme?: "light" | "dark"; width?: number; expand?: boolean };

function parse(args: string[]): { file: string } & Options | string {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { out: { type: "string" }, theme: { type: "string" }, width: { type: "string" }, expand: { type: "boolean" } } });
  } catch (error) {
    return (error as Error).message;
  }
  const { positionals: [file, ...rest], values } = parsed;
  if (!file || rest.length) return "render takes one artifact file";
  const { out, theme, width, expand } = values;
  if (out === "") return "--out needs a path";
  if (theme !== undefined && theme !== "light" && theme !== "dark") return `--theme is light or dark, not ${theme}`;
  const px = width === undefined ? undefined : Number(width);
  if (px !== undefined && !(Number.isInteger(px) && px > 0)) return `--width is a whole number of px, not ${width}`;
  return { file: resolve(file), out: out && resolve(out), theme, width: px, expand };
}

async function pageFor(file: string, { theme, width, expand }: Options): Promise<{ html: string; fits: number | null }> {
  const { type, v: _, ...data } = JSON.parse(readFileSync(file, "utf8")) as { type: string; v: number };
  if (!isTypeName(type)) throw new Error(`${file}: ${type} is not an artifact type`);
  const read = artifactReader(dirname(file));
  const { title, drawn, sources } = adapt(type, data as DataOf<TypeName>, read);
  if (drawn.view === "erd") drawn.layout = await layoutErd(drawn.input, read);
  if (drawn.view === "statechart") drawn.layout = await layoutChart(drawn.input, read);
  const fits = contentWidth(drawn, expand === true);
  const template = readFileSync(TEMPLATE, "utf8");
  if (template.split(DATA_BLOCK).length !== 2) throw new Error(`${TEMPLATE} must hold exactly one empty artifact-data block. Run \`bun build.ts\` in viewer/`);
  const page: PageData = { title, file: basename(file), drawn, sources, ...(theme && { theme }), ...(width && { width }), ...(fits && { fits }), ...(expand && { expand: true as const }) };
  return { html: template.replace(DATA_BLOCK, () => `<script type="application/json" id="artifact-data">${inlineJson(page)}</script>`), fits };
}

/** Writes a new short-named file beside `out` and renames it, so a failed write leaves whatever was at `out` before. A page it
 *  replaces keeps its permissions, and the new file holds them from the moment it exists. */
function writeWhole(out: string, html: string) {
  const temp = join(dirname(out), `.render-${randomUUID().slice(0, 8)}.tmp`);
  const mode = existsSync(out) ? statSync(out).mode & 0o7777 : undefined;
  const fd = openSync(temp, "wx", mode ?? 0o666);
  try {
    try {
      if (mode !== undefined) fchmodSync(fd, mode);
      writeFileSync(fd, html);
    } finally {
      closeSync(fd);
    }
    renameSync(temp, out);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

/** Why a write failed, without the temp file's name that the system's own message carries. */
const writeError = (error: unknown) => (error as NodeJS.ErrnoException).code ?? (error as Error).message;

export async function runRender(args: string[]): Promise<number> {
  const parsed = parse(args);
  if (typeof parsed === "string") { console.error(`${parsed}\n${USAGE}`); return 2; }
  const { file, out = `${file}.html`, ...options } = parsed;
  if (existsSync(file) && statSync(file).isDirectory()) { console.error(`${file} is a folder\n${USAGE}`); return 2; }
  const report = await check(file);
  if (report.errors.length) {
    console.error(`check ${file}`);
    for (const finding of [...report.errors, ...report.warnings]) console.error(line(finding));
    console.error(`${tally(report)}. No page written.`);
    return 1;
  }
  const { html, fits } = await pageFor(file, options);
  try {
    writeWhole(out, html);
  } catch (error) {
    console.error(`cannot write ${out}: ${writeError(error)}`);
    return 1;
  }
  console.log(out);
  if (fits !== null) console.log(`content width: ${fits} px`);
  return 0;
}
