import { useState } from 'react'
import { date, filingDetail, filingSummary, fy, matchingFilings, type ReportProps } from './report'
import { Select } from './Controls'

export function Filings({ data, unit, issues, open, recent = false, query = '' }: ReportProps & {
  recent?: boolean, query?: string
}) {
  const [form, setForm] = useState('All filings')
  const options = ['All filings', ...new Set(data.filings.map(f => f.form))]
  const filings = matchingFilings(data, query, unit).filter(f => form === 'All filings' || f.form === form)
  return <section className={'history' + (recent ? ' recent' : '')}>
    <div className="section-head">
      <h2>{recent ? 'Recent filings' : 'Filing history'}</h2>
      {recent ? <a href="#filings" className="action">View all filings</a> :
        <div className="flex items-center gap-4">
          <span className="sub" role="status">{filings.length} {filings.length === 1 ? 'filing' : 'filings'}</span>
          <Select label="Filing type" options={options} value={form} onChange={setForm}/>
        </div>}
    </div>
    {filings.length > 0 ? <table className="filing-table">
      <thead><tr><th>Filed</th><th>Filing</th><th>Financial year</th><th>Details</th><th>Filing ID</th></tr></thead>
      <tbody>{(recent ? filings.slice(0, 4) : filings).map(f => {
        const detail = filingDetail(f, unit, issues)
        const review = detail.findings?.some(i => i.severity !== 'info')
        return <tr className="filing" key={f.id} onClick={() => open(detail)}>
          <td>{date(f.filed)}</td>
          <th scope="row"><button aria-label={'Open ' + detail.title + ' ' + f.id}>{f.form}</button>
            {f.form === 'Accounts' && f.revised && <span className="status">Revised</span>}
            {review && <span className="status amber">Review</span>}
          </th>
          <td>{f.financialYear ? fy(f.financialYear) : '—'}</td>
          <td>{filingSummary(f, unit)}</td>
          <td>{f.id}</td>
        </tr>
      })}</tbody>
    </table> : <p className="empty">{query || form !== 'All filings' ? 'No matching filings.' : 'No valid filings.'}</p>}
  </section>
}
