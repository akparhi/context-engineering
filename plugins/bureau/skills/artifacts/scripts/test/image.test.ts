import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FIXTURES, tempDir } from "./helpers.ts";
import { type Picture, SHEETS_DIR, writeSheets } from "./sheet.ts";
import { camera, FIT, isFlat, type Shot } from "./shot.ts";

const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];
const TYPES = readdirSync(FIXTURES).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();
const MIN_TEXT_PX = 12;
const MAX_HEIGHT = 16384;
const TEMPLATE = join(import.meta.dir, "../../viewer/page.gen.html");
const SIDE = { x: "Width", y: "Height" } as const;

/** Every way the picture of a page fails a reader, one line each. */
async function defects({ png, height, messages, metrics }: Shot): Promise<string[]> {
  return [
    ...((await isFlat(png)) ? ["the picture is one flat color"] : []),
    ...(metrics.title && !metrics.title.shown ? [`the artifact's title "${metrics.title.text}" is not visible`] : []),
    ...messages.filter((m) => m.type === "error").map((m) => `console error: ${m.text}`),
    ...metrics.overflow
      .filter((o) => o.scroll > o.client + 1)
      .map((o) => `clipped: ${o.tag}.${o.className.split(/\s+/).slice(0, 4).join(".")} scroll${SIDE[o.axis]} ${o.scroll} > client${SIDE[o.axis]} ${o.client}`),
    ...(metrics.docWidth > metrics.viewport ? [`page scrolls sideways: document scrollWidth ${metrics.docWidth} > viewport ${metrics.viewport}`] : []),
    ...(metrics.minFont !== null && metrics.minFont < MIN_TEXT_PX ? [`smallest text is ${metrics.minFont} px`] : []),
    ...(height >= MAX_HEIGHT ? [`page is ${metrics.height} CSS px tall`] : []),
  ];
}

const hasWebView = "WebView" in Bun;
const asked = process.env.ARTIFACTS_IMAGES === "1";
if (!hasWebView) console.log("image.test.ts: Bun.WebView is missing, so the image cases skip");
else if (!asked) console.log("image.test.ts: the image cases run under `bun run test:images`");

describe.skipIf(!hasWebView || !asked)("the picture of each fixture's page", () => {
  let out: string;
  const pictures: Record<Theme, Picture[]> = { light: [], dark: [] };
  let shots: ReturnType<typeof camera>;
  beforeAll(() => {
    out = tempDir({});
    mkdirSync(SHEETS_DIR, { recursive: true });
    shots = camera();
  });
  afterAll(async () => {
    shots.close();
    rmSync(out, { recursive: true, force: true });
    if (pictures.light.length + pictures.dark.length === 0) return;
    console.log(`contact sheets: ${(await writeSheets(pictures)).join(" ")}`);
  });

  const render = (type: string, theme: Theme, name = `${type}-${theme}`, ...flags: string[]) => {
    const page = join(out, `${name}.html`);
    const run = Bun.spawnSync([process.execPath, join(import.meta.dir, "../artifacts"), "render", join(FIXTURES, `${type}.json`), "--theme", theme, "--out", page, ...flags]);
    expect({ type, code: run.exitCode, err: run.stderr.toString() }).toEqual({ type, code: 0, err: "" });
    return page;
  };
  /** A fixture's page with `html` added at the end of its head, where it applies before the page's own script runs. */
  const broken = (type: string, html: string) => {
    const page = render(type, "light", `${type}-broken`);
    writeFileSync(page, readFileSync(page, "utf8").replace("</head>", `${html}</head>`));
    return page;
  };

  test.each(TYPES.flatMap((type) => THEMES.map((theme) => [type, theme] as const)))("%s %s: not blank, no console error, nothing cut off, text 12 px or more", async (type, theme) => {
    const shot = await shots.shoot(render(type, theme));
    const file = join(SHEETS_DIR, `${type}-${theme}.png`);
    await Bun.write(file, shot.png);
    pictures[theme].push({ name: `${type} ${theme} ${shot.width}px`, file });
    expect({ type, theme, defects: await defects(shot) }).toEqual({ type, theme, defects: [] });
  }, 30_000);

  test.each(TYPES)("%s --expand: every fold open, still nothing cut off and text 12 px or more", async (type) => {
    const shot = await shots.shoot(render(type, "light", `${type}-expand`, "--expand"));
    expect({ type, defects: await defects(shot) }).toEqual({ type, defects: [] });
  }, 30_000);

  test.each(["db-schema", "pr-plan"])(`clip: %s at a fixed ${FIT.min} px fails on the overflow element that hides its diagram`, async (type) => {
    const shot = await shots.shoot(render(type, "light"), { width: FIT.min });
    expect(await defects(shot)).toContainEqual(expect.stringMatching(/^clipped: [A-Z]+\S* scrollWidth \d+ > clientWidth \d+$/));
  }, 30_000);

  test.each([
    { case: "a diagram cut by overflow: clip", type: "db-schema", css: "[data-part=diagram] { overflow: clip !important }", width: FIT.min, found: /^clipped: DIV\S* scrollWidth \d+ > clientWidth \d+$/ },
    { case: "a section cut short at the bottom", type: "grant", css: "[data-part=grant] { max-height: 60px; overflow-y: clip }", found: /^clipped: DIV\S* scrollHeight \d+ > clientHeight \d+$/ },
    { case: "a heading scaled down by a transform", type: "grant", css: "#root h1 { transform: scale(.15); transform-origin: left }", found: /^smallest text is [\d.]+ px$/ },
    { case: "a heading scaled down by zoom", type: "grant", css: "#root h1 { zoom: .3 }", found: /^smallest text is [\d.]+ px$/ },
    { case: "small text that ::after generates", type: "grant", css: "#root h1::after { content: 'generated'; font-size: 5px }", found: /^smallest text is 5 px$/ },
    { case: "a chart squeezed by its viewBox", type: "statechart", css: "#root svg[role=img] { width: 30% !important; height: auto !important }", found: /^smallest text is [\d.]+ px$/ },
    { case: "the page root itself cut short", type: "grant", css: "#root { height: 100px; overflow: clip }", found: /^clipped: DIV\S* scrollHeight \d+ > clientHeight \d+$/ },
    { case: "the artifact masked by clip-path, one colored square left", type: "grant", css: "#root { clip-path: inset(100%) } body::after { content: ''; position: fixed; top: 0; left: 0; width: 10px; height: 10px; background: red }", found: /^the artifact's title "Grant" is not visible$/ },
    { case: "the artifact under an opaque cover", type: "grant", css: "body::after { content: ''; position: fixed; inset: 0 0 50% 0; background: white; z-index: 10 }", found: /^the artifact's title "Grant" is not visible$/ },
    { case: "the artifact hidden, one colored pixel left", type: "grant", css: "#root { visibility: hidden } body::after { content: ''; display: block; width: 1px; height: 1px; background: red }", found: /^the artifact's title "Grant" is not visible$/ },
  ])("break: $case fails", async ({ type, css, width, found }) => {
    const shot = await shots.shoot(broken(type, `<style>${css}</style>`), width === undefined ? {} : { width });
    expect(await defects(shot)).toContainEqual(expect.stringMatching(found));
  }, 30_000);

  test("throw: a page whose script throws fails with the thrown message and a blank picture", async () => {
    const page = join(out, "no-artifact.html");
    copyFileSync(TEMPLATE, page);
    const found = await defects(await shots.shoot(page));
    expect(found).toContain("the picture is one flat color");
    expect(found).toContainEqual(expect.stringMatching(/^console error: .*This page has no artifact/));
  }, 30_000);

  test("throw: a view that throws fails with its message, without waiting out the draw", async () => {
    const breakView = `<script>const parse = JSON.parse; JSON.parse = (...args) => {
      const value = parse(...args);
      if (value?.drawn) Object.defineProperty(value.drawn, "input", { get() { throw new Error("proof: the view broke") } });
      return value;
    };</script>`;
    const started = performance.now();
    const found = await defects(await shots.shoot(broken("grant", breakView)));
    const error = found.find((f) => f.startsWith("console error:")) ?? "";
    expect(error.slice(0, 200)).toMatch(/^console error: (Uncaught )?(Error: )?proof: the view broke/);
    expect({ length: error.length < 4000, dataUrl: error.includes("data:") }).toEqual({ length: true, dataUrl: false });
    expect(found).not.toContainEqual(expect.stringMatching(/Script error/));
    expect(performance.now() - started).toBeLessThan(3000);
  }, 30_000);

  test("sheet: a folder with # in its name still gets its sheet", async () => {
    const dir = join(out, "has#hash");
    mkdirSync(dir);
    const file = join(dir, "grant.png");
    await Bun.write(file, (await shots.shoot(render("grant", "light", "sheet"))).png);
    const [sheet] = await writeSheets({ light: [{ name: "grant", file }] }, dir);
    expect(await isFlat(await Bun.file(sheet!).bytes())).toBe(false);
  }, 30_000);

  test("temp files: a skipped run makes none, and a failed run leaves none behind", () => {
    const tmp = mkdtempSync(join(tmpdir(), "images-tmp-"));
    try {
      const ours = () => readdirSync(tmp).filter((name) => name.startsWith("artifacts-"));
      const run = (env: Record<string, string>) =>
        Bun.spawnSync([process.execPath, "test", import.meta.path, "-t", "grant light"], { env: { ...process.env, TMPDIR: tmp, ...env }, stdout: "pipe", stderr: "pipe" });
      expect(run({ ARTIFACTS_IMAGES: "0" }).exitCode).toBe(0);
      expect(ours()).toEqual([]);

      const sheets = join(tmp, "sheets");
      mkdirSync(sheets);
      chmodSync(sheets, 0o500);
      const failed = run({ ARTIFACTS_IMAGES: "1", ARTIFACTS_SHEETS: sheets });
      expect(failed.exitCode).not.toBe(0);
      expect(ours()).toEqual([]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 60_000);
});
