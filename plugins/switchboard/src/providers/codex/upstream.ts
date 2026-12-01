import type { GatewayFetch } from '../../gateway/fetch.ts';
import { codexRequest } from './auth.ts';

const DIRECT = 'https://chatgpt.com/backend-api/codex';

/** A CLIProxyAPI-style OpenAI endpoint: base like http://127.0.0.1:8317/v1, Bearer key. */
export interface CodexProxy {
  url: string;
  key: string;
}

export interface CodexUpstream {
  authFile: string;
  proxy?: CodexProxy;
  fetchImpl?: GatewayFetch;
}

/** Send to a Codex backend path ('/responses', '/models?client_version=...').
 *  Proxy first when configured; direct ChatGPT login when the proxy cannot be reached. */
export async function codexFetch(
  { authFile, proxy, fetchImpl = fetch as GatewayFetch }: CodexUpstream,
  pathAndQuery: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal },
): Promise<Response> {
  if (proxy) {
    try {
      return await fetchImpl(proxy.url + pathAndQuery, {
        ...init,
        headers: { ...init.headers, authorization: `Bearer ${proxy.key}` },
        redirect: 'error',
      });
    } catch {
      // Only an unreachable proxy falls back (an HTTP answer may mean the request ran); codexRequest rejects an aborted caller.
    }
  }
  return codexRequest(authFile, init.signal, (auth) =>
    fetchImpl(DIRECT + pathAndQuery, { ...init, headers: { ...init.headers, ...auth }, redirect: 'error' }),
  );
}

/** Launch-time probe: the proxy when it answers `/models` with 2xx, else undefined. */
export async function reachableProxy(
  proxy: CodexProxy,
  fetchImpl: GatewayFetch = fetch as GatewayFetch,
): Promise<CodexProxy | undefined> {
  try {
    const response = await fetchImpl(`${proxy.url}/models`, {
      method: 'GET',
      headers: { authorization: `Bearer ${proxy.key}` },
      signal: AbortSignal.timeout(2000),
      redirect: 'error',
    });
    await response.body?.cancel();
    return response.ok ? proxy : undefined;
  } catch {
    return undefined;
  }
}
