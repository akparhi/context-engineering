import { describe, expect, test, mock } from 'claude-code/testing';
import { imageHeader, capabilities, replaceNative, previewNumbers, preferences, picturesIn } from '../hooks/core';

const MSG={plugin:'aberrant',surface:'terminal',component:'AssistantMessage',requestId:'reply-1',viewport:{columns:90,rows:40,isFullscreen:true},
  props:{text:'# Heading\n\nHello **world**.\n\n```rust\nlet answer = 42;\n```',isFirstOfReply:true,isSummary:false}} as const;
const PANE={plugin:'aberrant',surface:'terminal',component:'Pane',requestId:'aberrant-settings',viewport:{columns:70,rows:40,isFullscreen:true},
  props:{title:'Aberrant',isFocused:true,bodyColumns:60,placement:'dock',scroll:{offset:0,bodyRows:30},view:{}}} as const;
function host(on:any,prefs:any={}, custom:any={}) {
  if(!custom.store)mock.store(on,{preferences:custom.raw?prefs:{textModeVersion:1,mode:'text',...prefs}});mock.env(on,{TERM_PROGRAM:custom.graphical?'ghostty':'Apple_Terminal',HOME:'/fixture',...custom.env});
  const clock=mock.clock(on),copies:any[]=[],requests:any[]=[];
  if(!custom.session)on('session.id',()=>({value:'fixture-session'}));
  on('session.surfaces',()=>({value:['terminal']}));
  if(!custom.render)on('ui.render',()=>({type:'engine',ref:0}));
  on('ui.open',()=>({value:{isPlaced:true}}));
  on('command.register',()=>({value:undefined}));
  on('turn.complete',()=>({text:''}));
  on('ui.copy',(_:any,e:any)=>{copies.push(e.text);return {value:{isCopied:true}};});
  if(!custom.process)on('process.run',(_:any,e:any)=>{requests.push(e);return {value:{exitCode:0,stdout:'{}',stderr:'',isStdoutTruncated:false,isStderrTruncated:false}};});
  return {clock,copies,requests};
}
const finish=($:any,answer:string)=>$.turn.complete({answer,durationMs:1,isAborted:false,turnId:'turn-1',reason:'answer'});
describe('Aberrant',()=>{
  test('text mode styles Markdown and copies the exact original source',async($,on)=>{
    const h=host(on);await finish($,MSG.props.text);const ui=await $.ui.mount(MSG);
    expect(await ui.find({type:'Text',text:'Heading'})).toBeDefined();
    await ui.press({key:'copy:reply-1:all'});
    expect(h.copies[0]).toBe(MSG.props.text);
    expect(h.requests.length).toBe(0);
    await ui.unmount();
  });
  test('off restores the native tree and on restores the themed reply',async($,on)=>{
    host(on);await $.ui.render(MSG);
    await $.command.run({command:'render',args:'off'});
    expect(await $.ui.render(MSG)).toEqual({type:'engine',ref:0});
    await $.command.run({command:'render',args:'on'});
    expect((await $.ui.render(MSG)).type).toBe('Box');
  });
  test('settings render native interactive controls',async($,on)=>{
    host(on);const ui=await $.ui.mount(PANE);
    expect(await ui.find({key:'font'})).toBeUndefined();
    expect(await ui.find({key:'mode:typeset'})).toBeUndefined();
    await ui.press({key:'mode:text'});
    expect((await $.command.run({command:'render',args:'doctor'})).text).toContain('text');
    await ui.unmount();
  });
  test('unclosed fences and malformed diagrams stay readable',async($,on)=>{
    host(on);const text='```mermaid\nnot a diagram';
    const ui=await $.ui.mount({...MSG,props:{...MSG.props,text}});
    expect(await ui.find({type:'Text',text:/not a diagram/})).toBeDefined();await ui.unmount();
  });
  test('Desktop and summary messages pass through',async($,on)=>{
    host(on);expect(await $.ui.render({...MSG,surface:'desktop'})).toEqual({type:'engine',ref:0});
    expect(await $.ui.render({...MSG,props:{...MSG.props,isSummary:true}})).toEqual({type:'engine',ref:0});
  });
  test('invalid arguments do not change rendering settings',async($,on)=>{
    host(on);expect((await $.command.run({command:'render',args:'size 0'})).text).toContain('Usage:');
    expect((await $.command.run({command:'render',args:'doctor'})).text).toContain('text');
  });
  test('long replies fall back instead of dropping text or exceeding tree limits',async($,on)=>{
    host(on);expect(await $.ui.render({...MSG,props:{...MSG.props,text:'word '.repeat(20000)}})).toEqual({type:'engine',ref:0});
  });
  test('native replacement preserves an outer live-thinking addition',()=>{
    const tree={type:'Box',children:[{type:'engine',ref:0},{type:'Text',props:{children:'thinking'},children:['thinking']}]};
    const body={type:'Text',children:['answer']};const r=replaceNative(tree,body);
    expect(r.node.children).toEqual([body,tree.children[1]]);
  });
  test('PNG header regression and bounded paste parsing',()=>{
    expect(imageHeader('iVBORw==')).toBeNull();
    expect(previewNumbers('[Image #1] [Image #2] [Image #1]')).toEqual([1,2]);
  });
  test('tool images are found in API blocks, MCP blocks, and the host\'s full-size copy',()=>{
    const api={type:'image',source:{type:'base64',media_type:'image/png',data:'API_PNG'}};
    expect(picturesIn([api,{type:'text',text:'Rendered'}])).toEqual([{base64:'API_PNG',label:'Tool screenshot'}]);
    expect(picturesIn({content:[{type:'image',data:'MCP_PNG',mimeType:'image/png'}]})).toEqual([{base64:'MCP_PNG',label:'Tool screenshot'}]);
    const saved='/c/projects/p/s/tool-results/mcp-x-blob-1.png';
    expect(picturesIn([api,{type:'text',text:`[Image: source: ${saved}, original 1456x5488, displayed at 531x2000. Multiply coordinates by 2.74 to map to original image.]`}]))
      .toEqual([{base64:'API_PNG',original:saved,label:'Tool screenshot'}]);
    expect(picturesIn([api,{type:'text',text:`[Image: source: ${saved}]`}])).toEqual([{base64:'API_PNG',original:saved,label:'Tool screenshot'}]);
    expect(picturesIn([api,{type:'text',text:'[Image: source: /etc/secret.png]'}])).toEqual([{base64:'API_PNG',label:'Tool screenshot'}]);
    expect(picturesIn([api,{type:'text',text:'[Image: source: /c/p/tool-results/notes.png]'}])).toEqual([{base64:'API_PNG',label:'Tool screenshot'}]);
  });
  test('tool results without inline image data draw nothing',()=>{
    expect(picturesIn([{type:'image',source:{type:'url',url:'https://example.com/a.png'}}])).toEqual([]);
    expect(picturesIn([{type:'text',text:'No image here'}])).toEqual([]);
    expect(picturesIn({content:[{type:'text',text:'No image here'}]})).toEqual([]);
    expect(picturesIn(undefined)).toEqual([]);
  });
  test('unverified multiplexer graphics fall back to text',()=>{
    expect(capabilities({TERM_PROGRAM:'ghostty',TMUX:'yes'}).pictures).toBe(false);
    expect(capabilities({TERM_PROGRAM:'ghostty'}).pictures).toBe(true);
  });
  test('graphical jobs settle once and keep live-thinking outside the replacement',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true,render:true});
    let renders=0;
    on('process.run',(_,e)=>{
      const r=JSON.parse(e.init?.stdin||'{}');
      if(r.kind==='probe')return {value:{exitCode:0,stdout:JSON.stringify({typst:'typst fixture',cell:{family:'Menlo'},colors:{background:'#ffffff',foreground:'#222222'}}),stderr:''}};
      renders++;return {value:{exitCode:0,stdout:JSON.stringify({pages:[{file:'/fixture/render.png',columns:20,rows:4}]}),stderr:''}};
    });
    on('fs.read',()=>({value:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII='}}));
    on('ui.render',($,e)=>$.ui.resolve(e).Box({children:[{type:'engine',ref:0},$.ui.resolve(e).Text({children:'THINKING_KEPT'})]}));
    const ui=await $.ui.mount({...MSG,props:{...MSG.props,text:'```mermaid\nflowchart LR\n A --> B\n```'}});
    await h.clock.advance(500);await ui.redraw();
    expect(await ui.find({type:'Image'})).toBeDefined();
    expect(await ui.find({type:'Text',text:'THINKING_KEPT'})).toBeDefined();
    await ui.redraw();await h.clock.advance(500);
    expect(renders).toBe(1);await ui.unmount();
  });
  test('a failed render keeps the source and reports the reason',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true});
    on('process.run',(_,e)=>({value:{exitCode:0,stdout:JSON.stringify(JSON.parse(e.init?.stdin||'{}').kind==='probe'?{typst:'typst',cell:{},colors:{}}:{error:'fixture render failed'}),stderr:''}}));
    const ui=await $.ui.mount({...MSG,props:{...MSG.props,text:'Source survives.\n\n```mermaid\nflowchart LR\n A --> B\n```'}});
    await h.clock.advance(500);await ui.redraw();
    expect(await ui.find({type:'Text',text:'Source survives.'})).toBeDefined();
    expect((await $.command.run({command:'render',args:'doctor'})).text).toContain('fixture render failed');
    await ui.unmount();
  });
  test('Read media preserves the tool row and is not duplicated on ToolResult',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true,render:true});
    const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=';
    on('process.run',(_,e)=>({value:{exitCode:0,stdout:JSON.stringify(JSON.parse(e.init?.stdin||'{}').kind==='probe'?{typst:'typst',cell:{},colors:{}}:{pages:[{file:'/fixture/image.png',columns:20,rows:5}]}),stderr:''}}));
    on('fs.read',()=>({value:{base64:png}}));
    on('ui.render',($,e)=>$.ui.resolve(e).Text({children:'NATIVE_TOOL_ROW'}));
    const output={type:'image',file:{type:'image/png',base64:png}};
    const ui=await $.ui.mount({...MSG,component:'ToolUse',requestId:'read-1',props:{tool:'Read',tool_use_id:'read-1',input:{file_path:'/fixture/image.png'},output,isRunning:false,isErrored:false,isInterrupted:false}});
    await h.clock.advance(500);await ui.redraw();
    expect(await ui.find({type:'Image'})).toBeDefined();
    expect(await ui.find({type:'Text',text:'NATIVE_TOOL_ROW'})).toBeDefined();
    const result=await $.ui.mount({...MSG,component:'ToolResult',requestId:'read-1',props:{tool:'Read',tool_use_id:'read-1',output,isErrored:false}});
    expect(await result.find({type:'Image'})).toBeUndefined();
    await result.unmount();await ui.unmount();
  });
  test('MCP media draws the host\'s full-size copy, or the inline image when that copy is gone or will not draw',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true,render:true});
    const sent:any[]=[];let copy='works';
    on('process.run',(_,e)=>{const req=JSON.parse(e.init?.stdin||'{}');if(req.kind==='image') sent.push(req.path??req.base64);
      const broken=req.path&&copy==='broken';
      return {value:{exitCode:0,stdout:JSON.stringify(req.kind==='probe'?{typst:'typst',cell:{},colors:{}}:broken?{error:'Image too large or not a file'}:{pages:[{file:'/fixture/page.png',columns:20,rows:5}]}),stderr:''}};});
    on('fs.read',()=>({value:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII='}}));
    on('fs.stat',()=>copy==='gone'?{deny:'ENOENT: no such file'}:{value:{kind:'file',size:20,mtimeMs:1,isLink:false}});
    on('ui.render',($,e)=>$.ui.resolve(e).Text({children:'NATIVE_TOOL_ROW'}));
    for(copy of ['works','broken','gone']) {
      const saved=`/fixture/tool-results/mcp-${copy}.png`;
      const output=[{type:'image',source:{type:'base64',media_type:'image/png',data:`${copy}_PNG`}},{type:'text',text:`[Image: source: ${saved}]`}];
      const ui=await $.ui.mount({...MSG,component:'ToolUse',requestId:copy,props:{tool:'mcp__x__shot',tool_use_id:copy,input:{},output,isRunning:false,isErrored:false,isInterrupted:false}});
      for(let i=0;i<2;i++) {await h.clock.advance(500);await ui.redraw();}
      expect(await ui.find({type:'Image'})).toBeDefined();
      await ui.unmount();
    }
    expect(sent).toEqual(['/fixture/tool-results/mcp-works.png','/fixture/tool-results/mcp-broken.png','broken_PNG','gone_PNG']);
  });
  test('a tool row draws pages until the host\'s image limit and counts the rest',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true,render:true});
    on('process.run',(_,e)=>{const req=JSON.parse(e.init?.stdin||'{}');
      return {value:{exitCode:0,stdout:JSON.stringify(req.kind==='probe'?{typst:'typst',cell:{},colors:{}}:{pages:[0,1,2].map(i=>({file:`/fixture/page-${i}.png`,columns:20,rows:5}))}),stderr:''}};});
    on('fs.read',()=>({value:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC'.padEnd(900_000,'A')}}));
    on('ui.render',($,e)=>$.ui.resolve(e).Text({children:'NATIVE_TOOL_ROW'}));
    const output=[{type:'image',source:{type:'base64',media_type:'image/png',data:'TALL_PNG'}}];
    const ui=await $.ui.mount({...MSG,component:'ToolUse',requestId:'tall',props:{tool:'mcp__x__shot',tool_use_id:'tall',input:{},output,isRunning:false,isErrored:false,isInterrupted:false}});
    for(let i=0;i<2;i++) {await h.clock.advance(500);await ui.redraw();}
    expect((await ui.findAll({type:'Image'})).length).toBe(2);
    expect(await ui.find({type:'Text',text:'1 more page not drawn: the terminal takes about 2 MB of images per tool row.'})).toBeDefined();
    await ui.unmount();
  });
  test('a call drawn folded in its group keeps its image when shown as its own expanded row',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true,render:true});
    on('process.run',(_,e)=>({value:{exitCode:0,stdout:JSON.stringify(JSON.parse(e.init?.stdin||'{}').kind==='probe'?{typst:'typst',cell:{},colors:{}}:{pages:[{file:'/fixture/page.png',columns:20,rows:5}]}),stderr:'',isStdoutTruncated:false,isStderrTruncated:false}}));
    on('fs.read',()=>({value:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII='}}));
    on('ui.render',($,e)=>$.ui.resolve(e).Text({children:'NATIVE_ROW'}));
    const call={tool:'mcp__x__shot',tool_use_id:'shot',input:{},output:[{type:'image',source:{type:'base64',media_type:'image/png',data:'SHOT_PNG'}}],isRunning:false,isErrored:false,isInterrupted:false};
    const group=await $.ui.mount({...MSG,component:'ToolGroup',requestId:'collapsed-1',props:{calls:[call],isActive:false,isExpanded:false}} as any);
    for(let i=0;i<2;i++) {await h.clock.advance(500);await group.redraw();}
    expect((await group.findAll({type:'Image'})).length).toBe(1);
    // Fullscreen ctrl+o draws each call as its own row and no ToolGroup.
    const row=await $.ui.mount({...MSG,component:'ToolUse',requestId:'shot',props:{...call,isExpanded:true}});
    for(let i=0;i<2;i++) {await h.clock.advance(500);await row.redraw();}
    expect((await row.findAll({type:'Image'})).length).toBe(1);
    await row.unmount();await group.unmount();
  });
  test('clear invalidates an in-flight graphical job',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true});
    let finish:any;let calls=0;
    on('process.run',async(_,e)=>{
      if(JSON.parse(e.init?.stdin||'{}').kind==='probe')return {value:{exitCode:0,stdout:JSON.stringify({typst:'typst',cell:{},colors:{}}),stderr:''}};
      calls++;if(calls===1)await new Promise(resolve=>{finish=resolve;});
      return {value:{exitCode:0,stdout:JSON.stringify({error:'old job'}),stderr:''}};
    });
    on('session.end',()=>({sessionId:'fixture-session'}));
    const ui=await $.ui.mount({...MSG,props:{...MSG.props,text:'```mermaid\nflowchart LR\n A --> B\n```'}});
    await h.clock.advance(200);
    expect(calls).toBe(1);
    await $.session.end({reason:'clear'});finish();
    await h.clock.advance(100);await ui.redraw();await h.clock.advance(300);
    expect(calls).toBe(2);
    await ui.unmount();
  });
});


test('draft previews fit the band, hide with plugin-h, and reset across sessions',async($,on)=>{
  const h=host(on,{}, {graphical:true,process:true,session:true});
  let session='session-a',text='[Image #1]',hidden=false;
  const jobs:any[]=[];
  on('session.id',()=>({value:session}));
  on('session.end',()=>({sessionId:session}));
  on('prompt.read',()=>({value:{text,cursor:text.length}}));
  on('state.get',()=>({value:{value:hidden,version:0}}));
  on('fs.list',(_,e)=>({value:[{name:e.path.endsWith('/images')?'1.png':'project',kind:e.path.endsWith('/images')?'file':'dir',size:20,mtimeMs:1,isLink:false}]}));
  on('fs.exists',()=>({value:true}));
  on('fs.stat',()=>({value:{kind:'file',size:20,mtimeMs:1,isLink:false}}));
  on('fs.read',()=>({value:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII='}}));
  on('process.run',(_,e)=>{
    if(!e.init?.stdin)return {value:{exitCode:0,stdout:'501',stderr:''}};
    const r=JSON.parse(e.init.stdin);
    if(r.kind==='probe')return {value:{exitCode:0,stdout:JSON.stringify({typst:'typst',cell:{},colors:{}}),stderr:''}};
    jobs.push(r);return {value:{exitCode:0,stdout:JSON.stringify({pages:[{file:'/fixture/preview.png',columns:8,rows:3}]}),stderr:''}};
  });
  const event={...MSG,component:'AbovePrompt',requestId:'draft',props:{hasSurvey:false,isWorking:false,maxRows:5,bodyColumns:60,scroll:{offset:0,bodyRows:5},view:{}}} as any;
  const ui=await $.ui.mount(event);
  await h.clock.advance(700);await ui.redraw();await h.clock.advance(300);await ui.redraw();
  expect(await ui.find({type:'Image'})).toBeDefined();
  expect(jobs[0].path).toContain('/session-a/images/1.png');expect(jobs[0].maxRows).toBe(3);
  hidden=true;await ui.redraw();expect(await ui.find({type:'Image'})).toBeUndefined();
  hidden=false;text='';await h.clock.advance(700);await ui.redraw();expect(await ui.find({type:'Image'})).toBeUndefined();
  await $.session.end({reason:'clear'});session='session-b';text='[Image #1]';
  await ui.redraw();await h.clock.advance(700);await ui.redraw();await h.clock.advance(300);await ui.redraw();
  expect(await ui.find({type:'Image'})).toBeDefined();expect(jobs[jobs.length-1].path).toContain('/session-b/images/1.png');
  await ui.unmount();
});


test('fresh and existing installations default to unmodified native text',async($,on)=>{
  const h=host(on,{mode:'auto',font:'Berkeley Mono',size:120},{raw:true,graphical:true,process:true});
  const jobs:any[]=[];
  on('process.run',(_,e)=>{
    jobs.push(JSON.parse(e.init?.stdin||'{}'));
    return {value:{exitCode:0,stdout:JSON.stringify({typst:'typst',cell:{},colors:{}}),stderr:''}};
  });
  expect(preferences(undefined).mode).toBe('native');
  expect(preferences({mode:'auto'}).mode).toBe('native');
  expect(await $.ui.render(MSG)).toEqual({type:'engine',ref:0});
  await h.clock.advance(500);
  expect(jobs.filter(x=>x.kind!=='probe').length).toBe(0);
  expect((await $.command.run({command:'render',args:'doctor'})).text).toContain('native');
  await $.command.run({command:'render',args:'mode text'});
  expect((await $.ui.render(MSG)).type).toBe('Box');
  await $.command.run({command:'render',args:'mode native'});
  expect(await $.ui.render(MSG)).toEqual({type:'engine',ref:0});
});

test('native mode appends a diagram while retaining the complete original reply',async($,on)=>{
  const h=host(on,{mode:'native'},{graphical:true,process:true,render:true});
  const jobs:any[]=[];
  on('ui.render',($,e)=>$.ui.resolve(e).Text({children:'ORIGINAL_REPLY_UNCHANGED'}));
  on('process.run',(_,e)=>{
    const r=JSON.parse(e.init?.stdin||'{}');jobs.push(r);
    return {value:{exitCode:0,stdout:JSON.stringify(r.kind==='probe'?{typst:'typst',cell:{},colors:{}}:{pages:[{file:'/fixture/diagram.png',columns:20,rows:4}]}),stderr:''}};
  });
  on('fs.read',()=>({value:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII='}}));
  const ui=await $.ui.mount({...MSG,props:{...MSG.props,text:'Normal text.\n\n```mermaid\nflowchart LR\n A --> B\n```'}});
  await h.clock.advance(500);await ui.redraw();
  expect(await ui.find({type:'Text',text:'ORIGINAL_REPLY_UNCHANGED'})).toBeDefined();
  expect(await ui.find({type:'Image'})).toBeDefined();
  expect(jobs.filter(x=>x.kind==='document').length).toBe(0);
  expect(jobs.filter(x=>x.kind==='mermaid').length).toBe(1);
  await ui.unmount();
});

test('removed typesetting commands and old preferences cannot restore it',async($,on)=>{
  host(on,{mode:'typeset',textModeVersion:1,font:'Example',size:150},{raw:true});
  const p=preferences({mode:'typeset',textModeVersion:1,font:'Example',size:150});
  expect(p.mode).toBe('native');expect(p.font).toBeUndefined();expect(p.size).toBeUndefined();
  for(const args of ['mode typeset','mode auto','font Example','size 150']) {
    expect((await $.command.run({command:'render',args})).text).toContain('Usage:');
  }
  expect(await $.ui.render(MSG)).toEqual({type:'engine',ref:0});
});


test('sidebar toggle persists enabled state and stays in sync with commands',async($,on)=>{
  host(on,{}, {render:true,store:true});
  let saved:any={enabled:true,textModeVersion:1,mode:'text'};
  on('store.get',()=>({value:saved}));
  on('store.set',(_,e)=>{saved=e.value;return {value:undefined};});
  on('ui.render',($,e)=>e.component==='Pane'?$.ui.resolve(e).Text({children:'EXISTING_CONTROLS'}):{type:'engine',ref:0});
  const event={...PANE,requestId:'sidebar-controls',props:{...PANE.props,title:'Mod controls',bodyColumns:30}};
  const ui=await $.ui.mount(event);
  expect(await ui.find({type:'Text',text:'EXISTING_CONTROLS'})).toBeDefined();
  expect((await ui.find({key:'toggle-aberrant'}))?.text).toBe('Aberrant: ON');
  await ui.press({key:'toggle-aberrant'});
  expect((await ui.find({key:'toggle-aberrant'}))?.text).toBe('Aberrant: OFF');
  expect(saved.enabled).toBe(false);
  expect(await $.ui.render(MSG)).toEqual({type:'engine',ref:0});
  await $.command.run({command:'render',args:'on'});
  expect((await ui.find({key:'toggle-aberrant'}))?.text).toBe('Aberrant: ON');
  await $.command.run({command:'render',args:'off'});
  await ui.unmount();
  const restored=await $.ui.mount(event);
  expect((await restored.find({key:'toggle-aberrant'}))?.text).toBe('Aberrant: OFF');
  await restored.press({key:'toggle-aberrant'});
  expect(saved.enabled).toBe(true);
  await restored.unmount();
  const desktop=await $.ui.mount({...event,surface:'desktop'});
  expect(await desktop.find({key:'toggle-aberrant'})).toBeUndefined();
  await desktop.unmount();
});
describe('message boxes',()=>{
  test('frame your message, and Claude\'s step notes muted until the turn ends on them',async($,on)=>{
    host(on);
    const you=await $.ui.mount({...MSG,component:'UserMessage',props:{text:'hello there',origin:{kind:'composer'}}} as any);
    expect(await you.find({type:'Text',text:' You '})).toBeDefined();
    await you.unmount();
    const note=await $.ui.mount({...MSG,props:{...MSG.props,text:'Checking the config first.'}});
    expect(await note.find({type:'Text',text:' Claude ',color:'inactive'} as any)).toBeDefined();
    await finish($,'Checking the config first.');await note.redraw();
    expect(await note.find({type:'Text',text:' Claude ',color:'briefLabelClaude'} as any)).toBeDefined();
    await note.unmount();
  });
  test('a boxed answer keeps its copy and source actions on the top border',async($,on)=>{
    host(on);
    await $.command.run({command:'render',args:'mode text'});
    await finish($,'First line.\nSecond line.');
    const answer=await $.ui.mount({...MSG,props:{...MSG.props,text:'First line.\nSecond line.'}});
    const border=(await answer.find({type:'Box'} as any))?.children?.find((c:any)=>c.props?.position==='absolute'&&c.props?.right===2);
    expect(JSON.stringify(border)).toContain('"Copy"');
    expect(JSON.stringify(border)).toContain('"Source"');
    await answer.unmount();
  });
  test('a diagram\'s actions show at its top right only while hovered',async($,on)=>{
    const h=host(on,{mode:'text'},{graphical:true,process:true,render:true});
    on('process.run',(_,e)=>{
      const r=JSON.parse(e.init?.stdin||'{}');
      return {value:{exitCode:0,stdout:JSON.stringify(r.kind==='probe'?{cell:{},colors:{}}:{pages:[{file:'/fixture/diagram.png',columns:20,rows:4}]}),stderr:''}};
    });
    on('fs.read',()=>({value:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII='}}));
    const answer=await $.ui.mount({...MSG,props:{...MSG.props,text:'A flow:\n\n```mermaid\nflowchart LR\n A --> B\n```'}});
    await h.clock.advance(500);await answer.redraw();
    expect(await answer.find({type:'Image'})).toBeDefined();
    const hidden=(await answer.findAll({type:'Box'} as any)).find((b:any)=>b.props?.display==='none'&&b.props?.position==='absolute');
    expect(hidden?.props?.top).toBe(0);
    expect(JSON.stringify(hidden)).toContain('"Open"');
    await answer.unmount();
  });
  test('boxes off draws messages without frames',async($,on)=>{
    host(on);
    await $.command.run({command:'render',args:'boxes off'});
    const answer=await $.ui.mount(MSG);
    expect(await answer.find({type:'Text',text:' Claude '})).toBeUndefined();
    await answer.unmount();
  });
});
describe('app theme override',()=>{
  const apps=[
    {app:'cmux',env:{CMUX_WORKSPACE_ID:'workspace:1'},file:'Library/Application Support/com.cmuxterm.app/config.ghostty'},
    {app:'aberrant',env:{ABERRANT_SOCKET:'/state/aberrant/control.sock'},file:'/state/aberrant/theme.ghostty'}];
  for(const {app,env,file} of apps) test(`a theme change inside ${app} is picked up without a reload`,async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true,env});
    let mtime=1,probes=0,override='';
    on('fs.stat',()=>({value:{size:1,mtimeMs:mtime,isFile:true,isDirectory:false}}));
    on('process.run',(_:any,e:any)=>{
      const req=JSON.parse(e.init?.stdin||'{}');
      if(req.kind==='probe'){probes++;override=req.themeOverride;}
      return {value:{exitCode:0,stdout:'{}',stderr:'',isStdoutTruncated:false,isStderrTruncated:false}};
    });
    await $.ui.render(MSG);
    expect(probes).toBe(1);
    expect(override.endsWith(file)).toBe(true);
    await h.clock.advance(2000);
    expect(probes).toBe(1);
    mtime=2;await h.clock.advance(2000);
    expect(probes).toBe(2);
  });
});
describe('cmux theme after a session ends',()=>{
  test('the theme watch restarts with the next reply',async($,on)=>{
    const h=host(on,{}, {graphical:true,process:true,env:{CMUX_WORKSPACE_ID:'workspace:1'}});
    let mtime=1,probes=0;
    on('session.end',()=>({sessionId:'fixture-session'}));
    on('fs.stat',()=>({value:{size:1,mtimeMs:mtime,isFile:true,isDirectory:false}}));
    on('process.run',(_:any,e:any)=>{
      if(JSON.parse(e.init?.stdin||'{}').kind==='probe')probes++;
      return {value:{exitCode:0,stdout:'{}',stderr:'',isStdoutTruncated:false,isStderrTruncated:false}};
    });
    await $.ui.render(MSG);
    await $.session.end({reason:'clear'});
    await $.ui.render(MSG);
    mtime=2;await h.clock.advance(2000);
    expect(probes).toBe(2);
  });
});
describe('terminal theme presets',()=>{
  test('a theme matches its family preset by name and background',async($,on)=>{
    host(on,{}, {graphical:true,process:true});
    const colors={theme:'Gruvbox Dark Hard',background:'#1d2021'};
    on('process.run',()=>({value:{exitCode:0,stdout:JSON.stringify({colors}),stderr:'',isStdoutTruncated:false,isStderrTruncated:false}}));
    await $.ui.render(MSG);
    const doctor=async()=>(await $.command.run({command:'render',args:'doctor'})).text;
    expect(await doctor()).toContain('Gruvbox Dark Hard → gruvbox-dark');
  });
  test('a theme without a preset is coloured from its own palette',async($,on)=>{
    host(on,{}, {graphical:true,process:true});
    const colors={theme:'Hurtado',background:'#000000',foreground:'#cccccc',palette:Array(16).fill('#aabbcc')};
    on('process.run',()=>({value:{exitCode:0,stdout:JSON.stringify({colors}),stderr:'',isStdoutTruncated:false,isStderrTruncated:false}}));
    await $.ui.render(MSG);
    expect((await $.command.run({command:'render',args:'doctor'})).text).toContain('Hurtado → terminal palette');
  });
});

describe('pictures in the reply',()=>{
  const PIXEL='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=';
  const HTML_RENDER='mcp__plugin_aberrant_aberrant__html_render';
  /** A graphical terminal whose renderer draws every image as one page, recording the paths it was asked for. */
  function graphical(on:any,mode:string) {
    const h=host(on,{mode},{graphical:true,process:true,render:true}),drawn:string[]=[];
    on('process.run',(_:any,e:any)=>{const req=JSON.parse(e.init?.stdin||'{}');if(req.kind==='image')drawn.push(req.path??req.base64);
      return {value:{exitCode:0,stdout:JSON.stringify(req.kind==='probe'?{typst:'typst',cell:{},colors:{}}:{pages:[{file:'/fixture/page.png',columns:20,rows:5}]}),stderr:''}};});
    on('fs.read',()=>({value:{base64:PIXEL}}));
    on('fs.stat',()=>({value:{kind:'file',size:20,mtimeMs:1,isLink:false}}));
    // A reply's native text sits in an engine node that text mode replaces; NATIVE_ROW marks what the host drew around it.
    on('ui.render',($:any,e:any)=>{const ui=$.ui.resolve(e),native=ui.Text({children:'NATIVE_ROW'});
      return e.component==='AssistantMessage'?ui.Box({children:[{type:'engine',ref:0},native]}):native;});
    return {...h,drawn};
  }
  const settle=async(h:any,...uis:any[])=>{for(let i=0;i<2;i++){await h.clock.advance(500);for(const ui of uis)await ui.redraw();}};
  const reply=(text:string)=>({...MSG,requestId:'reply-pic',props:{...MSG.props,text}});
  const row=(tool:string,id:string,input:any,output:any)=>({...MSG,component:'ToolUse',requestId:id,props:{tool,tool_use_id:id,input,output,isRunning:false,isErrored:false,isInterrupted:false}});
  const mcpImage=(data:string)=>[{type:'image',source:{type:'base64',media_type:'image/png',data}}];

  for(const mode of ['native','text']) test(`${mode} mode draws an image line as its picture`,async($,on)=>{
    const h=graphical(on,mode);
    const ui=await $.ui.mount(reply('Here is the chart.\n\n![Sales chart](/fixture/chart.png)'));
    await settle(h,ui);
    expect((await ui.findAll({type:'Image'})).length).toBe(1);
    expect(h.drawn).toEqual(['/fixture/chart.png']);
    await ui.unmount();
  });
  test('an image line draws nothing with images off',async($,on)=>{
    const h=graphical(on,'native');await $.command.run({command:'render',args:'images off'});
    const ui=await $.ui.mount(reply('![Sales chart](/fixture/chart.png)'));
    await settle(h,ui);
    expect(await ui.find({type:'Image'})).toBeUndefined();
    await ui.unmount();
  });
  test('an html_render row draws no picture, folded or expanded, while other MCP rows still do',async($,on)=>{
    const h=graphical(on,'native');
    const html=row(HTML_RENDER,'html-1',{title:'Card'},mcpImage('HTML_PNG')).props,other=row('mcp__x__shot','shot-1',{},mcpImage('SHOT_PNG')).props;
    const group=await $.ui.mount({...MSG,component:'ToolGroup',requestId:'group-1',props:{calls:[html,other],isActive:false,isExpanded:false}} as any);
    const expanded=await $.ui.mount(row(HTML_RENDER,'html-1',{title:'Card'},mcpImage('HTML_PNG')));
    await settle(h,group,expanded);
    expect((await group.findAll({type:'Image'})).length).toBe(1);
    expect(await expanded.find({type:'Image'})).toBeUndefined();
    expect(h.drawn).toEqual(['SHOT_PNG']);
    await expanded.unmount();await group.unmount();
  });
  test('a file the reply shows leaves its Read row, so it draws once',async($,on)=>{
    const h=graphical(on,'native');
    const read=await $.ui.mount(row('Read','read-gen',{file_path:'/fixture/gen.png'},{type:'image',file:{type:'image/png',base64:PIXEL}}));
    await settle(h,read);
    expect((await read.findAll({type:'Image'})).length).toBe(1);
    const answer=await $.ui.mount(reply('Generated and checked it.\n\n![Logo](/fixture/gen.png)'));
    await settle(h,read,answer);
    expect(await read.find({type:'Image'})).toBeUndefined();
    expect((await answer.findAll({type:'Image'})).length).toBe(1);
    await answer.unmount();await read.unmount();
  });
});
