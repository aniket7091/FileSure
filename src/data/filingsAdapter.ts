import { z } from 'zod'
import type { Filing, InputRow, QualityIssue, SourceRef } from '../domain/model.ts'
import { isFinancialYear, isUnit, keepsDecimalValue, parseFilingDate, toInr } from '../domain/normalize.ts'
import type { Unit } from '../domain/normalize.ts'

const moneyFields = new Set(['revenue', 'profit', 'capital_inr', 'amount_inr', 'raised_inr'])

// Preserve digits that JSON.parse would silently round. These stay as text for
// inspection and fail the numeric schema instead of entering the accounts.
export function parseFilingsJson(raw: string): unknown {
  let needsFallback = false
  const parsed: unknown = JSON.parse(raw, (key: string, value: unknown, context?: { source?: string }) => {
    if (typeof value !== 'number' || !moneyFields.has(key)) return value
    if (!context?.source) needsFallback = true
    else if (!keepsDecimalValue(context.source, value)) return context.source
    return value
  })
  if (!needsFallback) return parsed
  // Older browsers lack reviver source context. Scan only already validated JSON,
  // consuming entire quoted strings so digits inside IDs and notes stay untouched.
  const field = /("(?:[^"\\]|\\.)*")(?:(\s*:\s*)(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?))?/g
  return JSON.parse(raw.replace(field, (match, key, separator, token) => {
    if (!token || !moneyFields.has(JSON.parse(key)) || keepsDecimalValue(token, Number(token))) return match
    return key + separator + JSON.stringify(token)
  }))
}

const text = z.string().refine(value => value.trim() !== '')
const envelope = z.object({
  company: text, currency: z.unknown().optional(), note: z.string().optional(), filings: z.array(z.unknown()),
})

const base = z.object({
  company: z.unknown().optional(), currency: z.unknown().optional(),
  id: text, filed: z.string(), financial_year: z.string().nullish(), note: z.string().optional(),
})
const loan = base.extend({ lender: text, amount_inr: z.number(), loan_id: text.optional() })
const schema = z.discriminatedUnion('form', [
  base.extend({
    form: z.literal('Accounts'), unit: text, revenue: z.number(), profit: z.number(),
    imported_summary: z.boolean().optional(), scope: text.optional(), revised: z.unknown().optional(),
  }),
  base.extend({ form: z.literal('Annual return'), shareholders: z.int().nonnegative() }),
  base.extend({
    form: z.literal('Incorporation'), capital_inr: z.number(), directors: z.array(text),
  }),
  base.extend({ form: z.literal('Share allotment'), raised_inr: z.number(), shares: z.int().nonnegative() }),
  loan.extend({ form: z.literal('Loan registered') }),
  loan.extend({ form: z.literal('Loan repaid') }),
  base.extend({ form: z.literal('Director joined'), name: text }),
  base.extend({ form: z.literal('Director left'), name: text }),
])

function normalizeRow(raw: unknown, source: SourceRef, issues: QualityIssue[],
  company: string, currency: unknown): Filing | null {
  function report(code: QualityIssue['code'], field: string, message: string) {
    issues.push({
      code, field, message, severity: code === 'DATE_NORMALIZED' ? 'info' : 'error',
      sources: [source], financialYear: source.financialYear ?? undefined,
    })
  }

  function warn(code: QualityIssue['code'], field: string, message: string) {
    issues.push({ code, field, message, severity: 'warning', sources: [source],
      financialYear: source.financialYear ?? undefined })
  }

  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path.join('.')
      const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[field] : null
      if (moneyFields.has(field) && typeof value === 'string' &&
          /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value) && !keepsDecimalValue(value, Number(value))) {
        report('INVALID_MONEY', field, 'Source digits exceed numeric precision. See the original JSON for the exact amount.')
      } else report('INVALID_ROW', field, issue.message)
    }
    return null
  }
  const row = parsed.data
  const foreignCompany = row.company !== undefined && (typeof row.company !== 'string' ||
    row.company.trim().toLowerCase() !== company.trim().toLowerCase())
  const unsupported = [currency, row.currency].some(c => c !== undefined &&
    (typeof c !== 'string' || c.trim().toUpperCase() !== 'INR'))
  if (foreignCompany) report('COMPANY_MISMATCH', 'company', 'Company differs from the report. Verify the source company.')
  if (unsupported) report('UNSUPPORTED_CURRENCY', 'currency', 'Only INR is supported. Verify the dataset and filing currencies.')
  if (foreignCompany || unsupported) return null
  if (row.id.trim() !== row.id) warn('ID_WHITESPACE', 'id', 'Check surrounding spaces in the filing ID. The original ID was retained.')
  const undated = row.form === 'Accounts' && row.imported_summary && row.filed === ''
  const filed = undated ? '' : parseFilingDate(row.filed)
  if (filed === null) report('INVALID_DATE', 'filed', 'Invalid, unsupported or ambiguous filing date.')
  else if (filed !== row.filed) report('DATE_NORMALIZED', 'filed', `Normalized filing date to ${filed}.`)

  const financialYear = source.financialYear
  const annual = row.form === 'Accounts' || row.form === 'Annual return'
  if (!financialYear && (annual || row.financial_year != null)) {
    report('INVALID_YEAR', 'financial_year', 'Expected a consecutive financial year in YYYY-YY format.')
    return null
  }
  if (filed === null) return null

  function money(field: string, value: number, unit: Unit = 'rupees') {
    const inr = toInr(value, unit)
    if (inr === null) report('INVALID_MONEY', field, 'Amount exceeds safe precision or contains fractional paise.')
    return inr
  }

  const common = { id: row.id, filed, financialYear, note: row.note, sources: [source] }
  const { form } = row
  switch (form) {
    case 'Accounts': {
      const revised = row.note?.trim().toLowerCase() === 'revised'
      if (row.revised !== undefined && row.revised !== revised) {
        warn('REVISION_MARKER', 'revised', 'Revision marker differs from the required Revised note. Verify the version.')
        if (revised) return null
      }
      const unit = row.unit.trim().toLowerCase()
      if (!isUnit(unit)) {
        report('UNSUPPORTED_UNIT', 'unit', `Unsupported monetary unit "${row.unit}".`)
        return null
      }
      const revenueInr = money('revenue', row.revenue, unit)
      const profitInr = money('profit', row.profit, unit)
      if (!financialYear || revenueInr === null || profitInr === null) return null
      return {
        ...common, form, financialYear, revenueInr, profitInr, scope: row.scope,
        revised,
      }
    }
    case 'Annual return':
      return financialYear ? { ...common, form, financialYear, shareholders: row.shareholders } : null
    case 'Incorporation': {
      const capitalInr = money('capital_inr', row.capital_inr)
      return capitalInr === null ? null : { ...common, form, capitalInr, directors: row.directors }
    }
    case 'Share allotment': {
      const raisedInr = money('raised_inr', row.raised_inr)
      return raisedInr === null ? null : { ...common, form, raisedInr, shares: row.shares }
    }
    case 'Loan registered':
    case 'Loan repaid': {
      const amountInr = money('amount_inr', row.amount_inr)
      return amountInr === null ? null : { ...common, form, amountInr, lender: row.lender, loanId: row.loan_id }
    }
    case 'Director joined':
    case 'Director left':
      return { ...common, form, name: row.name }
  }
}

// Compare JSON independent of object key order. Preserve array order and unknown metadata.
function fingerprint(raw: Record<string, unknown>, filing: Filing): string {
  const normalized = filing.form === 'Accounts'
    ? { ...raw, filed: filing.filed, unit: 'rupees', revenue: filing.revenueInr, profit: filing.profitInr }
    : { ...raw, filed: filing.filed }
  return JSON.stringify(normalized, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
  })
}

export function adaptFilings(input: unknown) {
  const issues: QualityIssue[] = []
  const parsed = envelope.safeParse(input)
  if (!parsed.success) {
    for (const error of parsed.error.issues) {
      issues.push({
        code: 'INVALID_DATASET', severity: 'error', field: error.path.join('.'),
        message: error.message, sources: [],
      })
    }
    return { dataset: null, issues }
  }

  const { company, note, filings } = parsed.data
  const rows = filings.map((raw, index): InputRow => {
    const obj = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
    const source = {
      index, id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : null,
      form: typeof obj.form === 'string' ? obj.form : null,
      financialYear: isFinancialYear(obj.financial_year) ? obj.financial_year : null,
    }
    const filing = normalizeRow(raw, source, issues, company, parsed.data.currency)
    return { source, filing, fingerprint: filing ? fingerprint(obj, filing) : '' }
  })
  return { dataset: { company, note, rows }, issues }
}
