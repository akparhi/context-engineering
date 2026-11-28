import { BotIcon, UserIcon, type LucideIcon } from "lucide-react"
import type { Item } from "../inputs.ts"
import type { PullRequest } from "../inputs.ts"
import { COPY } from "../copy.ts"
import { IdChip, Subhead } from "../kit.tsx"

type Grant = Extract<Item, { type: "grant" }>
type Line = Grant["allow"][number]

/** What the agent does alone, what it asks first, and which pull requests merge with no person. Each line keeps its grant key in
 *  `data-grant-key`. */
export function GrantView({ grant, prs }: { grant: Grant; prs: PullRequest[] }) {
  const g = COPY.grant
  const auto = prs.filter((p) => p.merge.by !== "human")
  return (
    <div data-part="grant">
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        <div>
          <Lines title={g.asks} icon={UserIcon} lines={grant.ask} part="ask" />
          {(prs.length > 0 || grant.clearance) && (
            <p className="mt-4 border-t border-border/60 pt-3 text-sm leading-6" data-part="clearance">
              {prs.length > 0 && <><span className="font-medium">{g.autoMerge}</span>{" "}
                {auto.length ? auto.map((p) => <span key={p.id} className="mr-1.5 inline-block align-middle"><IdChip id={p.id} /></span>) : g.none}</>}
              {grant.clearance && <span className="block text-muted-foreground">{grant.clearance}</span>}
            </p>
          )}
        </div>
        <Lines title={g.alone} icon={BotIcon} lines={grant.allow} part="allow" />
      </div>
    </div>
  )
}

function Lines({ title, icon: Icon, lines, part }: { title: string; icon: LucideIcon; lines: Line[]; part: string }) {
  return (
    <section data-part={part}>
      <Subhead><span className="inline-flex items-center gap-1.5"><Icon aria-hidden className="size-3.5" />{title}</span></Subhead>
      {lines.length ? (
        <ul className="flex flex-col">
          {lines.map((l) => (
            <li key={l.key + l.says} data-grant-key={l.key} className="flex gap-2.5 border-t border-border/60 py-1.5 text-base leading-6 first:border-t-0 first:pt-0">
              <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />{l.says}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm leading-6 text-muted-ink">{COPY.grant.nothing}</p>}
    </section>
  )
}
