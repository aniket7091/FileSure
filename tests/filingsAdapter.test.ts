import { expect, it } from 'vitest'
import { adaptFilings, parseFilingsJson } from '../src/data/filingsAdapter.ts'

const raw = {
  id: 'A', form: 'Accounts', financial_year: '2008-09', filed: '2009-11-30',
  unit: 'lakhs', revenue: 1.5, profit: -0.25,
}

function adapt(...filings: unknown[]) {
  return adaptFilings({ company: 'Test Company', filings })
}

it('normalizes date and unit spelling, preserves the loss and recognizes an explicit revision', () => {
  const { dataset, issues } = adapt({ ...raw, filed: '30/11/2009', unit: ' LakHs ', note: ' REVISED ' })
  expect(dataset?.rows[0].filing).toMatchObject({
    filed: '2009-11-30', revenueInr: 150000, profitInr: -25000, revised: true,
  })
  expect(issues).toMatchObject([{
    code: 'DATE_NORMALIZED', severity: 'info', field: 'filed', sources: [{ index: 0, id: 'A' }],
  }])
})

it.each([
  { field: 'filed', value: '2009-02-29', code: 'INVALID_DATE' },
  { field: 'filed', value: '04/05/2009', code: 'INVALID_DATE' },
  { field: 'financial_year', value: null, code: 'INVALID_YEAR' },
  { field: 'financial_year', value: '2008-10', code: 'INVALID_YEAR' },
  { field: 'unit', value: 'USD', code: 'UNSUPPORTED_UNIT' },
  { field: 'unit', value: 'millions', code: 'UNSUPPORTED_UNIT' },
  { field: 'profit', value: 1e-8, code: 'INVALID_MONEY' },
  { field: 'revenue', value: '100', code: 'INVALID_ROW' },
])('rejects $field = $value with $code and retains the valid sibling', ({ field, value, code }) => {
  const { dataset, issues } = adapt(raw, { ...raw, id: 'B', [field]: value })
  expect(dataset?.rows[0].filing?.id).toBe('A')
  expect(dataset?.rows[1].filing).toBeNull()
  expect(issues).toMatchObject([{
    code, field, severity: 'error', sources: [{ index: 1, id: 'B', form: 'Accounts' }],
  }])
})

it('assigns equivalent date and unit representations the same duplicate fingerprint', () => {
  const { dataset } = adapt(raw, {
    ...raw, filed: '30/11/2009', revenue: 150000, profit: -25000, unit: 'rupees',
  }, { ...raw, note: 'Revised' })
  const rows = dataset!.rows
  expect(rows[0].fingerprint).not.toBe('')
  expect(rows[1].fingerprint).toBe(rows[0].fingerprint)
  expect(rows[2].fingerprint).not.toBe(rows[0].fingerprint)
})

it('keeps an unsafe JSON amount as evidence without passing the rounded amount to accounts', () => {
  const input = JSON.stringify({ company: 'Example', filings: [{ ...raw, unit: 'rupees' }] })
    .replace('"revenue":1.5', '"revenue":80000000000000.01')
  const parsed = parseFilingsJson(input)
  expect(parsed).toMatchObject({ filings: [{ revenue: '80000000000000.01' }] })
  const { dataset, issues } = adaptFilings(parsed)
  expect(dataset?.rows[0].filing).toBeNull()
  expect(issues).toMatchObject([{ field: 'revenue', code: 'INVALID_MONEY' }])
})

it('keeps quoted digits and escapes intact and rejects syntactically invalid JSON', () => {
  const note = 'Literal "80000000000000.01" and 1e500'
  expect(parseFilingsJson(JSON.stringify({ note, revenue: 1.5 }))).toEqual({ note, revenue: 1.5 })
  expect(() => parseFilingsJson('{"value":01}')).toThrow()
})

it.each([
  { envelope: {}, row: { currency: 'USD' }, code: 'UNSUPPORTED_CURRENCY' },
  { envelope: { currency: 'USD' }, row: { currency: 'INR' }, code: 'UNSUPPORTED_CURRENCY' },
  { envelope: {}, row: { company: 'Other company' }, code: 'COMPANY_MISMATCH' },
])('withholds incompatible monetary data with $code', ({ envelope, row, code }) => {
  const { dataset, issues } = adaptFilings({ company: 'Example', ...envelope, filings: [{ ...raw, ...row }] })
  expect(dataset?.rows[0].filing).toBeNull()
  expect(issues).toMatchObject([{ code, severity: 'error', sources: [{ index: 0 }] }])
})

it('accepts explicitly compatible company and INR declarations', () => {
  const result = adapt({ ...raw, company: ' test COMPANY ', currency: ' inr ' })
  expect(result.issues).toEqual([])
  expect(result.dataset?.rows[0].filing).toMatchObject({ revenueInr: 150000 })
})

it('flags unusual IDs and unsupported revision markers without merging or selecting by guesswork', () => {
  const result = adapt({ ...raw, id: ' A ', revised: true })
  expect(result.issues.map(i => i.code)).toEqual(['ID_WHITESPACE', 'REVISION_MARKER'])
  expect(result.dataset?.rows[0].filing).toMatchObject({ id: ' A ', revised: false })
})

it('prevents unrepresentable event amounts and escaped monetary keys from slipping through', () => {
  const data = parseFilingsJson('{"company":"Example","filings":[{"id":"L1","form":"Loan registered","lender":"Bank","filed":"2010-01-01","amount_\\u0069nr":80000000000000.01}]}')
  const { dataset, issues } = adaptFilings(data)
  expect(dataset?.rows[0].filing).toBeNull()
  expect(issues).toMatchObject([{ code: 'INVALID_MONEY', field: 'amount_inr' }])
})
