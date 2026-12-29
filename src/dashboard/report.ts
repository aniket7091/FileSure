import type { CompanyReport, Filing, QualityIssue, SourceRef, YearReport } from '../domain/model'
import { consecutive, paise } from '../domain/normalize.ts'
import { sameScope } from '../domain/quality.ts'

export const scales = {
  Crores: { divisor: 1e7, suffix: 'Cr' },
  Lakhs: { divisor: 1e5, suffix: 'L' },
  Rupees: { divisor: 1, suffix: '' },
}
export type Unit = keyof typeof scales
export type Detail = {
  title: string
  description: string
  sources: readonly SourceRef[]
  findings?: readonly QualityIssue[]
}
export type OpenDetail = (detail: Detail) => void

export function money(value: number | null, unit: Unit) {
  if (value == null) return '—'
  const { divisor, suffix } = scales[unit]
  const n = Math.abs(value) / divisor
  if (n > 0 && n < 0.001 && unit !== 'Rupees') return money(value, 'Rupees')
  const digits = unit === 'Rupees' && Number.isInteger(value) ? 0 : 2
  const precision = suffix && n < 0.1 ? 4 : 2
  return (value < 0 ? '−' : '') + '₹' +
    n.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: precision }) +
    (suffix ? ' ' + suffix : '')
}

export const fy = (value: string) => 'FY ' + value.replace('-', '–')
export const date = (value: string) => !value ? 'Undated' : new Date(value + 'T00:00:00Z')
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const twoDecimals = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2,
})

function roundedPercent(value: number) {
  const result = twoDecimals.format(value)
  return result === '-0.00' ? '0.00' : result
}

export function percent(n: number | null) {
  if (n === null) return '—'
  const rounded = roundedPercent(n)
  if (n && rounded === '0.00') return n < 0 ? 'Loss <0.01%' : '<0.01%'
  return rounded + '%'
}

export function axisMoney(value: number, unit: Unit) {
  const { divisor, suffix } = scales[unit]
  const scaled = Math.abs(value) / divisor
  const number = scaled.toLocaleString('en-IN', { maximumSignificantDigits: 3 })
  return (value < 0 ? '−' : '') + '₹' + number + (suffix && scaled ? ' ' + suffix : '')
}

export function financialSeries(years: readonly YearReport[], issues: readonly QualityIssue[]) {
  const outliers = new Set(issues.filter(i => i.code === 'REVENUE_OUTLIER').map(i => i.financialYear))
  return years.map(year => {
    const revenue = year.accounts?.revenueInr ?? null
    const profit = year.accounts?.profitInr ?? null
    return {
      ...year, revenue, profit,
      margin: revenue != null && revenue > 0 && profit != null ? Number(paise(profit) * 100n) / Number(paise(revenue)) : null,
      flagged: outliers.has(year.financialYear),
    }
  })
}
export type Period = ReturnType<typeof financialSeries>[number]

// Alternating series keep both endpoints visible without drawing a line
// across a scope boundary or a compressed gap in a very sparse dataset.
export function chartRows(years: Period[]) {
  let segment = 0
  return years.map((year, i) => {
    const previous = years[i - 1]
    if (previous?.accounts && year.accounts &&
        (!sameScope(previous.accounts, year.accounts) || !consecutive(previous.financialYear, year.financialYear))) {
      segment = 1 - segment
    }
    return { ...year, segment }
  })
}

export function headline(years: Period[]) {
  const reported = years.filter(y => y.accounts)
  const latest = reported.at(-1)
  if (!latest || latest.flagged || !latest.accounts || reported.length < 2) return null
  const current = latest.accounts
  const previous = years[years.indexOf(latest) - 1]
  if (previous?.accounts && !previous.flagged && sameScope(previous.accounts, current) &&
      consecutive(previous.financialYear, latest.financialYear)) {
    if (previous.accounts.profitInr > 0 && current.profitInr < 0)
      return 'The company moved from profit to loss in ' + fy(latest.financialYear) + '.'
    if (previous.accounts.profitInr < 0 && current.profitInr > 0)
      return 'The company returned to profit in ' + fy(latest.financialYear) + '.'
  }
  if (reported.some(y => y.accounts && !sameScope(y.accounts, current))) return null
  const comparable = reported.filter(y => !y.flagged)
  if (comparable.length < 2) return null
  const earlier = comparable.slice(0, -1)
  const highs = (['revenue', 'profit'] as const).filter(key => {
    const value = latest[key]
    return value != null && value > 0 && earlier.every(y => y[key] != null && y[key] < value)
  })
  if (highs.length) {
    const qualifier = reported.length === comparable.length ? ' reported years.' : ' years without a unit warning.'
    return fy(latest.financialYear) + ' had the highest ' + highs.join(' and ') +
      ' in ' + comparable.length + qualifier
  }
  return null
}

export function yearDetail(year: Period, issues: readonly QualityIssue[]): Detail {
  const findings = issues.filter(issue => issue.financialYear === year.financialYear ||
    (!issue.financialYear && issue.sources.some(s => s.financialYear === year.financialYear)))
  const sources = [...year.versions, ...year.annualReturns, ...findings].flatMap(f => f.sources)
  const selected = year.accounts
  const description = selected
    ? [selected.revised ? 'Revised accounts' : 'Accounts', selected.id, date(selected.filed)].join(' · ') +
      '\nRevenue ' + money(year.revenue, 'Rupees') + '   ·   Profit ' + money(year.profit, 'Rupees') +
      '\nProfit margin ' + percent(year.margin)
    : 'No accounts selected. Status is ' + year.status + '.'
  return {
    title: fy(year.financialYear), description, findings,
    sources: Array.from(new Map(sources.map(source => [source.index, source])).values()),
  }
}

export function filingSummary(f: Filing, unit: Unit) {
  switch (f.form) {
    case 'Accounts': return 'Revenue ' + money(f.revenueInr, unit) + ' · Profit ' + money(f.profitInr, unit)
    case 'Annual return': return f.shareholders + (f.shareholders === 1 ? ' shareholder' : ' shareholders')
    case 'Loan registered':
    case 'Loan repaid': return f.lender + ' · ' + money(f.amountInr, unit)
    case 'Director joined':
    case 'Director left': return f.name
    case 'Incorporation': return f.directors.join(', ') + ' · Capital ' + money(f.capitalInr, unit)
    case 'Share allotment': return f.shares.toLocaleString('en-IN') + ' shares · Raised ' + money(f.raisedInr, unit)
  }
}

export const titles: Record<QualityIssue['code'], string> = {
  UNSUPPORTED_CURRENCY: 'Unsupported currency', COMPANY_MISMATCH: 'Company mismatch',
  FILING_CHRONOLOGY: 'Filing date mismatch', RETURN_CONFLICT: 'Conflicting shareholder counts',
  NEGATIVE_LOAN: 'Negative loan amount', WIDE_YEAR_RANGE: 'Check reporting years',
  SCOPE_CHANGE: 'Reporting scope changed', ID_WHITESPACE: 'Check filing ID', REVISION_MARKER: 'Verify revision',
  INVALID_DATASET: 'Invalid dataset', INVALID_ROW: 'Invalid filing', INVALID_YEAR: 'Invalid financial year',
  INVALID_DATE: 'Invalid filing date', DATE_NORMALIZED: 'Date standardized', INVALID_MONEY: 'Invalid amount',
  UNSUPPORTED_UNIT: 'Unsupported unit', DUPLICATE: 'Duplicate excluded', ID_CONFLICT: 'Conflicting filing ID',
  REVISION_SELECTED: 'Revised accounts selected', UNRESOLVED_ACCOUNTS: 'Unresolved accounts',
  MISSING_ACCOUNTS: 'Missing accounts', MISSING_ANNUAL_RETURN: 'Missing annual returns',
  REVENUE_OUTLIER: 'Unusual revenue', POSSIBLE_LOAN_CHRONOLOGY: 'Loan date mismatch',
}

export function reviewGroups(issues: readonly QualityIssue[]) {
  const priority: QualityIssue['code'][] = ['REVENUE_OUTLIER', 'MISSING_ACCOUNTS', 'POSSIBLE_LOAN_CHRONOLOGY', 'MISSING_ANNUAL_RETURN']
  const groups = new Map<QualityIssue['code'], QualityIssue[]>()
  for (const issue of issues) {
    if (issue.severity === 'info') continue
    const group = groups.get(issue.code) ?? []
    group.push(issue)
    groups.set(issue.code, group)
  }
  const rank = ([issue]: QualityIssue[]) => issue.severity === 'error' ? -2 : priority.indexOf(issue.code)
  return [...groups.values()].sort((a, b) => rank(a) - rank(b))
}

export function csv(years: Period[]) {
  const header = ['Financial year', 'Accounts status', 'Revenue INR', 'Profit INR', 'Margin %', 'Revised', 'Revenue flagged']
  const rows = years.map(y => [y.financialYear, y.status, y.revenue, y.profit, y.margin === null ? null : roundedPercent(y.margin), y.accounts?.revised, y.flagged])
  return [header, ...rows].map(row => row.join(',')).join('\r\n')
}

export interface ReportProps {
  data: CompanyReport
  issues: readonly QualityIssue[]
  years: Period[]
  unit: Unit
  open: OpenDetail
}

export function matchingFilings(data: CompanyReport, query: string, unit: Unit) {
  const term = query.trim().toLowerCase().replaceAll('–', '-')
  const filings = [...data.filings].reverse()
  if (!term) return filings
  const numeric = /[0-9]/.test(term)
  const units = numeric ? Object.keys(scales) as Unit[] : [unit]
  const ungrouped = term.replaceAll(',', '').replaceAll('−', '-')
  return filings.filter(f => {
    const fields = [f.id, f.form, f.financialYear && fy(f.financialYear), date(f.filed), f.filed, f.note]
    if (fields.join(' ').toLowerCase().replaceAll('–', '-').includes(term)) return true
    return units.some(u => {
      const summary = filingSummary(f, u).toLowerCase().replaceAll('−', '-')
      return summary.includes(term) || (numeric && summary.replaceAll(',', '').includes(ungrouped))
    })
  })
}

export function filingDetail(f: Filing, unit: Unit, issues: readonly QualityIssue[]): Detail {
  const findings = issues.filter(i => i.sources.some(s => s.id === f.id) &&
    (i.code !== 'REVENUE_OUTLIER' || i.financialYear === f.financialYear))
  return {
    title: f.form + (f.financialYear ? ' · ' + fy(f.financialYear) : ''),
    description: [f.id, date(f.filed), f.note].filter(Boolean).join(' · ') + '\n' + filingSummary(f, unit),
    sources: f.sources, findings,
  }
}
