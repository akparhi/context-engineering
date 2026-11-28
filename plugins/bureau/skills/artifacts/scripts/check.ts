/** `artifacts check <file>` checks one artifact file: its schema, the files it names, and its type's own rules. A file it names
 *  resolves against the artifact's folder. */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ArtifactType, Finding } from "./artifact.ts";
import { artifactReader, shownText } from "./fileref.ts";
import { isTypeName, TYPES } from "./registry.ts";

export const USAGE = "usage: artifacts check <file>   (checks one artifact file; exits 1 on any error)";

export type Report = { errors: Finding[]; warnings: Finding[] };

const error = (message: string, rule = "schema"): Finding => ({ level: "error", rule, message });
const MISSING_SERVES = "missing. List the requirement ids it serves, or add `serves: []` if it serves no requirement";

function parse(file: string): { def: ArtifactType; data: unknown } | Finding[] {
  if (!existsSync(file)) return [error(`${file} does not exist`, "file")];
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (cause) {
    return [error(`not JSON: ${(cause as Error).message}`)];
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return [error("an artifact is a JSON object")];
  const { type, v, ...rest } = value as Record<string, unknown>;
  if (typeof type !== "string" || !isTypeName(type)) return [error(`type ${JSON.stringify(type)} is not one of ${Object.keys(TYPES).join(", ")}`)];
  const def = TYPES[type] as ArtifactType;
  if (v !== def.v) return [error(`v is ${JSON.stringify(v)}, and ${type} is at v ${def.v}`)];
  const parsed = def.schema.safeParse(rest, { reportInput: true });
  if (!parsed.success) return parsed.error.issues.map((i) => error(`${i.path.join(".") || "(root)"}: ${
    i.code === "invalid_type" && i.input === undefined && i.path.at(-1) === "serves" ? MISSING_SERVES : i.message}`));
  return { def, data: parsed.data };
}

async function findingsOf(file: string): Promise<Finding[]> {
  const parsed = parse(file);
  if (Array.isArray(parsed)) return parsed;
  const { def, data } = parsed;
  const read = artifactReader(dirname(file));
  const findings: Finding[] = [];
  for (const named of def.files?.(data) ?? []) {
    if (shownText(read, named) !== null) continue;
    const missing = read(named.ref) === null;
    if (missing && named.optional) continue;
    findings.push(error(missing ? `${named.ref} does not exist inside the artifact's folder` : `${named.ref} has no heading "${named.heading}"`, "file"));
  }
  for (const found of (await def.rules?.(data, { read })) ?? []) findings.push({ ...found, level: found.level ?? "error" });
  return findings;
}

export async function check(file: string): Promise<Report> {
  const findings = await findingsOf(file);
  return { errors: findings.filter((f) => f.level === "error"), warnings: findings.filter((f) => f.level === "warning") };
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
/** The report's counts, such as "1 error, 2 warnings". */
export const tally = (r: Report) => `${count(r.errors.length, "error")}, ${count(r.warnings.length, "warning")}`;

export const line = (f: Finding) => `${f.level === "error" ? "error" : "warn "} ${f.rule}: ${f.message}`;

export async function runCheck(args: string[]): Promise<number> {
  const [arg, ...rest] = args;
  if (!arg || rest.length > 0) { console.error(USAGE); return 2; }
  const file = resolve(arg);
  if (existsSync(file) && statSync(file).isDirectory()) { console.error(`${file} is a folder\n${USAGE}`); return 2; }
  const report = await check(file);
  console.log(`check ${file}`);
  for (const finding of [...report.errors, ...report.warnings]) console.log(line(finding));
  console.log(tally(report));
  return report.errors.length > 0 ? 1 : 0;
}
