import type { Account, Filing, InputRow, QualityIssue } from './model.ts'

export function resolveIds(rows: readonly InputRow[]) {
  const groups = new Map<string, InputRow[]>()
  for (const row of rows) {
    const { id } = row.source
    if (!id) continue
    const group = groups.get(id) ?? []
    group.push(row)
    groups.set(id, group)
  }

  const filings: Filing[] = []
  const issues: QualityIssue[] = []
  for (const group of groups.values()) {
    const [first] = group
    const sources = group.map(row => row.source)
    if (group.length > 1) {
      if (group.some(row => !row.filing || row.fingerprint !== first.fingerprint)) {
        issues.push({
          code: 'ID_CONFLICT', severity: 'error', sources,
          message: 'Repeated ID has conflicting or invalid rows. All copies were excluded.',
        })
        continue
      }
      issues.push({
        code: 'DUPLICATE', severity: 'info', sources,
        financialYear: first.source.financialYear ?? undefined,
        message: 'Equivalent filings with the same ID were counted once.',
      })
    }
    if (first.filing) filings.push({ ...first.filing, sources })
  }
  // Only sort the newly constructed list. Same-day events keep their source order.
  filings.sort((a, b) => a.filed.localeCompare(b.filed) || (!a.filed ? (a.financialYear ?? '').localeCompare(b.financialYear ?? '') : 0))
  return { filings, issues }
}

/** A newer date alone never supersedes another filing. */
export function selectAccounts(versions: readonly Account[]): Account | null {
  if (!versions.length) return null
  if (versions.length === 1) return versions[0]
  if (versions.some(v => !v.filed)) return null
  const latest = versions.reduce((a, b) => a.filed > b.filed ? a : b)
  if (!latest.revised) return null
  for (const other of versions) {
    if (other.scope !== latest.scope || other.financialYear !== latest.financialYear) return null
    if (other !== latest && other.filed === latest.filed) return null
  }
  return latest
}
