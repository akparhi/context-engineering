import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import test from 'node:test';
import type { GatewayFetch } from '../src/gateway/fetch.ts';
import { codexFetch, reachableProxy } from '../src/providers/codex/upstream.ts';
import { removeTemporary } from './temporary.ts';

const proxy = { url: 'http://127.0.0.1:8317/v1', key: 'proxy-key' };
const DIRECT = 'https://chatgpt.com/backend-api/codex';

async function authFile(t: TestContext) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'codex-upstream-'));
  t.after(() => removeTemporary(dir));
  const file = path.join(dir, 'auth.json');
  await writeFile(
    file,
    JSON.stringify({ auth_mode: 'chatgpt', tokens: { access_token: 'login-token', account_id: 'acct' } }),
  );
  return file;
}

function recorder(answer: (url: string) => Response | Promise<Response>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchImpl: GatewayFetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    return answer(url);
  };
  return { calls, fetchImpl };
}

const post = (signal = new AbortController().signal) => ({
  method: 'POST',
  headers: { originator: 'cc_multi_native' },
  body: '{}',
  signal,
});

test('a configured proxy receives the request with its Bearer key and no ChatGPT account', async (t) => {
  const { calls, fetchImpl } = recorder(() => new Response('ok'));
  const response = await codexFetch({ authFile: await authFile(t), proxy, fetchImpl }, '/responses', post());
  assert.equal(await response.text(), 'ok');
  assert.deepEqual(calls, [
    {
      url: 'http://127.0.0.1:8317/v1/responses',
      headers: { originator: 'cc_multi_native', authorization: 'Bearer proxy-key' },
    },
  ]);
});

test('an unreachable proxy falls back to the direct ChatGPT login', async (t) => {
  const { calls, fetchImpl } = recorder((url) => {
    if (url.startsWith(proxy.url)) throw new TypeError('fetch failed');
    return new Response('direct');
  });
  const response = await codexFetch({ authFile: await authFile(t), proxy, fetchImpl }, '/responses', post());
  assert.equal(await response.text(), 'direct');
  assert.deepEqual(calls.at(-1), {
    url: `${DIRECT}/responses`,
    headers: {
      originator: 'cc_multi_native',
      authorization: 'Bearer login-token',
      'chatgpt-account-id': 'acct',
    },
  });
});

test('a proxy HTTP error surfaces without a direct retry', async (t) => {
  const { calls, fetchImpl } = recorder(() => new Response('boom', { status: 500 }));
  const response = await codexFetch({ authFile: await authFile(t), proxy, fetchImpl }, '/responses', post());
  assert.equal(response.status, 500);
  assert.deepEqual(calls.map((call) => call.url), ['http://127.0.0.1:8317/v1/responses']);
});

test('an aborted caller does not fall back to direct', async (t) => {
  const abort = new AbortController();
  const { calls, fetchImpl } = recorder(() => {
    abort.abort();
    throw new DOMException('aborted', 'AbortError');
  });
  await assert.rejects(
    codexFetch({ authFile: await authFile(t), proxy, fetchImpl }, '/responses', post(abort.signal)),
    { name: 'AbortError' },
  );
  assert.equal(calls.length, 1);
});

test('the launch probe keeps the proxy only when /models answers 2xx', async () => {
  const probe = (answer: () => Response) => reachableProxy(proxy, recorder(answer).fetchImpl);
  assert.deepEqual(await probe(() => Response.json({ data: [] })), proxy);
  assert.equal(await probe(() => new Response('', { status: 401 })), undefined);
  assert.equal(
    await probe(() => {
      throw new TypeError('ECONNREFUSED');
    }),
    undefined,
  );
});
