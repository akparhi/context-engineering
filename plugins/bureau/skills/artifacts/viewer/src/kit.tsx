import { createContext, useContext, type ReactNode } from "react"
import { ChevronRightIcon, CircleAlertIcon, ExternalLinkIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { COPY } from "./copy.ts"

/** The page context the copied views read. A lone artifact has no other parts to link to and no mockup images. */
const PAGE = { refs: { get: (_ref: string) => undefined }, openLinked: (_ref: string, _opener: HTMLElement) => {}, data: { images: {} as Record<string, string> } }
export const usePage = () => PAGE

const ID_CHIP = "inline-flex h-5 shrink-0 items-center rounded-md bg-secondary px-1.5 font-mono text-xs font-medium text-foreground ring-1 ring-foreground/10"
export const IdChip = ({ id }: { id: string }) => <span className={ID_CHIP}>{id}</span>

export const Subhead = ({ children, extra }: { children: ReactNode; extra?: ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
    <h4 className="text-xs font-medium text-muted-ink">{children}</h4>
    {extra && <span className="text-xs text-muted-ink">{extra}</span>}
  </div>
)

/** Whether every fold on the page starts open, as `artifacts render --expand` asks. */
export const Expanded = createContext(false)

/** A section behind its one-line label, as a native `<details>`: closed unless the page is expanded, and a reader opens it
 *  without the page's script. A picture of the page keeps it closed. */
export const Disclosure = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <details open={useContext(Expanded)} className="group/fold">
    <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-medium text-muted-ink hover:text-foreground [&::-webkit-details-marker]:hidden">
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 transition-transform group-open/fold:rotate-90" />{label}
    </summary>
    <div className="pt-3">{children}</div>
  </details>
)

export function SourceLink({ href, className = "", children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 rounded-sm underline decoration-foreground/25 underline-offset-2 hover:text-foreground hover:decoration-current ${className}`}>
      {children}<ExternalLinkIcon role="img" aria-label={COPY.head.opensNewTab} className="size-3 shrink-0" />
    </a>
  )
}

export const LooseEnd = ({ children }: { children: ReactNode }) => (
  <Badge variant="dashed"><CircleAlertIcon />{children}</Badge>
)
