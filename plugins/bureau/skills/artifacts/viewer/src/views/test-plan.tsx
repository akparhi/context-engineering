import { COPY } from "../copy.ts"
import type { Acceptance, TestPlanInput, ViewProps } from "../inputs.ts"
import { Disclosure } from "../kit.tsx"
import { Lane, LayerCounts, Legend, TestDetail } from "./trace.tsx"

const s = COPY.trace

/** Sign-off's trace for one test plan: the counts per layer, then one row per acceptance row its tests prove, in the order the tests
 *  first name them, with each test in its layer column. A lone test plan has no row sentences or requirements, so a row shows its
 *  id alone and one lane holds every row. Each test's detail follows behind a fold. */
export function TestPlanView({ input, go }: ViewProps<TestPlanInput>) {
  const { tests } = input
  const rows: Acceptance[] = [...new Set(tests.flatMap((t) => t.proves))].map((id) => ({ id, requirement: null }))
  const acceptance = rows.map((a) => ({ a, tests: tests.filter((t) => t.proves.includes(a.id)) }))
  return (
    <>
      <LayerCounts tests={tests} acceptance={acceptance} />
      <Legend />
      <div className="mt-5 flex flex-col gap-4">
        <Lane row={{ requirement: null, acceptance: rows, tests }} head={<span className="font-medium">{s.proven}</span>} prsOf={{}} rules={{}} go={go} />
      </div>
      <div className="mt-5">
        <Disclosure label={s.tests(tests.length)}>
          <ul className="flex flex-col gap-3">{tests.map((t) => <li key={t.id}><TestDetail t={t} id={`test-${t.id}`} /></li>)}</ul>
        </Disclosure>
      </div>
    </>
  )
}
