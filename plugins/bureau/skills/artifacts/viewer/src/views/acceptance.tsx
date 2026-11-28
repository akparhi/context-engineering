import type { AcceptanceInput, ViewProps } from "../inputs.ts"
import { Lane } from "./trace.tsx"

/** Sign-off's trace lanes for one acceptance artifact: the rows under each requirement they check, in the order the requirements
 *  first appear. A lone acceptance artifact has no tests, requirement titles or rule words, so a lane head shows the requirement's
 *  id, a row draws no layer columns, and a guarded rule shows its name. */
export function AcceptanceView({ input, go }: ViewProps<AcceptanceInput>) {
  const lanes = Map.groupBy(input.rows, (a) => a.requirement)
  return (
    <div className="flex flex-col gap-4">
      {[...lanes].map(([id, acceptance]) => (
        <Lane key={id ?? "none"} row={{ requirement: id === null ? null : { id, title: "" }, acceptance, tests: null }} prsOf={{}} rules={{}} go={go} />
      ))}
    </div>
  )
}
