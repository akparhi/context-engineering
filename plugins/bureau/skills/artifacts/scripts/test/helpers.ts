import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** The skill's fixtures: one artifact of every type, beside the files they name. */
export const FIXTURES = join(import.meta.dir, "../../fixtures");

/** The data of one fixture artifact, without `type` and `v`. */
export function fixtureData(type: string) {
  const { type: _, v: __, ...data } = JSON.parse(readFileSync(join(FIXTURES, `${type}.json`), "utf8"));
  return data;
}

/** A new folder in the temp dir. A string is written as is, any other value as JSON. */
export function tempDir(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "artifacts-"));
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), typeof value === "string" ? value : JSON.stringify(value));
  }
  return dir;
}

/** Writes one artifact, beside `files`, to a new temp folder and returns its path. */
export const artifactFile = (type: string, data: object, files: Record<string, unknown> = {}) =>
  join(tempDir({ ...files, "artifact.json": { type, v: 1, ...data } }), "artifact.json");
