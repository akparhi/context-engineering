import { describe, expect, test } from "bun:test";
import { check } from "../../check.ts";
import { openApiFacts } from "../../types/api.ts";
import { artifactFile } from "../helpers.ts";

async function findings(data: object, files: Record<string, string> = {}) {
  const report = await check(artifactFile("api", data, files));
  return [...report.errors, ...report.warnings].map((f) => `${f.rule}: ${f.message}`);
}

const placeHold = {
  id: "E1", method: "POST", path: "/holds", mark: "new", answers: "Puts the member in line.",
  who: { text: "Signed-in members", mark: "reused" },
  narrows: [{ name: "bookId", type: "string", serves: ["R1"] }],
  outcomes: [
    { status: 201, when: "Every copy is lent.", title: "In line", shape: "Hold", serves: ["R1"],
      body: [{ name: "status", type: "'waiting'", column: "book_holds.status" }] },
    { status: 409, when: "The member already holds this book.", title: "Already in line", shape: "Error" },
  ],
  serves: ["R1"],
  noTransition: "Placing a hold only adds a row.",
};
const block = {
  endpoints: [placeHold],
  src: "design/api.json",
  access: { who: "Desk librarians", permission: "holds:cancel-any", switch: "holds", serves: ["R5"], ask: "Q3" },
  envelope: "T, or { message: string } on an error",
  shapes: { Hold: "{ id: string }", Error: "{ message: string }" },
};

test("an endpoints block, with every optional part, checks clean", async () => {
  expect(await findings(block, { "design/api.json": '{ "openapi": "3.1.0" }' })).toEqual([]);
});

test("a missing serves says what to write when nothing is served", async () => {
  const { serves: _, ...unserved } = placeHold;
  expect(await findings({ endpoints: [unserved] })).toEqual([
    "schema: endpoints.0.serves: missing. List the requirement ids it serves, or add `serves: []` if it serves no requirement",
  ]);
});

test("the OpenAPI fragment must exist in the artifact's folder", async () => {
  expect(await findings(block)).toContain("file: design/api.json does not exist inside the artifact's folder");
});

test("a repeated endpoint id and an endpoint with no outcome are errors", async () => {
  const errors = await findings({ endpoints: [placeHold, { ...placeHold, outcomes: [] }] });
  expect(errors).toContain("id: duplicate id E1: two endpoints");
  expect(errors).toContain("outcome: endpoint E1 (POST /holds) has no outcome. Name what it answers and when");
});

test("an outcome shape that shapes does not define is a ref error, also when the artifact has no shapes", async () => {
  const shaped = (id: string, shape: string) => ({ ...placeHold, id, outcomes: [{ ...placeHold.outcomes[1], shape }] });
  const endpoints = [shaped("E1", "MISSING_SHAPE"), shaped("E2", "constructor"), shaped("E3", "Hold")];
  expect(await findings({ endpoints, shapes: block.shapes })).toEqual([
    "ref: endpoint E1 (POST /holds): the outcome 409 names the shape MISSING_SHAPE, which shapes does not define",
    "ref: endpoint E2 (POST /holds): the outcome 409 names the shape constructor, which shapes does not define",
  ]);
  expect(await findings({ endpoints: [shaped("E3", "Hold")] })).toEqual([
    "ref: endpoint E3 (POST /holds): the outcome 409 names the shape Hold, which shapes does not define",
  ]);
});

describe("OpenAPI facts for a card", () => {
  const facts = { operationId: "findExample", request: ["#/components/schemas/Ask"], responses: [{ ref: "#/components/schemas/Example", statuses: ["200"] }] };
  const op = {
    operationId: "findExample",
    requestBody: { $ref: "#/components/requestBodies/Ask" },
    responses: { 200: { $ref: "#/components/responses/Found" }, 404: { $ref: "#/components/responses/Gone" } },
  };
  const components = {
    pathItems: { "Ex/ample": { get: op } },
    requestBodies: { Ask: { content: { "application/json": { schema: { $ref: "#/components/schemas/Ask" } } } } },
    responses: { Found: { content: { "application/json": { schema: { $ref: "#/components/schemas/Example" } } } } },
  };
  const of = (spec: unknown) => openApiFacts(typeof spec === "string" ? spec : JSON.stringify(spec))("GET", "/examples/:id");

  test("follow local refs from the path item, request body and responses", () => {
    expect(of({ paths: { "/examples/{id}": { $ref: "#/components/pathItems/Ex~1ample" } }, components })).toEqual(facts);
  });

  test("read a YAML file", () => {
    const yaml = `paths:\n  /examples/{id}:\n    $ref: '#/components/pathItems/Ex~1ample'\ncomponents: ${JSON.stringify(components)}\n`;
    expect(of(yaml)).toEqual(facts);
  });

  test("stop at a ref that loops, and give no facts for a file that is neither JSON nor YAML", () => {
    expect(of({ paths: { "/examples/{id}": { $ref: "#/components/pathItems/A" } }, components: { pathItems: { A: { $ref: "#/components/pathItems/A" } } } })).toBeUndefined();
    expect(of("paths: [unclosed")).toBeUndefined();
  });
});
