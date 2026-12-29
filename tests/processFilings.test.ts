import { expect, it } from 'vitest'
import { processFilings } from '../src/data/processFilings.ts'

const account = {
  id: 'original', form: 'Accounts', filed: '2000-10-31', financial_year: '1999-00',
  unit: 'lakhs', revenue: 12.05, profit: -0.15,
}
const revision = {
  ...account, id: 'amendment', filed: '2000-11-01', unit: 'crores',
  revenue: 0.13, profit: 0, note: 'Revised',
}
function run(...filings: unknown[]) {
  return processFilings({ company: 'Example Works', filings })
}

it('preserves a separate source snapshot and selects the explicit revision in either input order', () => {
  const input = {
    company: 'Example Works', note: 'Synthetic',
    filings: [revision, account, { ...account, filed: '31/10/2000' }],
  }
  const before = structuredClone(input)
  const { original, data, issues } = processFilings(input)
  expect(input).toEqual(before)
  expect(original).toEqual(before)
  expect(original.filings[0]).not.toBe(input.filings[0])
  expect(data).toMatchObject({ company: input.company, note: input.note })
  expect(data?.filings).toHaveLength(2)
  expect(data?.filings[0]).toMatchObject({ revenueInr: 1205000, profitInr: -15000 })
  const year = data?.years[0]
  expect(year?.versions.map(v => v.id)).toEqual(['original', 'amendment'])
  expect(year?.accounts).toMatchObject({ id: 'amendment', revenueInr: 1300000, profitInr: 0 })
  expect(issues.find(i => i.code === 'DUPLICATE')?.sources.map(s => s.index)).toEqual([1, 2])
  expect(issues.map(i => i.code)).toEqual(expect.arrayContaining([
    'DATE_NORMALIZED', 'DUPLICATE', 'REVISION_SELECTED',
  ]))
  expect(run(account, revision).data?.years[0].accounts?.id).toBe('amendment')
})

it('collapses equivalent amounts and reordered fields while preserving unknown metadata differences', () => {
  const equivalent = { profit: -15000, revenue: 1205000, unit: 'rupees', id: 'original',
    financial_year: '1999-00', form: 'Accounts', filed: '2000-10-31' }
  expect(run(account, equivalent).data?.filings[0].sources).toHaveLength(2)
  const conflict = run(account, { ...equivalent, extra: 'different' })
  expect(conflict.data?.filings).toEqual([])
  expect(conflict.issues.map(i => i.code)).toContain('ID_CONFLICT')
})

it('quarantines conflicting IDs and preserves unrelated valid filings', () => {
  const other = { ...account, id: 'other', financial_year: '2000-01' }
  const { data, issues } = run(account, other, { ...account, profit: 5 })
  expect(data?.filings.map(f => f.id)).toEqual(['other'])
  expect(data?.years[0]).toMatchObject({ status: 'invalid', accounts: null })
  expect(issues.find(i => i.code === 'ID_CONFLICT')?.sources.map(s => s.index)).toEqual([0, 2])
})

it.each([
  { reason: 'a negated revision note', override: { note: 'Not revised' } },
  { reason: 'the same filing date', override: { filed: account.filed } },
  { reason: 'an earlier revision', override: { filed: '2000-10-30' } },
  { reason: 'a different scope', override: { scope: 'consolidated' } },
  { reason: 'an unsupported unit', override: { unit: 'millions' } },
  { reason: 'an ambiguous date', override: { filed: '02/04/2000' } },
])('withholds an uncertain version selection for $reason', ({ override }) => {
  const { data, issues } = run(account, { ...revision, ...override })
  expect(data?.years[0]).toMatchObject({ status: 'unresolved', accounts: null })
  expect(issues.map(i => i.code)).toContain('UNRESOLVED_ACCOUNTS')
})

it('selects only a uniquely latest explicitly marked revision', () => {
  const newer = { ...revision, id: 'next', filed: '2000-12-01', note: ' revised ' }
  expect(run(newer, account, revision).data?.years[0].accounts?.id).toBe('next')
  expect(run(newer, { ...revision, filed: newer.filed }).data?.years[0].accounts).toBeNull()
})

it('tracks gaps independently of filing dates and return coverage', () => {
  const result = run(
    { ...account, financial_year: '2001-02', id: 'later', filed: '2002-09-01' },
    account,
    { form: 'Annual return', id: 'return', filed: '2001-11-01', financial_year: '2000-01', shareholders: 4 },
  )
  expect(result.data?.years.map(y => y.financialYear)).toEqual(['1999-00', '2000-01', '2001-02'])
  expect(result.data?.years[1]).toMatchObject({ accounts: null, status: 'missing' })
  expect(result.issues.filter(i => i.code === 'MISSING_ANNUAL_RETURN')).toHaveLength(2)
  expect(result.issues.filter(i => i.code === 'MISSING_ACCOUNTS')).toHaveLength(1)
})

it('flags an isolated revenue swing without changing the declared unit or filling gaps', () => {
  const dip = { ...account, id: 'dip', filed: '2001-10-31', financial_year: '2000-01', revenue: 0.2 }
  const end = { ...account, id: 'end', filed: '2002-10-31', financial_year: '2001-02' }
  const { data, issues } = run(end, dip, account)
  expect(issues.find(i => i.code === 'REVENUE_OUTLIER')?.financialYear).toBe('2000-01')
  expect(data?.years[1].accounts?.revenueInr).toBe(20000)
  expect(run(account, end).issues.some(i => i.code === 'REVENUE_OUTLIER')).toBe(false)
})

it('keeps event amounts in INR and distinguishes same-day director changes', () => {
  const event = { filed: '2001-01-01', financial_year: null }
  const { data } = run(
    { ...event, id: 'a', form: 'Incorporation', capital_inr: 300.15, directors: ['A'] },
    { ...event, id: 'b', form: 'Share allotment', raised_inr: 2000, shares: 25 },
    { ...event, id: 'c', form: 'Director left', name: 'A' },
    { ...event, id: 'd', form: 'Director joined', name: 'B' },
  )
  expect(data?.years).toEqual([])
  expect(data?.filings).toMatchObject([
    { capitalInr: 300.15 }, { raisedInr: 2000, shares: 25 }, { name: 'A' }, { name: 'B' },
  ])
})

it('reports uncertain loan chronology without linking distinct loan identifiers', () => {
  const loan = { lender: 'Example Bank', amount_inr: 31000 }
  const registered = { ...loan, form: 'Loan registered', id: 'reg', filed: '2001-05-01' }
  const repaid = { ...loan, form: 'Loan repaid', id: 'pay', filed: '2001-04-01' }
  const { data, issues } = run(registered, repaid)
  expect(data?.filings[0]).toMatchObject({ id: 'pay', amountInr: 31000 })
  expect(issues[0].code).toBe('POSSIBLE_LOAN_CHRONOLOGY')
  expect(run({ ...registered, loan_id: 'a' }, { ...repaid, loan_id: 'b' }).issues).toEqual([])
})

it('keeps zero revenue and a negative profit as reported figures in an available year', () => {
  const { data, issues } = run({ ...account, revenue: 0, profit: -0.15 })
  expect(data?.years).toMatchObject([{
    status: 'available', accounts: { revenueInr: 0, profitInr: -15000 },
  }])
  expect(issues.map(i => i.code)).toEqual(['MISSING_ANNUAL_RETURN'])
})

it('retains an unsupported unit in the source and excludes it from financial data', () => {
  const rejected = { ...account, unit: 'USD' }
  const { original, data, issues } = run(rejected)
  expect(original.filings).toEqual([rejected])
  expect(data?.filings).toEqual([])
  expect(data?.years).toMatchObject([{ financialYear: '1999-00', status: 'invalid', accounts: null }])
  expect(issues.find(i => i.code === 'UNSUPPORTED_UNIT')).toMatchObject({
    field: 'unit', severity: 'error', sources: [{ id: account.id, index: 0 }],
  })
})

it('returns an empty report without warnings for a valid empty filings array', () => {
  expect(run()).toMatchObject({
    original: { filings: [] }, data: { company: 'Example Works', filings: [], years: [] }, issues: [],
  })
})

it.each([
  { label: 'null', input: null },
  { label: 'undefined', input: undefined },
  { label: 'an empty object', input: {} },
  { label: 'a bare empty array', input: [] },
  { label: 'a null filings field', input: { company: 'Example Works', filings: null } },
])('returns a dataset error and no report for $label', ({ input }) => {
  const { original, data, issues } = processFilings(input)
  expect(original).toStrictEqual(input)
  expect(data).toBeNull()
  expect(issues.length).toBeGreaterThan(0)
  for (const issue of issues) {
    expect(issue).toMatchObject({ code: 'INVALID_DATASET', severity: 'error', sources: [] })
  }
})

it('collects independent row, unit, precision and financial year errors in one pass', () => {
  const { issues } = run(null, { ...account, unit: 'unknown' }, { ...revision, profit: 1e-10 },
    { ...account, id: 'badYear', financial_year: '2000-02' })
  expect(issues.map(i => i.code)).toEqual(expect.arrayContaining([
    'INVALID_ROW', 'UNSUPPORTED_UNIT', 'INVALID_MONEY', 'INVALID_YEAR',
  ]))
})

it('warns when shareholder counts conflict and a filing precedes the reporting year', () => {
  const annual = { form: 'Annual return', filed: '2000-12-01', financial_year: account.financial_year }
  const { data, issues } = run({ ...account, filed: '1990-10-01' },
    { ...annual, id: 'first', shareholders: 2 }, { ...annual, id: 'second', shareholders: 22 })
  expect(issues.map(i => i.code)).toEqual(['RETURN_CONFLICT', 'FILING_CHRONOLOGY'])
  expect(data?.years[0].annualReturns.map(f => f.shareholders)).toEqual([2, 22])
  expect(data?.years[0].accounts?.filed).toBe('1990-10-01')
})

it('does not compare a company with a different source company or convert a different currency', () => {
  const { data, issues, original } = run(account,
    { ...account, id: 'other', company: 'Elsewhere', financial_year: '2000-01' },
    { ...account, id: 'usd', currency: 'USD', financial_year: '2001-02' })
  expect(original.filings).toHaveLength(3)
  expect(data?.years.map(y => y.status)).toEqual(['available', 'invalid', 'invalid'])
  expect(issues.map(i => i.code)).toEqual(expect.arrayContaining(['COMPANY_MISMATCH', 'UNSUPPORTED_CURRENCY']))
})

it('holds competing versions for review when the latest revision marker contradicts the note', () => {
  const { data, issues } = run(account, { ...revision, revised: false })
  expect(data?.years[0].status).toBe('unresolved')
  expect(issues.map(i => i.code)).toContain('REVISION_MARKER')
})
