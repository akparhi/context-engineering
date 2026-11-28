import { expect, test } from "bun:test";
import { check } from "../../check.ts";
import grant from "../../types/grant.ts";
import { artifactFile, fixtureData } from "../helpers.ts";

test("the fixture's grant parses unchanged and checks clean", async () => {
  const { allow, ask, clearance } = fixtureData("grant");
  expect(grant.schema.parse({ allow, ask, clearance })).toEqual({ allow, ask, clearance });
  const report = await check(artifactFile("grant", { allow, ask, clearance }));
  expect([...report.errors, ...report.warnings]).toEqual([]);
});
