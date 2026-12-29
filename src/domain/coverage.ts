import type { Account, AnnualReturn, Filing, InputRow, QualityIssue, SourceRef, YearReport } from './model.ts'
import { yearLabel } from './normalize.ts'
import { selectAccounts } from './resolve.ts'

const maxSyntheticYears = 100

interface Period {
  accounts: SourceRef[]
  returns: SourceRef[]
  versions: Account[]
  annualReturns: AnnualReturn[]
}

export function buildCoverage(rows: readonly InputRow[], filings: readonly Filing[]) {
  const periods = new Map<string, Period>()
  const issues: QualityIssue[] = []
  const years: YearReport[] = []

  // Track submitted rows separately so rejected filings are never called missing.
  for (const { source } of rows) {
    const { financialYear, form } = source
    if (!financialYear || (form !== 'Accounts' && form !== 'Annual return')) continue
    const period: Period = periods.get(financialYear) ??
      { accounts: [], returns: [], versions: [], annualReturns: [] }
    if (form === 'Accounts') period.accounts.push(source)
    else period.returns.push(source)
    periods.set(financialYear, period)
  }
  for (const filing of filings) {
    if (filing.form === 'Accounts') periods.get(filing.financialYear)?.versions.push(filing)
    if (filing.form === 'Annual return') periods.get(filing.financialYear)?.annualReturns.push(filing)
  }

  const starts = [...periods.keys()].map(year => Number(year.slice(0, 4)))
  starts.sort((a, b) => a - b)
  const span = starts.length ? starts[starts.length - 1] - starts[0] + 1 : 0
  // Bound synthetic periods, never the age of a company or submitted filings.
  const sparse = span - starts.length > maxSyntheticYears
  if (sparse) {
    issues.push({
      code: 'WIDE_YEAR_RANGE', severity: 'warning',
      message: `${span - starts.length} unreported years. Counts, charts and exports cover submitted periods only. Verify the reporting years.`,
      sources: rows.filter(({ source }) => source.financialYear &&
        (source.financialYear === yearLabel(starts[0]) || source.financialYear === yearLabel(starts[starts.length - 1])))
        .map(row => row.source),
    })
  }
  const timeline = sparse ? starts : Array.from({ length: span }, (_, i) => starts[0] + i)
  for (const start of timeline) {
    const financialYear = yearLabel(start)
    const period = periods.get(financialYear)
    const versions = period?.versions ?? []
    const sources = period?.accounts ?? []
    const acceptedCount = versions.reduce((sum, account) => sum + account.sources.length, 0)
    const accounts = acceptedCount === sources.length ? selectAccounts(versions) : null
    const status = accounts ? 'available' : !sources.length ? 'missing' :
      !versions.length ? 'invalid' : 'unresolved'

    if (status === 'missing') {
      issues.push({
        code: 'MISSING_ACCOUNTS', severity: 'warning', financialYear, sources,
        message: 'No accounts for this period in the dataset.',
      })
    } else if (status === 'unresolved') {
      issues.push({
        code: 'UNRESOLVED_ACCOUNTS', severity: 'error', financialYear, sources,
        message: 'Competing or rejected accounts prevent a reliable version selection.',
      })
    } else if (accounts?.revised) {
      issues.push({
        code: 'REVISION_SELECTED', severity: 'info', financialYear, sources,
        message: `Selected explicitly revised accounts ${accounts.id}. All versions remain in history.`,
      })
    }
    if (!period?.returns.length) {
      issues.push({
        code: 'MISSING_ANNUAL_RETURN', severity: 'warning', financialYear, sources: [],
        message: 'No annual return for this period in the dataset.',
      })
    }
    years.push({ financialYear, status, accounts, versions, annualReturns: period?.annualReturns ?? [] })
  }
  return { years, issues }
}
