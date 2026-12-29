import type { InputRow } from './model.ts'
import { resolveIds } from './resolve.ts'
import { buildCoverage } from './coverage.ts'
import { reviewFilings } from './quality.ts'

export function buildReport(rows: readonly InputRow[]) {
  const resolved = resolveIds(rows)
  const coverage = buildCoverage(rows, resolved.filings)
  return {
    filings: resolved.filings,
    years: coverage.years,
    issues: [
      ...resolved.issues,
      ...coverage.issues,
      ...reviewFilings(resolved.filings, coverage.years),
    ],
  }
}
