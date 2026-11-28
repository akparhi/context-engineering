import { z } from "zod";
import { defineType, type RuleFinding } from "../artifact.ts";
import { FileRef } from "../fileref.ts";
import { duplicateIds, id, ids, Mark } from "./shared.ts";

const Field = z.strictObject({ name: z.string(), type: z.string(), means: z.string().optional(), column: z.string().optional() });
const Endpoint = z.strictObject({
  id, method: z.string(), path: z.string(), mark: Mark, answers: z.string(),
  who: z.strictObject({ text: z.string(), mark: Mark }),
  narrows: z.array(z.strictObject({ name: z.string(), means: z.string().optional(),
    type: z.string(), default: z.string().optional(), serves: ids.optional() })).optional(),
  outcomes: z.array(z.strictObject({ status: z.number().int(), when: z.string(), body: z.array(Field).optional(),
    title: z.string(), shape: z.string().optional(), serves: ids.optional() })),
  serves: ids,
  noTransition: z.string().optional(),                                             // why this write moves no chart state, like a comment
});

const schema = z.strictObject({
  endpoints: z.array(Endpoint).optional(),
  src: FileRef.optional(),                                                         // the OpenAPI 3.1 fragment
  access: z.strictObject({
    who: z.string(), permission: z.string(), switch: z.string().optional(), serves: ids,
    ask: id.optional(),                                                            // a sign-off question's id, which only sign-off resolves
  }).optional(),
  envelope: z.string().optional(),
  shapes: z.record(z.string(), z.string()).optional(),
});
export type Api = z.infer<typeof schema>;

const Content = z.record(z.string(), z.looseObject({ schema: z.looseObject({ $ref: z.string().optional() }).optional() })).optional();
const OpenApi = z.looseObject({ paths: z.record(z.string(), z.record(z.string(), z.unknown())) });
const Operation = z.looseObject({
  operationId: z.string().optional(),
  requestBody: z.looseObject({ content: Content }).optional(),
  responses: z.record(z.string(), z.looseObject({ content: Content })).optional(),
});

/** What the OpenAPI file says of one call and its card does not: the operation's id, and the schema refs it sends and answers. */
export type OpenApiFacts = { operationId?: string; request: string[]; responses: { ref: string; statuses: string[] }[] };

const refsIn = (content: z.infer<typeof Content>) => [...new Set(Object.values(content ?? {}).flatMap((c) => c.schema?.$ref ?? []))];

/** JSON, else YAML: the two forms an OpenAPI file comes in. */
function parsedOpenApi(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    try { return Bun.YAML.parse(text); } catch { return null; }
  }
}

/** Follows local `#/` refs from `value` to what they name. Undefined for a ref that names nothing or that loops. */
function resolve(spec: unknown, value: unknown, seen = new Set<string>()): unknown {
  const ref = (value as { $ref?: unknown } | null)?.$ref;
  if (typeof ref !== "string" || !ref.startsWith("#/")) return value;
  if (seen.has(ref)) return undefined;
  seen.add(ref);
  let at = spec;
  for (const key of ref.slice(2).split("/").map((k) => k.replaceAll("~1", "/").replaceAll("~0", "~"))) {
    if (typeof at !== "object" || at === null || !Object.hasOwn(at, key)) return undefined;
    at = (at as Record<string, unknown>)[key];
  }
  return resolve(spec, at, seen);
}

/** An operation with its request body and each response resolved; a response whose ref names nothing is dropped. */
function resolvedOperation(spec: unknown, value: unknown): unknown {
  const op = resolve(spec, value);
  if (typeof op !== "object" || op === null) return op;
  const { requestBody, responses } = op as { requestBody?: unknown; responses?: unknown };
  const answers = resolve(spec, responses);
  return {
    ...op,
    requestBody: resolve(spec, requestBody),
    responses: typeof answers === "object" && answers !== null
      ? Object.fromEntries(Object.entries(answers).flatMap(([status, r]) => { const to = resolve(spec, r); return to === undefined ? [] : [[status, to]]; }))
      : answers,
  };
}

/** Reads each call's facts from the OpenAPI `text`, JSON or YAML, matching `/holds/:id` to `/holds/{id}` and following local
 *  refs. A call the file lacks, or a file that is neither, gets no facts. */
export function openApiFacts(text: string | null): (method: string, path: string) => OpenApiFacts | undefined {
  const raw = text === null ? null : parsedOpenApi(text);
  const spec = OpenApi.safeParse(raw).data;
  return (method, path) => {
    const openApiPath = path.replace(/:(\w+)/g, "{$1}");
    if (!spec || !Object.hasOwn(spec.paths, openApiPath)) return undefined;
    const item = z.record(z.string(), z.unknown()).safeParse(resolve(raw, spec.paths[openApiPath]));
    if (!item.success || !Object.hasOwn(item.data, method.toLowerCase())) return undefined;
    const op = Operation.safeParse(resolvedOperation(raw, item.data[method.toLowerCase()]));
    if (!op.success) return undefined;
    const answered = Object.entries(op.data.responses ?? {}).flatMap(([status, r]) => refsIn(r.content).map((ref) => ({ ref, status })));
    const responses = [...Map.groupBy(answered, (a) => a.ref)].map(([ref, all]) => ({ ref, statuses: all.map((a) => a.status) }));
    const request = refsIn(op.data.requestBody?.content);
    const { operationId } = op.data;
    if (operationId === undefined && request.length === 0 && responses.length === 0) return undefined;
    return { ...(operationId !== undefined && { operationId }), request, responses };
  };
}

function rules(data: Api): RuleFinding[] {
  const out = duplicateIds([["endpoint", (data.endpoints ?? []).map((e) => e.id)]]);
  for (const e of data.endpoints ?? []) {
    if (e.outcomes.length === 0) out.push({ rule: "outcome", message: `endpoint ${e.id} (${e.method} ${e.path}) has no outcome. Name what it answers and when` });
    for (const o of e.outcomes) {
      if (o.shape !== undefined && !Object.hasOwn(data.shapes ?? {}, o.shape)) {
        out.push({ rule: "ref", message: `endpoint ${e.id} (${e.method} ${e.path}): the outcome ${o.status} names the shape ${o.shape}, which shapes does not define` });
      }
    }
  }
  return out;
}

export default defineType({
  type: "api",
  v: 1,
  schema,
  files: (data) => (data.src ? [{ ref: data.src }] : []),
  rules,
});
