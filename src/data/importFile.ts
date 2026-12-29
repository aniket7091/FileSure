import Papa from 'papaparse'
import { keepsDecimalValue } from '../domain/normalize.ts'
import { parseFilingsJson } from './filingsAdapter.ts'
import { processFilings } from './processFilings.ts'

type Row = Record<string, unknown>
const aliases: Record<string, string> = {
  fy: 'financial_year', fiscal_year: 'financial_year', year: 'financial_year', financialyear: 'financial_year',
  filing_id: 'id', filing_date: 'filed', filed_date: 'filed', filing_type: 'form', company_name: 'company',
  net_profit: 'profit', profit_after_tax: 'profit', pat: 'profit', total_revenue: 'revenue',
  revenue_from_operations: 'revenue', revenue_inr: 'revenue', profit_inr: 'profit', units: 'unit',
}
const numeric = new Set(['revenue','profit','capital_inr','amount_inr','raised_inr','shares','shareholders'])
const record = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)

function numberCell(value: string) {
  const s = value.trim().replace(/^−/, '-').replace(/^\((.+)\)$/, '-$1').replace(/^(-?)₹\s*/, '$1')
  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(s)) return value
  const decimal = s.replaceAll(',', '')
  const n = Number(decimal)
  return keepsDecimalValue(decimal, n) ? n : value
}

export function readTable(text: string) {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy', delimitersToGuess: [',',';','\t','|'] })
  if (parsed.errors.length) throw new Error('Check the CSV delimiter and quoted fields. ' + parsed.errors[0].message)
  const [headers, ...rows] = parsed.data
  if (!headers || !rows.length) throw new Error('Include a header and at least one data row.')
  const labels = headers.map(h => h.trim().toLowerCase().replace(/\W+/g, '_').replace(/_$/, ''))
  const columnUnits = labels.map(k => k.match(/^(?:total_revenue|revenue|net_profit|profit|pat)_(lakhs?|crores?|rupees?)$/)?.[1])
    .filter((v): v is string => !!v).map(v => v.replace(/s?$/, 's'))
  if (columnUnits.length && (columnUnits.length !== 2 || new Set(columnUnits).size !== 1))
    throw new Error('Use matching units on the revenue and profit columns.')
  const normalized = labels.map(k => k.replace(/_(lakhs?|crores?|rupees?)$/, ''))
  const keys = normalized.map(k => Object.hasOwn(aliases, k) ? aliases[k] : k)
  if (keys.includes('') || new Set(keys).size !== keys.length) throw new Error('Use unique, nonempty column names.')
  const inr = normalized.includes('revenue_inr') || normalized.includes('profit_inr')
  if (inr && !(normalized.includes('revenue_inr') && normalized.includes('profit_inr')))
    throw new Error('Use the same currency label for revenue and profit.')
  return rows.map((cells, index) => {
    if (cells.length !== keys.length) throw new Error('Check column count in data row ' + (index + 1) + '. Quote values containing commas.')
    const row: Row = Object.create(null)
    keys.forEach((key, i) => {
      const value = cells[i].trim()
      if (!value) return
      if (numeric.has(key)) row[key] = numberCell(value)
      else if (key === 'directors') row[key] = value.startsWith('[') ? JSON.parse(value) : value.split('|').map(v => v.trim())
      else if (key === 'revised' && /^(true|false)$/i.test(value)) row[key] = value.toLowerCase() === 'true'
      else row[key] = key === 'id' ? cells[i] : value
    })
    const scale = inr ? 'rupees' : columnUnits[0]
    if (scale) {
      if (row.unit && String(row.unit).toLowerCase() !== scale) throw new Error('Unit conflicts with the column labels.')
      row.unit = scale
    }
    return row
  })
}

export function prepareImport(input: unknown) {
  const envelope = Array.isArray(input) ? { filings: input } : input
  if (!record(envelope) || !Array.isArray(envelope.filings) || !envelope.filings.length)
    throw new Error('Expected a nonempty filings array or a list of financial rows.')
  const rows: unknown[] = envelope.filings
  const names = new Set([envelope.company, ...rows.map(r => record(r) && r.company)]
    .filter((n): n is string => typeof n === 'string' && !!n.trim()).map(n => n.trim()))
  if (new Set([...names].map(n => n.toLowerCase())).size > 1) throw new Error('Upload one company at a time.')
  const company = [...names][0] ?? ''
  let needsUnit = false
  let summaries = 0
  const filings = rows.map((row, i) => {
    if (!record(row)) return row
    const summary = row.form == null && 'revenue' in row && 'profit' in row
    if (!summary && row.form !== 'Accounts') return row
    const unit = row.unit ?? envelope.unit
    if (!unit) needsUnit = true
    if (!summary) return { ...row, unit }
    summaries++
    const fy = String(row.financial_year ?? row.year ?? row.fy ?? '').replace(/^FY\s*/i,'').replace('–','-')
    return { ...row, form: 'Accounts', financial_year: fy, unit, id: row.id ?? 'Row ' + (i+1),
      filed: row.filed ?? '', imported_summary: true }
  })
  return { company, needsUnit, summaries, count: rows.length,
    process(name: string, fallback: string) {
      const input = { ...envelope, company: company || name.trim(), filings: filings.map(row =>
        record(row) && row.form === 'Accounts' && !row.unit ? { ...row, unit: fallback } : row) }
      return processFilings(input)
    },
  }
}

export async function readUpload(file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a file under 20 MB.')
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'pdf') {
    const { extractPdf } = await import('./pdfImport.ts')
    return prepareImport(await extractPdf(file))
  }
  const text = await file.text()
  if (extension === 'json') return prepareImport(parseFilingsJson(text))
  if (extension === 'csv' || extension === 'tsv') return prepareImport(readTable(text))
  throw new Error('Choose a JSON, CSV, TSV or PDF file.')
}
