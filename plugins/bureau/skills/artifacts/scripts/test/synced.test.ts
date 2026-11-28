import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COPIES, hashOf, SIGN_OFF, SYNCED, type Synced } from "../../viewer/copy-views.ts";

test("every file the viewer copies from sign-off is as sign-off had it at the last sync", () => {
  const synced: Synced = JSON.parse(readFileSync(SYNCED, "utf8"));
  const changed = COPIES.map((c) => c.from).filter((from) => synced.files[from] !== hashOf(readFileSync(join(SIGN_OFF, from), "utf8")));
  expect(changed, "sign-off changed these since the copy: run `bun viewer/copy-views.ts` and resolve any conflict markers").toEqual([]);
});
