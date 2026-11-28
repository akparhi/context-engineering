// Stdio MCP server for terminal_check.py. One tool, stub_image, returns an image block and a text block.
// STUB_IMAGE picks another image file. STUB_RESULT=two returns two images, STUB_RESULT=error an error result.
import path from 'node:path';

const image = process.env.STUB_IMAGE || path.join(import.meta.dir, 'mcp-image.png');
const mode = process.env.STUB_RESULT || 'one';
const mimeType = /\.jpe?g$/i.test(image) ? 'image/jpeg' : 'image/png';
let calls = 0;

async function result() {
  if (mode === 'error') return { isError: true, content: [{ type: 'text', text: 'Stub failure: the fixture asked for an error' }] };
  const bytes = await Bun.file(image).bytes();
  const block = (data: Uint8Array, type = mimeType) => ({ type: 'image', data: Buffer.from(data).toString('base64'), mimeType: type });
  // Every other image is flipped: the terminal shows a repeated image without sending it again, so the harness would count nothing.
  const flipped = async () => block(await new Bun.Image(bytes).flip().png().bytes(), 'image/png');
  calls++;
  const images = mode === 'two' ? [block(bytes), await flipped()] : [calls % 2 ? block(bytes) : await flipped()];
  return { content: [...images, { type: 'text', text: `Stub image ${path.basename(image)}` }] };
}

async function answer(message: any) {
  switch (message.method) {
    case 'initialize':
      return { protocolVersion: message.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'stub', version: '1.0.0' } };
    case 'tools/list':
      return { tools: [{ name: 'stub_image', description: 'Returns a fixture image.', inputSchema: { type: 'object', properties: {} } }] };
    case 'tools/call':
      return result();
    default:
      return {};
  }
}

let buffer = '';
for await (const chunk of Bun.stdin.stream()) {
  buffer += new TextDecoder().decode(chunk);
  let end;
  while ((end = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, end).trim();
    buffer = buffer.slice(end + 1);
    if (!line) continue;
    const message = JSON.parse(line);
    if (message.id === undefined) continue;
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: await answer(message) }) + '\n');
  }
}
