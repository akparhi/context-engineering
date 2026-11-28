import { afterAll, afterEach, beforeAll, describe, expect, mock, spyOn, test } from "bun:test";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import { chmodSync, cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { networkLoads, runRender } from "../render.ts";
import { COPY } from "../../viewer/src/copy.ts";
import { artifactFile, FIXTURES, fixtureData, tempDir } from "./helpers.ts";

const VIEWER = join(import.meta.dir, "../../viewer");
const SIGN_OFF = join(import.meta.dir, "../../../sign-off");
const PLAN_LAYER = ["parts.tsx", "part.tsx", "adapter.ts", "review.ts", "plan.ts", "codec.ts", "model.ts"];
const CLI = join(import.meta.dir, "../artifacts");

const run = (cmd: string[]) => {
  const done = Bun.spawnSync(cmd);
  return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
};
const render = (...args: string[]) => run([process.execPath, CLI, "render", ...args]);
const printedWidth = (out: string) => Number(out.match(/content width: (\d+) px/)?.[1]);

/** Writes one artifact into a copy of the fixtures folder, so the files the fixtures name resolve beside it. */
function besideFixtures(type: string, data: object): string {
  const dir = tempDir({});
  cpSync(FIXTURES, dir, { recursive: true });
  const file = join(dir, "artifact.json");
  writeFileSync(file, JSON.stringify({ type, v: 1, ...data }));
  return file;
}

type Item = { id: string; name: string; label: string; value: string; says: string };
type Unit = { title: string; why?: string; qa?: string; done?: string; files?: string[]; delivers?: string[]; startsAfter?: { reason?: string } };
const ids = (items: Pick<Item, "id">[]) => items.map((i) => i.id);
const unitText = (u: Unit) => [u.title, u.why, u.qa, u.done, u.startsAfter?.reason, ...(u.files ?? []), ...(u.delivers ?? [])];

/** Each fixture's page title, and the names a reader looks for on its page: every top-level id, or the name where items have no id. */
const SHOWS: Record<string, { title: string; names: (data: Record<string, any>) => (string | undefined)[] }> = {
  requirements: { title: "Requirements", names: (d) => ids(d.requirements) },
  acceptance: { title: "Acceptance", names: (d) => ids(d.rows) },
  "test-plan": { title: "Test plan", names: (d) => [...ids(d.tests), ...d.tests.map((t: Item) => t.name)] },
  screens: { title: "Screens", names: (d) => d.screens.map((s: Item) => s.label) },
  components: { title: "Components", names: (d) => [...ids(d.components), ...d.components.map((c: Item) => c.name)] },
  api: { title: "API", names: (d) => [...ids(d.endpoints), "Who can call these"] },
  "db-schema": { title: "Database schema", names: (d) => d.tables.map((t: Item) => t.name) },
  statechart: { title: "Behavior", names: (d) => d.runs.map((r: Item) => r.label) },
  "pr-plan": { title: "Pull requests", names: (d) => [...ids(d.prs), ...ids(d.units), ...d.units.flatMap(unitText), d.note] },
  decisions: { title: "Decisions", names: (d) => ids(d.decisions) },
  risks: { title: "Risks", names: (d) => [...ids(d.risks), ...ids(d.defaults)] },
  prose: { title: "Prose", names: () => ["test-plan.md", "LIB-7 test plan"] },
  evidence: { title: "Evidence", names: (d) => d.figures.map((f: Item) => f.value) },
  grant: { title: "Grant", names: (d) => [...d.allow, ...d.ask].map((g: Item) => g.says) },
};

/** The only "plan" a page may draw: the type names test-plan and pr-plan, in their file and title forms, and the fixtures' plan.md. */
const TYPE_AND_FILE_NAMES = /\b(?:test|pr)[- ]plan\b|\bplan\.md\b/gi;

test("build: the page bundles none of sign-off's plan layer", async () => {
  // Bun caches the viewer folder's listing once a test imports from it, so an install from inside this run would stay unseen.
  if (!existsSync(join(VIEWER, "node_modules"))) throw new Error(`the viewer's dependencies are missing: run \`bun install\` in ${VIEWER}`);
  const result = await Bun.build({ entrypoints: [join(VIEWER, "src/one.tsx")], metafile: true, target: "browser" });
  expect(result.logs.filter((l) => l.level === "error")).toEqual([]);
  const inputs = Object.keys(result.metafile!.inputs).map((path) => resolve(path));
  expect(inputs).toContain(join(VIEWER, "src/one.tsx"));
  expect(inputs.filter((path) => !relative(SIGN_OFF, path).startsWith(".."))).toEqual([]);
  expect(inputs.filter((path) => PLAN_LAYER.includes(basename(path)))).toEqual([]);
}, 60_000);

test("render on a file that fails its check exits 1, prints the finding and its count, and writes no page", () => {
  const { title: _, ...broken } = fixtureData("risks").risks[0];
  const file = artifactFile("risks", { ...fixtureData("risks"), risks: [broken] });
  const done = render(file);
  expect(done.err).toEndWith("\n1 error, 0 warnings. No page written.\n");
  expect(done).toMatchObject({ code: 1, out: "", err: expect.stringContaining("title") });
  expect(existsSync(`${file}.html`)).toBe(false);
});

test("render on a chart whose report draws an arrow with no ends exits 1 with the finding, not a stack trace", () => {
  const chart = { says: {}, triggers: { step: { event: "step" } }, runs: [{ id: "r", label: "Run", note: "", dir: "." }] };
  const file = artifactFile("statechart", chart, { "report.json": { v: 1, rules: [], chart: { states: [], arrows: [{ step: "step" }] } } });
  const done = render(file);
  expect(done.err).toEndWith("No page written.\n");
  expect(done).toMatchObject({ code: 1, out: "", err: expect.stringMatching(/Behavior: report.json is not a statechart report: .*chart\.arrows\.0\.from/) });
  expect(existsSync(`${file}.html`)).toBe(false);
});

test.each(["--out=", "--theme=", "--width="])("render with an empty %s prints usage, exits 2, and writes no page", (flag) => {
  const file = artifactFile("grant", fixtureData("grant"));
  expect(render(file, flag)).toMatchObject({ code: 2, out: "", err: expect.stringContaining("usage: artifacts render <file>") });
  expect(readdirSync(dirname(file))).toEqual(["artifact.json"]);
});

test("a write that fails leaves the old page whole, or no page, and no stray file beside it", () => {
  const limited = (file: string, page: string) =>
    run(["/bin/sh", "-c", 'ulimit -f 64; exec "$@"', "sh", process.execPath, CLI, "render", file, "--out", page]);
  const roomy = join(tempDir({}), "page.html");
  expect(render(artifactFile("grant", fixtureData("grant")), "--out", roomy).code).toBe(0);
  expect(statSync(roomy).size).toBeGreaterThan(64 * 1024);
  for (const before of ["the old page", null]) {
    const file = artifactFile("grant", fixtureData("grant"));
    const page = join(dirname(file), "grant.html");
    if (before !== null) writeFileSync(page, before);
    expect(limited(file, page).code).not.toBe(0);
    expect(before === null ? existsSync(page) : readFileSync(page, "utf8")).toBe(before ?? false);
    expect(readdirSync(dirname(file)).sort()).toEqual(before === null ? ["artifact.json"] : ["artifact.json", "grant.html"]);
  }
});

test("a page that cannot be written is one line on stderr and exit 1", () => {
  const folder = tempDir({ "taken/keep.txt": "" });
  const done = render(join(FIXTURES, "grant.json"), "--out", join(folder, "taken"));
  expect(done).toMatchObject({ code: 1, out: "", err: `cannot write ${join(folder, "taken")}: ${process.platform === "win32" ? "EPERM" : "EISDIR"}\n` });
  expect(readdirSync(folder)).toEqual(["taken"]);
});

test("a page that replaces another keeps its permissions, and the longest file name a folder allows still writes", () => {
  const folder = tempDir({ "page.html": "the old page" });
  const page = join(folder, "page.html");
  chmodSync(page, 0o600);
  expect(render(join(FIXTURES, "grant.json"), "--out", page).code).toBe(0);
  expect(statSync(page).mode & 0o777).toBe(0o600);

  const longest = join(folder, `${"a".repeat(250)}.html`);
  expect(render(join(FIXTURES, "grant.json"), "--out", longest)).toMatchObject({ code: 0, err: "" });
  expect(readdirSync(folder).sort()).toEqual([basename(longest), "page.html"]);
});

describe("the file render writes beside a page before renaming it into place", () => {
  const realFs = { ...fs };
  const realCrypto = { ...crypto };
  const quiet = () => [spyOn(console, "log").mockImplementation(() => {}), spyOn(console, "error").mockImplementation(() => {})] as const;
  afterEach(() => {
    mock.module("node:fs", () => realFs);
    mock.module("node:crypto", () => realCrypto);
    mock.restore();
  });

  test("under umask 022 it is never more open than the 0600 page it replaces, at any file call render makes", async () => {
    const folder = tempDir({ "page.html": "the old page" });
    const page = join(folder, "page.html");
    chmodSync(page, 0o600);
    const modes = new Set<string>();
    const look = () => {
      for (const name of realFs.readdirSync(folder)) if (name.startsWith(".render-")) modes.add((realFs.statSync(join(folder, name)).mode & 0o777).toString(8));
    };
    const watched = Object.fromEntries(Object.entries(realFs).map(([name, value]) => [name, typeof value === "function" && name.endsWith("Sync")
      ? (...args: unknown[]) => { look(); try { return (value as (...a: unknown[]) => unknown)(...args); } finally { look(); } }
      : value]));
    mock.module("node:fs", () => ({ ...watched, default: watched }));
    quiet();
    const umask = process.umask(0o022);
    try {
      expect(await runRender([join(FIXTURES, "grant.json"), "--out", page])).toBe(0);
    } finally {
      process.umask(umask);
    }
    expect([...modes]).toEqual(["600"]);
  });

  test("a file already at its name is another writer's: render fails and leaves it, and the page, as they were", async () => {
    mock.module("node:crypto", () => ({ ...realCrypto, randomUUID: () => "aabbccdd-0000-4000-8000-000000000000" }));
    const folder = tempDir({ ".render-aabbccdd.tmp": "another writer's file", "page.html": "the old page" });
    const page = join(folder, "page.html");
    const [, errors] = quiet();
    expect(await runRender([join(FIXTURES, "grant.json"), "--out", page])).toBe(1);
    expect(errors).toHaveBeenCalledWith(`cannot write ${page}: EEXIST`);
    expect([readFileSync(join(folder, ".render-aabbccdd.tmp"), "utf8"), readFileSync(page, "utf8")]).toEqual(["another writer's file", "the old page"]);
  });
});

const hasWebView = "WebView" in Bun;
if (!hasWebView) console.log("render.test.ts: Bun.WebView is missing, so the drawn-text cases skip");

const ROOT_TEXT = `new Promise((done) => {
  const t0 = Date.now();
  const poll = () => document.querySelector("#root > *") || Date.now() - t0 > 5000 ? done(document.getElementById("root").innerText) : setTimeout(poll, 10);
  poll();
})`;

/** Opens a page in a fresh view of `width` CSS px, waits for it to draw, and returns what `script` evaluates to. */
async function inPage(page: string, width: number, script: string): Promise<unknown> {
  const view = new Bun.WebView({ width, height: 800 });
  try {
    await view.navigate(pathToFileURL(page).href);
    await view.evaluate(ROOT_TEXT);
    return await view.evaluate(script);
  } finally {
    view.close();
  }
}

/** Renders an artifact to a page in a new temp folder and returns the page path and the printed content width. */
function rendered(file: string, ...flags: string[]) {
  const page = join(tempDir({}), "page.html");
  const done = render(file, "--out", page, ...flags);
  expect({ code: done.code, err: done.err }).toEqual({ code: 0, err: "" });
  expect(done.out).toContain(page);
  return { page, width: printedWidth(done.out) };
}

const fixturePages = new Map<string, ReturnType<typeof rendered>>();
/** A fixture's page, compact or with every fold open, rendered once per run and shared by every test that opens it. */
const fixturePage = (type: string, expand = false) => {
  const key = `${type}${expand ? " --expand" : ""}`;
  return fixturePages.get(key) ?? fixturePages.set(key, rendered(join(FIXTURES, `${type}.json`), ...(expand ? ["--expand"] : []))).get(key)!;
};

describe.skipIf(!hasWebView)("each fixture's page", () => {
  let view: Bun.WebView;
  beforeAll(() => { view = new Bun.WebView({ width: 1024, height: 800 }); });
  afterAll(() => view.close());

  test.each(Object.keys(SHOWS))("%s draws its title and every name expanded, no word of a plan or its approval, no control but native folds, and loads nothing from the network", async (type) => {
    const { page } = fixturePage(type);
    expect(networkLoads(readFileSync(page, "utf8"))).toEqual([]);

    await view.navigate(pathToFileURL(fixturePage(type, true).page).href);
    const text = String(await view.evaluate(ROOT_TEXT));
    const { title, names } = SHOWS[type]!;
    const missing = [title, ...names(fixtureData(type)).filter((n) => n !== undefined)].filter((name) => !text.includes(name));
    expect({ type, missing }).toEqual({ type, missing: [] });
    expect({ type, planWords: text.replace(TYPE_AND_FILE_NAMES, "").match(/plan|approv|sign[- ]?off/gi) }).toEqual({ type, planWords: null });

    await view.navigate(pathToFileURL(page).href);
    await view.evaluate(ROOT_TEXT);
    const controls = JSON.parse(String(await view.evaluate(`JSON.stringify([
      ...document.querySelectorAll("#root :is(button, summary:not(details > summary), [role=button], [role=tab], [aria-expanded])"),
      ...[...document.querySelectorAll('#root a[href^="#"]')].filter((a) => !document.getElementById(a.getAttribute("href").slice(1))),
    ].map((e) => e.outerHTML.slice(0, 120)))`)));
    expect({ type, controls }).toEqual({ type, controls: [] });
  }, 30_000);
});

describe.skipIf(!hasWebView)("an artifact's own words used as names", () => {
  test("an api artifact draws its OpenAPI file alone; beside cards it names the file, each call's operation and schema refs, and not the file", async () => {
    const openapi = readFileSync(join(FIXTURES, "design/api.json"), "utf8");
    const file = artifactFile("api", { src: "design/api.json" }, { "design/api.json": openapi });
    const text = String(await inPage(rendered(file).page, 1024, "document.getElementById('root').innerText"));
    const operations = Object.values(JSON.parse(openapi).paths as Record<string, Record<string, { operationId: string }>>)
      .flatMap((path) => Object.values(path).map((op) => op.operationId));
    expect(operations.length).toBeGreaterThan(0);
    expect({ missing: ["design/api.json", ...operations].filter((name) => !text.includes(name)) }).toEqual({ missing: [] });

    const withCards = fixturePage("api", true).page;
    const cards = String(await inPage(withCards, 1024, "document.getElementById('root').innerText"));
    const facts = ["design/api.json", ...operations, "#/components/schemas/PlaceHold", "#/components/schemas/Hold"];
    expect({ missing: facts.filter((fact) => !cards.includes(fact)) }).toEqual({ missing: [] });
    expect(cards).toContain(fixtureData("api").endpoints[0].id);
    const parts = ["waiting | on_shelf | all · default all", "string | null — ISO date", "409, 422: #/components/schemas/Error"];
    expect({ runTogether: parts.filter((part) => !cards.includes(part)) }).toEqual({ runTogether: [] });

    const { src: _, ...cardsOnly } = fixtureData("api");
    const extra = statSync(withCards).size - statSync(rendered(artifactFile("api", cardsOnly), "--expand").page).size;
    expect(extra).toBeLessThan(openapi.length / 2);

    const yaml = artifactFile("api", { ...fixtureData("api"), src: "api.yaml" }, { "api.yaml": "openapi: 3.1.0\npaths: {}\n" });
    const plain = String(await inPage(rendered(yaml).page, 1024, "document.getElementById('root').innerText"));
    expect({ drawsCards: plain.includes("POST /holds"), operationLine: plain.includes(COPY.endpoints.operation) }).toEqual({ drawsCards: true, operationLine: false });
  }, 30_000);

  test.each([
    { id: "constructor", chart: false },
    { id: "__proto__", chart: true },
  ])("statechart: a run named $id draws beside the first run", async ({ id, chart }) => {
    const data = fixtureData("statechart");
    const [first, second] = data.runs;
    const file = besideFixtures("statechart", { ...data, runs: [first, { ...second, id }], notes: {} });
    if (!chart) {
      const report = join(dirname(file), second.dir, "report.json");
      const { chart: _, ...rest } = JSON.parse(readFileSync(report, "utf8"));
      writeFileSync(report, JSON.stringify(rest));
    }
    const drawn = JSON.parse(String(await inPage(rendered(file).page, 1024,
      "JSON.stringify({ text: document.getElementById('root').innerText, charts: document.querySelectorAll('[data-part=chart]').length })")));
    expect(drawn.text).toContain(first.label);
    expect(drawn.text).toContain(second.label);
    expect(drawn.charts).toBe(chart ? 2 : 1);
  }, 30_000);

  test("statechart: the rules head counts the broken rule the band names, and says nothing breaks when all hold", async () => {
    const heads = async (page: string) => JSON.parse(String(await inPage(page, 1024,
      "JSON.stringify([...document.querySelectorAll('[data-part=rules] summary')].map((e) => e.innerText))")));
    expect(await heads(fixturePage("statechart", true).page)).toEqual(["5 of 6 rules hold, 1 breaks", "4 of 6 rules hold, 2 break"]);

    const data = fixtureData("statechart");
    const file = besideFixtures("statechart", { ...data, runs: [data.runs[0]], notes: {} });
    const report = join(dirname(file), data.runs[0].dir, "report.json");
    const json = JSON.parse(readFileSync(report, "utf8"));
    json.rules = json.rules.map(({ path: _, ...rule }: { path?: unknown; outcome: string }) => ({ ...rule, outcome: "holds" }));
    writeFileSync(report, JSON.stringify(json));
    expect(await heads(rendered(file, "--expand").page)).toEqual(["6 of 6 rules hold"]);
  }, 30_000);

  const screens = fixtureData("screens");
  const tables = (node: unknown): { columns?: string[]; rows: unknown[] }[] => !node || typeof node !== "object" ? []
    : [...("rows" in node && "columns" in node ? [node as { columns?: string[]; rows: unknown[] }] : []), ...Object.values(node).flatMap(tables)];
  for (const table of tables(screens)) {
    const columns = table.columns ?? [];
    table.rows = table.rows.map((row) => Array.isArray(row) ? Object.fromEntries(row.map((cell, i) => [columns[i], cell])) : row);
    table.columns = ["constructor", ...columns];
  }
  test.each([
    { type: "screens", case: "a table column named constructor that no row fills", data: screens, names: screens.screens.map((s: Item) => s.label) },
  ])("$type: $case draws the page", async ({ type, data, names }) => {
    expect(tables(screens).length).toBeGreaterThan(0);
    const text = String(await inPage(rendered(besideFixtures(type, data)).page, 1024, "document.getElementById('root').innerText"));
    expect({ missing: names.filter((name: string) => !text.includes(name)) }).toEqual({ missing: [] });
  }, 30_000);

  test("db-schema: a schema with sql and no DBML draws every table from the DDL", async () => {
    const { src: _, ...sqlOnly } = fixtureData("db-schema");
    const text = String(await inPage(rendered(besideFixtures("db-schema", sqlOnly)).page, 1024, "document.getElementById('root').innerText"));
    const names = sqlOnly.tables.map((t: Item) => t.name);
    expect({ missing: names.filter((name: string) => !text.includes(name)) }).toEqual({ missing: [] });
  }, 30_000);

  test("pr-plan: evidence that reads constructor draws as a sentence, not an id", async () => {
    const plan = fixtureData("pr-plan");
    plan.prs[0].evidence = ["constructor"];
    const items = await inPage(rendered(besideFixtures("pr-plan", plan), "--expand").page, 1024, "JSON.stringify([...document.querySelectorAll('li')].map((li) => li.innerText))");
    expect(JSON.parse(String(items))).toContain("constructor");
  }, 30_000);
});

/** Every horizontal scroller a reader can see, as [visible width, content width], and the page's own. A closed fold keeps its
 *  content laid out but hidden, so a scroller inside one does not count. */
const SCROLLERS = `JSON.stringify({
  page: [innerWidth, document.documentElement.scrollWidth],
  scrollers: [...document.querySelectorAll("#root *")]
    .filter((e) => ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && !e.closest("details:not([open])"))
    .map((e) => [e.clientWidth, e.scrollWidth]),
})`;
type Scrollers = { page: [number, number]; scrollers: [number, number][] };
/** What the page around a diagram takes: the main and card padding, both sides, and a classic vertical scrollbar. */
const MOST_CHROME = 2 * 16 + 2 * 24 + 17 + 32;

function widePlan() {
  const plan = fixtureData("pr-plan");
  const [unit] = plan.units, [pr] = plan.prs;
  plan.units = Array.from({ length: 8 }, (_, i) => ({ id: `U${i + 1}`, title: `${unit.title} ${i + 1}`, repo: unit.repo }));
  plan.prs = Array.from({ length: 8 }, (_, i) => ({ ...pr, id: `P${i + 1}`, steps: [`U${i + 1}`], branch: `b-${i + 1}`, after: i ? [`P${i}`] : [] }));
  return plan;
}

describe.skipIf(!hasWebView)("a diagram page opened at the width render prints", () => {
  test.each([
    { case: "db-schema", page: () => fixturePage("db-schema") },
    { case: "statechart", page: () => fixturePage("statechart") },
    { case: "statechart with every run open", page: () => fixturePage("statechart", true) },
    { case: "pr-plan", page: () => fixturePage("pr-plan") },
    { case: "an eight-stage pr-plan", page: () => rendered(besideFixtures("pr-plan", widePlan())) },
  ])("$case shows its widest diagram whole, and the width is not much more than it needs", async ({ page: pageOf }) => {
    const { page, width } = pageOf();
    expect(width).toBeGreaterThan(0);
    const narrow = JSON.parse(String(await inPage(page, 360, SCROLLERS))) as Scrollers;
    const widest = Math.max(...narrow.scrollers.map(([, content]) => content));
    const atWidth = JSON.parse(String(await inPage(page, width, SCROLLERS))) as Scrollers;
    expect({ page: atWidth.page[1] <= atWidth.page[0], clipped: atWidth.scrollers.filter(([seen, content]) => content > seen) }).toEqual({ page: true, clipped: [] });
    expect(width - widest).toBeLessThanOrEqual(MOST_CHROME);
  }, 60_000);
});

describe.skipIf(!hasWebView)("a compact page", () => {
  const HEIGHT = "document.documentElement.scrollHeight";
  test.each(["db-schema", "statechart"])("%s shows its diagram open in less than half the height of --expand", async (type) => {
    const compact = Number(await inPage(fixturePage(type).page, 1024, HEIGHT));
    const expanded = Number(await inPage(fixturePage(type, true).page, 1024, HEIGHT));
    const diagrams = Number(await inPage(fixturePage(type).page, 1024, "[...document.querySelectorAll('[data-part=diagram], [data-part=chart]')].filter((e) => !e.closest('details:not([open])')).length"));
    expect({ type, diagrams: diagrams > 0, halved: compact * 2 < expanded }).toEqual({ type, diagrams: true, halved: true });
  }, 30_000);

  test("--expand opens every fold, and the default opens none", async () => {
    const folds = (page: string) => inPage(page, 1024, "JSON.stringify([...document.querySelectorAll('#root details')].map((d) => d.open))");
    const compact = JSON.parse(String(await folds(fixturePage("db-schema").page))) as boolean[];
    const expanded = JSON.parse(String(await folds(fixturePage("db-schema", true).page))) as boolean[];
    expect(compact.length).toBeGreaterThan(0);
    expect({ compact: compact.every((open) => !open), expanded: expanded.length === compact.length && expanded.every(Boolean) }).toEqual({ compact: true, expanded: true });
  }, 30_000);
});
