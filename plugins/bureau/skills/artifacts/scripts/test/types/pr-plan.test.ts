import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { check } from "../../check.ts";
import prPlan from "../../types/pr-plan.ts";
import { artifactFile, FIXTURES, fixtureData } from "../helpers.ts";

const PLAN_MD = readFileSync(join(FIXTURES, "plan.md"), "utf8");

const DATA = fixtureData("pr-plan");

async function findings(data: unknown) {
  const report = await check(artifactFile("pr-plan", data as object, { "plan.md": PLAN_MD }));
  return [...report.errors, ...report.warnings].map((f) => `${f.rule}: ${f.message}`);
}

const pr = (id: string, steps: string[], by = "human") => ({ id, title: id, repo: "shelf-api", branch: `b-${id}`, from: "develop",
  into: "develop", steps, review: "A maintainer reviews it.", merge: { by, why: "because" }, evidence: [] });

test("the fixture's units, with their headings and merge order, parse with its pull requests and pass every rule", async () => {
  expect(DATA.units.some((u: object) => "mergesAfter" in u && "heading" in u)).toBe(true);
  expect<unknown>(prPlan.schema.parse(DATA)).toEqual(DATA);
  expect(await findings(DATA)).toEqual([]);
});

test("pull requests name units and pull requests that exist, and every unit ships in one", async () => {
  const data = { units: [{ id: "U1", title: "Table" }, { id: "U2", title: "Endpoints" }], prs: [{ ...pr("P1", ["U1", "U9"]), after: ["P0"] }] };
  expect(await findings(data)).toEqual([
    "ref: PR P1: PR P0 does not exist",
    "ref: PR P1: unit U9 does not exist",
    "ref: unit U2 ships in no pull request. Name it in a pull request's steps",
  ]);
});

test("pull requests that merge after each other fail the order rule", async () => {
  const units = [{ id: "U1", title: "Table" }, { id: "U2", title: "Endpoints" }, { id: "U3", title: "Page" }];
  const prs = [{ ...pr("P1", ["U1"]), after: ["P3"] }, { ...pr("P2", ["U2"]), after: ["P1"] }, { ...pr("P3", ["U3"]), after: ["P2"] }];
  expect(await findings({ units, prs })).toEqual(["order: pull requests wait on each other: P1 after P3 after P2 after P1"]);
  expect(await findings({ units, prs: [{ ...pr("P1", ["U1", "U2", "U3"]), after: ["P1"] }] })).toEqual(["order: pull requests wait on each other: P1 after P1"]);
});

test("a unit that waits to start gives a reason, waits name units, and no units wait on each other", async () => {
  const unit = (id: string, more: object = {}) => ({ id, title: `Unit ${id}`, ...more });
  const plan = (...units: { id: string }[]) => ({ units, prs: [pr("P1", units.map((u) => u.id))] });
  expect(await findings(plan(unit("U0"), unit("U1", { mergesAfter: ["U0"] }),
    unit("U2", { mergesAfter: ["U1"], startsAfter: { units: ["U0"], reason: "U0 is a spike that picks the queue's key." } })))).toEqual([]);
  expect(await findings(plan(unit("U1", { mergesAfter: ["U9"] }), unit("U2", { startsAfter: { units: ["U1"], reason: " " } })))).toEqual([
    "ref: unit U1: unit U9 does not exist",
    "order: unit U2 starts after U1 with no reason. Name the contract that is not fixed yet, or use mergesAfter and start on stubs",
  ]);
  expect(await findings(plan(unit("U1", { mergesAfter: ["U3"] }), unit("U2", { mergesAfter: ["U1"] }),
    unit("U3", { startsAfter: { units: ["U2"], reason: "U2 is a spike." } })))).toEqual([
    "order: units wait on each other: U1 after U3 after U2 after U1",
  ]);
});

test("a unit and a pull request with one id fail the id rule", async () => {
  expect(await findings({ units: [{ id: "X1", title: "Table" }], prs: [pr("X1", ["X1"])] })).toEqual(["id: duplicate id X1: a unit and a pull request"]);
});

test("a unit's source must have its heading, and a heading needs a source", async () => {
  const unit = { id: "U1", title: "Table", source: "plan.md", heading: "U1 Gone" };
  expect(await findings({ units: [unit], prs: [pr("P1", ["U1"])] })).toEqual(['file: plan.md has no heading "U1 Gone"']);
  expect(await findings({ units: [{ id: "U1", title: "Table", heading: "U1" }], prs: [pr("P1", ["U1"])] }))
    .toEqual(["schema: units.0: a heading names a section of `source`, so it needs a source"]);
});
