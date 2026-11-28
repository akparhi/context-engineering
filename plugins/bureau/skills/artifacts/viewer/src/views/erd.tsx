import type { ReactNode } from "react"
import { ArrowRightIcon, KeyRoundIcon, LinkIcon, TableIcon } from "lucide-react"
import type { ErdColumn, ErdDrawing, ErdLayout, ErdRelation, ErdTable } from "../../../scripts/layout/erd.ts"
import type { Mark } from "../inputs.ts"
import type { ErdInput } from "../inputs.ts"
import { Badge } from "@/components/ui/badge"
import { COPY } from "../copy.ts"
import { Disclosure, IdChip, LooseEnd, Subhead } from "../kit.tsx"
import type { ViewProps } from "../inputs.ts"

const e = COPY.erd
const ROW = 26, HEAD = 40

type Box = ErdDrawing["tables"][number]
type Point = ErdDrawing["relations"][number]["points"][number]

const MARK_TAG: Record<Mark, ReactNode> = {
  new: <Badge variant="delta">New</Badge>,
  changed: <Badge variant="deltaline">Changed</Badge>,
  reused: <Badge variant="dashed">Reused</Badge>,
}

function roundedPath(points: Point[], r: number) {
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

function Relation({ r, points, strong }: { r: ErdRelation; points: Point[]; strong: boolean }) {
  if (points.length < 2) return null
  const a = points[0], b = points.at(-1)!
  const da = Math.sign(points[1].x - a.x) || 1, db = Math.sign(points.at(-2)!.x - b.x) || -1
  const bars = (p: Point, d: number) => `M${p.x + d * 7},${p.y - 6}v12M${p.x + d * 12},${p.y - 6}v12`
  const foot = `M${a.x + da * 12},${a.y}L${a.x},${a.y - 6}M${a.x + da * 12},${a.y}L${a.x},${a.y + 6}${r.optional ? "" : `M${a.x + da * 16},${a.y - 6}v12`}`
  return (
    <g data-relation={r.id} className={`fill-none ${strong ? "stroke-muted-foreground/85" : "stroke-muted-foreground/55"}`} strokeWidth={1.25}>
      <path d={roundedPath(points, 6)} strokeDasharray={r.kind === "loose" ? "5 4" : undefined} />
      {r.kind !== "loose" && <path d={`${r.kind === "one" ? bars(a, da) : foot} ${bars(b, db)}`} />}
      {r.kind === "many" && r.optional && <circle cx={a.x + da * 19.5} cy={a.y} r={3.5} className="fill-card" />}
    </g>
  )
}

const fkOf = (layout: ErdLayout, t: ErdTable) => new Set(layout.relations.filter((r) => r.from === t.name).map((r) => r.fromCol))
const markedCol = (t: ErdTable, c: ErdColumn) => c.mark && t.mark !== "new"
const MARKED_TINT = "bg-delta-soft/70 shadow-[inset_2px_0_0_var(--color-delta-solid)]"

function ColumnRow({ t, c, fk }: { t: ErdTable; c: ErdColumn; fk: boolean }) {
  return (
    <div data-ref={`db:${t.name}.${c.name}`} className={`flex items-center justify-between gap-4 px-3 font-mono text-xs ${markedCol(t, c) ? MARKED_TINT : ""}`} style={{ height: ROW }}>
      <span className="flex min-w-0 items-center gap-1.5">
        {c.pk ? <KeyRoundIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" /> : fk ? <LinkIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" /> : <span className="w-3 shrink-0" />}
        <span className={`truncate ${c.pk ? "font-medium" : ""}`} aria-label={markedCol(t, c) ? `${c.name}, ${e.changedCol(c.mark!)}` : undefined}>{c.name}</span>
      </span>
      <span className="shrink-0 text-muted-foreground">{c.short}</span>
    </div>
  )
}

function TableBox({ t, box, fk }: { t: ErdTable; box: Box; fk: Set<string> }) {
  const fresh = t.mark !== "reused"
  return (
    <div data-table={t.name} className={`absolute overflow-hidden rounded-xl bg-card shadow-xs ${fresh ? "ring-1 ring-delta-line" : "ring-1 ring-foreground/15"}`} style={{ left: box.x, top: box.y, width: box.width, height: box.height }}>
      <div data-ref={`db:${t.name}`} className={`flex items-center justify-between gap-3 border-b px-3 ${fresh ? `border-delta-line ${t.mark === "new" ? "bg-delta-soft" : "bg-delta-soft/50"}` : "border-border bg-muted/70"}`}
        style={{ height: HEAD }}>
        <span className="truncate font-mono text-[13px] font-semibold">{t.name}</span>{MARK_TAG[t.mark]}
      </div>
      {t.columns.map((c) => <ColumnRow key={c.name} t={t} c={c} fk={fk.has(c.name)} />)}
    </div>
  )
}

function Diagram({ layout }: { layout: ErdLayout }) {
  const { drawing } = layout
  const tables = new Map(layout.tables.map((t) => [t.name, t]))
  const rels = new Map(layout.relations.map((r) => [r.id, r]))
  return (
    <div role="img" aria-label={e.diagram(drawing.tables.length)} data-part="diagram"
      className="overflow-x-auto overscroll-x-contain rounded-2xl bg-muted/50 ring-1 ring-foreground/10 dark:bg-muted/30">
      <div className="relative" style={{ width: drawing.width, height: drawing.height }}>
        <svg aria-hidden className="absolute inset-0 overflow-visible" width={drawing.width} height={drawing.height}>
          {drawing.relations.map((d) => {
            const r = rels.get(d.id)
            return r && <Relation key={r.id} r={r} points={d.points} strong={tables.get(r.from)?.mark !== "reused" || tables.get(r.to)?.mark !== "reused"} />
          })}
        </svg>
        {drawing.tables.map((box) => {
          const t = tables.get(box.name)
          return t && <TableBox key={box.name} t={t} box={box} fk={fkOf(layout, t)} />
        })}
      </div>
    </div>
  )
}

const Glyph = ({ d, dash }: { d: string; dash?: string }) => (
  <svg width={28} height={12} aria-hidden className="shrink-0 fill-none stroke-muted-foreground" strokeWidth={1.25}><path d={d} strokeDasharray={dash} /></svg>
)
function ErdLegend({ layout }: { layout: ErdLayout }) {
  const has = (k: ErdRelation["kind"]) => layout.relations.some((r) => r.kind === k)
  const marks = new Set(layout.tables.flatMap((t) => [t.mark, ...t.columns.flatMap((c) => (c.mark ? [c.mark] : []))]))
  const item = (mark: ReactNode, text: string) => <span className="inline-flex items-center gap-1.5">{mark}{text}</span>
  const l = e.legend
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-ink" data-part="legend">
      {marks.has("new") && item(MARK_TAG.new, l.new)}
      {marks.has("changed") && item(MARK_TAG.changed, l.changed)}
      {marks.has("reused") && item(MARK_TAG.reused, l.reused)}
      {has("many") && item(<Glyph d="M0 6h28M10 6L1 1M10 6L1 11M14 1v10M20 1v10M24 1v10" />, l.many)}
      {has("one") && item(<Glyph d="M0 6h28M4 1v10M8 1v10M20 1v10M24 1v10" />, l.one)}
      {has("loose") && item(<Glyph d="M0 6h28" dash="4 3" />, l.loose)}
      {layout.tables.some((t) => t.columns.some((c) => c.short.endsWith("?"))) && item(<span className="font-mono text-foreground">?</span>, l.empty)}
    </div>
  )
}

const Column = ({ table, col }: { table: string; col: string | null }) => <span className="font-mono text-[13px]">{col ? `${table}.${col}` : table}</span>
const Chips = ({ ids }: { ids: readonly string[] }) => <>{ids.map((r) => <IdChip key={r} id={r} />)}</>
const CheckList = ({ checks }: { checks: string[] }) => (
  <ul className="flex flex-col gap-1.5">{checks.map((c) => <li key={c} className="font-mono text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">{c.replace(/^CHECK\s+/, "")}</li>)}</ul>
)

function UnusedValues({ input, layout }: { input: ErdInput; layout: ErdLayout }) {
  const rows = (input.unused ?? []).flatMap((u) => {
    const [en, value] = u.value.split(".")
    const t = layout.tables.find((x) => x.columns.some((c) => c.type === en))
    const c = t?.columns.find((x) => x.type === en)
    return t && c ? [{ ...u, value, t: t.name, c: c.name }] : []
  })
  if (!rows.length) return null
  return (
    <ul className="mt-3 flex flex-col gap-1.5" data-part="unused">
      {rows.map((u) => (
        <li key={`${u.t}.${u.value}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-6">
          <LooseEnd>{e.unusedValue}</LooseEnd>
          <span>{e.theValue} <span className="font-mono text-[13px]">{u.value}</span> {e.of} <Column table={u.t} col={u.c} />. {u.why}</span>
        </li>
      ))}
    </ul>
  )
}

function TableDetail({ t, input, layout }: { t: ErdTable; input: ErdInput; layout: ErdLayout }) {
  const meta = input.tables?.find((m) => m.name === t.name)
  const mine = layout.relations.filter((r) => r.from === t.name || r.to === t.name)
  const indexMeta = new Map((input.indexes ?? []).map((ix) => [ix.name, ix]))
  return (
    <section className="min-w-0 rounded-2xl p-4 ring-1 ring-foreground/10" data-part="table-detail" aria-label={t.name}>
      <div className="flex flex-wrap items-center gap-2">
        <TableIcon aria-hidden className="size-4 text-muted-foreground" />
        <span className="font-mono text-[13px] font-medium">{t.name}</span>{MARK_TAG[t.mark]}
      </div>
      {meta?.role && <p className="mt-2 text-sm leading-6">{meta.role}</p>}
      {meta?.serves?.length ? <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">{e.serves} <Chips ids={meta.serves} /></div> : null}
      {!meta && t.mark === "reused" && <p className="mt-2 text-sm leading-6 text-muted-foreground">{e.reusedTable(t.columns.length)}</p>}
      {t.note && <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{t.note}</p>}
      {t.indexes.length > 0 && (
        <div className="mt-4">
          <Subhead>{e.indexes}</Subhead>
          <ul className="flex flex-col gap-2">
            {t.indexes.map((ix, i) => {
              const m = ix.name ? indexMeta.get(ix.name) : undefined
              return (
                <li key={ix.name ?? i} className="text-[13px] leading-5">
                  <span className="flex flex-wrap items-center gap-1.5"><span className="font-mono">({ix.columns.join(", ")})</span>{ix.unique && <Badge variant="secondary">{e.unique}</Badge>}{m?.serves && <Chips ids={m.serves} />}</span>
                  {ix.where && <span className="block font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">WHERE {ix.where}</span>}
                  {ix.note && <span className="block text-xs text-muted-foreground">{ix.note}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {t.checks.length > 0 && <div className="mt-4"><Subhead>{e.checks}</Subhead><CheckList checks={t.checks} /></div>}
      <div className="mt-4">
        <Subhead>{e.relations}</Subhead>
        <ul className="flex flex-col gap-2">
          {mine.length ? mine.map((r) => (
            <li key={r.id} className="text-[13px] leading-5">
              <Column table={r.from} col={r.fromCol} /> <ArrowRightIcon aria-hidden className="inline size-3 text-muted-foreground" /> <Column table={r.to} col={r.toCol} />
              <span className="block text-xs text-muted-foreground">{e.relWord[r.kind]}</span>
            </li>
          )) : <li className="text-xs text-muted-foreground">{e.none}</li>}
        </ul>
      </div>
    </section>
  )
}

/** The files the drawing comes from, as written: the DDL when the block has it, else the DBML, then the baseline it applies to. */
function ErdSource({ input, sources }: { input: ErdInput; sources: Record<string, string> }) {
  const files = [input.sql ?? input.src, ...(input.base ? [input.base] : [])]
  return (
    <div className="flex flex-col gap-4" data-part="source">
      {files.map((f) => (
        <figure key={f}>
          <figcaption className="font-mono text-xs text-muted-ink [overflow-wrap:anywhere]">{f === input.base ? e.baseOf(f) : f}</figcaption>
          <pre className="mt-2 rounded-2xl bg-muted/60 px-4 py-3 font-mono text-[13px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere] dark:bg-muted/40">{sources[f] ?? ""}</pre>
        </figure>
      ))}
    </div>
  )
}

/** The schema the artifact changes, laid out by `build`: New and Changed tables and columns against base, crow's-foot relations,
 *  every column of every table, then each table's role, indexes, checks and relations. */
export function ErdView({ input, layout, sources }: ViewProps<ErdInput, ErdLayout>) {
  if (!layout) return null
  return (
    <div className="@container/erd">
      {input.says && (
        <div className="grid gap-x-10 gap-y-2 text-[15px] leading-7 md:grid-cols-2" data-part="says">
          {input.says.split(/\n\s*\n/).map((para) => <p key={para}>{para}</p>)}
        </div>
      )}
      <UnusedValues input={input} layout={layout} />
      <div className="mt-4"><ErdLegend layout={layout} /></div>
      <div className="mt-3"><Diagram layout={layout} /></div>
      <div className="mt-5 flex flex-col gap-3">
        <Disclosure label={e.tables(layout.tables.length)}>
          <div className="grid gap-4 @2xl/erd:grid-cols-2 @5xl/erd:grid-cols-3">
            {layout.tables.map((t) => <TableDetail key={t.name} t={t} input={input} layout={layout} />)}
          </div>
        </Disclosure>
        <Disclosure label={e.sources}><ErdSource input={input} sources={sources} /></Disclosure>
      </div>
    </div>
  )
}
