import { useId, type ReactNode } from "react"
import { ArrowRightIcon, CheckIcon } from "lucide-react"
import type { ArrowId, BugPath, ChartGraph, ChartLayout, RunLayout, StateId } from "../../../scripts/layout/chart.ts"
import { FONTS, textWidth } from "../../../scripts/layout/text.ts"
import type { ReportJson, StatechartInput } from "../inputs.ts"
import { Badge } from "@/components/ui/badge"
import { COPY } from "../copy.ts"
import { Disclosure, IdChip, LooseEnd } from "../kit.tsx"
import type { Links } from "../inputs.ts"
import type { ViewProps } from "../inputs.ts"

type Run = StatechartInput["runs"][number]
type Status = "holds" | "breaks" | "unchecked"
type Trigger = NonNullable<StatechartInput["triggers"]>[string]
type Note = NonNullable<StatechartInput["notes"]>[string]

const s = COPY.statechart
const ROW_H = 17, PAD = 12

const BARE = "chart"
const runsOf = (input: StatechartInput, layout: ChartLayout): Run[] =>
  input.runs.length ? input.runs : layout[BARE] ? [{ id: BARE, label: "", note: "", report: null, checked: null }] : []

function statusOf(report: ReportJson | null, rule: string): Status {
  const outcome = report?.rules.find((r) => r.name === rule)?.outcome
  return outcome === "broken" ? "breaks" : outcome === "holds" ? "holds" : "unchecked"
}
const noteOf = (input: StatechartInput, run: string, rule: string): Note | undefined => input.notes?.[`${run}:${rule}`]
const isFixed = (input: StatechartInput, run: string, rule: string) => noteOf(input, run, rule)?.verdict === "fixed"
const ruleNames = (input: StatechartInput) => Object.keys(input.says).filter((n) => !input.hide?.includes(n))
/** A rule that guards no requirement and is not parked: a loose end. */
const guardsNone = (input: StatechartInput, rule: string) => !input.serves?.[rule]?.length && !input.parked?.[rule]

/** The drawing for the red rule: its path as lines, and the ways back listed inside their boxes, so every arrow shows once. */
const graphOf = (chart: RunLayout, rule: string | null): ChartGraph =>
  chart.graphs[rule !== null && rule in chart.pick.rules ? chart.pick.rules[rule] : chart.pick.none]

function roundedPath(points: { x: number; y: number }[], r: number) {
  if (points.length < 3) return `M${points.map((p) => `${p.x},${p.y}`).join(" L")}`
  let d = `M${points[0].x},${points[0].y}`
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i - 1], c = points[i], n = points[i + 1]
    const l1 = Math.hypot(c.x - p.x, c.y - p.y), l2 = Math.hypot(n.x - c.x, n.y - c.y), k = Math.min(r, l1 / 2, l2 / 2)
    d += ` L${c.x - ((c.x - p.x) / l1) * k},${c.y - ((c.y - p.y) / l1) * k} Q${c.x},${c.y} ${c.x + ((n.x - c.x) / l2) * k},${c.y + ((n.y - c.y) / l2) * k}`
  }
  const last = points.at(-1)!
  return `${d} L${last.x},${last.y}`
}

/** The version of the model this chart draws, with how many of its rules break, and its note. */
function RunHead({ run, input }: { run: Run; input: StatechartInput }) {
  const broken = run.report?.rules.filter((r) => r.outcome === "broken") ?? []
  const fixed = broken.filter((r) => isFixed(input, run.id, r.name)).length
  return (
    <div data-part="run" className="basis-full">
      <h3 className="font-heading text-base font-medium">{run.label} <span className="font-sans text-sm font-normal text-muted-ink">· {s.tabWord(broken.length - fixed, fixed, run.report !== null)}</span></h3>
      {run.note && <p className="mt-1 max-w-[78ch] text-sm leading-6 text-muted-foreground">{run.note}</p>}
    </div>
  )
}

type Lit = { nodes: Set<StateId>; edges: Set<ArrowId>; path: BugPath | null }
function litOf(chart: RunLayout, rule: string | null): Lit {
  const path = rule === null ? null : chart.paths[rule] ?? null
  return { path, nodes: new Set(path?.states), edges: new Set(path?.arrows.filter((a): a is ArrowId => a !== null)) }
}

const GREY_LINE = "stroke-muted-foreground/70"
function Edge({ e, lit, marker }: { e: ChartGraph["edges"][number]; lit: Lit; marker: (red: boolean) => string }) {
  if (e.points.length < 2) return null
  const red = e.id !== "start" && lit.edges.has(e.id)
  return (
    <path d={roundedPath(e.points, 8)} fill="none" data-edge={e.id} markerEnd={`url(#${marker(red)})`}
      className={`${red ? "stroke-break-solid" : GREY_LINE}`}
      strokeWidth={red ? 1.8 : 1.2} />
  )
}

function EdgeLabel({ e, lit }: { e: ChartGraph["edges"][number]; lit: Lit }) {
  const l = e.label
  if (!l) return null
  const red = e.id !== "start" && lit.edges.has(e.id)
  return (
    <g transform={`translate(${l.x},${l.y})`}>
      <rect width={l.width} height={l.height} rx={6} className={`fill-card ${red ? "stroke-break-line" : "stroke-foreground/10"}`} />
      <text textAnchor="middle" className={`text-[12px] font-medium ${red ? "fill-break-ink" : "fill-muted-ink"}`}>
        {l.lines.map((line, i) => <tspan key={i} x={l.width / 2} y={14 + i * 15}>{line}</tspan>)}
      </text>
    </g>
  )
}

function StateBox({ n, lit, broken, mayBreak }: { n: ChartGraph["nodes"][number]; lit: Lit; broken: boolean; mayBreak: boolean }) {
  const on = lit.nodes.has(n.id)
  const visits = lit.path ? lit.path.states.flatMap((id, i) => (id === n.id ? [i] : [])) : []
  const chip = visits.join(", "), chipW = Math.max(22, textWidth(chip, FONTS.chip) + 14)
  const stroke = on || broken ? "stroke-break-solid" : mayBreak ? "stroke-break-line" : "stroke-foreground/25"
  return (
    <g data-ref={n.id} data-state={n.id}>
      <rect x={n.x} y={n.y} width={n.width} height={n.height} rx={10} className="fill-card" />
      <rect x={n.x} y={n.y} width={n.width} height={n.height} rx={10} className={`${broken ? "fill-break-soft" : "fill-none"} ${stroke}`}
        strokeWidth={broken ? 2 : on ? 1.5 : 1} strokeDasharray={mayBreak && !broken && !on ? "4 3" : undefined} />
      <text textAnchor="middle" className="fill-foreground text-[13px] font-medium">
        {n.lines.map((line, i) => <tspan key={i} x={n.x + n.width / 2} y={n.y + n.titleHeight / 2 + 4.5 + (i - (n.lines.length - 1) / 2) * 17}>{line}</tspan>)}
      </text>
      {n.rows.length > 0 && <line x1={n.x + 8} x2={n.x + n.width - 8} y1={n.y + n.titleHeight} y2={n.y + n.titleHeight} className="stroke-foreground/12" />}
      {n.rows.map((r, i) => (
        <text key={r.arrow} x={n.x + 14} y={n.y + n.titleHeight + 17 + i * ROW_H} className="fill-muted-ink text-[12px]">
          <tspan className="fill-foreground font-medium">{r.on}</tspan> → {r.to}
        </text>
      ))}
      {visits.length > 0 && (
        <g transform={`translate(${n.x - 10},${n.y - 11})`}>
          <rect width={chipW} height={22} rx={11} className="fill-secondary stroke-border" strokeWidth={1} />
          <text x={chipW / 2} y={15.5} textAnchor="middle" className="fill-foreground text-[12px] font-semibold">{chip}</text>
        </g>
      )}
    </g>
  )
}

function Chart({ chart, graph, lit, label }: { chart: RunLayout; graph: ChartGraph; lit: Lit; label: string }) {
  const uid = useId().replace(/[^\w-]/g, "")
  const marker = (red: boolean) => `${uid}-${red ? "break" : "arrow"}`
  const brokenAt = new Set([...Object.values(chart.paths).map((p) => p.states.at(-1)!), ...chart.states.flatMap((st) => (st.mark === "breaks" ? [st.id] : []))])
  const mayBreak = new Set(chart.states.flatMap((st) => (st.mark === "mayBreak" ? [st.id] : [])))
  const W = graph.width + PAD * 2, H = graph.height + PAD * 2
  return (
    <div data-part="chart" className="overflow-x-auto overscroll-x-contain rounded-3xl bg-card p-3 ring-1 ring-foreground/10">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mx-auto block font-sans">
        <defs>
          {[false, true].map((red) => (
            <marker key={String(red)} id={marker(red)} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,1 L9,5 L0,9 z" className={red ? "fill-break-solid" : "fill-muted-foreground/85"} />
            </marker>
          ))}
        </defs>
        <g transform={`translate(${PAD},${PAD})`}>
          {graph.groups.map((g) => (
            <rect key={g.name} x={g.x} y={g.y} width={g.width} height={g.height} rx={16} className="fill-muted/60 stroke-foreground/22" strokeDasharray="4 4" />
          ))}
          {graph.edges.map((e) => <Edge key={e.id} e={e} lit={lit} marker={marker} />)}
          {graph.groups.map((g) => {
            const w = textWidth(g.name, FONTS.label) + 16
            return (
              <g key={g.name} transform={`translate(${g.x + 10},${g.y + 9})`}>
                <rect width={w} height={22} rx={11} className="fill-card" />
                <text x={8} y={15.5} className="fill-muted-ink text-[12px] font-medium">{g.name}</text>
              </g>
            )
          })}
          {graph.edges.map((e) => <EdgeLabel key={e.id} e={e} lit={lit} />)}
          <circle cx={graph.start.x + 7} cy={graph.start.y + 7} r={7} className="fill-foreground" />
          {graph.nodes.map((n) => <StateBox key={n.id} n={n} lit={lit} broken={brokenAt.has(n.id)} mayBreak={mayBreak.has(n.id)} />)}
        </g>
      </svg>
    </div>
  )
}

const Swatch = ({ className }: { className: string }) => <span aria-hidden className={`h-3 w-4 shrink-0 rounded-[4px] ${className}`} />
/** `red` adds the two red marks. The view leaves them out when a band already names the break. */
function ChartLegend({ chart, graph, red }: { chart: RunLayout; graph: ChartGraph; red: boolean }) {
  const row = graph.nodes.flatMap((n) => n.rows)[0]
  const l = s.legend
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-ink" data-part="legend">
      <span className="inline-flex items-center gap-1.5"><Swatch className="bg-card ring-1 ring-foreground/25" />{l.state}</span>
      {graph.groups.length > 0 && <span className="inline-flex items-center gap-1.5"><Swatch className="border border-dashed border-foreground/30 bg-muted/60" />{l.group}</span>}
      {row && <span className="inline-flex items-center gap-1"><span className="font-medium text-foreground">{row.on}</span>→ {row.to}{l.row}</span>}
      {red && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 bg-break-solid" />{l.path}</span>}
      {red && Object.keys(chart.paths).length > 0 && <span className="inline-flex items-center gap-1.5"><Swatch className="bg-break-soft ring-[1.5px] ring-break-solid" />{l.breaks}</span>}
      {chart.states.some((st) => st.mark === "mayBreak") && <span className="inline-flex items-center gap-1.5"><Swatch className="border border-dashed border-break-line" />{l.mayBreak}</span>}
    </div>
  )
}

function TriggerLine({ trigger }: { trigger: Trigger }) {
  if ("endpoint" in trigger) return <span className="inline-flex items-center gap-1.5">{s.trigger.endpoint} <IdChip id={trigger.endpoint} /></span>
  const [lead, words] = "event" in trigger ? [s.trigger.event, trigger.event] : "job" in trigger ? [s.trigger.job, trigger.job]
    : "ops" in trigger ? [s.trigger.ops, trigger.ops] : [s.trigger.time, trigger.time]
  return <span>{lead} {words}</span>
}

function StepRow({ i, last, at, input }: { i: number; last: number; at: { state: string; step?: string }; input: StatechartInput }) {
  const trigger = at.step === undefined ? undefined : input.triggers?.[at.step]
  const stored = input.stored?.[at.state]
  return (
    <li className="rounded-xl">
      <div className="flex min-w-0 items-baseline gap-2.5 px-2 py-1 text-sm">
        <span className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs font-semibold tabular-nums ${i === last ? "ring-[1.5px] ring-break-solid" : ""}`}>{i}</span>
        <span className="min-w-0">
          {at.step && <><span className="text-muted-foreground">{at.step}</span> <ArrowRightIcon aria-hidden className="inline size-3.5 text-muted-foreground" /> </>}
          <span className={`font-medium ${i === last ? "text-break-ink" : ""}`}>{at.state}</span>
        </span>
      </div>
      {(trigger || stored) && (
        <span className="flex flex-wrap gap-x-3 gap-y-0.5 pr-2 pb-1.5 pl-[2.625rem] text-xs leading-5 text-muted-ink">
          {trigger && <TriggerLine trigger={trigger} />}
          {stored && <span>{s.kept} <span className="font-mono text-foreground">{stored}</span></span>}
        </span>
      )}
    </li>
  )
}

/** The shortest path to the break, every step with what triggers it: the band above it names the rule. */
function Stepper({ rule, run, input }: { rule: string; run: Run; input: StatechartInput }) {
  const broken = run.report?.rules.find((r) => r.name === rule)
  const path = broken?.outcome === "broken" ? broken.path ?? [] : []
  const loop = broken?.outcome === "broken" ? broken.loop : undefined
  return (
    <section aria-label={s.stepsTitle} data-part="stepper">
      <ol className="flex flex-col gap-0.5">
        {path.map((at, i) => <StepRow key={i} i={i} last={path.length - 1} at={at} input={input} />)}
      </ol>
      {loop && <p className="mt-2 text-sm text-muted-foreground">{loop.stutters ? s.stutters(loop.start) : s.loop(loop.start)}</p>}
    </section>
  )
}

/** Both sides of the open rule's decision, the chosen one first. */
function Decision({ decision }: { decision: NonNullable<Note["decision"]> }) {
  const side = ([head, text]: readonly [string, string], chosen: boolean) => (
    <div className={`rounded-2xl p-3 ${chosen ? "bg-muted/60 ring-1 ring-foreground/15 dark:bg-muted/40" : "border border-dashed border-foreground/25"}`}>
      <div className="text-xs font-medium text-muted-ink">{chosen ? s.chosen : s.other}</div>
      <div className={`mt-1 text-sm leading-5 font-medium ${chosen ? "" : "text-muted-foreground"}`}>{head}</div>
      <p className="mt-1 text-sm leading-5 text-muted-foreground">{text}</p>
    </div>
  )
  return <section className="grid gap-2" data-part="decision">{side(decision.chosen, true)}{side(decision.other, false)}</section>
}

const STATUS_BADGE: Record<Status, ReactNode> = {
  holds: <Badge variant="pass"><CheckIcon />{s.status.holds}</Badge>,
  breaks: <Badge variant="break">{s.status.breaks}</Badge>,
  unchecked: <Badge variant="dashed">{s.status.unchecked}</Badge>,
}

function RuleRow({ name, run, input }: { name: string; run: Run; input: StatechartInput }) {
  const status = statusOf(run.report, name), note = noteOf(input, run.id, name), fixed = isFixed(input, run.id, name)
  const open = status === "breaks" && !fixed
  const serves = input.serves?.[name] ?? [], parked = input.parked?.[name]
  return (
    <li data-ref={`rule:${name}`} data-rule={name} data-status={status} className={`scroll-mt-28 rounded-2xl p-3 ${open ? "bg-break-soft" : ""}`}>
      <div className="text-sm leading-5 font-medium">{input.says[name]}</div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {STATUS_BADGE[status]}
        {fixed && <Badge variant="pass"><CheckIcon />{s.fixed}</Badge>}
        {serves.map((r) => <IdChip key={r} id={r} />)}
        {guardsNone(input, name) && <LooseEnd>{s.guardsNone}</LooseEnd>}
        <span className="font-mono text-xs text-muted-ink">{name}</span>
      </div>
      {parked && !serves.length && <p className="mt-1.5 text-sm leading-6 text-muted-foreground"><span className="font-medium text-foreground">{s.parked}</span> {parked}</p>}
      {note && status === "breaks" && <p className={`mt-2 text-sm leading-6 ${open ? "text-muted-ink" : "text-muted-foreground"}`}>{note.text}</p>}
    </li>
  )
}

const RANK: Record<Status, number> = { breaks: 0, unchecked: 1, holds: 2 }

/** Every rule but the one the band names, listed under a head that counts every rule, the banded one too. */
function OtherRules({ names, banded, run, input }: { names: string[]; banded: string | null; run: Run; input: StatechartInput }) {
  const listed = names.filter((n) => n !== banded)
  if (!listed.length) return null
  const count = (status: Status) => names.filter((n) => statusOf(run.report, n) === status).length
  return (
    <section className="mt-3" data-part="rules">
      <Disclosure label={s.rulesCount(count("holds"), names.length, count("breaks"))}>
        <ul className="grid gap-1 @2xl:grid-cols-2">{listed.map((n) => <RuleRow key={n} name={n} run={run} input={input} />)}</ul>
      </Disclosure>
    </section>
  )
}

/** The rule the chart is red for, at full width: what breaks, what it guards, the test that replays it, and why it matters. */
function RuleBand({ rule, run, input, links }: { rule: string; run: Run; input: StatechartInput; links: Links }) {
  const note = noteOf(input, run.id, rule), serves = input.serves?.[rule] ?? [], proven = links[`rule:${rule}`] ?? []
  const fixed = isFixed(input, run.id, rule)
  return (
    <section data-part="band" data-ref={`rule:${rule}`} data-rule={rule} data-status="breaks"
      className={`mt-3 scroll-mt-28 rounded-2xl p-3.5 ring-1 ${fixed ? "bg-muted/60 ring-foreground/10" : "bg-break-soft ring-break-line"}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        {fixed ? <Badge variant="pass"><CheckIcon />{s.fixed}</Badge> : <Badge variant="break">{s.status.breaks}</Badge>}
        <h4 className="font-heading text-xl font-medium tracking-tight">{input.says[rule]}</h4>
        {serves.map((r) => <IdChip key={r} id={r} />)}
        {guardsNone(input, rule) && <LooseEnd>{s.guardsNone}</LooseEnd>}
        <span className="font-mono text-xs text-muted-ink">{rule}</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-sm text-muted-ink">
          {proven.length ? <>{s.provenBy} {proven.map((id) => <IdChip key={id} id={id} />)}</> : <LooseEnd>{s.noReplay}</LooseEnd>}
        </span>
      </div>
      {note && <p className="mt-2 text-sm leading-5 text-muted-ink">{note.text}</p>}
    </section>
  )
}

function ChartSource({ module, chart, checked }: { module: string; chart: RunLayout; checked: string | null }) {
  return (
    <section className="mt-3" data-part="source">
      <Disclosure label={s.source}>
      <p className="max-w-[78ch] text-sm leading-6 text-muted-foreground">{s.sourceSays(module, chart.states.length, chart.arrows.length)}</p>
      {checked && <p className="mt-1 max-w-[78ch] text-sm leading-6 text-muted-foreground" data-part="checked">{s.checked(checked)}</p>}
      </Disclosure>
    </section>
  )
}

/** The states a system moves through, laid out by `build`. A bar holds the version and the key, then the
 *  glossary. When a rule breaks, a band names it, its whole shortest path is red, and a rail beside the chart lists every step of
 *  that path and shows both sides of its decision. */
export function StatechartView({ input, layout = {}, links }: ViewProps<StatechartInput, ChartLayout>) {
  const run = runsOf(input, layout)[0]
  if (!run) return null
  const chart = Object.hasOwn(layout, run.id) ? layout[run.id] : undefined
  const rule = chart?.focus ?? null
  const path = rule === null ? undefined : chart?.paths[rule]
  const lit = chart ? litOf(chart, rule) : null
  const graph = chart && graphOf(chart, rule)
  const banded = rule !== null && path !== undefined ? rule : null
  const note = banded && run.report ? noteOf(input, run.id, banded) : undefined
  const module = run.report?.module ?? chart?.states[0]?.id.match(/^sc:([^/]+)\//)?.[1] ?? ""
  const names = ruleNames(input).sort((a, b) => RANK[statusOf(run.report, a)] - RANK[statusOf(run.report, b)])
  const terms = input.terms ?? []

  return (
    <div className="@container">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-part="bar">
        {run.id !== BARE && <RunHead run={run} input={input} />}
        {chart && graph && lit && <ChartLegend chart={chart} graph={graph} red={lit.path !== null && !banded} />}
      </div>
      {terms.length > 0 && (
        <dl className="mt-2 flex flex-col gap-0.5 text-xs leading-5 text-muted-ink" data-part="glossary">
          {terms.map((t) => <div key={t.word}><dt className="inline font-medium text-foreground">{t.word}:</dt> <dd className="inline">{t.means}</dd></div>)}
        </dl>
      )}
      {(!chart || !run.report) && <p className="mt-3 text-sm leading-6 text-muted-ink">{!chart ? s.noChart : s.noReport}</p>}
      {banded && <RuleBand rule={banded} run={run} input={input} links={links} />}
      {chart && graph && lit && (
        <div className={`mt-3 grid items-start gap-4 ${banded ? "@[60rem]:grid-cols-[642px_minmax(0,1fr)]" : ""}`}>
          <div className="min-w-0">
            <Chart chart={chart} graph={graph} lit={lit} label={s.chartLabel(module, chart.states.length)} />
            {module && <ChartSource module={module} chart={chart} checked={run.checked} />}
          </div>
          {banded && (
            <aside className="min-w-0" data-part="rail">
              <Disclosure label={s.stepsTitle}>
                <div className="grid items-start gap-3 @2xl:grid-cols-2 @[60rem]:grid-cols-1">
                  <Stepper rule={banded} run={run} input={input} />
                  {note?.decision && <Decision decision={note.decision} />}
                </div>
              </Disclosure>
            </aside>
          )}
        </div>
      )}
      <OtherRules names={names} banded={banded} run={run} input={input} />
    </div>
  )
}
