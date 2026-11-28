import test from 'node:test';
import { ghosttyColors } from '../bin/mermaid/terminal-colors.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { work, pngHeader } from '../bin/worker.mjs';

const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'aberrant-worker-'));
process.env.XDG_CACHE_HOME=scratch;
const image=(r=255,b=0)=>{const p=new PNG({width:24,height:16});for(let i=0;i<p.data.length;i+=4){p.data[i]=r;p.data[i+2]=b;p.data[i+3]=255;}return PNG.sync.write(p,{deflateLevel:0,filterType:0});};
const common={columns:64,size:100,font:'Menlo',fg:'#24292f',bg:'#ffffff',accent:'#0969da',cellRatio:2};
test('truncated PNGs and invalid dimensions are rejected without RangeError',()=>{
  for(let i=0;i<33;i++)assert.equal(pngHeader(image().subarray(0,i)),null);
  const b=image();b.writeUInt32BE(0,16);assert.equal(pngHeader(b),null);
  assert.deepEqual(pngHeader(image()),{width:24,height:16});
});
test('same path and byte length with different contents makes a new preview',async()=>{
  const file=path.join(scratch,'same.png'),one=image(255,0),two=image(0,255);
  assert.equal(one.length,two.length);
  fs.writeFileSync(file,one);const a=await work({...common,kind:'image',path:file});
  fs.writeFileSync(file,two);const b=await work({...common,kind:'image',path:file});
  assert.notEqual(a.pages[0].file,b.pages[0].file);
  assert.notDeepEqual(fs.readFileSync(a.pages[0].file),fs.readFileSync(b.pages[0].file));
});
test('a narrow image never exceeds available columns',async()=>{
  const r=await work({...common,kind:'image',base64:image().toString('base64'),columns:3});
  assert.ok(r.pages.every(p=>p.columns<=3&&p.rows>0));
});

test('Mermaid renders to both a picture and text without network calls',async()=>{
  const req={...common,kind:'mermaid',source:'flowchart LR\n A[Input] --> B[Output]'};
  const graph=await work(req);assert.ok(pngHeader(fs.readFileSync(graph.pages[0].file)));
  const text=await work({...req,textOnly:true});assert.match(text.text,/Input/);assert.match(text.text,/Output/);
});
test('invalid Mermaid fails so the hook can keep the readable source',async()=>{
  await assert.rejects(work({...common,kind:'mermaid',source:'this is not mermaid'}));
});



test('tall draft thumbnails obey the available row budget',async()=>{
  const tall=new PNG({width:24,height:1200});tall.data.fill(255);
  const r=await work({...common,kind:'image',base64:PNG.sync.write(tall).toString('base64'),maxRows:3});
  assert.ok(r.pages.every(p=>p.rows<=3&&p.columns<=64));
});

test('tall tool images split into pages whose 12 px text stays at least 10 px',async()=>{
  // Each fixture is a 728 CSS px page shot at DPR 2, so its smallest 12 px text is 24 px in the PNG.
  for(const name of ['trace-728.png','endpoints-728.png']) for(const columns of [60,116]) {
    const file=fileURLToPath(new URL(`fixtures/${name}`,import.meta.url)),{width}=pngHeader(fs.readFileSync(file));
    const r=await work({...common,kind:'image',path:file,columns,cellRatio:2,maxRows:40,maxPages:16});
    assert.ok(r.pages.length<=16,`${name} at ${columns} columns: ${r.pages.length} pages`);
    for(const page of r.pages) {
      assert.ok(24*page.width/width>=10,`${name} at ${columns} columns draws text at ${(24*page.width/width).toFixed(1)} px`);
      assert.ok(page.rows<=40,`${name} page is ${page.rows} rows`);
      assert.ok(fs.statSync(page.file).size<=1500000,`${name} page is ${fs.statSync(page.file).size} bytes`);
    }
  }
});
test('tall images fit the page budget by the rows their pixels really fill',{timeout:60000},async()=>{
  for(const [width,height] of [[1456,27440],[13,15360]]) {
    const tall=new PNG({width,height});tall.data.fill(255);
    const r=await work({...common,kind:'image',base64:PNG.sync.write(tall).toString('base64'),columns:76,cellRatio:2,maxRows:40,maxPages:16});
    assert.ok(r.pages.length>=1&&r.pages.length<=16,`${width}x${height}: ${r.pages.length} pages`);
    for(const page of r.pages) assert.ok(page.height/(page.width/page.columns*2)<=40,`${width}x${height} page fills ${(page.height/(page.width/page.columns*2)).toFixed(1)} rows`);
  }
});
test('an image too detailed for one transfer is drawn smaller instead of failing',async()=>{
  const noise=new PNG({width:1440,height:1800});crypto.getRandomValues(noise.data);
  const r=await work({...common,kind:'image',base64:PNG.sync.write(noise).toString('base64'),columns:120,maxRows:40});
  assert.ok(r.pages.every(p=>fs.statSync(p.file).size<=1500000));
});
test('worker entry point runs when launched through a symlinked directory',()=>{
  const alias=path.join(scratch,'worker-alias');
  fs.symlinkSync(path.dirname(fileURLToPath(new URL('../bin/worker.mjs',import.meta.url))),alias,'dir');
  const r=spawnSync(process.execPath,[path.join(alias,'worker.mjs')],{input:JSON.stringify({...common,kind:'image',base64:image().toString('base64')}),encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);assert.ok(JSON.parse(r.stdout).pages.length);
});

test('document typesetting is unavailable',async()=>{
  await assert.rejects(work({...common,kind:'document',source:'# Heading'}),/Unknown render kind/);
});
test('JPEG and WebP previews work without an external compiler',async()=>{
  for(const format of ['jpeg','webp']) {
    const bytes=Buffer.from(await new Bun.Image(image())[format]().bytes());
    const r=await work({...common,kind:'image',base64:bytes.toString('base64')});
    assert.ok(pngHeader(fs.readFileSync(r.pages[0].file)));
  }
});
test('an app theme override (cmux, aberrant) wins over the Ghostty config',()=>{
  const files={
    '/h/.config/ghostty/config':'theme = Gruvbox Material Dark\n',
    '/h/Library/Application Support/com.cmuxterm.app/config.ghostty':'theme = light:Nord,dark:Nord\n',
    '/h/.local/state/aberrant/theme.ghostty':'theme = Oldest House\n',
    '/t/Nord':'background = #2e3440\nforeground = #d8dee9\n',
    '/t/Oldest House':'background = #1e1a17\nforeground = #d6c1a6\n',
    '/t/Gruvbox Material Dark':'background = #282828\nforeground = #d4be98\n'};
  const read=file=>files[file]??'';
  const colors=themeOverride=>ghosttyColors({home:'/h',platform:'darwin',resourcesDir:'/x',prefersDark:true,themeOverride,readFile:file=>read(file.replace('/x/themes','/t'))});
  assert.equal(colors('/h/Library/Application Support/com.cmuxterm.app/config.ghostty').theme,'Nord');
  assert.equal(colors('/h/Library/Application Support/com.cmuxterm.app/config.ghostty').background,'#2e3440');
  assert.equal(colors('/h/.local/state/aberrant/theme.ghostty').theme,'Oldest House');
  assert.equal(colors('/h/.local/state/aberrant/theme.ghostty').background,'#1e1a17');
  assert.equal(colors(undefined).theme,'Gruvbox Material Dark');
});
test('the 16-colour palette comes from the theme, with config entries winning',()=>{
  const theme=Array.from({length:16},(_,i)=>`palette = ${i}=#0000${i.toString(16).padStart(2,'0')}`).join('\n');
  const files={'/h/.config/ghostty/config':'theme = Hurtado\npalette = 1=#ff0000\n','/t/Hurtado':`background = #000000\n${theme}\n`};
  const colors=ghosttyColors({home:'/h',platform:'linux',resourcesDir:'/x',prefersDark:true,readFile:file=>files[file.replace('/x/themes','/t')]??''});
  assert.equal(colors.palette.length,16);
  assert.equal(colors.palette[0],'#000000');
  assert.equal(colors.palette[1],'#ff0000');
  assert.equal(colors.palette[15],'#00000f');
});
