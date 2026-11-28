import { Fragment, useEffect, useState } from "react"
import type { Build, Component, ComponentsInput, Screen } from "../inputs.ts"
import { COPY } from "../copy.ts"
import { IdChip, LooseEnd, Subhead } from "../kit.tsx"
import type { ViewProps } from "../inputs.ts"
import { FlowStrip, MarkBadge, ScreenPicture } from "./screens.tsx"

type Group = keyof typeof COPY.components.groups
const GROUP_OF: Record<Component["role"], Group> = { route: "page", layout: "page", component: "page", data: "data", wiring: "wiring" }
/** With no `parent` set, the route leads, then the layout, then what they hold. */
const ROLE_ORDER: Component["role"][] = ["route", "layout", "component", "data", "wiring"]
type Row = { c: Component; depth: number }

/** The group's parts in tree order: each part under its parent when the parent is in the same group. */
function treeOf(parts: Component[]): Row[] {
  const ids = new Set(parts.map((c) => c.id))
  const tops = parts.filter((c) => !c.parent || !ids.has(c.parent))
  const out: Row[] = []
  const walk = (c: Component, depth: number) => { out.push({ c, depth }); for (const k of parts) if (k.parent === c.id) walk(k, depth + 1) }
  for (const c of tops) walk(c, 0)
  return out
}

/** The parts a picked part outlines: its own region, else the region it shows through, else every drawn part that reads an
 *  endpoint it reads. */
function litBy(part: Component | undefined, components: Component[], screens: Screen[]): ReadonlySet<string> {
  if (!part) return new Set()
  const drawn = new Set(screens.flatMap((s) => s.regions.flatMap((r) => r.component ?? [])))
  if (drawn.has(part.id)) return new Set([part.id])
  if (part.shows) return new Set([part.shows])
  const reads = part.reads ?? []
  return new Set(components.filter((c) => drawn.has(c.id) && c.reads?.some((e) => reads.includes(e))).map((c) => c.id))
}
const draws = (s: Screen, lit: ReadonlySet<string>) => s.regions.filter((r) => r.component !== undefined && lit.has(r.component)).length
/** The state to show after a pick: the current one when it outlines something, else the first state that does. */
function stateFor(current: string | undefined, lit: ReadonlySet<string>, screens: Screen[]) {
  const shown = screens.find((s) => s.id === current)
  return !lit.size || (shown && draws(shown, lit)) ? current : (screens.find((s) => draws(s, lit))?.id ?? current)
}

/** The page picture beside the parts list. Picking a region outlines its part. */
export function ComponentsView({ input, focus }: ViewProps<ComponentsInput>) {
  const { components, screens, builtIn, note } = input
  const c = COPY.components
  const [picked, setPicked] = useState<string | null>(null)
  const [screenId, setScreenId] = useState<string | undefined>(screens[0]?.id)
  const part = components.find((x) => x.id === picked)
  const lit = litBy(part, components, screens)
  const screen = screens.find((s) => s.id === screenId) ?? screens[0]
  const pick = (id: string | null) => {
    setPicked(id)
    setScreenId((current) => stateFor(current, litBy(components.find((x) => x.id === id), components, screens), screens))
  }
  useEffect(() => {
    const target = components.find((x) => x.id === focus)
    if (!target) return
    setPicked(target.id)
    setScreenId((current) => stateFor(current, litBy(target, components, screens), screens))
  }, [focus, components, screens])

  const groups = (Object.keys(c.groups) as Group[]).flatMap((g) => {
    const parts = components.filter((x) => GROUP_OF[x.role] === g)
    return parts.length ? [{ g, rows: treeOf(parts.toSorted((x, y) => ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role))) }] : []
  })
  const nameOf = (id: string) => components.find((x) => x.id === id)?.name ?? id
  const drawn = new Set(screens.flatMap((s) => s.regions.flatMap((r) => r.component ?? [])))
  const here = new Set(screen?.regions.flatMap((r) => r.component ?? []))
  const pinned = part ? litBy(part, components, screens) : null
  const shown = screen && pinned ? draws(screen, pinned) : 0
  const says = !part || !pinned || (shown && pinned.has(part.id)) ? "" : shown ? c.worksThrough(part.name, shown) : pinned.size ? c.offPicture : c.nowhere
  return (
    <>
      {screen && <FlowStrip screens={screens} picked={screen.id} onPick={setScreenId} />}
      <div data-part="split" className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        {screen && (
          <div data-part="picture" className="min-w-0 lg:sticky lg:top-4">
            <ScreenPicture screen={screen} lit={lit} onPick={(id) => pick(id === picked ? null : id)} />
            <p className="mt-2 min-h-5 px-1 text-sm text-muted-ink" aria-live="polite">{says}</p>
            {screen.states?.length ? (
              <div className="mt-2 px-1">
                <Subhead>{c.pageStates}</Subhead>
                <ul className="flex flex-col gap-2">
                  {screen.states.map((st) => <li key={st.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm leading-6"><IdChip id={st.id} /><span className="text-muted-foreground">{st.says}</span></li>)}
                </ul>
              </div>
            ) : null}
          </div>
        )}
        <div data-part="parts" className="flex min-w-0 flex-col gap-8">
          {groups.map(({ g, rows }) => (
            <section key={g} data-group={g}>
              <h4 className="flex items-baseline gap-2 border-b border-border/70 pb-2 text-sm font-medium">{c.groups[g]}<span className="font-normal text-muted-ink tabular-nums">{rows.length}</span></h4>
              <ul>{rows.map((r) => (
                <PartRow key={r.c.id} {...r} lit={picked === r.c.id} dim={g === "page" && drawn.has(r.c.id) && !here.has(r.c.id) && picked !== r.c.id} nameOf={nameOf} />
              ))}</ul>
            </section>
          ))}
          {(builtIn.length > 0 || note) && (
            <p data-part="built-in" className="text-sm leading-6 text-muted-foreground">
              {builtIn.length > 0 && <>{c.builtIn} <BuiltIn builds={builtIn} />.</>}{builtIn.length > 0 && note && " "}{note}
            </p>
          )}
        </div>
      </div>
    </>
  )
}

const names = (ids: string[], label: (id: string) => string) => ids.map(label).join(", ")

/** Each unit as `U3 shelf-web`. */
export const BuiltIn = ({ builds }: { builds: Build[] }) => builds.map((b) => [b.unit, b.repo].filter(Boolean).join(" ")).join(", ")

/** A path that wraps after a slash before it breaks inside a segment. */
export const atSlashes = (path: string) => path.split("/").map((part, i) => <Fragment key={i}>{i > 0 && <>/<wbr /></>}{part}</Fragment>)

const RAIL: Record<Component["mark"], string> = { new: "border-delta-line", changed: "border-delta-line", reused: "border-dashed border-foreground/25" }

/** One part in three short lines: id, name and its mark; what it does; then what it reads, the requirements it serves and where
 *  it lives. `dim` is a part drawn on another picture. */
function PartRow({ c, depth, lit, dim, nameOf }: Row & { lit: boolean; dim: boolean; nameOf: (id: string) => string }) {
  const t = COPY.components
  const path = c.file && <span className="font-mono [overflow-wrap:anywhere]">{c.repo && `${c.repo} `}{atSlashes(c.file)}</span>
  const meta = [
    c.reads?.length ? <span key="reads">{t.reads} {names(c.reads, (id) => id)}</span> : null,
    c.serves?.length ? <span key="serves" className="inline-flex flex-wrap gap-1">{c.serves.map((r) => <IdChip key={r} id={r} />)}</span> : <LooseEnd key="serves">{t.servesNone}</LooseEnd>,
    c.shows ? <span key="shows">{t.shows} {nameOf(c.shows)}</span> : null,
    path ? <span key="file" className="min-w-0 flex-1 basis-40">{path}</span> : null,
  ].filter(Boolean)
  return (
    <li data-ref={c.id} data-dim={dim || undefined} style={{ marginInlineStart: `${depth * 1.25}rem` }}
      className={`border-b border-l-[3px] border-b-border/60 py-3 pr-1 pl-3 ${RAIL[c.mark]} ${lit ? "bg-muted" : ""} ${dim ? "opacity-55" : ""}`}>
      <div className="flex items-start gap-x-2">
        <span className="font-mono text-sm leading-6 text-muted-ink">{c.id}</span>
        <span className="min-w-0 font-mono text-[15px] leading-6 font-medium [overflow-wrap:anywhere]">{c.name}</span>
        <span className="ml-auto shrink-0"><MarkBadge mark={c.mark} /></span>
      </div>
      <p className="mt-1 text-base leading-6 text-muted-ink">{c.does}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-ink">
        {meta.map((m, i) => <Fragment key={i}>{i > 0 && <span aria-hidden>·</span>}{m}</Fragment>)}
      </p>
    </li>
  )
}
