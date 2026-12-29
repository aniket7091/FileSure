import { Download } from 'lucide-react'
import type { CompanyReport, QualityIssue } from '../domain/model'
import { csv, fy, titles, type Detail, type Period } from './report'

export function Evidence({ detail, rows }: { detail: Detail, rows: unknown[] }) {
  const refs = [...detail.sources, ...(detail.findings?.flatMap(i => i.sources) ?? [])]
  const sources = new Map(refs.map(s => [s.index, s]))
  return <>
    {detail.description && <p className="whitespace-pre-line">{detail.description}</p>}
    {detail.findings?.map((i, index) => <div key={index} className="border-t pt-4">
      <strong className={i.severity === 'info' ? '' : 'amber'}>{titles[i.code]} {i.financialYear && ' · ' + fy(i.financialYear)}</strong>
      <p className="mt-2">{i.message}</p>
      {i.field && <small>Field · {i.field}</small>}
    </div>)}
    {sources.size ? <div>
      <h3 className="mb-2 font-semibold">Original records</h3>
      {Array.from(sources.values()).map(s => <details key={s.index} className="border-t py-3">
        <summary className="cursor-pointer font-medium text-indigo-700">{s.id || 'No ID'} · Row {s.index + 1} · {s.form || 'Unknown form'}</summary>
        <pre className="mt-3 rounded-lg bg-slate-50 p-3 text-xs whitespace-pre-wrap break-all">{JSON.stringify(rows[s.index], null, 2)}</pre>
      </details>)}
    </div> : <p>No source record is available for this item.</p>}
  </>
}

export function Guide({ data }: { data: CompanyReport }) {
  return <>
    {data.note && <p><b>Source note</b> · {data.note}</p>}
    <p><b>Figures</b> come from the latest available accounts. The period filter applies to the chart and table. Select a figure or year to see the original filing.</p>
    <p><b>Chart</b> · Revenue and profit share one scale. Hide one line to isolate the other. Select it again to restore both. Breaks mark unavailable years or a change in scope. Margin uses its own percentage scale. FY labels show the ending year.</p>
    <p><b>Margin</b> is profit divided by revenue. A dash means the result is unavailable, including when revenue is zero or negative. Percentages use two decimals with ties rounded away from zero. The CSV rounds tiny margins to zero.</p>
    <p><b>Gaps</b> indicate unavailable accounts. A gap alone cannot establish a missed filing.</p>
    <p><b>Review</b> · Revenue at least ten times above or below both adjacent years is flagged. Filing dates may differ from loan transaction dates.</p>
    <p><b>Revisions</b> · A uniquely later filing marked “Revised” in the same scope replaces earlier figures. History retains both. Duplicate filings count once.</p>
  </>
}

function save(name: string, content: string | File, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Export({ data, years, issues, sourceText, file }: {
  data: CompanyReport, years: Period[], issues: readonly QualityIssue[], sourceText: string, file?: File
}) {
  const options = [
    { title: 'Financials · CSV', description: 'All years, amounts in INR, margins and review flags',
      run: () => save('financials.csv', csv(years), 'text/csv;charset=utf-8') },
    { title: 'Company report · JSON', description: 'Processed filings, annual figures and all quality checks',
      run: () => save('company-report.json', JSON.stringify({ ...data, years, issues }, null, 2), 'application/json') },
    file ? { title: 'Original file', description: file.name,
      run: () => save(file.name, file, file.type) } : { title: 'Source data · JSON', description: 'Original filing values and all source rows',
      run: () => save('filings.json', sourceText, 'application/json') },
  ]
  return <div>{options.map(({ title, description, run }) =>
    <button key={title} className="list-row" onClick={run}>
      <span><strong>{title}</strong><span className="sub">{description}</span></span><Download size={16} className="ml-auto"/>
    </button>)}</div>
}
