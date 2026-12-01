#!/usr/bin/env node
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createOpenAIApproval, discoverOpenAIReviewer } from './providers/codex/approval.ts';
import { readCodexAuth } from './providers/codex/auth.ts';
import {
  DESCRIPTIONS,
  enabledWorkers,
  fastMode,
  LABELS,
  MODELS,
  modelProvider,
  openaiSlug,
  type PluginOptions,
} from './providers/codex/models.ts';
import type { Effort } from './providers/codex/responses.ts';
import { type CodexProxy, reachableProxy } from './providers/codex/upstream.ts';
import { readZenKey } from './providers/opencode/auth.ts';
import { DEEPSEEK } from './providers/opencode/models.ts';
import {
  loadWorkerPermissions,
  type PluginPermissionInventory,
  pluginPermissions,
} from './gateway/agent-definitions.ts';
import { executableInvocation, resolveExecutable } from './gateway/executable.ts';
import { ModBridge } from './gateway/mod-bridge.ts';
import { PermissionModes } from './gateway/mode-hook.ts';
import { hookCommand } from './gateway/permission-hook.ts';
import { ReceiptLedger } from './gateway/receipts.ts';
import type { GatewayEvent } from './gateway/server.ts';
import { createNativeGateway } from './gateway/server.ts';

import { providerSelection } from './install/plugins.ts';
import { run } from './install/process.ts';

/** Switchboard-routed IDs: `switchboard/<provider>/<model>` or a bare OpenAI alias. */
function isExternalModel(model: string | undefined): boolean {
  return model !== undefined && (model.startsWith('switchboard/') || openaiSlug(nativeSpelling(model) ?? model) !== undefined);
}

/** Warn about a pre-alias `switchboard/openai/<slug>` ID, naming its alias (the slug's trailing `-<alias>`). */
function warnRetiredOpenAiId(source: string, model: string): void {
  const alias = Object.keys(MODELS).find((name) => model.endsWith(`-${name}`));
  console.error(
    `${source}: ${model} is retired${alias ? `; use ${alias}` : ''}. Ignoring it; re-run /switchboard:setup --models to update saved selections.`,
  );
}

function nativeSpelling(model: string | undefined): string | undefined {
  return model?.replace(/\[1m\]$/i, '');
}

const enabledProviders = providerSelection(process.env.SWITCHBOARD_ENABLED_PROVIDERS);
const providerEnabled = (provider: string) =>
  enabledProviders?.some((name) => name === provider) ?? true;
const claudeExecutable = process.env.SWITCHBOARD_REAL_CLAUDE;

/**
 * Claude Code requires a non-empty subagent prompt. Workers get no behavioral rules here;
 * provider profiles and Claude's native subagent prompt govern them.
 */
const WORKER_PROMPT = 'Complete the delegated task.';
// Agent: workers are leaves, no nested delegation. The rest are claude.ai account services a worker has no business calling.
const WORKER_DISALLOWED_TOOLS = ['Agent', 'DesignSync', 'RemoteTrigger', 'ShareOnboardingGuide', 'ReportFindings'];

/** One `--agents` entry: an external worker using Claude Code's native tools. */
interface AgentDefinition {
  description: string;
  prompt: string;
  model: string;
  disallowedTools: string[];
  effort?: Effort;
}

/** One `/model` entry the launched session offers. */
interface ModelOption {
  behavesAs?: string;
  model: string;
  label: string;
  description: string;
}

interface LaunchSettings {
  modelPicker: { options: ModelOption[] };
  permissions?: Record<string, unknown>;
  env?: Record<string, string>;
  [key: string]: unknown;
}

async function main() {
  const args = process.argv.slice(2);
  await handleCommand(args[0]);
  if (args[0] === '--') {
    args.shift();
  }
  if (await hooksDisabledByCaller(args)) {
    if (isExternalModel(explicitModel(args))) {
      throw new Error('Switchboard models need hooks; remove disableAllHooks from --settings.');
    }
    process.exitCode = await run(
      resolveExecutable('claude', {
        platform: process.platform,
        env: process.env,
        configuredPath: claudeExecutable,
      }),
      args,
    );
    return;
  }
  validateSessionLaunch(args);
  const pluginInventory = await pluginPermissions(process.cwd(), args);
  const pluginRoot = await findPluginRoot(fileURLToPath(import.meta.url));
  await assertFunctionHooksSupported();
  const anthropic = await anthropicSignedIn();
  const authFile = path.join(
    process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
    'auth.json',
  );
  const options = await pluginOptions();
  const { codexSignedIn, openaiReview, codexProxy } = await discoverOpenAI(authFile, options);
  const token = randomBytes(32).toString('hex');
  const zenKey = await discoverZen(options);
  const settings = pickerSettings(codexSignedIn);
  const defaultModels = settings.modelPicker.options.map((option) => option.model);
  await mergeSettings(args, settings);
  const native = await nativeSettings(args);
  // Claude's own precedence: flag settings over native settings over the process env.
  const claudeEnv: NodeJS.ProcessEnv = { ...process.env, ...native.env, ...settings.env };
  // The supervisor does not transfer --agents or our session-local gateway env,
  // and can outlive the child whose exit releases settingsDir and the gateway.
  // Keep ordinary background subagent tasks available within this owned session.
  settings.disableAgentView = true;
  if (!connectorsAllowed(options, process.cwd())) {
    settings.disableClaudeAiConnectors ??= true;
  }
  filterPicker(settings, process.env.SWITCHBOARD_MODELS, defaultModels);
  const callerSettings = structuredClone(settings);
  const agents = workerDefinitions(
    codexSignedIn,
    settings.modelPicker.options.map((option) => option.model),
    options,
    Boolean(zenKey),
  );
  const modBridge = new ModBridge();
  const settingsDir = await mkdtemp(path.join(os.tmpdir(), 'switchboard-native-settings-'));
  const callerSettingsFile = path.join(settingsDir, 'caller-settings.json');
  await writeFile(callerSettingsFile, JSON.stringify(callerSettings), { mode: 0o600 });
  const permissionModes = new PermissionModes(
    (cwd) =>
      loadWorkerPermissions(
        cwd,
        agents,
        [...args, '--settings', callerSettingsFile],
        pluginInventory,
      ),
    async (_cwd) => ({}),
  );
  await permissionModes.precompute(process.cwd());
  const { approvalBridge, approvalProviders } = await discoverApprovals(authFile, openaiReview, codexProxy);
  const receipts = new ReceiptLedger({
    file: process.env.SWITCHBOARD_RECEIPTS_FILE
      ? path.resolve(process.env.SWITCHBOARD_RECEIPTS_FILE)
      : undefined,
    onError: (error) => {
      process.stderr.write(`[native] receipt not written: ${String(error)}\n`);
    },
  });
  const server = createNativeGateway({
    receipts,
    token,
    enabledProviders,
    authFile,
    codexProxy,
    modBridge,
    zen: zenKey ? { apiKey: zenKey } : undefined,
    fast: fastMode(options),
    permissionModes,
    approvalBridge,
    approvalProviders,
    blockAnthropic: !anthropic,
    anthropicUrl: claudeEnv.ANTHROPIC_BASE_URL || undefined,
    guardAuto: true,
    onEvent: traceEvent,
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Gateway did not bind a local port.');
  }
  const settingsFile = path.join(settingsDir, 'settings.json');
  const { selectedModel, modelArgument } = initialSelection(args, settings, anthropic, native.model);
  if (modelArgument) {
    applyModelArgument(args, modelArgument);
  }
  configureApproval(settings, approvalProviders, selectedModel, anthropic);
  const childEnvironment = gatewayEnvironment(
    address.port,
    token,
    anthropic,
    claudeEnv.ANTHROPIC_CUSTOM_HEADERS,
  );
  // Native settings `env` outranks the inherited process env, so name the gateway in flag settings.
  settings.env = {
    ...settings.env,
    ANTHROPIC_BASE_URL: childEnvironment.ANTHROPIC_BASE_URL,
    ANTHROPIC_CUSTOM_HEADERS: childEnvironment.ANTHROPIC_CUSTOM_HEADERS,
  };
  await writeFile(settingsFile, JSON.stringify(settings), { mode: 0o600 });
  const definitions = JSON.stringify(agents);
  const claudePath = resolveExecutable('claude', {
    configuredPath: claudeExecutable,
    env: childEnvironment,
  });
  const childArguments = launcherArguments(
    args,
    settingsFile,
    definitions,
    pluginInventory,
    pluginRoot,
  );
  const childInvocation = executableInvocation(
    claudePath,
    childArguments,
    process.platform,
    childEnvironment,
  );
  try {
    checkLauncherArgumentLimit(agents, childInvocation, claudePath, process.platform);
  } catch (error) {
    server.close();
    receipts.finishAll();
    await receipts.drain();
    await rm(settingsDir, { recursive: true, force: true });
    throw error;
  }
  const ready = awaitModSessionStart();
  // Not detached: Claude must stay in the terminal's foreground group to receive SIGWINCH.
  const child = spawn(childInvocation.command, childInvocation.args, {
    stdio: 'inherit',
    env: childEnvironment,
    ...childInvocation.options,
  });
  const shutdown = async () => {
    server.closeAllConnections();
    server.close();
    receipts.finishAll();
    await receipts.drain();
    await rm(settingsDir, { recursive: true, force: true });
  };
  try {
    await ready;
  } catch (error) {
    child.kill();
    await shutdown();
    throw error;
  }
  child.once('error', (error) => {
    console.error(error.message);
    void shutdown().finally(() => process.exit(1));
  });
  child.once('exit', (code) => {
    void shutdown().finally(() => process.exit(code ?? 1));
  });
  if (process.platform === 'win32') {
    // Windows console control events do not provide POSIX process groups. Claude's
    // child owns Ctrl+C handling; forward termination explicitly to its process tree.
    process.on('SIGTERM', () => child.kill('SIGTERM'));
    process.on('SIGINT', () => {});
  } else {
    process.on('SIGTERM', () => child.kill('SIGTERM'));
    // Unix foreground terminals deliver SIGINT to both processes; Claude owns its
    // interrupt UI, so the gateway deliberately remains alive.
    process.on('SIGINT', () => {});
  }
}

/**
 * Claude's plugin cache may be a symlink to a checkout. Node resolves the entry
 * module to its real path, so compare real paths rather than the argv spelling.
 */
function isEntryModule(argument: string | undefined): boolean {
  if (!argument) {
    return false;
  }
  const entry = fileURLToPath(import.meta.url);
  const resolved = path.resolve(argument);
  if (resolved === entry) {
    return true;
  }
  try {
    return realpathSync(resolved) === realpathSync(entry);
  } catch {
    return false;
  }
}

if (isEntryModule(process.argv[1])) {
  void main().catch((error) => {
    console.error(`Native gateway: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}

function validateSessionLaunch(args: string[]) {
  if (
    args.some((arg) => arg === '--bg' || arg === '--background') ||
    ['attach', 'respawn'].includes(args[0] ?? '')
  ) {
    throw new Error(
      'Switchboard sessions must stay attached to their launcher. Exit and use --resume <session-id> to continue with a fresh gateway; whole-session background handoff is unsupported.',
    );
  }
  if (process.env.SWITCHBOARD_GATEWAY_TOKEN) {
    throw new Error('Already inside a Switchboard session; start switchboard from a plain shell.');
  }
  if (args.some((arg) => arg === '--agents' || arg.startsWith('--agents='))) {
    throw new Error('This launcher supplies --agents; use agent files for additional agents.');
  }
}


function recordValue(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function failedAuthProbeOutput(error: unknown): string {
  const details = recordValue(error);
  const code = details?.code;
  const stdout = details?.stdout;
  if (code === 1 && typeof stdout === 'string') {
    return stdout;
  }
  throw new Error('Claude auth status probe failed; cannot determine login state');
}

function parseAuthProbeOutput(stdout: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error('Claude auth status probe returned invalid JSON');
  }
  const details = recordValue(parsed);
  if (!details || typeof details.loggedIn !== 'boolean') {
    throw new Error('Claude auth status probe returned no boolean loggedIn field');
  }
  return details.loggedIn;
}

async function assertFunctionHooksSupported(): Promise<void> {
  let stdout: string;
  let executable = 'claude';
  try {
    executable = resolveExecutable('claude', {
      platform: process.platform,
      env: process.env,
      configuredPath: claudeExecutable,
    });
    const invocation = executableInvocation(
      executable,
      ['--version'],
      process.platform,
      process.env,
    );
    ({ stdout } = await promisify(execFile)(invocation.command, invocation.args, {
      timeout: 10000,
      maxBuffer: 65536,
      ...invocation.options,
    }));
  } catch (error) {
    const details = recordValue(error);
    const code = typeof details?.code === 'string' ? ` (${details.code})` : '';
    const firstLine = String(error).split('\n', 1)[0];
    throw new Error(
      `Claude Code 2.1.272 or newer with function hooks is required; unable to read ${executable} --version${code}: ${firstLine}.`,
      { cause: error },
    );
  }
  const match = stdout.match(/\b(\d+)\.(\d+)\.(\d+)\b/);
  if (!match || !atLeastVersion(match.slice(1).map(Number), [2, 1, 272])) {
    throw new Error('Claude Code 2.1.272 or newer with function hooks is required.');
  }
}

function claudeCommand(args: readonly string[]) {
  const environment = process.env;
  return executableInvocation(
    resolveExecutable('claude', {
      platform: process.platform,
      env: environment,
      configuredPath: claudeExecutable,
    }),
    args,
    process.platform,
    environment,
  );
}

function atLeastVersion(actual: number[], required: number[]): boolean {
  for (let index = 0; index < required.length; index++) {
    const received = actual[index] ?? 0;
    const minimum = required[index] ?? 0;
    if (received !== minimum) {
      return received > minimum;
    }
  }
  return true;
}

/**
 * Claude Code has to start, load the plugin worker and run session.start before
 * the mod can acknowledge. A cold start on Windows takes well over five seconds
 * (large binary, antivirus scan), so the wait is generous and overridable.
 */
const modSessionStartTimeoutMs = Number(process.env.SWITCHBOARD_MOD_START_TIMEOUT_MS ?? 30000);

function awaitModSessionStart(): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      process.off('switchboard-mod-session-start', ready);
      reject(
        new Error(
          'Claude Code 2.1.272 or newer with loaded function hooks is required; the Switchboard mod did not acknowledge session.start.',
        ),
      );
    }, modSessionStartTimeoutMs);
    const ready = () => {
      clearTimeout(timer);
      resolve();
    };
    process.once('switchboard-mod-session-start', ready);
  });
}

async function anthropicSignedIn(): Promise<boolean> {
  // Ask Claude, including its OS credential store and configured helpers. Never read its tokens.
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) {
    return true;
  }
  let stdout: string;
  try {
    const invocation = claudeCommand(['auth', 'status', '--json']);
    ({ stdout } = await promisify(execFile)(invocation.command, invocation.args, {
      timeout: 10000,
      maxBuffer: 65536,
      ...invocation.options,
    }));
  } catch (error) {
    stdout = failedAuthProbeOutput(error);
  }
  return parseAuthProbeOutput(stdout);
}

async function discoverOpenAI(authFile: string, options: PluginOptions) {
  if (!providerEnabled('openai')) {
    return { codexSignedIn: false, openaiReview: false };
  }
  const codexProxy = await discoverCodexProxy(options);
  const codexLogin = await readCodexAuth(authFile).then(() => true, () => false);
  const codexSignedIn = codexLogin || codexProxy !== undefined;
  if (!codexSignedIn) {
    console.error('OpenAI choices unavailable: sign in with codex login to enable them.');
  }
  let openaiReview = false;
  if (codexSignedIn && options.auto_review === true) {
    try {
      openaiReview = await discoverOpenAIReviewer(authFile, undefined, codexProxy);
    } catch {
      /* Missing capability disables auto mode; inference remains available. */
    }
    if (!openaiReview) {
      console.error('OpenAI automatic reviewer unavailable; auto mode is disabled.');
    }
  }
  return { codexSignedIn, openaiReview, codexProxy };
}

async function discoverCodexProxy(options: PluginOptions): Promise<CodexProxy | undefined> {
  const url = String(options.codex_proxy_url ?? '').trim().replace(/\/+$/, '');
  const key = String(options.codex_proxy_key ?? '').trim();
  if (!url) {
    return undefined;
  }
  const proxy = await reachableProxy({ url, key });
  if (!proxy) {
    console.error(`Codex proxy ${url} did not answer /models with codex_proxy_key; using direct Codex this session.`);
  }
  return proxy;
}

/** deepseek is optional: a broken OpenCode config must not stop the launch. */
async function discoverZen(options: PluginOptions): Promise<string | undefined> {
  if (!providerEnabled('zen') || String(options[DEEPSEEK.worker]) === 'false') {
    return undefined;
  }
  try {
    return await readZenKey();
  } catch (error) {
    console.error(`deepseek unavailable: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

export function workerDefinitions(
  codexSignedIn: boolean,
  selectedModels?: readonly string[],
  options: PluginOptions = {},
  zen = false,
) {
  const agents: Record<string, AgentDefinition> = Object.fromEntries(
    Object.entries(codexSignedIn ? enabledWorkers(options) : {}).map(([name, { model, effort }]) => [
      name,
      {
        description: `${MODELS[model]}, ${effort ?? 'session'} reasoning. Native coding, investigation, and review.`,
        prompt: WORKER_PROMPT,
        disallowedTools: WORKER_DISALLOWED_TOOLS,
        model,
        ...(effort && { effort }),
      },
    ]),
  );
  const workers = selectWorkers(agents, selectedModels);
  // deepseek has no /model row, so the picker selection never hides it; only its /config switch does.
  if (zen && String(options[DEEPSEEK.worker]) !== 'false') {
    workers[DEEPSEEK.worker] = {
      description: `${DEEPSEEK.id} on OpenCode Go, native reasoning. Reads images, not PDFs.`,
      prompt: WORKER_PROMPT,
      // Claude refuses worktrees from subagents. WebSearch runs on Codex luna, so it needs a Codex login.
      disallowedTools: [...WORKER_DISALLOWED_TOOLS, 'EnterWorktree', 'ExitWorktree', ...(codexSignedIn ? [] : ['WebSearch'])],
      model: DEEPSEEK.model,
    };
  }
  return workers;
}

function selectWorkers(
  agents: Record<string, AgentDefinition>,
  selectedModels: readonly string[] | undefined,
) {
  if (selectedModels === undefined) {
    return agents;
  }
  // Selections arrive in the picker's spelling, which may carry the context tag; native
  // model IDs never do. Compare both in the untagged spelling.
  const selected = new Set(selectedModels.map((model) => nativeSpelling(model) ?? model));
  return Object.fromEntries(
    Object.entries(agents).filter(([, worker]) =>
      selected.has(nativeSpelling(worker.model) ?? worker.model),
    ),
  );
}

interface LauncherInvocation {
  command: string;
  args: readonly string[];
  viaComSpec?: boolean;
}

export function checkLauncherArgumentLimit(
  agents: Record<string, AgentDefinition>,
  invocation: LauncherInvocation,
  executable: string,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform !== 'win32') {
    return;
  }
  const viaComSpec = invocation.viaComSpec ?? /(?:^|[\\/])cmd\.exe$/i.test(invocation.command);
  const limit = viaComSpec ? 8000 : 32000;
  const commandLine = [invocation.command, ...invocation.args].join(' ');
  if (commandLine.length <= limit) {
    return;
  }
  const providers = new Map<string, number>();
  for (const [name, agent] of Object.entries(agents)) {
    const provider = modelProvider(agent.model) ?? 'unknown';
    providers.set(
      provider,
      (providers.get(provider) ?? 0) + Buffer.byteLength(JSON.stringify({ [name]: agent })),
    );
  }
  const largest = [...providers.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([provider, bytes]) => `${provider} (${bytes} B)`)
    .join(', ');
  const shim = viaComSpec ? ' cmd.exe shim' : '';
  throw new Error(
    `Native worker registration needs ${commandLine.length.toLocaleString('en-US')} characters for ${executable}, above the Windows${shim} limit of ${limit.toLocaleString('en-US')}. Largest providers: ${largest || 'none'}. Disable providers or extra models to reduce the launcher arguments.`,
  );
}

async function mergeSettings(args: string[], settings: LaunchSettings) {
  // Keep one --settings argument, preserving explicit caller settings and our picker.
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--settings' && !args[i].startsWith('--settings=')) {
      continue;
    }
    const inline = args[i].startsWith('--settings=');
    const value = inline ? args[i].slice(11) : args[i + 1];
    if (!value) {
      throw new Error('--settings requires a JSON object or file');
    }
    const extra = await readSettings(value);
    const picker = settings.modelPicker;
    Object.assign(settings, extra);
    settings.modelPicker = {
      ...picker,
      ...extra.modelPicker,
      options: [...picker.options, ...(extra.modelPicker?.options ?? [])],
    };
    args.splice(i, inline ? 1 : 2);
    i--;
  }
}

function initialSelection(
  args: string[],
  settings: LaunchSettings,
  anthropic: boolean,
  savedModel: string | undefined,
) {
  let requested =
    explicitModel(args) ??
    process.env.ANTHROPIC_MODEL ??
    (typeof settings.model === 'string' ? settings.model : savedModel);
  if (requested?.startsWith('switchboard/openai/')) {
    warnRetiredOpenAiId('Model selection', requested);
    requested = undefined;
  }
  // With no Claude login, start on an available external model instead of Sonnet.
  const options = settings.modelPicker.options;
  const initialModel = retagSelection(requested, options);
  const defaultModel =
    process.env.SWITCHBOARD_MODELS === undefined
      ? options.find((option) => option.model === 'luna')
      : undefined;
  const fallback = anthropic ? undefined : (defaultModel ?? options[0])?.model;
  const selectedModel = initialModel ?? fallback;
  // Claude is told the model when it would otherwise choose one itself, and when retagging
  // changed the spelling: the selection Claude restores on its own carries no context tag.
  const retagged = initialModel !== requested;
  const passToClaude = selectedModel !== undefined && (initialModel === undefined || retagged);
  return { selectedModel, modelArgument: passToClaude ? selectedModel : undefined };
}

/** The last `--model` the caller spelled, in either form. */
function explicitModel(args: readonly string[]): string | undefined {
  let model: string | undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--model') {
      model = args[i + 1];
    } else if (args[i].startsWith('--model=')) {
      model = args[i].slice(8);
    }
  }
  return model;
}

/** Move a selection onto whichever spelling the picker offers: tagged, or plain once the
 * context tag is switched off. A selection that survives the opt-out keeps its own row. */
function retagSelection(
  model: string | undefined,
  options: readonly ModelOption[],
): string | undefined {
  if (model === undefined || options.some((option) => option.model === model)) {
    return model;
  }
  const native = nativeSpelling(model) ?? model;
  const rows = new Set(options.map((option) => option.model));
  const tagged = `${native}[1m]`;
  if (rows.has(tagged)) {
    return tagged;
  }
  if (rows.has(native)) {
    return native;
  }
  return model;
}

/** Replace the caller's own `--model`, so a retagged selection cannot be passed twice.
 * This walks the arguments exactly as `explicitModel` does, so both agree on which
 * occurrence is authoritative; rewriting an earlier one would leave the child on the
 * spelling the retag was meant to replace. */
function applyModelArgument(args: string[], model: string) {
  let index = -1;
  let inline = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--model') {
      index = i;
      inline = false;
    } else if (args[i].startsWith('--model=')) {
      index = i;
      inline = true;
    }
  }
  if (index === -1) {
    args.push('--model', model);
  } else if (inline) {
    args[index] = `--model=${model}`;
  } else {
    args[index + 1] = model;
  }
}

function filterPicker(
  settings: LaunchSettings,
  selection: string | undefined,
  defaultModels: readonly string[] = [],
) {
  if (selection === undefined) {
    return;
  }
  if (selection === 'all') {
    return;
  }
  const additive = selection.startsWith('+');
  const models = [
    ...new Set(
      (additive ? `${defaultModels.join(',')},${selection.slice(1)}` : selection)
        .split(',')
        .map((model) => model.trim())
        .filter(Boolean),
    ),
  ];
  const available = new Map(settings.modelPicker.options.map((option) => [option.model, option]));
  const chosen = new Set<ModelOption>();
  for (const model of models) {
    // A tagged row stays selectable by its plain provider ID and the reverse: a selection
    // saved while the tag was on must still resolve once SWITCHBOARD_DISABLE_1M_CONTEXT turns it off.
    const native = nativeSpelling(model) ?? model;
    const option = available.get(model) ?? available.get(`${native}[1m]`) ?? available.get(native);
    // Zen (subagent only) and retired providers have no picker rows; skip them in saved selections.
    if (!option && model.startsWith('switchboard/openai/')) {
      warnRetiredOpenAiId('SWITCHBOARD_MODELS', model);
      continue;
    }
    if (!option && model.startsWith('switchboard/')) {
      continue;
    }
    if (!option) {
      throw new Error(
        `SWITCHBOARD_MODELS: model is not available from a connected provider in this launcher's picker: ${model}. Add it with /switchboard:setup --models <id>.`,
      );
    }
    chosen.add(option);
  }
  settings.modelPicker.options = [...chosen];
}

function approvalProvider(model: string | undefined): 'openai' | undefined {
  if (model !== undefined && openaiSlug(nativeSpelling(model) ?? model) !== undefined) {
    return 'openai';
  }
  return undefined;
}

async function discoverApprovals(authFile: string, openaiReview: boolean, codexProxy?: CodexProxy) {
  const approvalProviders: ('openai')[] = [];
  if (openaiReview) {
    approvalProviders.push('openai');
  }
  return {
    approvalProviders,
    approvalBridge: openaiReview ? await createOpenAIApproval(authFile, process.cwd(), undefined, codexProxy) : undefined,
  };
}

function configureApproval(
  settings: LaunchSettings,
  providers: readonly ('openai')[],
  selectedModel?: string,
  anthropic = false,
) {
  const provider = approvalProvider(selectedModel);
  // Auto mode is a Claude session capability. Keep it available when Claude is
  // authenticated, even if the initial model has no external reviewer; the
  // gateway still rejects unsupported external review requests, while a later
  // switch back to Claude can use its native reviewer.
  if (!anthropic && (!provider || !providers.includes(provider))) {
    settings.permissions = { ...settings.permissions, disableAutoMode: 'disable' };
  }
  // Observe tool workspace information for reviewer attribution. This hook never
  // vetoes execution; Claude's checks and the actual reviewer request decide.
  const command = hookCommand(new URL('./gateway/permission-hook.ts', import.meta.url));
  const hooks = settings.hooks as Record<string, unknown[]> | undefined;
  settings.hooks = {
    ...hooks,
    PreToolUse: [
      ...(hooks?.PreToolUse ?? []),
      { hooks: [{ type: 'command', command, timeout: 10 }] },
    ],
  };
}

async function handleCommand(command?: string) {
  if (command === '--help') {
    console.log(
      'Usage: bun src/launcher.ts [-- <claude arguments>]\nLaunch Claude with external models and native coding workers.\nSWITCHBOARD_MODELS: comma-separated full model IDs to show in /model (unset: defaults; empty: hide external rows)',
    );
    process.exit(0);
  }
}

/** With hooks off the mod never acknowledges session.start, so such callers (T3 Code's
 * health and title probes) run on the real executable. Later --settings win, as in mergeSettings. */
async function hooksDisabledByCaller(args: readonly string[]): Promise<boolean> {
  let disabled = false;
  for (let i = 0; i < args.length; i++) {
    const inline = args[i].startsWith('--settings=');
    if (args[i] !== '--settings' && !inline) {
      continue;
    }
    const value = inline ? args[i].slice(11) : args[i + 1];
    if (!value) {
      continue;
    }
    const extra = await readSettings(value);
    if ('disableAllHooks' in extra) {
      disabled = extra.disableAllHooks === true;
    }
  }
  return disabled;
}

async function readSettings(value: string) {
  const extra = JSON.parse(
    value.trimStart().startsWith('{') ? value : await readFile(value, 'utf8'),
  );
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) {
    throw new Error('Invalid --settings object');
  }
  return extra;
}

function userSettingsFile() {
  return path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
}

/** Claude stores `/config` values in user settings, but only hands them to plugin processes it starts. */
async function pluginOptions(): Promise<PluginOptions> {
  try {
    const settings = JSON.parse(await readFile(userSettingsFile(), 'utf8'));
    const options = settings?.pluginConfigs?.['switchboard@akparhi']?.options;
    return typeof options === 'object' && options !== null ? options : {};
  } catch {
    return {};
  }
}

/** claude.ai connectors stay off unless cwd sits under a `claudeai_connectors_dirs` entry. */
export function connectorsAllowed(options: PluginOptions, cwd: string): boolean {
  return String(options.claudeai_connectors_dirs ?? '')
    .split(',')
    .map((dir) => dir.trim().replace(/^~(?=$|[\\/])/, os.homedir()))
    .some((dir) => dir !== '' && (cwd === dir || cwd.startsWith(path.join(dir, path.sep))));
}

/** The user, project and local settings Claude would merge, limited to what the launcher reads. */
async function nativeSettings(args: string[]) {
  let model: string | undefined;
  let env: Record<string, string> = {};
  const sourcesIndex = args.lastIndexOf('--setting-sources');
  const sources = (
    args.findLast((arg) => arg.startsWith('--setting-sources='))?.slice(18) ??
    (sourcesIndex >= 0 ? args[sourcesIndex + 1] : 'user,project,local')
  ).split(',');
  for (const [source, filename] of [
    ['user', userSettingsFile()],
    ['project', path.join(process.cwd(), '.claude', 'settings.json')],
    ['local', path.join(process.cwd(), '.claude', 'settings.local.json')],
  ] as const) {
    if (!sources.includes(source)) {
      continue;
    }
    try {
      const value = JSON.parse(await readFile(filename, 'utf8'));
      if (typeof value.model === 'string') {
        model = value.model;
      }
      env = { ...env, ...value.env };
    } catch {
      /* Claude handles missing or invalid native settings itself. */
    }
  }
  return { model, env };
}

/** Client compatibility only, not provider equivalence. This profile defaults to 200K
 * in Claude 2.1.267; newer xhigh profiles imply native 1M and are deliberately not used.
 * Provider validation remains authoritative for every requested effort value. */
const PICKER_PROFILE = 'claude-sonnet-4-6';

function pickerSettings(codexSignedIn: boolean) {
  const settings: LaunchSettings = {
    modelPicker: {
      options: Object.keys(codexSignedIn ? MODELS : {}).map((model) => ({
        model,
        label: LABELS[model] ?? model,
        description: `OpenAI · GPT-${MODELS[model as keyof typeof MODELS].split('-')[1]} ${LABELS[model]} · ${DESCRIPTIONS[model]}`,
        behavesAs: PICKER_PROFILE,
      })),
    },
  };
  return settings;
}

/**
 * CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC also blocks the plugin worker's
 * loopback call to this gateway, which the Mods control plane requires. Keep
 * the user's intent (no updater, telemetry or error reports) with the narrower
 * flags instead of silently running without the mod.
 */
function translateTrafficPolicy(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC === undefined) {
    return env;
  }
  const { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: _flag, ...rest } = env;
  process.stderr.write(
    'Switchboard: CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC would block the local gateway; using DISABLE_AUTOUPDATER, DISABLE_TELEMETRY, DISABLE_ERROR_REPORTING and DISABLE_BUG_COMMAND instead.\n',
  );
  return {
    ...rest,
    DISABLE_AUTOUPDATER: '1',
    DISABLE_TELEMETRY: '1',
    DISABLE_ERROR_REPORTING: '1',
    DISABLE_BUG_COMMAND: '1',
  };
}

function gatewayEnvironment(
  port: number,
  token: string,
  anthropic: boolean,
  customHeaders: string | undefined,
) {
  const env = translateTrafficPolicy({ ...process.env });
  delete env.OPENCODE_API_KEY;
  return {
    ...env,
    CLAUDE_CODE_DISABLE_AGENT_VIEW: '1',
    // Native runs and extended OpenAI reasoning can outlive Claude's default
    // API timer; preserve explicit user limits.
    API_TIMEOUT_MS: process.env.API_TIMEOUT_MS ?? '2147483647',
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
    // A custom base URL disables Claude's on-demand tool loading unless opted in.
    // We forward Claude tool references; preserve an explicit user preference.
    ENABLE_TOOL_SEARCH: process.env.ENABLE_TOOL_SEARCH ?? 'auto',
    SWITCHBOARD_GATEWAY_TOKEN: token,
    SWITCHBOARD_OPENAI_MODELS: Object.keys(MODELS).join(','),
    CLAUDE_CODE_ENABLE_FUNCTION_HOOKS: '1',
    SWITCHBOARD_MOD_GATEWAY_URL: `http://127.0.0.1:${port}`,
    ...(!anthropic ? { ANTHROPIC_AUTH_TOKEN: token } : {}),
    ANTHROPIC_CUSTOM_HEADERS: [
      customHeaders,
      `x-switchboard-gateway-token: ${token}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

function traceEvent(event: GatewayEvent) {
  if (process.env.SWITCHBOARD_NATIVE_TRACE === '1') {
    process.stderr.write(`[native] ${JSON.stringify(event)}\n`);
  }
}


async function findPluginRoot(file: string): Promise<string> {
  for (let directory = path.dirname(path.resolve(file)); ; directory = path.dirname(directory)) {
    try {
      await stat(path.join(directory, '.claude-plugin', 'plugin.json'));
      return directory;
    } catch {
      const parent = path.dirname(directory);
      if (parent === directory) {
        throw new Error(`Could not find the Switchboard plugin root above ${file}`);
      }
    }
  }
}

function hasPluginDirectory(args: readonly string[]): boolean {
  return args.some((arg) => arg === '--plugin-dir' || arg.startsWith('--plugin-dir='));
}

function launcherArguments(
  args: readonly string[],
  settingsFile: string,
  definitions: string,
  inventory: PluginPermissionInventory,
  pluginRoot: string,
): string[] {
  const pluginDirectory =
    !hasPluginDirectory(args) && (!inventory.switchboardEnabled || hasEmptySettingSources(args))
      ? ['--plugin-dir', pluginRoot]
      : [];
  return ['--settings', settingsFile, '--agents', definitions, ...args, ...pluginDirectory];
}

function hasEmptySettingSources(args: readonly string[]): boolean {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--setting-sources' && args[index + 1] === '') {
      return true;
    }
    if (arg === '--setting-sources=') {
      return true;
    }
  }
  return false;
}
