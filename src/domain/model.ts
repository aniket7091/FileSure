/** The index always points into the original, unsorted filings array. */
export interface SourceRef {
  index: number
  id: string | null
  form: string | null
  financialYear: string | null
}

export interface QualityIssue {
  code: 'INVALID_DATASET' | 'INVALID_ROW' | 'INVALID_YEAR' | 'INVALID_DATE'
    | 'DATE_NORMALIZED' | 'INVALID_MONEY' | 'UNSUPPORTED_UNIT'
    | 'DUPLICATE' | 'ID_CONFLICT' | 'REVISION_SELECTED' | 'UNRESOLVED_ACCOUNTS'
    | 'MISSING_ACCOUNTS' | 'MISSING_ANNUAL_RETURN' | 'REVENUE_OUTLIER'
    | 'UNSUPPORTED_CURRENCY' | 'COMPANY_MISMATCH' | 'SCOPE_CHANGE' | 'WIDE_YEAR_RANGE'
    | 'FILING_CHRONOLOGY' | 'RETURN_CONFLICT' | 'NEGATIVE_LOAN' | 'ID_WHITESPACE' | 'REVISION_MARKER'
    | 'POSSIBLE_LOAN_CHRONOLOGY'
  severity: 'info' | 'warning' | 'error'
  message: string
  sources: readonly SourceRef[]
  financialYear?: string
  field?: string
}

interface Base {
  id: string
  filed: string
  financialYear: string | null
  note?: string
  sources: readonly SourceRef[]
}

export interface Account extends Base {
  form: 'Accounts'
  financialYear: string
  revenueInr: number
  profitInr: number
  revised: boolean
  scope?: string
}

export interface AnnualReturn extends Base {
  form: 'Annual return'
  financialYear: string
  shareholders: number
}

export interface Loan extends Base {
  form: 'Loan registered' | 'Loan repaid'
  lender: string
  amountInr: number
  loanId?: string
}

export type Filing = Account | AnnualReturn | Loan
  | (Base & { form: 'Incorporation', capitalInr: number, directors: readonly string[] })
  | (Base & { form: 'Share allotment', raisedInr: number, shares: number })
  | (Base & { form: 'Director joined' | 'Director left', name: string })

export interface InputRow {
  source: SourceRef
  filing: Filing | null
  /** Includes extra source fields so distinct records are never silently merged. */
  fingerprint: string
}

export interface YearReport {
  financialYear: string
  status: 'available' | 'missing' | 'invalid' | 'unresolved'
  accounts: Account | null
  versions: readonly Account[]
  annualReturns: readonly AnnualReturn[]
}

export interface CompanyReport {
  company: string
  note?: string
  /** Chronological history, including superseded filings. */
  filings: readonly Filing[]
  years: readonly YearReport[]
}

export interface ProcessingResult<T> {
  original: T
  data: CompanyReport | null
  issues: readonly QualityIssue[]
}
