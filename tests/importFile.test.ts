import { expect, it } from 'vitest'
import { readTable, prepareImport, readUpload } from '../src/data/importFile.ts'
import { pdfRows } from '../src/data/pdfRows.ts'

it('reads a JSON company with financial and non-financial records through the shared processor', async () => {
  const filings = [
    { id: 'R', form: 'Annual return', filed: '2024-06-09', financial_year: '2023-24', shareholders: 5 },
    { id: 'A', form: 'Accounts', filed: '2024-05-09', financial_year: '2023-24', revenue: 1, profit: 0, unit: 'crores' },
  ]
  const file = new File([JSON.stringify({ company: 'Test', filings })], 'example.json')
  const draft = await readUpload(file)
  const result = draft.process('', '')
  expect(result.original.filings).toEqual(filings)
  expect(result.data?.years[0].accounts?.revenueInr).toBe(10_000_000)
  expect(result.issues).toEqual([])
})

it('reads quoted CSV, grouped amounts, parentheses and missing metadata', () => {
  const draft = prepareImport(readTable('FY,Revenue,Net profit\nFY 2023–24,"1,20,000",(1200)'))
  expect(draft.needsUnit).toBe(true)
  const data = draft.process('Test','rupees').data
  expect(data?.years[0].accounts).toMatchObject({ filed: '', id: 'Row 1', revenueInr: 120000, profitInr: -1200 })
})

it('normalizes header scales consistently', () => {
  const draft = prepareImport(readTable('Financial year\tRevenue (Lakhs)\tProfit (Lakhs)\n2023-24\t1\t0.1'))
  expect(draft.process('Test','').data?.years[0].accounts?.profitInr).toBe(10000)
})

it('preserves full filing IDs and dates while deduplicating tabular rows', () => {
  const row = 'Test;007;Accounts;2023-24;2024-08-19;1;0;lakhs'
  const rows = readTable(['company;id;form;financial_year;filed;revenue;profit;unit',row,row].join('\n'))
  const report = prepareImport(rows).process('','')
  expect(report.data?.filings).toHaveLength(1)
  expect(report.data?.filings[0].id).toBe('007')
  expect(report.data?.filings[0].sources).toHaveLength(2)
})

it('cannot select undated summaries as competing revisions', () => {
  const r = { year: '2020-21', revenue: 1, profit: 1 }
  const draft = prepareImport([r,{ ...r, note: 'Revised', filed: '2021-08-01' }])
  expect(draft.process('Test','rupees').data?.years[0].status).toBe('unresolved')
})

it('withholds unsafe amounts and conflicting currencies', () => {
  const rows = readTable('FY,Revenue,Profit,currency\n2021-22,80000000000000.01,2,INR\n2022-23,1,2,USD')
  expect(prepareImport(rows).process('Test','rupees').data?.filings).toHaveLength(0)
})

it('rejects mixed companies, ambiguous column names and mixed scales', () => {
  expect(()=>prepareImport([{company:'A'},{company:'B'}])).toThrow()
  expect(()=>readTable('FY,Year,Profit\n2020-21,2021,1')).toThrow()
  expect(()=>readTable('FY,Revenue (Crores),Profit (Lakhs)\n2020-21,5,1')).toThrow()
})

it.each([
  ['Year Revenue Profit','2020-21 10 1','2021-22 20 (2)'],
  ['Particulars 2020-21 2021-22','Revenue 10 20','Net profit 1 (2)'],
  ['FY: 2020-21','Revenue: 10','Profit: 1','FY: 2021-22','Revenue: 20','Profit: (2)'],
])('extracts PDF figures for %s', (...lines) => {
  const draft = prepareImport(pdfRows(['Company: Test','Amounts in lakhs',...lines]))
  expect(draft.process('','').data?.years.map(y=>y.accounts?.profitInr)).toEqual([100000,-200000])
})

it('rejects PDFs without supported text or with ambiguous amounts', () => {
  expect(()=>pdfRows([])).toThrow()
  expect(()=>pdfRows(['Year Revenue Profit','2021-22 10 2','2022-23 12'])).toThrow()
  expect(()=>pdfRows(['USD','Year Revenue Profit','2020-21 10 2'])).toThrow()
})
