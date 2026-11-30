import { test, expect, beforeAll, afterAll } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../bin/html-render.ts';
import { PNG } from 'pngjs';
import { pngHeader } from '../bin/worker.mjs';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'aberrant-html-'));
// The server reads this at render time, so setting it after the import still redirects its saved pages.
process.env.XDG_CACHE_HOME = scratch;
const client = new Client({ name: 'test', version: '1.0.0' });

beforeAll(async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  await client.connect(clientSide);
});
afterAll(async () => { await client.close(); fs.rmSync(scratch, { recursive: true, force: true }); });

const call = (args: Record<string, unknown>) => client.callTool({ name: 'html_render', arguments: { title: 'Test page', ...args } }) as Promise<any>;
const parts = (result: any) => {
  const [image, text] = result.content;
  const png = Buffer.from(image.data, 'base64');
  return { png, size: pngHeader(png), text: text.text as string };
};
/** RGB of the pixel at (x, y) of a PNG. */
const pixel = (png: Buffer, x = 4, y = 4) => {
  const image = PNG.sync.read(png), i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2]];
};

// First, so its first call starts the web view cold.
test('perf: one cold call and ten warm calls of a card page', async () => {
  const html = fs.readFileSync(new URL('fixtures/probe-card.html', import.meta.url), 'utf8');
  const times: number[] = [];
  for (let i = 0; i < 11; i++) {
    const start = performance.now();
    expect((await call({ html, title: `Card ${i}` })).isError).toBeFalsy();
    times.push(performance.now() - start);
  }
  const warm = times.slice(1).sort((a, b) => a - b);
  console.log(`html_render cold ${Math.round(times[0])} ms, warm median ${Math.round((warm[4] + warm[5]) / 2)} ms`);
}, 60_000);

test('inline HTML draws at twice the page width and is saved for later', async () => {
  const { size, text } = parts(await call({ html: '<h1>Hello</h1><p>World</p>' }));
  expect(size?.width).toBe(728 * 2);
  const saved = /^HTML: (.+)$/m.exec(text)![1];
  expect(fs.readFileSync(saved, 'utf8')).toBe('<h1>Hello</h1><p>World</p>');
  expect(saved.startsWith(path.join(scratch, 'aberrant'))).toBe(true);
  expect(fs.statSync(path.dirname(saved)).mode & 0o777).toBe(0o700);
  expect(Number(/contentHeight: (\d+) px/.exec(text)![1])).toBeGreaterThan(0);
  expect(text).toContain('No console errors.');
});

test('the PNG is saved beside the page and named in an image line for the reply', async () => {
  const { png, text } = parts(await call({ html: '<p>Saved</p>', title: 'Saved [draft]' }));
  const [, alt, saved] = /^Show it with this line on its own in your reply: !\[([^\]]*)\]\((\/\S+\.png)\)$/m.exec(text)!;
  expect(alt).toBe('Saved  draft ');
  expect(fs.readFileSync(saved).equals(png)).toBe(true);
  expect(path.dirname(saved)).toBe(path.dirname(/^HTML: (.+)$/m.exec(text)![1]));
});

test('a page by path loads its neighbouring files', async () => {
  const dir = fs.mkdtempSync(path.join(scratch, 'page-'));
  fs.writeFileSync(path.join(dir, 'style.css'), 'html{background:rgb(255,0,0)}');
  fs.writeFileSync(path.join(dir, 'index.html'), '<link rel="stylesheet" href="style.css"><p>Red</p>');
  const { png, text } = parts(await call({ path: path.join(dir, 'index.html'), width: 300 }));
  expect(text).toContain(`HTML: ${path.join(dir, 'index.html')}`);
  expect(pixel(png, 10, 10)).toEqual([255, 0, 0]);
});

test('widths outside 240 to 1600 and passing both html and path are rejected', async () => {
  for (const args of [{ html: '<p>x</p>', width: 239 }, { html: '<p>x</p>', width: 1601 }, { html: '<p>x</p>', path: '/tmp/x.html' }, {}]) {
    const result = await call(args);
    expect(result.isError).toBe(true);
    expect(result.content[0].type).toBe('text');
  }
});

test('script errors and rejected promises are reported', async () => {
  const { text } = parts(await call({ html: '<p>Broken</p><script>Promise.reject(new Error("late failure"));throw new Error("early failure")</script>' }));
  expect(text).toContain('early failure');
  expect(text).toContain('late failure');
});

test('the page\'s own console errors survive alongside its uncaught ones', async () => {
  const { text } = parts(await call({ html: '<script>console.error("logged "+location.protocol);throw new Error("thrown")</script>' }));
  expect(text).toContain('logged file:');
  expect(text).toContain('thrown');
});

test('a comment before the doctype keeps the page in standards mode', async () => {
  const { text } = parts(await call({ html: '<!-- note --><!doctype html><script>console.error(document.compatMode)</script>' }));
  expect(text).toContain('CSS1Compat');
});

test('a layout that changes with the frame height is drawn whole', async () => {
  const html = '<!doctype html><style>body{margin:0}div{height:80px;background:red}@media(min-height:70px){div{height:180px}}</style><div></div>';
  const { size, text } = parts(await call({ html }));
  expect(text).toContain('contentHeight: 180 px');
  expect(size?.height).toBe(360);
});

test('light and dark themes draw different backgrounds', async () => {
  const html = '<p>Theme</p>';
  const light = pixel(parts(await call({ html, theme: 'light' })).png);
  const dark = pixel(parts(await call({ html, theme: 'dark' })).png);
  expect(light).toEqual([255, 255, 255]);
  expect(dark).toEqual([9, 9, 11]);
});

test('a page of text taller than 16384 px is clipped with a note and fits the image limits', async () => {
  // Text compresses badly, so this page tops the host's 16 MB message limit unless the PNG is capped by bytes too.
  const lines = Array.from({ length: 1000 }, (_, i) => `<div style="height:20px;font-size:12px">Line ${i + 1}: the quick brown fox jumps over the lazy dog.</div>`);
  const { png, size, text } = parts(await call({ html: lines.join('') }));
  expect(text).toMatch(/Clipped: the page is \d+ px tall; the image shows the top 16384 px\./);
  expect(size).not.toBeNull();
  expect(size!.width * size!.height).toBeLessThanOrEqual(40_000_000);
  expect(png.length).toBeLessThanOrEqual(10_000_000);
}, 60_000);

test('a render deletes files beyond the newest 192 once they are over two minutes old', async () => {
  const { text } = parts(await call({ html: '<p>Trim</p>' }));
  const dir = path.dirname(/^HTML: (.+)$/m.exec(text)![1]);
  const old = (name: string, age: number) => {
    const file = path.join(dir, name), when = new Date(Date.now() - age);
    fs.writeFileSync(file, '');
    fs.utimesSync(file, when, when);
  };
  for (let i = 0; i < 200; i++) old(`stale-${i}.png`, 10 * 60_000);
  old('fresh.png', 1000);
  await call({ html: '<p>Trim again</p>' });
  const left = fs.readdirSync(dir);
  expect(left.length).toBeLessThanOrEqual(193);
  expect(left).toContain('fresh.png');
});

test('the web view closes after the idle time, ending its WebKit processes, and a later render opens it again', async () => {
  const webkit = async () => (await Bun.$`pgrep -f WebKit.WebContent`.nothrow().text()).trim().split('\n').filter(Boolean).length;
  process.env.ABERRANT_VIEW_IDLE_MS = '300';
  try {
    await call({ html: '<p>Idle</p>' });
    const open = await webkit();
    await Bun.sleep(3000);
    expect(await webkit()).toBeLessThan(open);
    const { size } = parts(await call({ html: '<p>Again</p>' }));
    expect(size?.width).toBeGreaterThan(0);
  } finally { delete process.env.ABERRANT_VIEW_IDLE_MS; }
});
