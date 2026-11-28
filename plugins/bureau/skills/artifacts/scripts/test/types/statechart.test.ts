import { expect, test } from "bun:test";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { check } from "../../check.ts";
import { Statechart } from "../../types/statechart.ts";
import { artifactFile, FIXTURES, fixtureData } from "../helpers.ts";

const block: Statechart = fixtureData("statechart");

function chartWith(data: unknown, edit?: (dir: string) => void): string {
  const file = artifactFile("statechart", data as object);
  cpSync(join(FIXTURES, "statechart"), join(dirname(file), "statechart"), { recursive: true });
  edit?.(dirname(file));
  return file;
}

async function findings(file: string): Promise<string[]> {
  const report = await check(file);
  return [...report.errors, ...report.warnings].map((f) => `${f.level} ${f.rule}: ${f.message}`);
}

const editJson = (file: string, change: (json: any) => void) => {
  const json = JSON.parse(readFileSync(file, "utf8"));
  change(json);
  writeFileSync(file, JSON.stringify(json, null, 2));
};

test("the fixture's chart parses whole and checks clean, but for an unhidden rule that guards nothing", async () => {
  expect(Statechart.parse(block)).toEqual(block);
  expect(await findings(chartWith(block))).toEqual(["warning trace: trace hole: rule PickupWindowKept guards no requirement"]);
});

test("a rule, run or step the chart does not have is a ref error, and a drawn step with no trigger is a trigger error", async () => {
  const { "the copy comes back": _, ...triggers } = block.triggers ?? {};
  const data: Statechart = {
    ...block,
    serves: { ...block.serves, Ghost: ["R1"] },
    hide: [...(block.hide ?? []), "Hidden"],
    parked: { ...block.parked, Parked: "later" },
    notes: { ...block.notes, "plan:Noted": { verdict: "fixed", text: "x" }, "gone:TypeOK": { verdict: "fixed", text: "x" }, bare: { verdict: "fixed", text: "x" } },
    triggers: { ...triggers, "a step nobody draws": { job: "the night run" } },
    stored: { ...block.stored, Nowhere: "book_holds.status" },
    runs: [...(block.runs ?? []), { ...block.runs![1] }],
  };
  const found = await findings(chartWith(data));
  expect(found).toEqual(expect.arrayContaining([
    "error ref: Behavior: serves names the rule Ghost, which says does not define",
    "error ref: Behavior: hide names the rule Hidden, which says does not define",
    "error ref: Behavior: parked names the rule Parked, which says does not define",
    'error ref: Behavior: the note "plan:Noted" names the rule Noted, which says does not define',
    'error ref: Behavior: the note "gone:TypeOK" names the run gone, which runs does not have',
    'error ref: Behavior: the note "bare" is not <run>:<rule>',
    'error ref: Behavior: triggers names the step "a step nobody draws", which the chart does not draw',
    'error ref: Behavior: stored names the state "Nowhere", which the chart does not draw',
    'error trigger: Behavior: the chart step "the copy comes back" has no trigger. Name the endpoint, event, job, ops tool or time that makes it happen',
    "error id: duplicate id draft: two runs",
  ]));
  expect(found.filter((f) => f.startsWith("error"))).toHaveLength(10);
});

test("the first run's report must be version 1, and every run's report must be JSON", async () => {
  const file = chartWith(block, (d) => {
    editJson(join(d, "statechart/out-plan/report.json"), (json) => { json.v = 2; });
    writeFileSync(join(d, "statechart/out-draft/report.json"), "{ not json");
  });
  const found = await findings(file);
  expect(found).toContain("error ref: Behavior: statechart/out-plan/report.json has version 2, and check reads version 1. Run statechart again");
  expect(found.some((f) => f.startsWith("error ref: Behavior: statechart/out-draft/report.json is not JSON:"))).toBe(true);
});

test("a report.json that is JSON but not a statechart report is a ref error, and check still finishes", async () => {
  const file = chartWith(block, (d) => {
    writeFileSync(join(d, "statechart/out-plan/report.json"), "null");
    editJson(join(d, "statechart/out-draft/report.json"), (json) => { delete json.rules; json.chart.arrows = {}; });
  });
  const found = await findings(file);
  for (const run of ["out-plan", "out-draft"]) {
    expect(found.filter((f) => f.startsWith(`error ref: Behavior: statechart/${run}/report.json is not a statechart report:`))).toHaveLength(1);
  }
});

test("a report whose chart or traces the layout cannot place is a ref error", async () => {
  const report = "statechart/out-plan/report.json";
  const broken: [string, (json: any) => void, string][] = [
    ["arrow end", (json) => { json.chart.arrows[0].to = ["Nowhere"]; },
      `error ref: Behavior: ${report} has the arrow "a member places a hold" from "Out on loan" to "Nowhere", and its chart has no state "Nowhere"`],
    ["trace state", (json) => { json.rules.find((r: any) => r.path).path[1].state = "Nowhere"; },
      `error ref: Behavior: ${report} traces the rule NoTurnSkipped through the state "Nowhere", which its chart does not draw`],
    ["trace shape", (json) => { json.rules.find((r: any) => r.path).path = {}; },
      `error ref: Behavior: ${report} is not a statechart report: rules.2.path: Invalid input: expected array, received object`],
    ["trace step", (json) => { json.rules.find((r: any) => r.path).path[1] = { step: "a member places a hold" }; },
      `error ref: Behavior: ${report} is not a statechart report: rules.2.path.1.state: Invalid input: expected string, received undefined`],
    ["rule name", (json) => { delete json.rules[0].name; },
      `error ref: Behavior: ${report} is not a statechart report: rules.0.name: Invalid input: expected string, received undefined`],
    ["no states", (json) => { json.chart.states = []; json.chart.arrows = []; },
      `error ref: Behavior: ${report} is not a statechart report: chart.states: Too small: expected array to have >=1 items`],
    ["module", (json) => { delete json.module; },
      `error ref: Behavior: ${report} is not a statechart report: module: Invalid input: expected string, received undefined`],
  ];
  for (const [what, change, finding] of broken) {
    const found = await findings(chartWith(block, (d) => editJson(join(d, report), change)));
    expect({ what, found }).toEqual({ what, found: expect.arrayContaining([finding]) });
  }
});

test("a run with no report.json fails, and a run with no report.md does not", async () => {
  const file = chartWith(block, (d) => {
    rmSync(join(d, "statechart/out-draft/report.json"));
    rmSync(join(d, "statechart/out-plan/report.md"));
  });
  expect((await findings(file)).filter((f) => f.startsWith("error"))).toEqual([
    "error file: statechart/out-draft/report.json does not exist inside the artifact's folder",
  ]);
});
