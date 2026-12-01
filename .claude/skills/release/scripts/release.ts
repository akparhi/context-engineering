#!/usr/bin/env bun
// Keeps each plugin's version in step across the marketplace and its manifests.
//
//   bun release.ts check                   exit 1 if any plugin disagrees
//   bun release.ts bump <plugin> <x.y.z>   write the new version everywhere it is kept

const root = (await Bun.$`git rev-parse --show-toplevel`.text()).trim();
const marketplacePath = `${root}/.claude-plugin/marketplace.json`;

type Entry = { name: string; source: string; version: string };

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const readJson = (path: string) => Bun.file(path).json();
const writeJson = (path: string, value: unknown) =>
  Bun.write(path, JSON.stringify(value, null, 2) + "\n");

async function check() {
  const market = await readJson(marketplacePath);
  const problems: string[] = [];
  for (const entry of market.plugins as Entry[]) {
    const manifest = await readJson(`${root}/${entry.source}/.claude-plugin/plugin.json`);
    if (manifest.version !== entry.version) {
      problems.push(`${entry.name}: marketplace ${entry.version}, plugin.json ${manifest.version}`);
    }
  }
  if (problems.length) fail(problems.join("\n"));
  console.log("versions in sync");
}

// package.json is bumped only when it already tracked the plugin version.
// Some plugins keep a package.json at a different version; those are left alone.
async function bump(name: string, next: string) {
  if (!/^\d+\.\d+\.\d+$/.test(next)) fail(`version must be x.y.z: ${next}`);

  const market = await readJson(marketplacePath);
  const entry = (market.plugins as Entry[]).find((p) => p.name === name);
  if (!entry) fail(`no plugin "${name}" in marketplace.json`);
  const previous = entry.version;
  if (previous === next) fail(`${name} is already ${next}`);

  const dir = `${root}/${entry.source}`;
  const manifestPath = `${dir}/.claude-plugin/plugin.json`;
  const manifest = await readJson(manifestPath);
  if (manifest.version !== entry.version) {
    fail(`${name} is out of sync before the bump. Run check.`);
  }

  const written = [manifestPath];
  manifest.version = next;
  await writeJson(manifestPath, manifest);

  const pkgPath = `${dir}/package.json`;
  if (await Bun.file(pkgPath).exists()) {
    const pkg = await readJson(pkgPath);
    if (pkg.version === entry.version) {
      pkg.version = next;
      await writeJson(pkgPath, pkg);
      written.push(pkgPath);
    }
  }

  entry.version = next;
  await writeJson(marketplacePath, market);
  written.push(marketplacePath);

  console.log(`${name} ${previous} -> ${next}`);
  for (const path of written) console.log(`wrote ${path.slice(root.length + 1)}`);
}

const [command, ...args] = process.argv.slice(2);
if (command === "check" && args.length === 0) await check();
else if (command === "bump" && args.length === 2) await bump(args[0], args[1]);
else fail("usage: release.ts check | release.ts bump <plugin> <x.y.z>");
