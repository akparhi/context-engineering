/** What every artifact type exports. An artifact is one JSON file holding `{ type, v, ...data }`, and `type` picks the definition
 *  here. */
import type { z } from "zod";
import type { NamedFile, Read } from "./fileref.ts";

export type Level = "error" | "warning";
export type Finding = { level: Level; rule: string; message: string };
/** What a type's own rule returns. An absent `level` is an error. */
export type RuleFinding = { rule: string; message: string; level?: Level };

export type RuleContext = { read: Read };

export type ArtifactType<S extends z.ZodType = z.ZodType> = {
  type: string
  v: number
  /** The data fields, without `type` and `v`. */
  schema: S
  /** Every file the data names. The check confirms each resolves inside the artifact's folder. */
  files?: (data: z.infer<S>) => NamedFile[]
  /** What must hold inside this one file and the files it names. */
  rules?: (data: z.infer<S>, ctx: RuleContext) => RuleFinding[] | Promise<RuleFinding[]>
};

export const defineType = <S extends z.ZodType>(def: ArtifactType<S>): ArtifactType<S> => def;
