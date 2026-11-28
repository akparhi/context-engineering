/** What each copied view draws, as types only, derived from the artifact types so an adapter maps one artifact's JSON straight
 *  into a view's props. The names match sign-off's `scripts/views.ts`, so the copied views compile unchanged. A field only a
 *  cross-plan join fills, such as `readBy` or `builtIn`, stays in the type and is left empty. */
import type { ReportJson, ReportRule } from "../../../statechart/scripts/backends/report.ts"
import type { DataOf } from "../../scripts/registry.ts"
import type { OpenApiFacts } from "../../scripts/types/api.ts"

export type { Mark } from "../../scripts/types/shared.ts"
export type { ReportJson }

export type Act = "product" | "tech" | "verify" | "pr"
export type Touch =
  | "scope" | "user-visible" | "schema" | "api" | "permission" | "money" | "dependency" | "open-rule" | "acceptance" | "authority"
  | "data-migration" | "delete" | "deploy" | "external-message" | "force-push"
export type View =
  | "spec" | "screens" | "figures" | "decisions" | "units" | "risks" | "erd" | "endpoints" | "components" | "trace" | "prs" | "prose"
  | "statechart"
export type RefKind =
  | "item" | "requirement" | "screen" | "component" | "endpoint" | "acceptance" | "test" | "pr" | "risk" | "default" | "column"
  | "state" | "rule"
export type Ref = string
export type Links = Record<Ref, Ref[]>

export type ViewProps<I, L = never> = {
  input: I; layout?: L; links: Links; sources: Record<string, string>; focus: Ref | null; go: (ref: Ref) => void
}
export type Shell = Omit<ViewProps<never>, "input" | "layout">

export type Product = Exclude<DataOf<"requirements">, { none: string }>
export type Figure = DataOf<"evidence">["figures"][number]
/** A screens artifact carries no mockup or design links, so `image` and `links` stay empty. */
export type Screen = DataOf<"screens">["screens"][number] & { image?: string; links?: { label: string; url: string }[] }
export type Component = DataOf<"components">["components"][number]
export type Endpoint = NonNullable<DataOf<"api">["endpoints"]>[number]
export type Acceptance = DataOf<"acceptance">["rows"][number]
export type Test = DataOf<"test-plan">["tests"][number]
export type PullRequest = DataOf<"pr-plan">["prs"][number]
export type Risk = NonNullable<DataOf<"risks">["risks"]>[number]
export type Default = NonNullable<DataOf<"risks">["defaults"]>[number]
export type Item = { type: "grant" } & DataOf<"grant">

export type Build = { unit: string; repo?: string; prs: string[] }
export type RuleWords = { says: string; outcome: ReportRule["outcome"] | null; parked?: string }

/** A lone requirements artifact has no screens or checks, so the requirement rows show neither. */
export type SpecInput = { product: Product }
export type ScreensInput = { screens: Screen[] }
export type FiguresInput = { facts: Figure[] }
export type DecisionsInput = DataOf<"decisions">
export type RisksInput = { risks: Risk[]; defaults: Default[] }
export type ErdInput = DataOf<"db-schema">
export type EndpointsInput = Omit<DataOf<"api">, "endpoints"> & {
  endpoints: (Endpoint & { readBy: Pick<Component, "id" | "name">[]; builtIn: Build[]; openApi?: OpenApiFacts })[]
}
export type ComponentsInput = { components: Component[]; screens: Sketched[]; builtIn: Build[]; note?: string }
export type Sketched = Omit<Screen, "image" | "links">
export type PrsInput = Omit<DataOf<"pr-plan">, "units" | "prs"> & { prs: (PullRequest & { serves: string[] })[]; units: Record<string, string> }
export type Unit = DataOf<"pr-plan">["units"][number]
/** A unit as the page draws it. `check` fails a `startsAfter` with no reason, and `render` draws only a checked artifact. */
export type Step = Omit<Unit, "startsAfter"> & { startsAfter?: { units: string[]; reason: string } }
/** Each unit of work, the pull requests that ship it, then the sentence on how the units run. */
export type UnitsInput = { steps: Step[]; ships: Record<string, Pick<PullRequest, "id" | "into">[]>; note?: string }
export type TestPlanInput = DataOf<"test-plan">
export type AcceptanceInput = DataOf<"acceptance">
/** Acceptance rows per requirement lane, with the tests that prove them. A lone artifact lacks one side: `tests` is null on an
 *  acceptance page, and a test plan's rows carry only the ids its tests prove. */
export type TraceInput = {
  rows: { requirement: { id: string; title: string } | null; acceptance: Acceptance[]; tests: Test[] | null }[]
  prsOf: Record<string, string[]>
  rules: Record<string, RuleWords>
}
export type ProseInput ={ src: string; text: string | null }
export type StatechartInput = Omit<DataOf<"statechart">, "runs"> & {
  runs: { id: string; label: string; note: string; report: ReportJson | null; checked: string | null }[]
}
