"""Offline integration replay. --gui also verifies rendering in a real kitty window.

The default scenario reads a PNG with the Read tool. --mcp calls the stub MCP server in tests/fixtures/stub-mcp.ts.
Every scenario prints the kitty APC count, the distinct images drawn, and the time from the scripted tool call to the
first image byte."""
import argparse, base64, codecs, fcntl, hashlib, http.server, json, os, pathlib, pty, re, select, shutil, struct, subprocess, tempfile, termios, threading, time, zlib, unicodedata
import pyte
PLUGIN=pathlib.Path(__file__).resolve().parents[1]
ap=argparse.ArgumentParser()
ap.add_argument('--gui',action='store_true')
ap.add_argument('--plugin',default=str(PLUGIN),help='plugin directory to load, e.g. a trunk checkout')
ap.add_argument('--set',action='append',default=[],metavar='KEY=VALUE',help='extra environment for Claude Code and the MCP server')
ap.add_argument('--mcp',action='store_true',help='call mcp__stub__stub_image instead of Read')
ap.add_argument('--html-render',action='store_true',help="call the plugin's own html_render tool through its .mcp.json")
ap.add_argument('--input',metavar='JSON',help='tool input for --html-render; default renders tests/fixtures/probe-card.html')
ap.add_argument('--calls',type=int,default=1,help='prompts to type in one session; each gets one tool call')
ap.add_argument('--expect-none',action='store_true',help='with --mcp, pass only when no image is drawn (errors, images off, unsupported terminals)')
ap.add_argument('--images-toggle',action='store_true',help='type /render images off before the first call and /render images on before the second')
ap.add_argument('--dump-png',metavar='PATH',help='write the first kitty image payload as a PNG')
args=ap.parse_args()
if args.images_toggle:args.calls=max(args.calls,2)
TOOL_SCENARIO=args.mcp or args.html_render
ROOT=pathlib.Path(tempfile.mkdtemp(prefix='better-render-terminal-')).resolve()
CONFIG=ROOT/'config';PROJECT=ROOT/'project';CONFIG.mkdir();PROJECT.mkdir()
(CONFIG/'.claude.json').write_text(json.dumps({'hasCompletedOnboarding':True,'lastOnboardingVersion':'2.1.312','theme':'light','projects':{str(PROJECT):{'hasTrustDialogAccepted':True}}}))
(CONFIG/'settings.json').write_text(json.dumps({'theme':'light','skipDangerousModePermissionPrompt':True}))
def chunk(t,b):return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b)&0xffffffff)
raw=b''.join(b'\0'+bytes([30+y//3,110,220,255])*200 for y in range(100))
PNG=PROJECT/'sample.png';PNG.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',200,100,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b''))
TEXT='''# Better Render — visual check

Readable **Markdown**, a table, and $E=mc^2$ in the same reply.

| Feature | Result |
| --- | --- |
| Typesetting | Ready |
| Inline images | Ready |

```mermaid
flowchart LR
  A[Source] --> B[One renderer]
  B --> C[Readable reply]
```

```rust
let price = 42;
println!("{price}");
```

REPLAY_COMPLETE
'''
if args.html_render:
 # Claude Code names plugin tools mcp__plugin_<plugin>_<server>__<tool>.
 card={'title':'Probe card','html':(PLUGIN/'tests'/'fixtures'/'probe-card.html').read_text()}
 TOOL,TOOL_INPUT,PROMPT,REPLY='mcp__plugin_aberrant_aberrant__html_render',json.loads(args.input) if args.input else card,'Show the probe card.','Shown the probe card.\n\nREPLAY_COMPLETE\n'
elif args.mcp:
 TOOL,TOOL_INPUT,PROMPT,REPLY='mcp__stub__stub_image',{},'Show the stub image.','Shown the stub image.\n\nREPLAY_COMPLETE\n'
else:
 TOOL,TOOL_INPUT,PROMPT,REPLY='Read',{'file_path':str(PNG)},'Read the sample image and show the fixture reply.',TEXT
TYPES_PROMPT=TOOL_SCENARIO
calls,replies=[],[]
seen={'offered':False,'tool_results':[],'answered':set()}
def truncate_data(value):return json.loads(json.dumps(value),object_hook=lambda d:{k:(v[:16]+'...' if k=='data' and isinstance(v,str) else v) for k,v in d.items()})
class Handler(http.server.BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_POST(self):
  body=json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))) or '{}')
  if 'count_tokens' in self.path:
   self.send_response(200);self.end_headers();self.wfile.write(b'{"input_tokens":100}');return
  messages=body.get('messages') or []
  last=messages[-1].get('content') if messages else None
  # The host folds the next prompt into the message holding the previous tool_result, so only a new result is an answer.
  fresh=[b for b in last if b.get('type')=='tool_result' and b.get('tool_use_id') not in seen['answered']] if isinstance(last,list) else []
  answers_tool=bool(fresh)
  main=TOOL in [t.get('name') for t in body.get('tools') or []]
  if main:
   seen['offered']=True
   seen['answered'].update(b['tool_use_id'] for b in fresh);seen['tool_results'].extend(truncate_data(b) for b in fresh)
  if not body.get('stream'):
   response={'id':'fixture','type':'message','role':'assistant','model':'claude-sonnet-4-6','content':[{'type':'text','text':'Fixture'}],'stop_reason':'end_turn','usage':{'input_tokens':100,'output_tokens':10}}
   self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(response).encode());return
  self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
  def send(e):self.wfile.write(('event: '+e['type']+'\ndata: '+json.dumps(e)+'\n\n').encode());self.wfile.flush()
  send({'type':'message_start','message':{'id':'fixture','type':'message','role':'assistant','model':'claude-sonnet-4-6','content':[],'stop_reason':None,'usage':{'input_tokens':100,'output_tokens':0}}})
  if main and not answers_tool:
   send({'type':'content_block_start','index':0,'content_block':{'type':'tool_use','id':f'toolu_fixture_{len(calls)}','name':TOOL,'input':{}}})
   send({'type':'content_block_delta','index':0,'delta':{'type':'input_json_delta','partial_json':json.dumps(TOOL_INPUT)}})
   reason='tool_use'
  else:
   send({'type':'content_block_start','index':0,'content_block':{'type':'text','text':''}})
   for part in [REPLY[i:i+100] for i in range(0,len(REPLY),100)]:
    send({'type':'content_block_delta','index':0,'delta':{'type':'text_delta','text':part}});time.sleep(.02)
   reason='end_turn'
  send({'type':'content_block_stop','index':0});send({'type':'message_delta','delta':{'stop_reason':reason},'usage':{'output_tokens':100}});send({'type':'message_stop'})
  if reason=='tool_use':calls.append(time.monotonic())
  elif body.get('tools'):replies.append(time.monotonic())
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
env=os.environ.copy()
for k in ['ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','CLAUDE_CODE_OAUTH_TOKEN','CLAUDECODE','CLAUDE_CODE_CHILD_SESSION','ANTHROPIC_BASE_URL','CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY','NO_COLOR','CLAUDE_CODE_DISABLE_TERMINAL_IMAGES','CLAUDE_AX_SCREEN_READER','CLAUDE_CODE_ACCESSIBILITY','TMUX','STY','TERM_PROGRAM','KITTY_WINDOW_ID','CLAUDE_CODE_FORCE_TERMINAL_IMAGES']:env.pop(k,None)
env.update(CLAUDE_CONFIG_DIR=str(CONFIG),ANTHROPIC_AUTH_TOKEN='offline-fixture',ANTHROPIC_BASE_URL=f'http://127.0.0.1:{server.server_port}',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1',DISABLE_AUTOUPDATER='1',CLAUDE_CODE_ENABLE_FUNCTION_HOOKS='1',CLAUDE_CODE_NO_FLICKER='1',TERM='xterm-kitty')
# The host writes kitty bytes under a pty only when forced; tool scenarios leave that to --set so a lane can test the gate.
if not TOOL_SCENARIO:env.update(CLAUDE_CODE_FORCE_TERMINAL_IMAGES='1',TERM_PROGRAM='kitty',KITTY_WINDOW_ID='1')
# Without this the first request can go out before the MCP server connects, and the tool is missing from it.
if TOOL_SCENARIO:env['ENABLE_TOOL_SEARCH']='false'
# Keeps the pages html_render saves inside this run.
if args.html_render:env['XDG_CACHE_HOME']=str(ROOT/'cache')
env.update(dict(s.split('=',1) for s in args.set))
if args.html_render:
 # --strict-mcp-config would drop the plugin's own server; the temporary config dir already keeps the user's servers out.
 mcp=[]
elif args.mcp:
 stub={'command':'bun','args':[str(PLUGIN/'tests'/'fixtures'/'stub-mcp.ts')],'env':{k:v for k,v in env.items() if k.startswith('STUB_')}}
 mcp=['--strict-mcp-config','--mcp-config',json.dumps({'mcpServers':{'stub':stub}})]
else:
 mcp=['--strict-mcp-config','--mcp-config','{"mcpServers":{}}']
cli=[shutil.which('claude'),'--plugin-dir',args.plugin]
for p in ['compact-tools','live-thinking','sidebar-controls']:
 if (PLUGIN.parent/p).is_dir():cli+=['--plugin-dir',str(PLUGIN.parent/p)]
cli+=['--model','claude-sonnet-4-6','--dangerously-skip-permissions','--verbose',*mcp,'--debug-file',str(ROOT/'debug.log')]
if not TYPES_PROMPT:cli.append(PROMPT)
kitty='/Applications/kitty.app/Contents/MacOS/kitty';kitten='/Applications/kitty.app/Contents/MacOS/kitten';socket=str(ROOT/'kitty.sock')
first_image_at=[]
started=time.monotonic()
if args.gui:
 proc=subprocess.Popen([kitty,'--title','Better Render QA','--listen-on','unix:'+socket,'--override','allow_remote_control=yes','--override','font_size=13','--override','background=#ffffff','--override','foreground=#24292f',*cli],cwd=PROJECT,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 rawlog=bytearray()
 def remote(*a):return subprocess.check_output([kitten,'@','--to','unix:'+socket,*a],text=True,stderr=subprocess.DEVNULL)
 def pump(seconds=.3):
  time.sleep(seconds)
  try:view=remote('get-text','--extent','screen')
  except subprocess.CalledProcessError:return ''
  (ROOT/'screen.txt').write_text(view);return view
 def send(data):remote('send-text',data)
else:
 master,slave=pty.openpty();fcntl.ioctl(slave,termios.TIOCSWINSZ,struct.pack('HHHH',55,150,0,0))
 proc=subprocess.Popen(cli,cwd=PROJECT,env=env,stdin=slave,stdout=slave,stderr=slave,start_new_session=True);os.close(slave)
 screen=pyte.Screen(150,55);stream=pyte.Stream(screen);decoder=codecs.getincrementaldecoder('utf8')('replace');rawlog=bytearray();pending=''
 def feed(value):
  stream.feed(''.join(' ' if c=='\U0010eeee' else c for c in value if not unicodedata.category(c).startswith('M')))
 def pump(seconds=.3):
  global pending
  until=time.monotonic()+seconds
  while time.monotonic()<until:
   if select.select([master],[],[],.05)[0]:
    try:data=os.read(master,65536)
    except OSError:break
    if calls and not first_image_at and b'\x1b_G' in data:first_image_at.append(time.monotonic())
    rawlog.extend(data);pending+=decoder.decode(data)
    # pyte does not understand kitty APC image payloads. Keep the bytes in the
    # evidence log, but strip each complete graphics command before text parsing.
    while pending:
     start=pending.find('\x1b_G')
     if start<0:
      keep=1 if pending.endswith('\x1b') else 0
      feed(pending[:-keep] if keep else pending);pending=pending[-keep:] if keep else '';break
     feed(pending[:start]);pending=pending[start:]
     end=pending.find('\x1b\\',3)
     if end<0:break
     pending=pending[end+2:]
    if b'\x1b[6n' in data:os.write(master,b'\x1b[1;1R')
  view='\n'.join(screen.display);(ROOT/'screen.txt').write_text(view);(ROOT/'terminal.raw').write_bytes(rawlog);return view
 def send(data):os.write(master,data.encode())
def wait_for(needle,timeout=60):
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  view=pump()
  if needle in view:return view
 raise AssertionError(f'Missing {needle!r}; see {ROOT}')
def command(text):send('\x1b');pump(.2);send(text);pump(.2);send('\r');return pump(1)
def kitty_images(data):
 """Each transmitted image as (keys of its first chunk, PNG bytes); chunks with m=1 continue until m=0."""
 images,current=[],None
 for m in re.finditer(rb'\x1b_G([^;\x1b]*);?([^\x1b]*)\x1b\\',data):
  keys=dict(kv.split(b'=',1) for kv in m.group(1).split(b',') if b'=' in kv)
  if current is None:
   if keys.get(b'a') not in (b'T',b't'):continue
   current=[keys,bytearray()]
  current[1].extend(m.group(2))
  if keys.get(b'm',b'0')==b'0':
   payload=base64.b64decode(bytes(current[1]))
   if current[0].get(b't',b'd')==b'f':payload=pathlib.Path(payload.decode()).read_bytes()
   images.append((current[0],payload));current=None
 return images
def report(data,label=''):
 images=kitty_images(data)
 apc=data.count(b'\x1b_G')
 print(f'kitty APC commands{label}: {apc}',flush=True)
 print(f'kitty images{label}: {len({hashlib.sha256(p).hexdigest() for _,p in images})}',flush=True)
 return images
ok=False
per_call=[]
try:
 if TYPES_PROMPT:
  wait_for('bypass permissions');pump(5)
  print(f'time to idle ms: {round((time.monotonic()-started)*1000)}',flush=True)
  for n in range(args.calls):
   if args.images_toggle:command('/render images off' if n==0 else '/render images on');pump(1)
   mark=len(rawlog)
   send(PROMPT);pump(.5);send('\r')
   deadline=time.monotonic()+90
   while len(replies)<=n:
    if time.monotonic()>deadline:raise AssertionError(f'No reply to prompt {n+1}; see {ROOT}')
    pump()
   pump(4)
   if args.calls>1:per_call.append(len(report(bytes(rawlog[mark:]),f' (call {n+1})')))
 else:
  wait_for('REPLAY_COMPLETE');pump(3)
 images=report(bytes(rawlog))
 if calls and first_image_at:print(f'image latency ms: {round((first_image_at[0]-calls[0])*1000)}',flush=True)
 print(f'tool offered to model: {seen["offered"]}',flush=True)
 (ROOT/'tool_results.json').write_text(json.dumps(seen['tool_results'],indent=1))
 for result in seen['tool_results']:print('tool_result:',json.dumps(result)[:2000],flush=True)
 if args.dump_png and images:
  keys,png=images[0];pathlib.Path(args.dump_png).write_bytes(png)
  width,height=struct.unpack('>II',png[16:24])
  print(f'dumped {args.dump_png}: {width}x{height} px, c={keys.get(b"c",b"?").decode()} r={keys.get(b"r",b"?").decode()}',flush=True)
 print('screen tail:\n'+'\n'.join(l.rstrip() for l in pump().splitlines() if l.strip())[-1500:],flush=True)
 if TOOL_SCENARIO:
  ok=bool(seen['tool_results']) and not images if args.expect_none else (per_call[0]==0 and all(per_call[1:])) if args.images_toggle else all(per_call) if per_call else bool(images)
 else:
  # Source-copy actions remain text even when the answer is rasterized.
  command('/render mode text');wait_for('mode: text');pump(2);(ROOT/'rendered.txt').write_text(pump())
  command('/render doctor');wait_for('Aberrant 0.');(ROOT/'doctor.txt').write_text(pump())
  assert 'Bun: ' in pump(),pump()
  assert 'Last fallback:' not in pump(),pump()
  command('/render mode native')
  wait_for('mode: native');(ROOT/'text-mode.txt').write_text(pump())
  command('/render mode text');wait_for('mode: text');pump(2)
  command('/render demo');wait_for('Tool style: inherit');pump(3)
  (ROOT/'settings.txt').write_text(pump())
  if not args.gui:assert rawlog.count(b'\x1b_G')>0, 'No terminal image protocol output'
  ok=True
 if args.gui:
  print('GUI_READY '+str(ROOT),flush=True)
  deadline=time.monotonic()+240
  while not (ROOT/'finish').exists() and time.monotonic()<deadline:time.sleep(.5)
finally:
 if args.gui:
  try:remote('close-window')
  except Exception:pass
 else:os.close(master)
 proc.terminate()
 try:proc.wait(timeout=3)
 except subprocess.TimeoutExpired:proc.kill();proc.wait()
 server.shutdown()
print(('PASS: ' if ok else 'FAIL: ')+(('MCP tool drew no image. ' if args.expect_none else 'MCP tool image drawn inline. ') if TOOL_SCENARIO else 'real local API replay, Read image, mixed Markdown/math/Mermaid/code, settings and mode toggle. ')+str(ROOT),flush=True)
raise SystemExit(0 if ok else 1)
