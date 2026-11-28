# Checks

`artifacts check <file>` checks one artifact file and prints one line per finding:

```
check /abs/proposal/components.json
error reuse: component C3 (HoldList) is reused, so it needs a repo and a file to show it exists
warn  trace: trace hole: component HoldList serves no requirement
1 error, 1 warning
```

Each line gives the level, the rule and the message. Exit 1 means at least one error. Warnings alone exit 0. A folder in place of a file is a usage error and exits 2.

## Contents

- [The rules](#the-rules)
- [What check does not see](#what-check-does-not-see)
- [What render adds](#what-render-adds)

## The rules

`check` reads the artifact, checks every file the artifact names, then runs the type's own rules from `scripts/types/<type>.ts`. An artifact that fails `schema` gets no later check, so fix schema errors first.

A file the artifact names resolves against the artifact's own folder and must stay inside it.

Every finding is an error unless the table says warning.

| Rule | Types | Fails when |
| --- | --- | --- |
| `schema` | every type | The file is not JSON, or not an object. `type` is not one of the 14 types. `v` is not the type's version. A field breaks the type's schema, and the message gives the field's path. An unknown field fails too. A named file path is empty, absolute, uses a backslash, or holds `..` or `#`. An id is an empty string. A required `serves` is missing, and the message says to list the requirement ids or add `serves: []`. A `db-schema` has neither `sql` nor `src` |
| `file` | every type | the artifact file does not exist. A named file does not exist inside the artifact's folder, or has no section under the named `heading`. A folder reads as missing, and so does a symlink that leads out of the artifact's folder. An optional file, such as a run's `report.md`, may be absent |
| `id` | every type with ids | two things in one artifact share an id. In `screens`, two `states` of one screen state share an id. In `risks` the risks and defaults share one namespace, in `decisions` the decisions and options do, and in `pr-plan` the units and pull requests do. In `decisions`, `chosen` is not one of the decision's options |
| `ref` | `screens` | `from` names a screen state the artifact lacks |
| `ref` | `api` | an outcome's `shape` is not a key of `shapes`. An artifact with no `shapes` fails on every `shape` |
| `ref` | `components` | `parent` or `shows` names a component the artifact lacks |
| `ref` | `statechart` | a rule name is not a key of `says`. A note key is not `<run>:<rule>`, or names an unknown run. A run's `report.json` is not JSON, or is not a statechart report. An arrow in a run's chart starts or ends at a state the chart lacks, or a rule's `path` passes through one. The first run's report is not version 1. `triggers` names a step, or `stored` names a state, that the first run's chart does not draw |
| `ref` | `db-schema` | a listed table, or a column in `columns`, `writers` or `loose`, is not in the applied schema. Runs only with `sql` |
| `ref` | `pr-plan` | `after` names an unknown pull request. `steps`, `mergesAfter` or `startsAfter.units` names an unknown unit. A unit ships in no pull request |
| `order` | `pr-plan` | a unit's `startsAfter` has no `reason`. Units wait on each other in a cycle through `mergesAfter` and `startsAfter`, or pull requests do. A pull request merges after those its `after` names and those that ship a unit its own units wait on |
| `jargon` | `requirements`, `screens` | a string holds a code span. The rule skips fields that hold machine words, such as `id` and `serves` |
| `render` | `screens` | no region of a screen state names its `component` |
| `reuse` | `components` | a `reused` component lacks `repo` or `file` |
| `trigger` | `statechart` | a step the first run's chart draws has no trigger |
| `dbml` | `db-schema` | the artifact has `src`, and its DBML does not parse. The message carries the parser's error |
| `ddl` | `db-schema` | `base` does not apply to an empty Postgres, or `sql` does not apply to `base` |
| `table-mark` | `db-schema` | a table marked `new` is in `base`, or a table only `sql` creates is not marked `new` |
| `index` | `db-schema` | a listed index is not in the applied schema, or its uniqueness or `where` differs from `sql` |
| `outcome` | `api` | an endpoint has no outcome |
| `test` | `test-plan` | a test proves no row, or a test that is not `live` lacks a `run` command or one `file` |
| `trace`, warning | `components` | a component serves no requirement |
| `trace`, warning | `statechart` | a rule in `serves` guards no requirement and is not in `hide` |
| `trace`, warning | `acceptance` | a row has `requirement: null` |

The `db-schema` rules `ddl`, `table-mark`, `index` and `ref` run only when the artifact has `sql`. `dbml` runs whenever the artifact has `src`. [types.md](types.md#db-schema) says how the rules apply the schema.

## What check does not see

`check` reads one artifact and the files it names. It never opens another artifact or a repo checkout, so it resolves no id that points outside the file. Confirm these yourself:

- A `serves` entry, or an acceptance row's `requirement`, names a requirement that a `requirements` artifact holds.
- A screen region's `component`, a component's `reads`, and a chart trigger's `endpoint` name a component or an endpoint that exists.
- An acceptance row's `screens`, `guards` and `addedFor`, a test's `proves` and `unit`, and a unit's `delivers` name things that exist.
- A decision's `dependsOn` names a unit or a decision. It may name a unit in another file, so `check` does not resolve it.
- A reused component's `file` exists in its repo.
- An endpoint body field's `column`, a chart state's `stored` column, and the step words in a `writers` entry match the schema and the chart.
- An id is unique across files. The `id` rule compares ids inside one artifact only.
- `api` `access.ask` names a real question. Questions live in sign-off.

The file's name is not an id and no rule reads it.

## What render adds

`artifacts render <file>` runs the same check before it draws.

- With an error, it prints the findings and a last line such as `1 error, 0 warnings. No page written.`, then exits 1. A page from an earlier run stays as it was.
- With warnings alone, it writes the page.
- The page shows the type's main part open and folds every other section, so its picture stays short. `--expand` opens every section.
- It writes the page whole. When the write fails, it prints `cannot write <path>: <code>`, exits 1, and leaves any page already at that path unchanged.
