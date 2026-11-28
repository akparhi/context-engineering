/** Shoots `artifacts render` pages with `Bun.WebView`: waits for a page to draw, sizes the view to the whole page, and returns
 *  the PNG with what the page logged and how it measured. */
import { pathToFileURL } from "node:url";

/** An element under `#root` that clips or scrolls its content on one axis: `scroll` is the content's size, `client` the box's. */
export type Overflow = { tag: string; className: string; axis: "x" | "y"; scroll: number; client: number };
/** `minFont` is the smallest text as drawn, in CSS px. `title` is the artifact's own title and whether a reader can see it. */
export type Metrics = {
  viewport: number; docWidth: number; height: number; minFont: number | null; overflow: Overflow[]; title: { text: string; shown: boolean } | null;
};
export type Message = { type: string; text: string };
export type Shot = { png: Uint8Array; width: number; height: number; messages: Message[]; metrics: Metrics };

export const FIT = { min: 728, max: 1600 } as const;
const MAX_HEIGHT = 16384;
const SETTLE_MS = 300;
const DRAW_TIMEOUT_MS = 5000;

/** Runs before the page's own script, so an error thrown while the page loads reaches the console callback and ends the wait. */
const FORWARD_ERRORS = `<script>
addEventListener("error", (e) => { window.__shotFailed = true; console.error(e.message, String(e.error?.stack ?? "")); });
addEventListener("unhandledrejection", (e) => { window.__shotFailed = true; console.error(String(e.reason), String(e.reason?.stack ?? "")); });
</script>`;

/** What a page loaded from file: reports in place of the message of an error its own script throws. */
const MUTED = "Script error.";

const WAIT_FOR_DRAW = `new Promise((done) => {
  const t0 = Date.now();
  const poll = () => document.querySelector("#root > *") || window.__shotFailed || Date.now() - t0 > ${DRAW_TIMEOUT_MS} ? done(1) : setTimeout(poll, 10);
  poll();
}).then(() => window.__shotFailed || document.fonts.ready.then(() => new Promise((done) => setTimeout(done, ${SETTLE_MS})))).then(() => 1)`;

const TWO_FRAMES = `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))).then(() => 1)`;

/** Text is judged at the size it is drawn: its font size times every transform, `scale` and `zoom` above it, and for SVG text
 *  the viewBox and SVG transforms as well. Text that `::before` and `::after` generate counts too. */
const MEASURE = `JSON.stringify((() => {
  const root = document.getElementById("root");
  const all = [...root.querySelectorAll("*")];
  // A closed fold keeps its content laid out but hidden, and a screen-reader-only label is clipped to 1 px on purpose, so neither
  // counts as clipped.
  const overflow = [root, ...all].filter((e) => !e.closest("details:not([open])") && !e.classList.contains("sr-only")).flatMap((e) => {
    const s = getComputedStyle(e);
    const className = String(e.className.baseVal ?? e.className);
    return [["x", s.overflowX, e.scrollWidth, e.clientWidth], ["y", s.overflowY, e.scrollHeight, e.clientHeight]]
      .filter(([, value]) => value !== "visible")
      .map(([axis, , scroll, client]) => ({ tag: e.tagName, className, axis, scroll, client }));
  });

  const matrixScale = (m) => Math.min(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
  const cssScale = (e) => {
    let k = 1;
    for (let a = e; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.transform !== "none") k *= matrixScale(new DOMMatrix(s.transform));
      if (s.scale !== "none") { const [x, y = x] = s.scale.split(" ").map(Number); k *= Math.min(Math.abs(x), Math.abs(y)); }
      k *= Number(s.zoom) || 1;
    }
    return k;
  };
  const drawnScale = (e) => {
    if (!(e instanceof SVGElement) || !e.ownerSVGElement) return cssScale(e);
    let svg = e.ownerSVGElement;
    while (svg.ownerSVGElement) svg = svg.ownerSVGElement;
    return matrixScale(e.getCTM()) * cssScale(svg);
  };
  const sizes = [];
  const titleText = (() => { const data = document.getElementById("artifact-data")?.textContent; return data ? JSON.parse(data).title : null; })();
  let titleShown = false;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim()) continue;
    const e = n.parentElement;
    sizes.push(parseFloat(getComputedStyle(e).fontSize) * drawnScale(e));
    if (titleText && !titleShown && n.textContent.includes(titleText) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      const range = document.createRange();
      range.selectNodeContents(n);
      const box = range.getBoundingClientRect();
      const onScreen = box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
      // Hit testing honors clip-path and whatever is drawn on top, which checkVisibility does not.
      titleShown = onScreen && root.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }
  }
  for (const e of [root, ...all]) {
    for (const pseudo of ["::before", "::after"]) {
      const s = getComputedStyle(e, pseudo);
      const generated = s.content !== "none" && s.content !== "normal" && /[^\\s"']/.test(s.content.replace(/url\\([^)]*\\)/g, ""));
      if (generated && s.display !== "none") sizes.push(parseFloat(s.fontSize) * drawnScale(e));
    }
  }
  const minFont = sizes.length ? Math.round(Math.min(...sizes) * 100) / 100 : null;
  const doc = document.documentElement;
  const title = titleText === null ? null : { text: titleText, shown: titleShown };
  return { viewport: innerWidth, docWidth: doc.scrollWidth, height: doc.scrollHeight, minFont, overflow, title };
})())`;

const text = (arg: unknown) => (typeof arg === "string" ? arg : JSON.stringify(arg));
const isMuted = (m: Message) => m.type === "error" && m.text.startsWith(MUTED);

/** True when the picture is one flat color: quantized to two colors, its palette keeps one. */
export async function isFlat(png: Uint8Array): Promise<boolean> {
  const quantized = await new Bun.Image(png).png({ palette: true, colors: 2 }).bytes();
  const bytes = new DataView(quantized.buffer, quantized.byteOffset, quantized.byteLength);
  for (let at = 8; at < bytes.byteLength; at += 12 + bytes.getUint32(at)) {
    if (String.fromCharCode(...quantized.subarray(at + 4, at + 8)) === "PLTE") return bytes.getUint32(at) === 3;
  }
  throw new Error("a quantized PNG has no palette");
}

/** One view that shoots pages one after another. Close it when done. */
export function camera() {
  const messages: Message[] = [];
  const view = new Bun.WebView({ width: FIT.min, height: 400, console: (type, ...args) => messages.push({ type, text: args.map(text).join(" ") }) });
  const measure = async (): Promise<Metrics> => JSON.parse(String(await view.evaluate(MEASURE)));

  /** Shoots the page at `width`, or at the fit width: wide enough to show what the most clipped overflow element hides. */
  async function shoot(page: string, { width }: { width?: number } = {}): Promise<Shot> {
    const html = await Bun.file(page).text();
    const shotPage = `${page}.shot.html`;
    await Bun.write(shotPage, html.replace("<head>", `<head>${FORWARD_ERRORS}`));
    messages.length = 0;
    await view.resize(width ?? FIT.min, 400);
    await view.navigate(pathToFileURL(shotPage).href);
    await view.evaluate(WAIT_FOR_DRAW);
    let metrics = await measure();
    if (width === undefined) {
      const hidden = Math.max(0, ...metrics.overflow.filter((o) => o.axis === "x").map((o) => o.scroll - o.client));
      const fit = Math.min(FIT.max, Math.max(FIT.min, metrics.viewport + hidden));
      if (fit !== metrics.viewport) {
        await view.resize(fit, 400);
        await view.evaluate(TWO_FRAMES);
        metrics = await measure();
      }
    }
    const height = Math.min(metrics.height, MAX_HEIGHT);
    await view.resize(metrics.viewport, height);
    await view.evaluate(TWO_FRAMES);
    metrics = await measure();
    const png = new Uint8Array(await (await view.screenshot()).arrayBuffer());
    const logged = [...messages];
    return { png, width: metrics.viewport, height, messages: logged.some(isMuted) ? await unmuted(shotPage, logged) : logged, metrics };
  }

  /** A data: page keeps the message a file: page mutes, so the page runs once more that way to swap in its own errors. Each
   *  stack line names that page by its URL, the whole page, so `<page>` stands in for it. */
  async function unmuted(shotPage: string, logged: Message[]): Promise<Message[]> {
    messages.length = 0;
    const url = `data:text/html;charset=utf-8,${encodeURIComponent(await Bun.file(shotPage).text())}`;
    await view.navigate(url);
    await view.evaluate(WAIT_FOR_DRAW);
    const thrown = messages.filter((m) => m.type === "error" && !isMuted(m)).map((m) => ({ ...m, text: m.text.replaceAll(url, "<page>") }));
    return thrown.length ? [...logged.filter((m) => !isMuted(m)), ...thrown] : logged;
  }

  return { shoot, close: () => view.close() };
}
