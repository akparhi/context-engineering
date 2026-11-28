import { UserIcon, UserXIcon } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { COPY, plural } from "../copy.ts"
import { Disclosure, IdChip, Subhead } from "../kit.tsx"
import type { SpecInput, ViewProps } from "../inputs.ts"

const HEAD = "h-9 px-2 text-xs font-normal text-muted-ink"
const CELL = "px-2 py-3 align-top whitespace-normal"

export function SpecView({ input }: ViewProps<SpecInput>) {
  const { product } = input
  const s = COPY.spec
  return (
    <>
      <section><Subhead>{s.problem}</Subhead><p className="max-w-[62ch] text-base leading-7">{product.problem}</p></section>

      <section className="mt-8">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={`${HEAD} w-14`}><span className="sr-only">{COPY.verify.id}</span></TableHead>
              <TableHead className={HEAD}>{plural(product.requirements.length, "requirement")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {product.requirements.map((r) => (
              <TableRow key={r.id} data-ref={r.id} className="scroll-mt-28 hover:bg-transparent">
                <TableCell className={`${CELL} pt-3.5`}><IdChip id={r.id} /></TableCell>
                <TableCell className={CELL}>
                  <div className="text-base font-medium">{r.title}</div>
                  <p className="mt-0.5 text-base leading-6 text-muted-foreground">{r.text}</p>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <div className="mt-6 flex flex-col gap-3">
        <Disclosure label={s.users}>
          <div>
            <ul className="flex flex-col gap-3">
              {product.users.map((u, i) => (
                <li key={i} className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-ink"><UserIcon className="size-4" /></span>
                  <div><div className="font-medium">{u.who}</div><p className="text-base leading-7 text-muted-foreground">{u.need}</p></div>
                </li>
              ))}
              {product.notFor && (
                <li className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border border-dashed border-foreground/25 text-muted-ink"><UserXIcon className="size-4" /></span>
                  <div><div className="font-medium">{s.notFor}</div><p className="text-base leading-7 text-muted-foreground">{product.notFor}</p></div>
                </li>
              )}
            </ul>
          </div>
        </Disclosure>
        <Disclosure label={s.goals}>
          <ol className="flex flex-col gap-2.5">
            {product.goals.map((g, i) => (
              <li key={i} className="flex gap-3 text-base leading-7">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-foreground text-xs font-medium text-background">{i + 1}</span>{g}
              </li>
            ))}
          </ol>
        </Disclosure>
        <Disclosure label={s.nonGoals}>
          <ul className="flex flex-col gap-2">
            {product.nonGoals.map((n, i) => (
              <li key={i} className="text-sm leading-6">
                {n.why ? <div><NonGoal what={n.what} /> <span className="text-muted-foreground">{n.why}</span></div> : <NonGoal what={n.what} />}
              </li>
            ))}
          </ul>
        </Disclosure>
        <Disclosure label={s.rollout}>
        <div>
          <ol className="grid gap-x-3 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            {product.rollout.map((r, i) => (
              <li key={i} className="border-t-2 border-foreground/15 pt-3">
                <div className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-full bg-muted text-xs font-medium">{i + 1}</span><span className="font-medium">{r.stage}</span></div>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{r.says}</p>
              </li>
            ))}
          </ol>
        </div>
        {product.metric && (
          <p className="mt-4 text-sm leading-6"><span className="font-medium">{s.metric}</span> <span className="text-muted-foreground">{product.metric.target}.</span>{product.metric.readFrom && <> <span className="font-medium">{s.readFrom}</span> <span className="text-muted-foreground">{product.metric.readFrom}.</span></>}</p>
        )}
        </Disclosure>
      </div>
    </>
  )
}

const NonGoal = ({ what }: { what: string }) => <span className="font-medium">{what}.</span>
