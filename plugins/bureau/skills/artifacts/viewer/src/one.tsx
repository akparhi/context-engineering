/** One artifact on its own page, as `artifacts render` writes it: the view its type maps to, under the artifact's title. Each view
 *  shows its main part and folds every other section, unless the page is expanded. Every tab panel shows in order. */
import { StrictMode, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import type { Drawn, PageData } from "./adapt.ts"
import type { Act, Shell } from "./inputs.ts"
import { COPY } from "./copy.ts"
import { Disclosure, Expanded } from "./kit.tsx"
import { applySavedTheme } from "./theme.ts"
import { AcceptanceView } from "./views/acceptance.tsx"
import { ComponentsView } from "./views/components.tsx"
import { DecisionsView } from "./views/decisions.tsx"
import { EndpointsView } from "./views/endpoints.tsx"
import { ErdView } from "./views/erd.tsx"
import { FiguresView } from "./views/figures.tsx"
import { GrantView } from "./views/grant.tsx"
import { ProseView } from "./views/prose.tsx"
import { PrsView } from "./views/prs.tsx"
import { RisksView } from "./views/risks.tsx"
import { ScreensView } from "./views/screens.tsx"
import { SpecView } from "./views/spec.tsx"
import { StatechartView } from "./views/statechart.tsx"
import { TestPlanView } from "./views/test-plan.tsx"
import { UnitsView } from "./views/units.tsx"

const SURFACE = "overflow-hidden rounded-4xl bg-card text-sm text-card-foreground shadow-md ring-1 ring-foreground/5 dark:ring-foreground/10"

function View({ drawn, shell }: { drawn: Drawn; shell: Shell }): ReactNode {
  switch (drawn.view) {
    case "spec": return <SpecView input={drawn.input} {...shell} />
    case "acceptance": return <AcceptanceView input={drawn.input} {...shell} />
    case "test-plan": return <TestPlanView input={drawn.input} {...shell} />
    case "screens": return <ScreensView input={drawn.input} {...shell} />
    case "components": return <ComponentsView input={drawn.input} {...shell} />
    case "endpoints": return <EndpointsView input={drawn.input} {...shell} />
    case "erd": return <ErdView input={drawn.input} layout={drawn.layout} {...shell} />
    // The view switches runs with tabs, so each run draws as its own view: the first open, each later one behind its label.
    case "statechart": {
      const { input, layout } = drawn
      if (input.runs.length < 2) return <StatechartView input={input} layout={layout} {...shell} />
      const runView = (run: (typeof input.runs)[number]) => <StatechartView input={{ ...input, runs: [run] }} layout={layout} {...shell} />
      const [first, ...later] = input.runs
      return (
        <div className="flex flex-col gap-3">
          <div className="mb-7">{runView(first!)}</div>
          {later.map((run) => <Disclosure key={run.id} label={run.label}>{runView(run)}</Disclosure>)}
        </div>
      )
    }
    case "prs": return (
      <>
        <PrsView input={drawn.input} {...shell} />
        <section className="mt-3"><Disclosure label={COPY.units.heading(drawn.work.steps.length)}><UnitsView input={drawn.work} {...shell} /></Disclosure></section>
      </>
    )
    case "decisions": return <DecisionsView input={drawn.input} {...shell} />
    case "risks": return <RisksView input={drawn.input} {...shell} />
    case "prose": return <ProseView input={drawn.input} {...shell} />
    case "figures": return <FiguresView input={drawn.input} {...shell} />
    case "grant": return <GrantView grant={drawn.input.grant} prs={drawn.input.prs} />
  }
}

/** The act sign-off draws each view in. Its paper tints the parts that read `act-paper`, such as a trace lane's head. */
const ACT_OF: Record<Drawn["view"], Act> = {
  spec: "product", screens: "product", acceptance: "verify", "test-plan": "verify", prs: "pr", grant: "pr",
  components: "tech", endpoints: "tech", erd: "tech", statechart: "tech", decisions: "tech", risks: "tech", prose: "tech", figures: "tech",
}

/** The page's widest reading width, in px, when no diagram needs more. */
const READING = 1152

function Page({ data }: { data: PageData }) {
  const shell: Shell = { links: {}, sources: data.sources, focus: null, go: () => {} }
  return (
    <main className="mx-auto flex flex-col gap-6 p-4 font-sans text-foreground antialiased" style={data.width ? { width: data.width } : { maxWidth: Math.max(READING, data.fits ?? 0) }}>
      <section data-act={ACT_OF[data.drawn.view]} className={SURFACE}>
        <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b px-5 py-4 sm:px-6">
          <h1 className="font-heading text-lg font-medium">{data.title}</h1>
          <span className="font-mono text-xs text-muted-ink">{data.file}</span>
        </header>
        <div className="px-5 py-5 sm:px-6"><Expanded value={data.expand === true}><View drawn={data.drawn} shell={shell} /></Expanded></div>
      </section>
    </main>
  )
}

const data = JSON.parse(document.getElementById("artifact-data")?.textContent || "null") as PageData | null
if (!data) throw new Error("This page has no artifact. Render it with `artifacts render`.")
document.title = `${data.title} (${data.file})`
const theme = new URLSearchParams(location.search).get("theme") ?? data.theme
if (theme === "light" || theme === "dark") document.documentElement.classList.toggle("dark", theme === "dark")
else applySavedTheme()
createRoot(document.getElementById("root")!).render(<StrictMode><Page data={data} /></StrictMode>)
