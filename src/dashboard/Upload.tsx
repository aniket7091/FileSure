import { useMemo, useState } from 'react'
import { readUpload } from '../data/importFile'
import { filingSummary } from './report'
import { Modal } from './Controls'
import type { UploadedReport } from './useReport'

type Props = {
  apply: (next: UploadedReport | null) => void
  close: () => void
  current?: File
}

export function Upload({ apply, close, current }: Props) {
  const [draft, setDraft] = useState<{ file: File, input: Awaited<ReturnType<typeof readUpload>> }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('')
  const input = draft?.input
  const result = useMemo(() => {
    if (!input || (!input.company && !name.trim()) || (input.needsUnit && !unit)) return
    return input.process(name, unit)
  }, [input, name, unit])
  const issues = result?.issues.filter(i => i.severity !== 'info') ?? []
  const valid = result?.data?.filings ?? []
  async function choose(file: File) {
    setDraft(undefined)
    setError('')
    setBusy(true)
    setName('')
    setUnit('')
    try {
      setDraft({ file, input: await readUpload(file) })
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Invalid JSON. Check the file syntax and try again.' :
        e instanceof Error ? e.message : 'Could not read this file.')
    } finally {
      setBusy(false)
    }
  }
  return <Modal title="Upload data" close={close}>
    <p>Choose one company’s JSON, CSV, TSV or text PDF. Files stay in this tab. Refresh to restore the default report.</p>
    <input type="file" aria-label="Choose data file" accept=".json,.csv,.tsv,.pdf" disabled={busy}
      className="w-full file:mr-3 file:rounded-md file:border file:bg-white file:px-3 file:py-3 file:cursor-pointer"
      onChange={event => {
        const file = event.target.files?.[0]
        if (file) void choose(file)
      }}/>
    <details>
      <summary className="action cursor-pointer">Supported formats</summary>
      <p className="mt-2">Use the original filings JSON or a table with Financial year, Revenue and Profit. Use YYYY-YY years. Include company and unit or choose them below. Full filings also need ID, form and filed date.</p>
      <p className="mt-2">PDFs need selectable text with Year, Revenue and Profit in that order. Only recognized financial rows are imported. Scans and complex statements need conversion to CSV first. Limit 20 MB.</p>
      <a className="action" download="accounts-template.csv" href="data:text/csv;charset=utf-8,company%2Cfinancial_year%2Crevenue%2Cprofit%2Cunit%0A">Download CSV template</a>
    </details>
    {busy && <p role="status">Reading file…</p>}
    {error && <p role="alert" className="amber">{error}</p>}
    {input && !input.company && <label className="block">Company name
      <input className="mt-1 w-full rounded-md border p-3" value={name} onChange={e=>setName(e.target.value)}/>
    </label>}
    {input?.needsUnit && <label className="block">Unit for amounts without a scale
      <select className="mt-1 w-full rounded-md border bg-white p-3" value={unit} onChange={e=>setUnit(e.target.value)}>
        <option value="">Choose an INR unit</option><option value="rupees">Rupees</option>
        <option value="lakhs">Lakhs</option><option value="crores">Crores</option>
      </select>
    </label>}
    {draft && result && <>
      <div role="status">
        <strong>{result.data?.company}</strong>
        <p>{draft.input.count} source rows · {valid.length} distinct valid records · {issues.length} checks to review</p>
        {draft.input.summaries > 0 && <p className="sub">Missing IDs use row numbers. Missing dates show as “Undated”. Check each amount and year against your file.</p>}
      </div>
      {!!valid.length && <div className="max-h-52 overflow-auto" tabIndex={0} role="region" aria-label="Import preview">
        {valid.map(f => <p className="border-t py-2" key={f.id}>
          <strong>{f.financialYear ?? f.filed} · {f.form}</strong><br/>{filingSummary(f,'Rupees')}
        </p>)}
      </div>}
      {!valid.length && <p className="amber" role="alert">No valid records. Check the column names, amounts and dates.</p>}
      {!!issues.length && <details open={!valid.length || issues.some(i=>i.severity==='error')}>
        <summary className="action cursor-pointer">Review checks before import</summary>
        {issues.map((issue,i)=><p className="mt-2" key={i}>{issue.financialYear} {issue.sources.map(s=>'Row '+(s.index+1)).join(', ')} {issue.field} · {issue.message}</p>)}
      </details>}
    </>}
    <div className="flex flex-wrap items-center justify-end gap-3">
      {current && <button className="action mr-auto" onClick={()=>apply(null)}>Restore default</button>}
      <button className="control" onClick={close}>Cancel</button>
      <button className="control disabled:opacity-50" disabled={!valid.length}
        onClick={()=>{ if (result && draft && valid.length) apply({ ...result, file: draft.file, sourceText: '' }) }}>Use data</button>
    </div>
  </Modal>
}
