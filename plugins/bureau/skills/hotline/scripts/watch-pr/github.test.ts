import { afterEach, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WatchDeadline } from "./deadline.ts";
import {
  ChecksUnavailable,
  GhGitHubReader,
  WatcherQueryError,
  mapRollupNode,
  orderStack,
  parseFastCheck,
  parsePullRequest,
  parseReviewThreads,
  resolveChecks,
  resolveContext,
} from "./github.ts";
import {
  fakeReader,
  failedCheck,
  passingCheck,
  pendingCheck,
} from "./fakes.test-helper.ts";
import type { CheckRead, ReportedChecks } from "./types.ts";
import { parsePrNumber } from "./types.ts";

const context = {
  owner: "owner",
  repo: "repo",
  number: parsePrNumber(42),
};

function reported(read: CheckRead): ReportedChecks {
  if (read.kind !== "reported")
    throw new Error(`expected checks: ${read.kind}`);
  return read;
}

describe("checks fallback chain", () => {
  it("uses a non-empty fast-path result without a rollup query", async () => {
    const reader = fakeReader({
      fastPath: { kind: "checks", checks: [passingCheck("fast")] },
    });
    const read = reported(await resolveChecks(reader, context));
    expect(read.source).toBe("gh-pr-checks");
    expect(read.checks.map((check) => check.name)).toEqual(["fast"]);
    expect(reader.calls).toEqual(["checksFastPath"]);
  });

  it("paginates GraphQL when the fast path is unusable", async () => {
    const reader = fakeReader({
      fastPath: { kind: "unusable", exitCode: 8, stderr: "" },
      rollupPages: [
        { kind: "contexts", checks: [passingCheck("first")], endCursor: "next" },
        { kind: "contexts", checks: [failedCheck("second")], endCursor: null },
      ],
    });
    const read = reported(await resolveChecks(reader, context));
    expect(read.source).toBe("graphql-rollup");
    expect(read.checks.map((check) => check.name)).toEqual(["first", "second"]);
    expect(reader.calls).toEqual([
      "checksFastPath",
      "checkRollupPage:null",
      "checkRollupPage:next",
    ]);
  });

  it("falls back when valid fast-path JSON represented an empty list", async () => {
    const reader = fakeReader({
      fastPath: { kind: "checks", checks: [] },
      rollupPages: [{ kind: "contexts", checks: [pendingCheck("fallback")], endCursor: null }],
    });
    expect(reported(await resolveChecks(reader, context)).checks[0].name).toBe(
      "fallback"
    );
    expect(reader.calls).toEqual(["checksFastPath", "checkRollupPage:null"]);
  });

  it("fails closed when both paths are empty", async () => {
    const reader = fakeReader({
      fastPath: {
        kind: "unusable",
        exitCode: 8,
        stderr: "credential cannot read checks",
      },
    });
    await expect(resolveChecks(reader, context)).rejects.toBeInstanceOf(
      ChecksUnavailable
    );
    expect(reader.calls).toEqual(["checksFastPath", "checkRollupPage:null"]);
  });
});

describe("rollup node mapping", () => {
  it("maps terminal and non-terminal CheckRun states fail closed", () => {
    const cases = [
      ["IN_PROGRESS", null, "pending", "PENDING"],
      ["COMPLETED", "SUCCESS", "passed", "SUCCESS"],
      ["COMPLETED", "NEUTRAL", "skipped", "NEUTRAL"],
      ["COMPLETED", "SKIPPED", "skipped", "SKIPPED"],
      ["COMPLETED", "ACTION_REQUIRED", "failed", "ACTION_REQUIRED"],
      ["COMPLETED", "TIMED_OUT", "failed", "FAILURE"],
      ["COMPLETED", "FUTURE_VALUE", "failed", "FAILURE"],
    ] as const;
    for (const [status, conclusion, kind, reportedState] of cases) {
      expect(
        mapRollupNode({
          __typename: "CheckRun",
          name: "ci",
          status,
          conclusion,
        })
      ).toMatchObject({ kind, reportedState });
    }
  });

  it("classifies an in-progress Code Review Gate from the rollup as the gate", () => {
    expect(
      mapRollupNode({
        __typename: "CheckRun",
        name: "Code Review Gate",
        status: "IN_PROGRESS",
        conclusion: null,
      })
    ).toMatchObject({ kind: "code-review-gate" });
    expect(
      mapRollupNode({
        __typename: "StatusContext",
        context: "Code Review Gate",
        state: "PENDING",
      })
    ).toMatchObject({ kind: "code-review-gate" });
  });

  it("classifies a Code Review Gate waiting on an owner approval as the gate", () => {
    expect(
      mapRollupNode({
        __typename: "CheckRun",
        name: "Code Review Gate",
        status: "COMPLETED",
        conclusion: "ACTION_REQUIRED",
        description: "1 of 2 policies",
      })
    ).toMatchObject({
      kind: "code-review-gate",
      reportedState: "ACTION_REQUIRED",
    });
  });

  it("classifies a fast-path Code Review Gate waiting on an owner approval as the gate", () => {
    expect(
      parseFastCheck({
        name: "Code Review Gate",
        state: "ACTION_REQUIRED",
        bucket: "fail",
      })
    ).toMatchObject({
      kind: "code-review-gate",
      reportedState: "ACTION_REQUIRED",
    });
    expect(
      parseFastCheck({ name: "ci", state: "ACTION_REQUIRED", bucket: "fail" })
    ).toMatchObject({ kind: "failed", reportedState: "ACTION_REQUIRED" });
  });

  it("maps StatusContext states and drops unknown typenames", () => {
    expect(
      mapRollupNode({
        __typename: "StatusContext",
        context: "ci",
        state: "EXPECTED",
      })
    ).toMatchObject({ kind: "pending", reportedState: "PENDING" });
    expect(
      mapRollupNode({
        __typename: "StatusContext",
        context: "ci",
        state: "FUTURE_VALUE",
      })
    ).toMatchObject({ kind: "failed", reportedState: "FUTURE_VALUE" });
    expect(mapRollupNode({ __typename: "FutureNode" })).toBeNull();
  });
});

describe("closed enum parsing", () => {
  const rawPullRequest = {
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    reviewDecision: "APPROVED",
    headRefOid: "head",
    baseRef: { target: { oid: "base" } },
    headRefName: "feature",
    baseRefName: "main",
    state: "OPEN",
    mergedAt: null,
    isDraft: false,
  };

  it("accepts mergeStateStatus CONFLICTING", () => {
    expect(
      parsePullRequest(
        { ...rawPullRequest, mergeStateStatus: "CONFLICTING" },
        context
      ).mergeStateStatus
    ).toBe("CONFLICTING");
  });

  it("rejects an empty reviewDecision like any other unknown enum value", () => {
    expect(() =>
      parsePullRequest({ ...rawPullRequest, reviewDecision: "" }, context)
    ).toThrow(WatcherQueryError);
  });

  it("still rejects an unknown reviewDecision", () => {
    expect(() =>
      parsePullRequest({ ...rawPullRequest, reviewDecision: "MAYBE" }, context)
    ).toThrow(WatcherQueryError);
  });

  it("rejects unknown enum values as retryable errors carrying the raw value", () => {
    try {
      parsePullRequest(
        { ...rawPullRequest, mergeStateStatus: "FUTURE_STATE" },
        context
      );
      throw new Error("expected parser to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(WatcherQueryError);
      if (!(error instanceof WatcherQueryError)) throw error;
      expect(error.failure).toMatchObject({
        kind: "missing-field",
        retryable: true,
        rawValue: '"FUTURE_STATE"',
      });
    }
  });
});

it("annotates Bugbot threads with distinct review-pass counts", () => {
  const response = {
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: [
              {
                id: "one",
                isResolved: false,
                comments: {
                  nodes: [
                    {
                      body: "RUN_ID: run-1",
                      createdAt: "now",
                      path: "a.ts",
                      line: 1,
                      author: { login: "bugbot" },
                    },
                  ],
                },
              },
              {
                id: "two",
                isResolved: false,
                comments: {
                  nodes: [
                    {
                      body: "CURSOR_AUTOMATION_ID: run-2 severity high",
                      createdAt: "now",
                      path: null,
                      line: null,
                      author: { login: "cursor" },
                    },
                  ],
                },
              },
              {
                id: "resolved",
                isResolved: true,
                comments: {
                  nodes: [
                    {
                      body: "RUN_ID: run-3",
                      createdAt: "now",
                      path: null,
                      line: null,
                      author: { login: "bugbot" },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };
  const threads = parseReviewThreads(
    response.data.repository.pullRequest.reviewThreads.nodes
  );
  expect(threads).toHaveLength(2);
  expect(threads.map((thread) => thread.isBugbot)).toEqual([true, true]);
  expect(threads.map((thread) => thread.bugbotReviewPasses)).toEqual([3, 3]);
});

describe("review thread pagination", () => {
  type Page = { readonly pageInfo?: unknown; readonly nodes: unknown[] };
  const directories: string[] = [];
  const originalPath = process.env.PATH;
  afterEach(() => {
    process.env.PATH = originalPath;
    for (const dir of directories.splice(0))
      rmSync(dir, { recursive: true, force: true });
  });

  const thread = (id: string, resolved = false, body = "please fix") => ({
    id,
    isResolved: resolved,
    comments: {
      nodes: [
        {
          body,
          createdAt: "now",
          path: "a.ts",
          line: 1,
          author: { login: body.startsWith("RUN_ID") ? "bugbot" : "someone" },
        },
      ],
    },
  });
  const page = (endCursor: string | null, nodes: unknown[]): Page => ({
    pageInfo: { hasNextPage: endCursor !== null, endCursor },
    nodes,
  });

  // A fake `gh` on PATH serves one page per call, so the real reader runs.
  async function readThreads(pages: readonly Page[]) {
    const dir = mkdtempSync(join(tmpdir(), "watch-threads-"));
    directories.push(dir);
    const calls = join(dir, "calls.jsonl");
    writeFileSync(calls, "");
    writeFileSync(join(dir, "pages.json"), JSON.stringify(pages));
    const gh = join(dir, "gh");
    writeFileSync(
      gh,
      `#!${process.execPath}
import { appendFileSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
const after = args.find((arg) => arg.startsWith("after="))?.slice(6) ?? null;
const served = readFileSync(${JSON.stringify(calls)}, "utf8").split("\\n").filter(Boolean).length;
appendFileSync(${JSON.stringify(calls)}, JSON.stringify(after) + "\\n");
const pages = JSON.parse(readFileSync(${JSON.stringify(join(dir, "pages.json"))}, "utf8"));
console.log(JSON.stringify({ data: { repository: { pullRequest: { reviewThreads: pages[served] } } } }));
`
    );
    chmodSync(gh, 0o755);
    process.env.PATH = `${dir}:${originalPath}`;
    const reader = new GhGitHubReader(new WatchDeadline(0, Date.now));
    const afters = (): (string | null)[] =>
      readFileSync(calls, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string | null);
    try {
      return { threads: await reader.reviewThreads(context), afters: afters() };
    } catch (error) {
      return { error, afters: afters() };
    }
  }

  it("keeps walking pages until the cursor is exhausted", async () => {
    const result = await readThreads([
      page("next", [thread("one")]),
      page("last", [thread("two")]),
      page(null, [thread("three")]),
    ]);
    expect(result.threads?.map((item) => item.id)).toEqual([
      "one",
      "two",
      "three",
    ]);
    expect(result.afters).toEqual([null, "next", "last"]);
  });

  it("drops resolved threads and keeps unresolved ones on every page", async () => {
    const result = await readThreads([
      page("next", [thread("early", true), thread("one")]),
      page(null, [thread("two", true), thread("late")]),
    ]);
    expect(result.threads?.map((item) => item.id)).toEqual(["one", "late"]);
  });

  it("counts Bugbot review passes across every page", async () => {
    const result = await readThreads([
      page("next", [thread("one", false, "RUN_ID: run-1")]),
      page(null, [thread("two", false, "RUN_ID: run-2")]),
    ]);
    expect(result.threads?.map((item) => item.bugbotReviewPasses)).toEqual([
      2, 2,
    ]);
  });

  it("rejects a page that omits pageInfo instead of assuming one page", async () => {
    const result = await readThreads([{ nodes: [thread("one")] }]);
    expect(result.error).toBeInstanceOf(WatcherQueryError);
    expect(result.afters).toEqual([null]);
  });

  it("rejects a page that promises more pages without a cursor", async () => {
    for (const pageInfo of [
      { hasNextPage: true, endCursor: null },
      { hasNextPage: true },
      { hasNextPage: true, endCursor: "" },
    ]) {
      const result = await readThreads([
        { pageInfo, nodes: [thread("one")] },
        page(null, [thread("two")]),
      ]);
      expect(result.error).toBeInstanceOf(WatcherQueryError);
      expect(result.afters).toEqual([null]);
    }
  });

  it("rejects a thread cursor that does not advance instead of paging on", async () => {
    const result = await readThreads([
      page("same", []),
      page("same", []),
      page(null, []),
    ]);
    expect(result.error).toMatchObject({
      failure: {
        kind: "missing-field",
        retryable: true,
        detail: expect.stringContaining(
          "reviewThreads.pageInfo.endCursor must advance"
        ),
      },
    });
    expect(result.afters).toEqual([null, "same"]);
  });
});

describe("context and stack discovery", () => {
  it("returns a fully explicit context without any reader call", async () => {
    const reader = fakeReader();
    expect(
      await resolveContext({
        reader,
        owner: "explicit",
        repo: "repo",
        pr: context.number,
      })
    ).toEqual({ owner: "explicit", repo: "repo", number: context.number });
    expect(reader.calls).toEqual([]);
  });

  it("uses the local origin before currentPr for an explicit number", async () => {
    const reader = fakeReader({ origin: { owner: "local", repo: "checkout" } });
    expect(
      await resolveContext({
        reader,
        owner: null,
        repo: null,
        pr: context.number,
      })
    ).toEqual({ owner: "local", repo: "checkout", number: context.number });
    expect(reader.calls).toEqual(["originRepo"]);
  });

  it("orders the connected stack bottom-to-top", () => {
    const ordered = orderStack(context, "main", [
      {
        number: parsePrNumber(41),
        headRepository: { owner: "owner", repo: "repo" },
        headRefName: "base-feature",
        baseRefName: "main",
      },
      {
        number: context.number,
        headRepository: { owner: "owner", repo: "repo" },
        headRefName: "feature",
        baseRefName: "base-feature",
      },
      {
        number: parsePrNumber(43),
        headRepository: { owner: "owner", repo: "repo" },
        headRefName: "upstack",
        baseRefName: "feature",
      },
    ]);
    expect(ordered.map((item) => Number(item.number))).toEqual([41, 42, 43]);
  });
  it("does not use a fork's same-named head as a stack parent", () => {
    const ordered = orderStack(context, "main", [
      { number: parsePrNumber(41), headRefName: "base-feature", baseRefName: "main", headRepository: { owner: "contributor", repo: "repo" } },
      { number: context.number, headRefName: "feature", baseRefName: "base-feature", headRepository: { owner: "owner", repo: "repo" } },
    ]);
    expect(ordered.map((item) => Number(item.number))).toEqual([42]);
  });

  it("does not attach upstream branch children to a fork head", () => {
    const ordered = orderStack(context, "main", [
      { number: context.number, headRefName: "feature", baseRefName: "main", headRepository: { owner: "contributor", repo: "repo" } },
      { number: parsePrNumber(43), headRefName: "upstack", baseRefName: "feature", headRepository: { owner: "owner", repo: "repo" } },
    ]);
    expect(ordered.map((item) => Number(item.number))).toEqual([42]);
  });

  it("terminates when an unrelated fork opens main against main", () => {
    // Bound the subprocess so this regression reports a failure instead of hanging the suite.
    const program = `import { orderStack } from ${JSON.stringify(import.meta.dir + "/github.ts")};
      console.log(JSON.stringify(orderStack(${JSON.stringify(context)}, "main", [
        { number: 41, headRefName: "main", baseRefName: "main", headRepository: { owner: "contributor", repo: "repo" } },
        { number: 42, headRefName: "feature", baseRefName: "main", headRepository: { owner: "owner", repo: "repo" } }
      ])));`;
    const child = spawnSync(process.execPath, ["-e", program], { encoding: "utf8", timeout: 2000 });
    expect(child.error).toBeUndefined();
    expect(child.status).toBe(0);
    expect(JSON.parse(child.stdout).map((item: { number: number }) => item.number)).toEqual([42]);
  });

  it("requests and parses fork identity from gh before stack discovery", () => {
    const directory = mkdtempSync(join(tmpdir(), "watch-pr-fork-"));
    try {
      writeFileSync(join(directory, "gh"), `#!/bin/sh
case "$*" in
  *number,headRefName,baseRefName,headRepository,headRepositoryOwner*) ;;
  *) exit 2 ;;
esac
printf '%s\\n' '[{"number":42,"headRefName":"feature","baseRefName":"main","headRepository":{"name":"repo"},"headRepositoryOwner":{"login":"contributor"}}]'
`, { mode: 0o755 });
      const program = `import { GhGitHubReader } from ${JSON.stringify(import.meta.dir + "/github.ts")};
        import { WatchDeadline } from ${JSON.stringify(import.meta.dir + "/deadline.ts")};
        console.log(JSON.stringify(await new GhGitHubReader(new WatchDeadline(0, Date.now)).openPullRequests({ owner: "owner", repo: "repo" })));`;
      const child = spawnSync(process.execPath, ["-e", program], {
        encoding: "utf8", timeout: 2000,
        env: { ...process.env, PATH: directory + ":" + process.env.PATH },
      });
      expect(child.error).toBeUndefined();
      expect(child.status).toBe(0);
      expect(JSON.parse(child.stdout)).toEqual([
        { number: 42, headRefName: "feature", baseRefName: "main", headRepository: { owner: "contributor", repo: "repo" } },
      ]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

});
