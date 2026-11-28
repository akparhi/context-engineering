/** The units of work and the pull requests that ship them. */
import { z } from "zod";
import { defineType, type RuleFinding } from "../artifact.ts";
import { FileRef } from "../fileref.ts";
import { duplicateIds, id, ids } from "./shared.ts";

const Unit = z.strictObject({
  id, title: z.string(), why: z.string().optional(),
  source: FileRef.optional(), heading: z.string().optional(),                      // the plan text this unit draws from
  serves: ids.optional(),
  mergesAfter: ids.optional(),                                                     // units whose pull requests merge first; it never delays the start
  startsAfter: z.strictObject({ units: ids, reason: z.string().optional() }).optional(), // the order rule fails it without a reason
  repo: z.string().optional(),
  files: z.array(z.string()).optional(),                                           // paths in the repo's checkout, not plan files
  delivers: ids.optional(),                                                        // endpoint ids, component ids, or `db:<table>`
  tasks: z.number().int().optional(), qa: z.string().optional(), done: z.string().optional(),
}).refine((u) => u.heading === undefined || u.source !== undefined, "a heading names a section of `source`, so it needs a source");

const PullRequest = z.strictObject({
  id, title: z.string(), repo: z.string(), branch: z.string(), from: z.string(), into: z.string(),
  promotes: z.array(z.string()).optional(), after: ids.optional(),
  steps: ids,                                                                      // the units it ships
  review: z.string(),
  merge: z.strictObject({ by: z.enum(["human", "agent", "bot"]), why: z.string() }),
  evidence: z.array(z.string()),
  reviewer: z.string().optional(),
  planInto: z.string().optional(),                                                 // the base the plan named, when it disagrees with `into`
  note: z.string().optional(), waits: z.string().optional(),
});

const schema = z.strictObject({
  units: z.array(Unit),
  prs: z.array(PullRequest),
  bot: z.string().optional(), label: z.string().optional(), notes: z.array(z.string()).optional(),
  note: z.string().optional(),
});
export type PrPlan = z.infer<typeof schema>;

/** One cycle in `waitsOn`, from an id back to itself, or null when nothing waits on itself. */
function cycleIn(waitsOn: Map<string, string[]>): string[] | null {
  const clear = new Set<string>();
  const cycleFrom = (id: string, path: string[]): string[] | null => {
    if (path.includes(id)) return [...path.slice(path.indexOf(id)), id];
    if (clear.has(id)) return null;
    for (const next of waitsOn.get(id) ?? []) {
      const cycle = cycleFrom(next, [...path, id]);
      if (cycle) return cycle;
    }
    clear.add(id);
    return null;
  };
  for (const id of waitsOn.keys()) {
    const cycle = cycleFrom(id, []);
    if (cycle) return cycle;
  }
  return null;
}

/** Every unit starts at once, on stubs of the contracts it consumes. `mergesAfter` orders merges only, so a unit that waits to
 *  start says which contract is not fixed yet. A cycle among the units means no unit can merge first, and a cycle among the pull
 *  requests no pull request. A pull request merges after those its `after` names and those that ship a unit its own units wait on. */
function* order({ units, prs }: PrPlan): Generator<RuleFinding> {
  const waitsOn = new Map(units.map((u) => [u.id, [...(u.mergesAfter ?? []), ...(u.startsAfter?.units ?? [])]]));
  for (const u of units) {
    if (u.startsAfter && !u.startsAfter.reason?.trim()) {
      yield { rule: "order", message: `unit ${u.id} starts after ${u.startsAfter.units.join(", ")} with no reason. Name the contract that is not fixed yet, or use mergesAfter and start on stubs` };
    }
  }
  const unitCycle = cycleIn(waitsOn);
  if (unitCycle) { yield { rule: "order", message: `units wait on each other: ${unitCycle.join(" after ")}` }; return; }
  const shippedIn = (unit: string) => prs.filter((p) => p.steps.includes(unit)).map((p) => p.id);
  const prCycle = cycleIn(new Map(prs.map((p) => [p.id, [
    ...(p.after ?? []),
    ...p.steps.flatMap((step) => waitsOn.get(step) ?? []).flatMap(shippedIn).filter((id) => id !== p.id),
  ]])));
  if (prCycle) yield { rule: "order", message: `pull requests wait on each other: ${prCycle.join(" after ")}` };
}

function* rules(data: PrPlan): Generator<RuleFinding> {
  const { units, prs } = data;
  yield* duplicateIds([["unit", units.map((u) => u.id)], ["pull request", prs.map((p) => p.id)]]);
  const unitIds = new Set(units.map((u) => u.id)), prIds = new Set(prs.map((p) => p.id));
  for (const p of prs) {
    for (const after of p.after ?? []) if (!prIds.has(after)) yield { rule: "ref", message: `PR ${p.id}: PR ${after} does not exist` };
    for (const step of p.steps) if (!unitIds.has(step)) yield { rule: "ref", message: `PR ${p.id}: unit ${step} does not exist` };
  }
  for (const u of units) for (const wait of [...(u.mergesAfter ?? []), ...(u.startsAfter?.units ?? [])]) {
    if (!unitIds.has(wait)) yield { rule: "ref", message: `unit ${u.id}: unit ${wait} does not exist` };
  }
  const shipped = new Set(prs.flatMap((p) => p.steps));
  for (const u of units) if (!shipped.has(u.id)) yield { rule: "ref", message: `unit ${u.id} ships in no pull request. Name it in a pull request's steps` };
  yield* order(data);
}

export default defineType({
  type: "pr-plan", v: 1, schema,
  files: ({ units }) => units.flatMap((u) => (u.source ? [{ ref: u.source, heading: u.heading }] : [])),
  rules: (data) => [...rules(data)],
});
