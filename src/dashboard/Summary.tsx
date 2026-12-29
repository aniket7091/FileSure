import { fy, money, percent, yearDetail, type ReportProps } from './report'

const metrics = [
  { key: 'revenue', label: 'Revenue' },
  { key: 'profit', label: 'Profit' },
  { key: 'margin', label: 'Profit margin' },
] as const

export function Summary({ years, unit, open, issues }: ReportProps) {
  const latest = years.findLast(y => y.accounts)
  return <section className="summary" aria-label={latest ? 'Accounts for ' + fy(latest.financialYear) : 'No accounts'}>
    {metrics.map(({ key, label }) => {
      const amount = latest?.[key] ?? null
      const text = key === 'margin' ? percent(amount) : money(amount, unit)
      return <button key={key} className="metric" disabled={!latest}
        onClick={() => latest && open(yearDetail(latest, issues))}>
        <span className="metric-label">{label}</span>
        <span className={'figure ' + (text.length > 11 ? 'long' : '')}>{text}</span>
        {latest && <span className="sr-only">View {fy(latest.financialYear)} accounts</span>}
      </button>
    })}
  </section>
}

export function Coverage({ years, open }: ReportProps) {
  const available = years.filter(y => y.accounts)
  const gaps = years.filter(y => !y.accounts)
  return <div className="coverage">
    <div className="flex items-center justify-between gap-3">
      <h2>Accounts coverage</h2>
      <button className="action" onClick={() => open({
        title: 'Accounts coverage',
        description: years.map(y => fy(y.financialYear) + ' · ' + (y.accounts?.revised ? 'revised' : y.status)).join('\n'),
        sources: available.flatMap(y => y.accounts?.sources ?? []),
      })}>Details</button>
    </div>
    <p className="figure">{years.length ? available.length + ' of ' + years.length + (years.length === 1 ? ' year' : ' years') : '—'}</p>
    <p className="sub">{!years.length ? 'No reporting years' : gaps.length === 1 ?
      fy(gaps[0].financialYear) + ' ' + (gaps[0].status === 'missing' ? 'missing' : 'unavailable') :
      gaps.length ? gaps.length + ' years unavailable' : 'All years available'}</p>
  </div>
}
