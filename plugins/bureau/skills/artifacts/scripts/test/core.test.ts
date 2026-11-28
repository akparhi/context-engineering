import { expect, test } from "bun:test";
import { readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { check } from "../check.ts";
import { artifactReader, FileRef } from "../fileref.ts";
import { TYPES } from "../registry.ts";
import { artifactFile, FIXTURES, tempDir } from "./helpers.ts";

const cli = (...args: string[]) => {
  const run = Bun.spawnSync([process.execPath, join(import.meta.dir, "../artifacts"), ...args]);
  return { code: run.exitCode, out: run.stdout.toString(), err: run.stderr.toString() };
};

test("a file path that leaves the artifact's folder is not a FileRef", () => {
  for (const path of ["../plan.md", "design/../../x.sql", "/etc/passwd", "plan.md#Scope", ""]) expect(FileRef.safeParse(path).success).toBe(false);
  expect(FileRef.safeParse("design/schema.dbml").success).toBe(true);
});

test("a symlink that points outside the artifact's folder reads as missing", () => {
  const outside = tempDir({ "secret.md": "outside" });
  const dir = tempDir({});
  symlinkSync(join(outside, "secret.md"), join(dir, "linked.md"));
  expect(artifactReader(dir)("linked.md")).toBeNull();
});

test("--help prints usage and exits 0, on the bare command and after check; no command is a usage error", () => {
  expect(cli("--help")).toMatchObject({ code: 0, out: expect.stringMatching(/^usage: artifacts check <file> /) });
  expect(cli("check", "--help")).toMatchObject({ code: 0, out: expect.stringMatching(/^usage: artifacts check <file> /) });
  expect(cli()).toMatchObject({ code: 2, out: "", err: expect.stringContaining("usage: artifacts check") });
});

test("check on a folder is a usage error", () => {
  expect(cli("check", FIXTURES)).toMatchObject({ code: 2, out: "", err: expect.stringContaining("usage: artifacts check <file>") });
});

test("check exits 0 when every finding is a warning, and 1 when one is an error", () => {
  const component = { id: "a", name: "A", role: "component", does: "A", mark: "new" };
  const warned = cli("check", artifactFile("components", { components: [component] }));
  expect(warned).toMatchObject({ code: 0, out: expect.stringContaining("warn  trace: trace hole: component A serves no requirement\n0 errors, 1 warning\n") });
  const failed = cli("check", artifactFile("components", { components: [component, component] }));
  expect(failed).toMatchObject({ code: 1, out: expect.stringMatching(/\n1 error, 2 warnings\n$/) });
});

test("a ref that names a folder is a missing file, not a crash", () => {
  const file = join(tempDir({ "prose.json": { type: "prose", v: 1, src: "content" }, "content/inside.md": "text" }), "prose.json");
  expect(cli("check", file)).toMatchObject({ code: 1, err: "", out: expect.stringContaining("error file: content does not exist inside the artifact's folder") });
});

test("each fixture artifact checks with no error, and the fixtures hold one artifact of every type", async () => {
  const files = readdirSync(FIXTURES).filter((file) => file.endsWith(".json"));
  for (const file of files) expect({ file, errors: (await check(join(FIXTURES, file))).errors }).toEqual({ file, errors: [] });
  const types = files.map((file) => JSON.parse(readFileSync(join(FIXTURES, file), "utf8")).type);
  expect(types.sort()).toEqual(Object.keys(TYPES).sort());
});
