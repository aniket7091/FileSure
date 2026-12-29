import { useState } from 'react'
import type { QualityIssue } from '../domain/model'
import { fy, reviewGroups, titles, type ReportProps } from './report'
import { Select } from './Controls'
import { Coverage } from './Summary'

function context(group: QualityIssue[]) {
  const [first] = group
  if (group.length > 1) return group.length + (first.code === 'MISSING_ANNUAL_RETURN' ? ' years' : ' items')
  if (first.code === 'POSSIBLE_LOAN_CHRONOLOGY') return 'Check dates'
  return first.financialYear ? fy(first.financialYear) : first.sources[0]?.id || 'Review'
}

export function Review(props: ReportProps) {
  const groups = reviewGroups(props.issues)
  return <section className="review">
    <Coverage {...props}/>
    <div className="checks">
      <div className="flex items-center justify-between gap-3">
        <h2>Needs review</h2>
        <a href="#quality" className="action">View all</a>
      </div>
      {groups.slice(0, 4).map(group => {
        const { code } = group[0]
        return <button className="list-row" key={code} onClick={() => props.open({
          title: titles[code], description: '', findings: group, sources: group.flatMap(i => i.sources),
        })}>
          <span>{titles[code]}</span>
          <span className={code === 'REVENUE_OUTLIER' ? 'amber' : 'sub'}>{context(group)}</span>
        </button>
      })}
      {!groups.length && <p className="sub">No warnings or errors.</p>}
    </div>
  </section>
}

export function Quality({ issues, open }: ReportProps) {
  const [filter, setFilter] = useState('All checks')
  const visible = issues.filter(i => filter === 'All checks' ||
    (filter === 'Needs review' ? i.severity !== 'info' : i.severity === 'info'))
  return <section className="quality">
    <div className="section-head">
      <h2>Data quality</h2>
      <Select value={filter} label="Filter checks" options={['All checks', 'Needs review', 'Information']} onChange={setFilter}/>
    </div>
    <div className="list">
      {visible.map((issue, index) =>
        <button key={index} className="list-row" onClick={() => open({
          title: titles[issue.code], description: '', findings: [issue], sources: issue.sources,
        })}>
          <span><strong>{titles[issue.code]} {issue.financialYear && ' · ' + fy(issue.financialYear)}</strong>
            <span className="sub">{issue.message}</span></span>
          <span className={'status ' + (issue.severity !== 'info' ? 'amber' : '')}>{issue.severity}</span>
        </button>)}
      {!visible.length && <p className="empty">No matching checks.</p>}
    </div>
  </section>
}
