#!/usr/bin/env node
// Regenerates switchboard's /config options (plugin.json userConfig) from its model and worker registry.
import { readFileSync, writeFileSync } from 'node:fs';
import { GPT_EFFORTS, LABELS, OPENAI_WORKERS } from '../plugins/switchboard/src/providers/codex/models.ts';
import { DEEPSEEK } from '../plugins/switchboard/src/providers/opencode/models.ts';

const manifestPath = new URL('../plugins/switchboard/.claude-plugin/plugin.json', import.meta.url);
const manifest = JSON.parse(readFileSync(manifestPath));

const userConfig = {
  fast: {
    type: 'boolean',
    title: 'Fast mode for Sol, Terra and Luna (uses more Codex allowance; never Astra)',
    description: '',
    default: false,
  },
};
userConfig.gpt_effort = {
  type: 'string',
  title: 'GPT effort for Sol, Astra, Terra and Luna subagents',
  description: 'session follows the session effort.',
  options: [...GPT_EFFORTS],
  default: 'session',
};
for (const [name, { model }] of Object.entries(OPENAI_WORKERS)) {
  userConfig[name] = {
    type: 'boolean',
    title: `Show ${LABELS[model]} subagent`,
    // The manifest requires a description; blank hides it in the config form.
    description: '',
    default: true,
  };
}

// The launcher shows deepseek only when it also finds a Zen key.
userConfig[DEEPSEEK.worker] = {
  type: 'boolean',
  title: 'Show DeepSeek subagent (needs a Zen key)',
  description: '',
  default: true,
};

userConfig.claudeai_connectors_dirs = {
  type: 'string',
  title: 'Dirs where claude.ai connectors load (comma-separated, ~ allowed); off everywhere else',
  description: '',
  default: '',
};

userConfig.codex_proxy_url = {
  type: 'string',
  title: 'CLIProxyAPI base URL for Codex traffic, e.g. http://127.0.0.1:8317/v1 (blank: direct)',
  description: '',
  default: '',
};
userConfig.codex_proxy_key = {
  type: 'string',
  title: 'CLIProxyAPI API key',
  description: '',
  default: '',
};

manifest.userConfig = userConfig;
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`switchboard userConfig: ${Object.keys(userConfig).length} options`);
