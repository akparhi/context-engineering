/** Contact sheets: every type's PNG on one page per theme, each under its name, so a person can look at all of them at once. */
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export type Picture = { name: string; file: string };

export const SHEETS_DIR = process.env.ARTIFACTS_SHEETS || "/tmp/artifacts-sheets";

const TILE_WIDTH = 728;
const MAX_COLUMNS = 7;
const GAP = 16;
const MAX_HEIGHT = 16384;

const columnsFor = (pictures: Picture[]) => Math.max(1, Math.min(MAX_COLUMNS, pictures.length));
const sheetWidth = (columns: number) => columns * TILE_WIDTH + (columns + 1) * GAP;

const page = (pictures: Picture[]) => `<!doctype html><html><body style="margin:0;padding:${GAP}px;background:#808080;columns:${columnsFor(pictures)} ${TILE_WIDTH}px;column-gap:${GAP}px">
${pictures.map((p) => `<figure style="margin:0 0 ${GAP}px;break-inside:avoid"><figcaption style="font:600 24px sans-serif;padding:4px 8px;background:#ffd60a;color:#000">${p.name}</figcaption><img src="${pathToFileURL(p.file).href}" style="display:block;width:100%"></figure>`).join("\n")}
</body></html>`;

const IMAGES_DECODED = `Promise.all([...document.images].map((i) => i.decode())).then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))).then(() => 1)`;

/** Writes `sheet-<theme>.png` to `dir` for each theme's pictures, and returns the paths written. */
export async function writeSheets(themes: Record<string, Picture[]>, dir: string = SHEETS_DIR): Promise<string[]> {
  using view = new Bun.WebView({ width: sheetWidth(MAX_COLUMNS), height: 400 });
  const written: string[] = [];
  for (const [theme, pictures] of Object.entries(themes)) {
    const width = sheetWidth(columnsFor(pictures));
    const html = join(dir, `sheet-${theme}.html`);
    await Bun.write(html, page(pictures));
    await view.resize(width, 400);
    await view.navigate(pathToFileURL(html).href);
    await view.evaluate(IMAGES_DECODED);
    await view.resize(width, Math.min(Number(await view.evaluate("document.documentElement.scrollHeight")), MAX_HEIGHT));
    await view.evaluate(IMAGES_DECODED);
    const png = join(dir, `sheet-${theme}.png`);
    await Bun.write(png, await view.screenshot());
    written.push(png);
  }
  return written;
}
