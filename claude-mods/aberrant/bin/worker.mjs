import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { renderPicture, renderText, writePage } from './mermaid/diagram.mjs';
import { terminalCell } from './mermaid/font-metrics.mjs';
import { terminalColors } from './mermaid/terminal-colors.mjs';
import plugin from '../.claude-plugin/plugin.json' with { type: 'json' };

const VERSION = plugin.version;
const MAX_FILE = 24 * 1024 * 1024;
// Largest page one terminal tree accepts: 2 MiB of base64.
const MAX_TRANSFER = 1_500_000;
// Terminal cells on Retina screens are about twice the 12x24 px a cell is drawn at.
const DIAGRAM_DENSITY = 2;
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || lo));
function cacheRoot() {
  const dir = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'aberrant', VERSION);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== process.getuid?.()) throw new Error('Cache directory is not private');
  fs.chmodSync(dir, 0o700);
  return dir;
}
function trimCache(dir) {
  const entries = fs.readdirSync(dir).filter(n => /^[a-f0-9]{64}$/.test(n)).map(n => ({ n, s: fs.lstatSync(path.join(dir,n)) }))
    .filter(e => e.s.isDirectory() && !e.s.isSymbolicLink()).sort((a,b) => b.s.mtimeMs - a.s.mtimeMs);
  for (const e of entries.slice(192)) if (Date.now() - e.s.mtimeMs > 120000) fs.rmSync(path.join(dir,e.n), { recursive:true, force:true });
}
export function pngHeader(bytes) {
  if (bytes.length < 33 || !bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii',12,16) !== 'IHDR') return null;
  const width=bytes.readUInt32BE(16), height=bytes.readUInt32BE(20);
  if (!width || !height || width > 32768 || height > 32768 || width*height > 40000000) return null;
  return { width,height };
}
async function fitAndSplit(file, dir, req, density = 1) {
  let bytes=fs.readFileSync(file);
  const size=pngHeader(bytes);
  if (!size) throw new Error('Invalid or oversized PNG');
  const columns=clamp(req.columns,1,200), cell=clamp(req.cellRatio,1,4);
  // Fit previews to the available terminal geometry.
  const cellPx=12*density, maxWidth=columns*cellPx, maxRows=clamp(req.maxRows||32,1,255);
  const maxPages=clamp(req.maxPages||1,1,16), paged=maxPages>1, pageRows=Math.min(180,maxRows);
  let scale=Math.min(1,maxWidth/size.width, maxPages*maxRows*cellPx*cell/size.height);
  // A narrow image fills fewer pixels per row than a full cell, so paging bounds rows by the whole columns it fills.
  // yagni: one column taller than every page together still overflows and is squashed into its rows; pad it if such strips matter.
  if (paged) scale=Math.min(scale,Math.max(1,Math.floor(maxPages*pageRows*cell*size.width/size.height))*cellPx/size.width);
  if (scale<1) bytes=await new Bun.Image(bytes).resize(Math.max(1,Math.round(size.width*scale)),Math.max(1,Math.round(size.height*scale)),{fit:'fill'}).png().bytes();
  const png=PNG.sync.read(Buffer.from(bytes));
  const shownColumns=Math.min(columns,Math.max(1,Math.ceil(png.width/cellPx)));
  const pxRow=png.width/shownColumns*cell;
  const fullPage=Math.max(1,Math.floor(pxRow*(paged?pageRows:180)));
  // Paged images split into equal pages so the last one is not a sliver.
  const sliceRows=paged?Math.ceil(png.height/Math.min(maxPages,Math.ceil(png.height/fullPage))):fullPage;
  const pages=[];
  for(let top=0;top<png.height;top+=sliceRows) {
    const height=Math.min(sliceRows,png.height-top);
    const piece=new PNG({width:png.width,height});
    png.data.copy(piece.data,0,top*png.width*4,(top+height)*png.width*4);
    let encoded=PNG.sync.write(piece);
    if(encoded.length>MAX_TRANSFER) {
      // Encoded size grows with area, so shrink by the square root, with margin for detail that compresses worse.
      if(shownColumns<=1) throw new Error('Image exceeds terminal transfer limit; use source view');
      return fitAndSplit(file,dir,{...req,columns:Math.floor(shownColumns*Math.sqrt(MAX_TRANSFER/encoded.length)*0.9)},density);
    }
    const target=path.join(dir,`page-${pages.length}.png`);fs.writeFileSync(target,encoded,{mode:0o600});
    pages.push({file:target,width:piece.width,height,columns:shownColumns,rows:Math.max(1,Math.min(maxRows,Math.ceil(height/pxRow)))});
  }
  return pages;
}
function probe(req) {
  let cell={},colors={};
  try {cell=terminalCell({terminal:req.terminal||'ghostty'});} catch {}
  try {colors=terminalColors({terminal:req.terminal||'ghostty',prefersDark:req.dark!==false,themeOverride:req.themeOverride});} catch {}
  return {cell,colors,bun:Bun.version};
}
const diagramRequest=(req,outDir)=>({outDir,rowPx:24*DIAGRAM_DENSITY,cellRatio:req.cellRatio||2,lineEm:1.3,textScale:req.size/100||1,
  theme:'auto',overrides:{bg:req.bg||'#ffffff',fg:req.fg||'#24292f',accent:req.accent||'#0969da'},
  terminal:{background:req.bg,foreground:req.fg},prefersDark:req.dark!==false});

export async function work(req) {
  if(req.kind==='probe') return probe(req);
  if(req.kind==='mermaid-page') {
    // Written only on request, to a private dir the OS clears on reboot.
    const file=path.join(fs.mkdtempSync('/tmp/aberrant-'),'diagram.html');
    writePage({key:'diagram',source:req.source,math:[]},diagramRequest(req),file);
    return {html:file};
  }
  if(!['mermaid','image'].includes(req.kind)) throw new Error('Unknown render kind');
  if(typeof req.source==='string'&&req.source.length>120000) throw new Error('Block too large; showing source');
  let input;
  if(req.kind==='image') {
    if(req.base64) {
      if(req.base64.length>MAX_FILE*1.4) throw new Error('Image too large');
      input=Buffer.from(req.base64,'base64');
    } else {
      if(typeof req.path!=='string'||!path.isAbsolute(req.path)) throw new Error('Image needs an absolute path');
      const stat=fs.statSync(req.path);if(!stat.isFile()||stat.size>MAX_FILE) throw new Error('Image too large or not a file');
      input=fs.readFileSync(req.path);
    }
  }
  const identity={...req,base64:undefined,path:req.kind==='image'?undefined:req.path,bytes:input?hash(input):undefined};
  const key=hash(JSON.stringify({version:VERSION,...identity}));
  const cache=cacheRoot(),dir=path.join(cache,key),resultFile=path.join(dir,'result.json');
  if(fs.existsSync(resultFile)) {
    const result=JSON.parse(fs.readFileSync(resultFile,'utf8'));
    if(result.pages?.every(p=>fs.existsSync(p.file))) return result;
  }
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(fs.lstatSync(dir).isSymbolicLink()) throw new Error('Invalid cache entry');
  let result;
  if(req.kind==='mermaid') {
    const item={key:'diagram',source:req.source,math:[],maxColumns:clamp(req.columns,1,200),maxRows:50};
    if(req.textOnly) result={text:renderText(item).text};
    else {
      const drawn=renderPicture(item,diagramRequest(req,dir));
      // Already sized to its cells; another shrink would only blur it.
      result={pages:await fitAndSplit(drawn.file,dir,{...req,maxRows:drawn.rows},DIAGRAM_DENSITY)};
    }
  } else {
    if(input.length>MAX_FILE) throw new Error('Image too large');
    let file=path.join(dir,'input.png');
    if(pngHeader(input)) fs.writeFileSync(file,input,{mode:0o600});
    else {
      if(input.subarray(0,4).equals(Buffer.from([137,80,78,71]))) throw new Error('Invalid PNG header');
      const image=new Bun.Image(input,{maxPixels:40000000});
      if(!['jpeg','webp'].includes((await image.metadata()).format)) throw new Error('Unsupported image format');
      fs.writeFileSync(file,await image.resize(1600,1600,{fit:'inside',withoutEnlargement:true}).png().bytes(),{mode:0o600});
    }
    result={pages:await fitAndSplit(file,dir,req)};
  }
  const tmp=resultFile+`.${process.pid}.tmp`;fs.writeFileSync(tmp,JSON.stringify(result),{mode:0o600});fs.renameSync(tmp,resultFile);
  trimCache(cache);
  return result;
}
if(process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {const req=JSON.parse(fs.readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(await work(req)));}
  catch(error) {process.stdout.write(JSON.stringify({error:String(error.message||error).slice(0,400)}));process.exitCode=1;}
}
