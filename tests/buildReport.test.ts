import { expect, it } from 'vitest'
import { buildReport } from '../src/domain/buildReport.ts'
import { account, inputRow } from './fixtures.ts'

it('deduplicates before version selection and checks quality against the selected accounts', () => {
  const earlier = account(0, { financialYear: '2007-08', filed: '2008-08-01' })
  const original = account(1)
  const revised = account(2, { filed: '2009-12-01', revised: true, revenueInr: 1000 })
  const copy = account(3, { id: revised.id, filed: revised.filed, revised: true, revenueInr: 1000 })
  const later = account(4, { financialYear: '2009-10', filed: '2010-08-01' })
  const report = buildReport([
    inputRow(earlier, 'first'), inputRow(original, 'original'), inputRow(revised, 'revision'),
    inputRow(copy, 'revision'), inputRow(later, 'last'),
  ])
  expect(report.filings).toHaveLength(4)
  expect(report.years[1].versions.map(v => v.id)).toEqual([original.id, revised.id])
  expect(report.years[1].accounts).toMatchObject({
    id: revised.id, revenueInr: 1000, sources: [{ index: 2 }, { index: 3 }],
  })
  expect(report.issues.map(i => i.code)).toEqual(expect.arrayContaining([
    'DUPLICATE', 'REVISION_SELECTED', 'REVENUE_OUTLIER',
  ]))
  expect(report.issues.find(i => i.code === 'REVENUE_OUTLIER')?.sources.map(s => s.index))
    .toEqual([0, 2, 3, 4])
})
