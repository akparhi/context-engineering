import { expect, test } from "bun:test";
import { check } from "../../check.ts";
import { artifactFile } from "../helpers.ts";

async function findings(data: object, files: Record<string, string> = {}) {
  const report = await check(artifactFile("prose", data, files));
  return [...report.errors, ...report.warnings].map((f) => `${f.rule}: ${f.message}`);
}

const TEST_PLAN = "# Test plan\n\n## Desk\n\nScan a returned copy.\nSee the slip print.\n";

test("prose names a file, or a section of it, that must exist", async () => {
  expect(await findings({ src: "test-plan.md" }, { "test-plan.md": TEST_PLAN })).toEqual([]);
  expect(await findings({ src: "test-plan.md", heading: "Desk" }, { "test-plan.md": TEST_PLAN })).toEqual([]);
  expect(await findings({ src: "test-plan.md", heading: "Gone" }, { "test-plan.md": TEST_PLAN })).toEqual(['file: test-plan.md has no heading "Gone"']);
  expect(await findings({ src: "test-plan.md" })).toEqual(["file: test-plan.md does not exist inside the artifact's folder"]);
});
