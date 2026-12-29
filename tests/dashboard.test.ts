import { expect, it } from 'vitest'
import { processFilings } from '../src/data/processFilings.ts'
import { axisMoney, chartRows, csv, percent, financialSeries, headline, matchingFilings, money, reviewGroups, yearDetail } from '../src/dashboard/report.ts'

const base = {
  id: 'first', form: 'Accounts', unit: 'rupees', financial_year: '2010-11',
  filed: '2011-06-30', revenue: 400, profit: -100,
}

function report(...filings: unknown[]) {
  const { data, issues } = processFilings({ company: 'Sample', filings })
  return { years: financialSeries(data!.years, issues), issues }
}

it('shows signed margins, preserving gaps and zero revenue without dividing by zero', () => {
  const { years } = report(base, {
    ...base, id: 'last', financial_year: '2012-13', filed: '2013-06-30', revenue: 0,
  })
  expect(years.map(y => [y.revenue, y.margin])).toEqual([[400, -25], [null, null], [0, null]])
})

it('uses the revision in dashboard values and exports while keeping both sources in details', () => {
  const { years, issues } = report(base, {
    ...base, id: 'updated', note: 'Revised', filed: '2011-07-01', profit: 50,
  })
  expect(years[0].margin).toBe(12.5)
  expect(yearDetail(years[0], issues).sources.map(s => s.id)).toEqual(['first', 'updated'])
  expect(csv(years).split('\r\n').slice(1)).toEqual(['2010-11,available,400,50,12.50,true,false'])
})

it('keeps a reported outlier and flags its export, grouping review items separately from information', () => {
  const { years, issues } = report(base, { ...base, filed: '30/06/2011' },
    { ...base, id: 'dip', financial_year: '2011-12', filed: '2012-06-30', revenue: 2 },
    { ...base, id: 'after', financial_year: '2012-13', filed: '2013-06-30' })
  expect(years.map(y => y.flagged)).toEqual([false, true, false])
  expect(csv(years).split('\r\n')[2]).toBe('2011-12,available,2,-100,-5000.00,false,true')
  expect(reviewGroups(issues).map(group => [group[0].code, group.length])).toEqual([
    ['REVENUE_OUTLIER', 1], ['MISSING_ANNUAL_RETURN', 3],
  ])
})

it('uses Indian digit grouping and preserves small amounts, zero and missing values', () => {
  expect(money(12345678, 'Rupees')).toBe('₹1,23,45,678')
  expect(money(12345678, 'Crores')).toBe('₹1.23 Cr')
  expect(money(-12345678, 'Lakhs')).toBe('−₹123.46 L')
  expect(money(0.01, 'Crores')).toBe('₹0.01')
  expect(money(42100, 'Crores')).toBe('₹0.0042 Cr')
  expect(money(-5250, 'Lakhs')).toBe('−₹0.0525 L')
  expect(money(0, 'Rupees')).toBe('₹0')
  expect(money(null, 'Rupees')).toBe('—')
})

it('compares selected accounts and counts only reported years in the summary', () => {
  const { years } = report(base,
    { ...base, id: 'second', filed: '2014-08-01', financial_year: '2013-14', revenue: 700, profit: 30 },
    { ...base, id: 'revision', filed: '2014-09-01', financial_year: '2013-14', note: 'Revised', revenue: 800, profit: 25 })
  expect(headline(years)).toBe('FY 2013–14 had the highest revenue and profit in 2 reported years.')
  expect(headline(years.slice(0, 1))).toBeNull()
  expect(headline(years.map(y => ({ ...y, flagged: true })))).toBeNull()
})

it('describes a loss after a profit only for consecutive years with usable data', () => {
  const first = { ...base, profit: 10 }
  const next = { ...base, id: 'second', filed: '2012-10-01', financial_year: '2011-12' }
  expect(headline(report(first, next).years)).toBe('The company moved from profit to loss in FY 2011–12.')
  expect(headline(report(first, { ...next, financial_year: '2012-13' }).years)).toBeNull()
})

it('searches filing IDs, displayed fiscal years and names without changing filing order', () => {
  const { data } = processFilings({ company: 'Sample', filings: [base,
    { id: 'new-person', filed: '2012-04-02', name: 'Jordan Lee', form: 'Director joined' }] })
  for (const term of ['FIRST', 'FY 2010–11', '30 Jun 2011']) {
    expect(matchingFilings(data!, term, 'Rupees').map(f => f.id)).toEqual(['first'])
  }
  expect(matchingFilings(data!, ' lee ', 'Crores').map(f => f.id)).toEqual(['new-person'])
  expect(data?.filings.map(f => f.id)).toEqual(['first', 'new-person'])
})

it.each([[201, '1.01'], [-201, '-1.01'], [203, '1.02'], [-203, '-1.02']] as const)(
  'rounds the margin for profit %i consistently for display and CSV', (profit, expected) => {
    const { years } = report({ ...base, revenue: 20000, profit })
    expect(percent(years[0].margin)).toBe(expected + '%')
    expect(csv(years).split('\r\n')[1].split(',')[4]).toBe(expected)
  },
)

it('distinguishes tiny gains, losses and true zero with numeric CSV output', () => {
  const { years } = report({ ...base, revenue: 1e12, profit: -0.01 })
  expect(percent(years[0].margin)).toBe('Loss <0.01%')
  expect(percent(1e-12)).toBe('<0.01%')
  expect(percent(0)).toBe('0.00%')
  expect(csv(years).split('\r\n')[1].split(',')[4]).toBe('0.00')
})

it('keeps exactly one monetary unit on large axis labels', () => {
  expect(axisMoney(1.2e12, 'Crores')).toBe('₹1,20,000 Cr')
  expect(axisMoney(4e11, 'Lakhs')).toBe('₹40,00,000 L')
})

it('returns every disputed record in its year detail even for cross-year ID conflicts', () => {
  const { years, issues } = report(base, { ...base, financial_year: '2011-12' })
  expect(years).toHaveLength(2)
  for (const y of years) {
    const detail = yearDetail(y, issues)
    expect(detail.sources.map(s => s.index)).toEqual([0, 1])
    expect(detail.findings?.some(i => i.code === 'ID_CONFLICT')).toBe(true)
  }
})

it('breaks chart lines and suppresses comparisons across scopes', () => {
  const { years } = report({ ...base, scope: 'standalone' },
    { ...base, id: 'other', scope: 'consolidated', financial_year: '2011-12', profit: 500 })
  expect(chartRows(years).map(y => y.segment)).toEqual([0, 1])
  expect(headline(years)).toBeNull()
})

it('prioritizes a switch to loss over record revenue', () => {
  const { years } = report({ ...base, profit: 100 },
    { ...base, id: 'second', revenue: 900, financial_year: '2011-12' })
  expect(headline(years)).toContain('profit to loss')
})

it('does not treat an earlier disputed amount as a verified comparison', () => {
  const { years } = report(base, { ...base, id: 'low', revenue: 1, financial_year: '2011-12' },
    { ...base, id: 'high', revenue: 500, financial_year: '2012-13' })
  expect(headline(years)).toContain('2 years without a unit warning')
})

it('finds the same formatted filing amount after changing the display unit', () => {
  const { data } = processFilings({ company: 'Test', filings: [{ ...base, unit: 'lakhs', revenue: 1124.6 }] })
  for (const unit of ['Rupees', 'Lakhs', 'Crores'] as const) {
    expect(matchingFilings(data!, '1,124.60', unit)).toHaveLength(1)
    expect(matchingFilings(data!, '112460000', unit)).toHaveLength(1)
  }
})

it('preserves both endpoints and leaves a break over compressed reporting gaps', () => {
  const { years } = report({ ...base, financial_year: '0001-02' },
    { ...base, id: 'end', financial_year: '9999-00', filed: '9999-01-01' })
  expect(chartRows(years).map(row => [row.segment, row.revenue])).toEqual([[0, 400], [1, 400]])
})

it('keeps both points in the same series when reporting scope is unchanged', () => {
  const { years } = report({ ...base, scope: 'Standalone' },
    { ...base, id: 'next', financial_year: '2011-12', scope: ' standalone ' })
  expect(chartRows(years).map(row => row.segment)).toEqual([0, 0])
})
