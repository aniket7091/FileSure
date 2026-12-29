import { expect, it } from 'vitest'
import type { Loan, YearReport } from '../src/domain/model.ts'
import { reviewFilings } from '../src/domain/quality.ts'
import { account } from './fixtures.ts'

function series(values: (number | null)[]): YearReport[] {
  return values.map((revenueInr, index) => {
    const financialYear = ['2010-11', '2011-12', '2012-13'][index]
    const accounts = revenueInr === null ? null : account(index, { revenueInr, financialYear })
    return {
      financialYear, accounts, status: accounts ? 'available' : 'missing',
      versions: accounts ? [accounts] : [], annualReturns: [],
    }
  })
}

it.each([10, 1000])('flags INR %i at the tenfold boundary and cites all three years', revenue => {
  const years = series([100, revenue, 100])
  expect(reviewFilings([], years)).toMatchObject([{
    code: 'REVENUE_OUTLIER', severity: 'warning', financialYear: '2011-12',
    sources: [{ index: 0 }, { index: 1 }, { index: 2 }],
  }])
  expect(years[1].accounts?.revenueInr).toBe(revenue)
})

it.each([
  { reason: 'a zero revenue year', values: [100, 0, 100] },
  { reason: 'a zero baseline', values: [0, 1000, 100] },
  { reason: 'a missing comparison', values: [100, 1000, null] },
  { reason: 'a change on only one side', values: [100, 1000, 900] },
  { reason: 'a value below the tenfold threshold', values: [100, 999.99, 100] },
])('skips the outlier warning for $reason', ({ values }) => {
  expect(reviewFilings([], series(values))).toEqual([])
})

it('suppresses a loan warning when an earlier matching registration exists', () => {
  const common = { lender: 'Bank', amountInr: 1000, financialYear: null, sources: [] }
  const first: Loan = { ...common, id: 'one', form: 'Loan registered', filed: '2009-01-01' }
  const paid: Loan = { ...common, id: 'two', form: 'Loan repaid', filed: '2009-02-01' }
  const last = { ...first, id: 'three', filed: '2009-03-01' }
  expect(reviewFilings([paid, last], [])).toMatchObject([{ code: 'POSSIBLE_LOAN_CHRONOLOGY' }])
  expect(reviewFilings([first, paid, last], [])).toEqual([])
})

it.each([
  { values: [0.7, 0.07, 0.7], flag: true },
  { values: [0.69, 0.07, 0.7], flag: false },
  { values: [0.71, 0.07, 0.71], flag: true },
  { values: [0.07, 0.7, 0.07], flag: true },
  { values: [0.07, 0.69, 0.07], flag: false },
  { values: [0.07, 0.71, 0.07], flag: true },
])('checks the exact tenfold boundary for $values', ({ values, flag }) => {
  expect(reviewFilings([], series(values)).some(i => i.code === 'REVENUE_OUTLIER')).toBe(flag)
})

it('reports scope changes instead of alleging a unit problem between unlike accounts', () => {
  const years = series([100, 10000, 100])
  years[1].accounts!.scope = 'consolidated'
  expect(reviewFilings([], years).map(i => i.code)).toEqual(['SCOPE_CHANGE', 'SCOPE_CHANGE'])
})

it('checks partial loan IDs as a possible match and retains signed amounts for verification', () => {
  const common = { lender: 'Bank', amountInr: -10, financialYear: null, sources: [] }
  const reg: Loan = { ...common, id: 'reg', form: 'Loan registered', filed: '2020-06-01' }
  const paid: Loan = { ...common, id: 'paid', form: 'Loan repaid', filed: '2020-05-01' }
  for (const pair of [[paid, { ...reg, loanId: 'A' }], [{ ...paid, loanId: 'A' }, reg]]) {
    expect(reviewFilings(pair, []).map(i => i.code)).toEqual([
      'NEGATIVE_LOAN', 'NEGATIVE_LOAN', 'POSSIBLE_LOAN_CHRONOLOGY',
    ])
  }
})
