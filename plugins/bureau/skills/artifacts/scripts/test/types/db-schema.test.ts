import { expect, test } from "bun:test";
import { appendFileSync, cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { check } from "../../check.ts";
import { DbSchema } from "../../types/db-schema.ts";
import { artifactFile, FIXTURES, fixtureData } from "../helpers.ts";

const block: DbSchema = fixtureData("db-schema");

function schemaWith(data: unknown, edit?: (dir: string) => void): string {
  const file = artifactFile("db-schema", data as object);
  cpSync(join(FIXTURES, "design"), join(dirname(file), "design"), { recursive: true });
  edit?.(dirname(file));
  return file;
}

async function findings(file: string): Promise<string[]> {
  const report = await check(file);
  return [...report.errors, ...report.warnings].map((f) => `${f.rule}: ${f.message}`);
}

test("the fixture's schema parses whole, and its DDL applies with every declared table and index as the plan says", async () => {
  expect(DbSchema.parse(block)).toEqual(block);
  expect(await findings(schemaWith(block))).toEqual([]);
});

test("DDL that does not apply to the base is a ddl error, and nothing else is checked against it", async () => {
  const file = schemaWith(block, (d) => appendFileSync(join(d, "design/db.sql"), "\nALTER TABLE shelves ADD COLUMN x int;\n"));
  const found = await findings(file);
  expect(found).toHaveLength(1);
  expect(found[0]).toStartWith("ddl: design/db.sql does not apply to design/base.sql: ");
});

test("a table mark, an index or a column that disagrees with the applied schema is an error", async () => {
  const data: DbSchema = {
    ...block,
    tables: [
      ...block.tables!.map((t) => (t.name === "books" ? { ...t, mark: "new" as const } : t.name === "book_holds" ? { ...t, mark: "reused" as const } : t)),
      { name: "shelves", mark: "reused" },
    ],
    indexes: [
      ...block.indexes!.map((i) => i.name === "book_holds_queue" ? { ...i, unique: true }
        : i.name === "book_holds_one_per_shelved_copy" ? { ...i, where: "status = 'waiting'" } : i),
      { name: "book_holds_by_member" },
    ],
    columns: [...block.columns!, { column: "book_holds.nope", serves: ["R1"] }],
    loose: [{ from: "book_holds.pickup_branch_id", to: "branches.code" }],
  };
  expect((await findings(schemaWith(data))).sort()).toEqual([
    "index: Data: index book_holds_by_member is not in the applied schema",
    "index: Data: index book_holds_one_per_shelved_copy has WHERE (status = 'on_shelf'::hold_status) in design/db.sql, and the plan says WHERE (status = 'waiting'::hold_status)",
    "index: Data: index book_holds_queue is not unique in design/db.sql, and the plan says otherwise",
    "ref: Data loose join: column branches.code is not in the applied schema",
    "ref: Data: column book_holds.nope is not in the applied schema",
    "ref: Data: table shelves does not exist",
    "table-mark: Data: table book_holds is marked reused, and only design/db.sql creates it",
    "table-mark: Data: table books is marked new, and design/base.sql already has it",
  ]);
});

test("with sql, the DBML only has to exist; without it, the DBML is the source and no rule reads the database", async () => {
  expect(await findings(schemaWith(block, (d) => rmSync(join(d, "design/schema.dbml"))))).toEqual([
    "file: design/schema.dbml does not exist inside the artifact's folder",
  ]);

  const { sql: _, base: __, ...drawn } = block;
  const loose = { ...drawn, indexes: [{ name: "nowhere", unique: true }] };
  expect(await findings(schemaWith(loose))).toEqual([]);
});

test("with sql, src may be left out; with neither, the finding names both", async () => {
  const { src: _, ...sqlOnly } = block;
  expect(await findings(schemaWith(sqlOnly))).toEqual([]);

  const { sql: __, base: ___, ...neither } = sqlOnly;
  expect(await findings(schemaWith(neither))).toEqual([
    "schema: src: missing. Name the Postgres DDL in `sql`, or, with no DDL, the DBML file in `src`",
  ]);
});

test("DBML that does not parse is a dbml error naming the file and the line, with and without sql", async () => {
  const breakDbml = (d: string) => appendFileSync(join(d, "design/schema.dbml"), "\nTable broken {\n  id int [pk\n}\n");
  const { sql: _, base: __, ...drawn } = block;
  for (const data of [block, drawn]) {
    const report = await check(schemaWith(data, breakDbml));
    expect(report.errors.map((f) => `${f.rule}: ${f.message}`)).toEqual([
      expect.stringMatching(/^dbml: design\/schema\.dbml is not valid DBML: line \d+: \S/),
    ]);
  }
});

test("a named base that is missing is a file error, and the DDL is not applied without it", async () => {
  const file = schemaWith(block, (d) => rmSync(join(d, "design/base.sql")));
  expect(await findings(file)).toEqual(["file: design/base.sql does not exist inside the artifact's folder"]);
});
