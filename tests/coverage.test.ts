import { expect, it } from 'vitest'
import { buildCoverage } from '../src/domain/coverage.ts'
import { account, inputRow } from './fixtures.ts'

it('fills every internal gap with a missing year and no synthetic financial values', () => {
  const first = account(0, { financialYear: '1998-99', filed: '1999-08-19' })
  const last = account(1, { financialYear: '2001-02', filed: '2003-01-15' })
  const rows = [inputRow(first, 'first'), inputRow(last, 'last')]
  const { years, issues } = buildCoverage(rows, [first, last])
  expect(years.map(y => y.financialYear)).toEqual(['1998-99', '1999-00', '2000-01', '2001-02'])
  for (const gap of years.slice(1, 3)) {
    expect(gap).toMatchObject({ accounts: null, status: 'missing', versions: [], annualReturns: [] })
  }
  expect(issues.filter(i => i.code === 'MISSING_ACCOUNTS')).toMatchObject([
    { financialYear: '1999-00', severity: 'warning', sources: [] },
    { financialYear: '2000-01', severity: 'warning', sources: [] },
  ])
})

it('distinguishes an invalid submission from a missing period', () => {
  const rejected = { ...inputRow(account(0), ''), filing: null }
  const { years, issues } = buildCoverage([rejected], [])
  expect(years).toMatchObject([{ status: 'invalid', accounts: null, versions: [] }])
  expect(issues.map(i => i.code)).toEqual(['MISSING_ANNUAL_RETURN'])
})

it('withholds the original when a competing revision was rejected', () => {
  const original = account(0)
  const rejected = { ...inputRow(account(1, { revised: true }), ''), filing: null }
  const { years, issues } = buildCoverage([inputRow(original, 'original'), rejected], [original])
  expect(years).toMatchObject([{ status: 'unresolved', accounts: null, versions: [original] }])
  expect(issues.find(i => i.code === 'UNRESOLVED_ACCOUNTS')).toMatchObject({
    severity: 'error', sources: [{ index: 0 }, { index: 1 }],
  })
})

it('creates no periods or warnings without year-bearing records', () => {
  expect(buildCoverage([], [])).toEqual({ years: [], issues: [] })
})

it('bounds synthetic gaps while retaining the original years and citing the source records', () => {
  const first = account(0, { financialYear: '0001-02' })
  const last = account(1, { financialYear: '9999-00' })
  const { years, issues } = buildCoverage([inputRow(last, 'last'), inputRow(first, 'first')], [first, last])
  expect(years.map(y => y.financialYear)).toEqual(['0001-02', '9999-00'])
  expect(issues).toHaveLength(3)
  expect(issues.find(i => i.code === 'WIDE_YEAR_RANGE')?.sources).toHaveLength(2)
})
