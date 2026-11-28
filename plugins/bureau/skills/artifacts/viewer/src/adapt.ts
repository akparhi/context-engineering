/** Maps one checked artifact, and the files it names, into the one view that draws it. A lone artifact has no plan around it, so
 *  every field only a cross-plan join fills is left empty, and its view hides it. */
import type { ChartLayout } from "../../scripts/layout/chart.ts"
import type { ErdLayout } from "../../scripts/layout/erd.ts"
import { type Read, shownText } from "../../scripts/fileref.ts"
import type { DataOf, TypeName } from "../../scripts/registry.ts"
import { openApiFacts } from "../../scripts/types/api.ts"
import type {
  AcceptanceInput, ComponentsInput, DecisionsInput, EndpointsInput, ErdInput, FiguresInput, Item, ProseInput, PrsInput, PullRequest,
  ReportJson, RisksInput, ScreensInput, SpecInput, StatechartInput, TestPlanInput, UnitsInput,
} from "./inputs.ts"

export type GrantInput = { grant: Item; prs: PullRequest[] }

/** One artifact as the view that draws it. `layout` is the drawing `render` computes before the page loads. */
export type Drawn =
  | { view: "spec"; input: SpecInput }
  | { view: "acceptance"; input: AcceptanceInput }
  | { view: "test-plan"; input: TestPlanInput }
  | { view: "screens"; input: ScreensInput }
  | { view: "components"; input: ComponentsInput }
  | { view: "endpoints"; input: EndpointsInput }
  | { view: "erd"; input: ErdInput; layout?: ErdLayout }
  | { view: "statechart"; input: StatechartInput; layout?: ChartLayout }
  | { view: "prs"; input: PrsInput; work: UnitsInput }
  | { view: "decisions"; input: DecisionsInput }
  | { view: "risks"; input: RisksInput }
  | { view: "prose"; input: ProseInput }
  | { view: "figures"; input: FiguresInput }
  | { view: "grant"; input: GrantInput }

/** What the page embeds. `sources` holds the text of each file a view shows as written, by its path in the artifact's folder.
 *  `width` fixes the page's width; `fits` is the width a diagram needs, which the page may grow to. */
export type PageData = {
  title: string; file: string; drawn: Drawn; sources: Record<string, string>; theme?: "light" | "dark"; width?: number; fits?: number
  /** Every fold starts open. Without it only each view's main part shows. */
  expand?: true
}

export type Adapted = { title: string; drawn: Drawn; sources: Record<string, string> }

const unique = <T>(values: T[]) => [...new Set(values)]
const textsOf = (read: Read, refs: (string | undefined)[]) =>
  Object.fromEntries(refs.flatMap((ref) => { const text = ref === undefined ? null : read(ref); return text === null ? [] : [[ref, text]] }))
const reportAt = (read: Read, dir: string) => {
  const text = read(`${dir}/report.json`)
  return text === null ? null : (JSON.parse(text) as ReportJson)
}
/** The sentence statechart's `report.md` opens with, such as "TLC reached 111 states and 423 steps." */
const checkedAt = (read: Read, dir: string) => read(`${dir}/report.md`)?.match(/^TLC reached .*$/m)?.[0] ?? null

const stepOf = ({ startsAfter, ...u }: DataOf<"pr-plan">["units"][number]) =>
  startsAfter ? { ...u, startsAfter: { units: startsAfter.units, reason: startsAfter.reason ?? "" } } : u

const ADAPTERS: { [T in TypeName]: (data: DataOf<T>, read: Read) => Adapted } = {
  requirements: (data) => "none" in data
    ? { title: "Requirements", drawn: { view: "prose", input: { src: "", text: data.none } }, sources: {} }
    : { title: "Requirements", drawn: { view: "spec", input: { product: data } }, sources: {} },
  acceptance: (data) => ({ title: "Acceptance", drawn: { view: "acceptance", input: data }, sources: {} }),
  "test-plan": (data) => ({ title: "Test plan", drawn: { view: "test-plan", input: data }, sources: {} }),
  screens: (data) => ({ title: "Screens", drawn: { view: "screens", input: { screens: data.screens } }, sources: {} }),
  components: (data) => ({
    title: "Components", drawn: { view: "components", input: { components: data.components, screens: [], builtIn: [], note: data.note } }, sources: {},
  }),
  api: ({ endpoints = [], ...rest }, read) => {
    const factsOf = openApiFacts(rest.src === undefined ? null : read(rest.src))
    const drawn = endpoints.map((e) => {
      const openApi = factsOf(e.method, e.path)
      return { ...e, readBy: [], builtIn: [], ...(openApi && { openApi }) }
    })
    return { title: "API", drawn: { view: "endpoints", input: { ...rest, endpoints: drawn } }, sources: endpoints.length ? {} : textsOf(read, [rest.src]) }
  },
  "db-schema": (data, read) => ({
    title: "Database schema", drawn: { view: "erd", input: data }, sources: textsOf(read, [data.sql ?? data.src, data.base]),
  }),
  statechart: ({ runs = [], ...rest }, read) => ({
    title: "Behavior",
    drawn: {
      view: "statechart",
      input: { ...rest, runs: runs.map((r) => ({ id: r.id, label: r.label, note: r.note, report: reportAt(read, r.dir), checked: checkedAt(read, r.dir) })) },
    },
    sources: textsOf(read, [rest.mmd]),
  }),
  "pr-plan": ({ units, prs, note, ...rest }) => {
    const unitOf = new Map(units.map((u) => [u.id, u]))
    const shippedIn = Map.groupBy(prs.flatMap((p) => p.steps.map((step) => ({ step, pr: p.id }))), (s) => s.step)
    const drawn = prs.map((p) => {
      const shipped = p.steps.flatMap((id) => unitOf.get(id) ?? [])
      const waitsOn = shipped.flatMap((u) => [...(u.mergesAfter ?? []), ...(u.startsAfter?.units ?? [])])
      const after = unique([...(p.after ?? []), ...waitsOn.flatMap((id) => shippedIn.get(id)?.map((s) => s.pr) ?? [])]).filter((id) => id !== p.id)
      return { ...p, ...(after.length ? { after } : {}), serves: unique(shipped.flatMap((u) => u.serves ?? [])) }
    })
    const titles = Object.fromEntries(units.filter((u) => shippedIn.has(u.id)).map((u) => [u.id, u.title]))
    const ships = Object.fromEntries(units.map((u) => [u.id, prs.filter((p) => p.steps.includes(u.id)).map((p) => ({ id: p.id, into: p.into }))]))
    return { title: "Pull requests", drawn: { view: "prs", input: { ...rest, prs: drawn, units: titles }, work: { steps: units.map(stepOf), ships, note } }, sources: {} }
  },
  decisions: (data) => ({ title: "Decisions", drawn: { view: "decisions", input: data }, sources: {} }),
  risks: (data) => ({ title: "Risks", drawn: { view: "risks", input: { risks: data.risks ?? [], defaults: data.defaults ?? [] } }, sources: {} }),
  prose: (data, read) => ({
    title: data.heading ?? "Prose", drawn: { view: "prose", input: { src: data.src, text: shownText(read, { ref: data.src, heading: data.heading }) } }, sources: {},
  }),
  evidence: (data) => ({ title: "Evidence", drawn: { view: "figures", input: { facts: data.figures } }, sources: {} }),
  grant: (data) => ({ title: "Grant", drawn: { view: "grant", input: { grant: { type: "grant", ...data }, prs: [] } }, sources: {} }),
}

export const adapt = <T extends TypeName>(type: T, data: DataOf<T>, read: Read): Adapted => ADAPTERS[type](data, read)
