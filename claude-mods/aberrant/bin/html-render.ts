// Stdio MCP server with one tool, html_render: screenshot a self-contained HTML page so aberrant draws it inline.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { terminalColors } from './mermaid/terminal-colors.mjs';
import plugin from '../.claude-plugin/plugin.json' with { type: 'json' };

const DEFAULT_WIDTH = 728;
const MAX_HEIGHT = 16384;
// bin/worker.mjs refuses PNGs above this many pixels.
const MAX_PIXELS = 40_000_000;
// The host drops a server whose message tops 16 MB, and base64 adds a third.
const MAX_PNG_BYTES = 10_000_000;
const LOAD_TIMEOUT_MS = 10_000;
const SETTLE_MS = 300;
const FIT_TRIES = 3;

const PALETTE = {
  light: { background: '#ffffff', foreground: '#09090b', muted: '#f4f4f5', 'muted-foreground': '#71717a', card: '#ffffff', 'card-foreground': '#09090b',
    border: '#e4e4e7', primary: '#18181b', 'primary-foreground': '#fafafa', accent: '#2563eb', 'accent-foreground': '#ffffff',
    destructive: '#dc2626', warning: '#d97706', success: '#16a34a', info: '#0284c7', 'code-background': '#f4f4f5',
    'chart-1': '#2563eb', 'chart-2': '#d97706', 'chart-3': '#9333ea', 'chart-4': '#e11d48', 'chart-5': '#16a34a' },
  dark: { background: '#09090b', foreground: '#fafafa', muted: '#27272a', 'muted-foreground': '#a1a1aa', card: '#18181b', 'card-foreground': '#fafafa',
    border: '#27272a', primary: '#fafafa', 'primary-foreground': '#18181b', accent: '#60a5fa', 'accent-foreground': '#09090b',
    destructive: '#f87171', warning: '#fbbf24', success: '#4ade80', info: '#38bdf8', 'code-background': '#18181b',
    'chart-1': '#60a5fa', 'chart-2': '#fbbf24', 'chart-3': '#c084fc', 'chart-4': '#fb7185', 'chart-5': '#a3e635' },
};
const variables = (colors: Record<string, string>) => Object.entries(colors).map(([k, v]) => `--${k}:${v}`).join(';');
const BASE_SHEET = `:root{${variables(PALETTE.light)};--radius:10px;--font-sans:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;--font-mono:"SF Mono",Menlo,Consolas,monospace}
:root.dark{${variables(PALETTE.dark)}}
:where(html){color-scheme:light;background:var(--background);color:var(--foreground);font-family:var(--font-sans)}
:where(html.dark){color-scheme:dark}
:where(body){margin:16px}`;
// Runs before the page's own scripts, so errors thrown while it loads are caught too.
const PRELUDE = `<script>(()=>{const errors=window.__aberrantErrors=[],error=console.error.bind(console);
console.error=(...a)=>{errors.push(a.map(String).join(' '));error(...a);};
addEventListener('error',e=>{if(e.target===window)console.error('Uncaught '+e.message);});
addEventListener('unhandledrejection',e=>console.error('Unhandled rejection: '+(e.reason?.message??String(e.reason))));})();</script><style>${BASE_SHEET}</style>`;

export const LAYOUT_GUIDE = [
  'The page must be self-contained: inline every <style> and <script>. Load local images by absolute path. Remote URLs load as-is.',
  `The page renders ${DEFAULT_WIDTH} CSS px wide unless you pass width, and the image height fits the content up to ${MAX_HEIGHT} px.`,
  'Never size the page with vh units or height:100% on html or body; the height comes from the content.',
  'Use fluid widths, give charts fixed pixel heights, and leave html and body without a background so the theme shows.',
].join(' ');
export const THEME_GUIDE = [
  'Color with the theme CSS variables on :root, not fixed colors:',
  `${Object.keys(PALETTE.light).map(k => `--${k}`).join(', ')}, --radius, --font-sans, --font-mono.`,
  'The base sheet already sets the page background, text color and font. In the dark theme html has the class dark.',
].join(' ');
export const INSTRUCTIONS = [
  'Answer data with a trend or comparison with a chart, and show any visual the user asks for (diagram, mockup, artifact page), by passing an HTML page to html_render.',
  'You get the PNG back, and the result names an image line. The user sees the picture only where you put that line, on its own, in your reply.',
  'Never start a server to show a page.',
  'When the user wants an image to post, send or use elsewhere, write a .png file and give its path instead of calling html_render.',
].join(' ');

const shape = {
  html: z.string().min(1).max(512_000).optional().describe('Inline HTML for the page.'),
  path: z.string().optional().describe('Absolute path to an .html file.'),
  title: z.string().min(1).max(200).describe('Short title of what the page shows.'),
  height: z.number().optional().describe('Ignored: the height fits the content.'),
  width: z.number().int().min(240).max(1600).optional().describe(`Page width in CSS px, 240 to 1600. Default ${DEFAULT_WIDTH}. About 390 for a phone layout.`),
  theme: z.enum(['light', 'dark', 'auto']).optional().describe('auto (default) follows the terminal background.'),
};
const Input = z.object(shape).refine(v => (v.html === undefined) !== (v.path === undefined), { message: 'Pass exactly one of html or path.' });
type Input = z.infer<typeof Input>;

type Theme = { dark: boolean; note?: string };
/** Matches how hooks/register.tsx picks the terminal and its theme file, so auto agrees with aberrant's own colors. */
function terminalTheme(env = process.env): Theme {
  const terminal = env.TERM_PROGRAM === 'ghostty' || env.TERM_PROGRAM === 'cmux' ? 'ghostty' : env.KITTY_WINDOW_ID || env.TERM === 'xterm-kitty' ? 'kitty' : null;
  const socket = env.ABERRANT_SOCKET;
  const themeOverride = env.CMUX_WORKSPACE_ID ? `${env.HOME}/Library/Application Support/com.cmuxterm.app/config.ghostty`
    : socket?.includes('/') ? `${socket.slice(0, socket.lastIndexOf('/'))}/theme.ghostty` : undefined;
  let background: string | undefined;
  if (terminal) try { background = terminalColors({ terminal, prefersDark: true, themeOverride }).background; } catch {}
  if (!background) return { dark: false, note: 'Theme auto used light: the terminal background could not be read.' };
  const n = parseInt(background.slice(1), 16);
  return { dark: 0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255) < 128 };
}

function htmlDir() {
  const dir = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'aberrant', plugin.version, 'html');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
  return dir;
}

/** Keeps the newest files, as the worker does for its cache; a file under two minutes old is never deleted. */
function trimHtmlDir(dir: string) {
  const files = fs.readdirSync(dir).map(n => ({ n, mtime: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.mtime - a.mtime);
  for (const f of files.slice(192)) if (Date.now() - f.mtime > 120_000) fs.rmSync(path.join(dir, f.n), { force: true });
}

/** The prelude goes after any doctype and the comments before it, since anything else first drops the page into quirks mode. */
function withPrelude(html: string, baseHref?: string) {
  const head = PRELUDE + (baseHref ? `<base href="${baseHref}">` : '');
  const doctype = /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i.exec(html);
  return doctype ? doctype[0] + head + html.slice(doctype[0].length) : head + html;
}

let view: Bun.WebView | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
// The web view holds a WebKit helper process of 60-80 MB, so close it between bursts of renders.
const VIEW_IDLE_MS = 60_000;
let queue: Promise<unknown> = Promise.resolve();

type Shot = { png: Uint8Array; contentHeight: number; errors: string[]; notes: string[] };

const SETTLED = `Promise.race([
  (document.readyState==='complete'?Promise.resolve():new Promise(r=>addEventListener('load',r,{once:true})))
    .then(()=>document.fonts.ready).then(()=>new Promise(r=>setTimeout(r,${SETTLE_MS}))).then(()=>true),
  new Promise(r=>setTimeout(()=>r(false),${LOAD_TIMEOUT_MS}))])`;
const ERRORS = 'JSON.stringify(window.__aberrantErrors||[])';
const MUTED = 'Uncaught Script error.';

async function shoot(file: string, width: number, theme: Theme): Promise<Shot> {
  clearTimeout(idle);
  view ??= new Bun.WebView({ width, height: 1 });
  const notes: string[] = [];
  // Laid out 1 px tall, the document is as tall as its content rather than the frame.
  await view.resize(width, 1);
  await view.navigate(pathToFileURL(file).href);
  if (!await view.evaluate(SETTLED)) notes.push(`The page did not finish loading within ${LOAD_TIMEOUT_MS / 1000} s; the image shows it as it was.`);
  const measure = `new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))).then(()=>JSON.stringify({
    h:Math.max(document.documentElement.scrollHeight,document.body?.scrollHeight||0),w:document.documentElement.scrollWidth}))`;
  await view.evaluate(`document.documentElement.classList.toggle('dark',${theme.dark})`);
  const first = JSON.parse(await view.evaluate(measure) as string);
  let after = first, frame = 1;
  // Height media queries can relayout the page once the frame grows, so follow its height a few times.
  for (let tries = 0; tries < FIT_TRIES && after.h > frame && frame < MAX_HEIGHT; tries++) {
    frame = Math.min(after.h, MAX_HEIGHT);
    await view.resize(width, frame);
    after = JSON.parse(await view.evaluate(measure) as string);
  }
  const contentHeight = after.h;
  if (contentHeight > MAX_HEIGHT) notes.push(`Clipped: the page is ${contentHeight} px tall; the image shows the top ${MAX_HEIGHT} px.`);
  else if (contentHeight > frame) notes.push(`The page kept growing with its frame, from ${first.h} to ${contentHeight} px, and the image shows the top ${frame} px; it likely sizes itself with vh units.`);
  if (after.w > width) notes.push(`The content is ${after.w} px wide, wider than the ${width} px page; its right side is cut off.`);
  let errors = JSON.parse(await view.evaluate(ERRORS) as string) as string[];
  let png = new Uint8Array(await (await view.screenshot()).arrayBuffer());
  if (errors.includes(MUTED)) errors = await unmutedErrors(view, file, errors);
  return { png: await fitPng(png, notes), contentHeight, errors, notes };
}

/** Shrinks the screenshot until aberrant accepts its pixels and the host accepts its bytes. */
async function fitPng(png: Uint8Array, notes: string[]) {
  const size = (bytes: Uint8Array) => { const header = new DataView(bytes.buffer, bytes.byteOffset); return [header.getUint32(16), header.getUint32(20)]; };
  const [width, height] = size(png);
  for (let tries = 0; tries < 4; tries++) {
    const [w, h] = size(png);
    const scale = Math.min(Math.sqrt(MAX_PIXELS / (w * h)) * 0.999, Math.sqrt(MAX_PNG_BYTES / png.length) * 0.95);
    if (scale >= 1) break;
    png = await new Bun.Image(png).resize(Math.floor(w * scale), Math.floor(h * scale), { fit: 'fill' }).png().bytes();
  }
  const [w, h] = size(png);
  if (w !== width) notes.push(`The screenshot was scaled from ${width}x${height} to ${w}x${h} px to fit the image limits.`);
  return png;
}

/**
 * A file: page hides the text of its own uncaught errors. A data: URL does not, so run the page once more that way
 * and swap in only its uncaught errors; everything else still comes from the real file: run.
 */
async function unmutedErrors(view: Bun.WebView, file: string, errors: string[]) {
  await view.navigate(`data:text/html;charset=utf-8,${encodeURIComponent(fs.readFileSync(file, 'utf8'))}`);
  await view.evaluate(SETTLED);
  const uncaught = (JSON.parse(await view.evaluate(ERRORS) as string) as string[]).filter(e => e.startsWith('Uncaught ') && e !== MUTED);
  return uncaught.length ? [...errors.filter(e => e !== MUTED), ...uncaught] : errors;
}

export async function render(input: Input) {
  const width = input.width ?? DEFAULT_WIDTH;
  const theme: Theme = input.theme === 'light' ? { dark: false } : input.theme === 'dark' ? { dark: true } : terminalTheme();
  const dir = htmlDir();
  const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  let htmlPath: string, source: string, baseHref: string | undefined;
  if (input.path !== undefined) {
    if (!path.isAbsolute(input.path) || !/\.html?$/i.test(input.path)) throw new UserError('path must be an absolute path to an .html file.');
    if (!fs.statSync(input.path, { throwIfNoEntry: false })?.isFile()) throw new UserError(`No such file: ${input.path}`);
    htmlPath = input.path;
    source = fs.readFileSync(htmlPath, 'utf8');
    baseHref = pathToFileURL(path.dirname(htmlPath) + '/').href;
  } else {
    htmlPath = path.join(dir, `${id}.html`);
    source = input.html!;
    fs.writeFileSync(htmlPath, source, { mode: 0o600 });
  }
  const page = path.join(dir, `.render-${id}.html`);
  fs.writeFileSync(page, withPrelude(source, baseHref), { mode: 0o600 });
  const run = queue.then(() => shoot(page, width, theme)).finally(() => {
    idle = setTimeout(() => { view?.close(); view = undefined; }, Number(process.env.ABERRANT_VIEW_IDLE_MS) || VIEW_IDLE_MS);
    idle.unref();
  });
  queue = run.catch(() => {});
  try {
    const shot = await run;
    const pngPath = path.join(dir, `${id}.png`);
    fs.writeFileSync(pngPath, shot.png, { mode: 0o600 });
    trimHtmlDir(dir);
    const alt = input.title.replace(/[[\]\n]/g, ' ');
    const lines = [input.title, `Show it with this line on its own in your reply: ![${alt}](${pngPath})`, `HTML: ${htmlPath}`, `contentHeight: ${shot.contentHeight} px at width ${width}, ${theme.dark ? 'dark' : 'light'} theme`,
      ...shot.notes, ...(theme.note ? [theme.note] : []),
      ...(shot.errors.length ? ['Console errors:', ...shot.errors.map(e => `- ${e}`)] : ['No console errors.'])];
    return [
      { type: 'image' as const, data: Buffer.from(shot.png).toString('base64'), mimeType: 'image/png' },
      { type: 'text' as const, text: lines.join('\n') },
    ];
  } finally {
    fs.rmSync(page, { force: true });
  }
}

class UserError extends Error {}

export function createServer() {
  const server = new McpServer({ name: 'aberrant', version: plugin.version }, { instructions: INSTRUCTIONS });
  server.registerTool('html_render', {
    title: 'Render HTML',
    description: `Show a self-contained HTML page (chart, diagram, mockup, visualisation, artifact page) as an image the user sees where you put the returned image line in your reply, and get the PNG back. Pass html or path, not both, and a title. ${LAYOUT_GUIDE} ${THEME_GUIDE}`,
    inputSchema: shape,
  }, async (args) => {
    const parsed = Input.safeParse(args);
    if (!parsed.success) return { isError: true, content: [{ type: 'text', text: parsed.error.issues.map(i => i.message).join('\n') }] };
    try {
      return { content: await render(parsed.data) };
    } catch (error) {
      if (error instanceof UserError) return { isError: true, content: [{ type: 'text', text: error.message }] };
      throw error;
    }
  });
  return server;
}

if (import.meta.main) {
  await createServer().connect(new StdioServerTransport());
  // The web view keeps the process alive, so leave when the host closes stdin.
  process.stdin.on('end', () => { view?.close(); process.exit(0); });
}
