import { buildReport } from '../domain/buildReport.ts'
import type { ProcessingResult } from '../domain/model.ts'
import { adaptFilings } from './filingsAdapter.ts'

/** Accept parsed JSON. No I/O, shared mutable state or edits to the caller's data. */
export function processFilings<T>(input: T): ProcessingResult<T> {
  const original = structuredClone(input)
  const { dataset, issues } = adaptFilings(original)
  if (!dataset) return { original, data: null, issues }

  const { company, note, rows } = dataset
  const processed = buildReport(rows)
  return {
    original,
    data: { company, note, filings: processed.filings, years: processed.years },
    issues: [...issues, ...processed.issues],
  }
}
