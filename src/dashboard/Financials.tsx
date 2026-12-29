import { useState } from 'react'
import { CartesianGrid, LineChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChartLine, Table2, TriangleAlert } from 'lucide-react'
import { axisMoney, chartRows, fy, headline, money, percent, scales, yearDetail, type Period, type ReportProps, type Unit } from './report'
import { Select } from './Controls'
import { Summary } from './Summary'

const series = [
  { key: 'revenue', name: 'Revenue', color: '#5261dc' },
  { key: 'profit', name: 'Profit', color: '#128579' },
  { key: 'margin', name: 'Margin', color: '#7650bb' },
] as const
type Metric = typeof series[number]['key']

const gapLabels = { missing: 'No accounts', invalid: 'Invalid', unresolved: 'Unresolved', available: '' }

function Plot({ years, unit, active }: { years: Period[], unit: Unit, active: Metric[] }) {
  const [narrow, setNarrow] = useState(false)
  const margin = active.includes('margin')
  const single = active.length === 1
  const values = years.flatMap(y => active.map(key => y[key])).filter(n => n != null)
  if (!values.length) return <p className="empty">No values available for this period.</p>
  const rows = chartRows(years)
  const segments = rows.some(row => row.segment === 1) ? [0, 1] : [0]
  const longRange = Number(years.at(-1)!.financialYear.slice(0, 4)) - Number(years[0].financialYear.slice(0, 4)) >= 100
  const missing = years.filter(y => !y.accounts)
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  // Keep one readable scale across the axis, including very small and large amounts.
  const peak = Math.max(-low, high) / scales[unit].divisor
  const axisUnit = peak < 0.001 ? 'Rupees' : peak >= 1e8 ? 'Crores' : unit
  const target = (high - low) / 4 || 1
  const order = 10 ** Math.floor(Math.log10(target))
  const step = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * order >= target) ?? 10) * order
  const ticks: number[] = []
  for (let i = Math.floor(low / step); i <= Math.ceil(high / step); i++) ticks.push(i * step)
  // Keep small losses visible without spending a whole grid interval below zero.
  const shallowLoss = low < 0 && -low < step / 3
  if (shallowLoss) ticks.shift()
  const names = series.filter(s => active.includes(s.key)).map(s => s.name).join(' and ')
  return <div className="plot" role="group" aria-label={names + ' by financial year. Use the arrow keys for values.'}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0} onResize={width => setNarrow(width < 460)}>
      <LineChart data={rows} title={names + ' by financial year'} margin={{ top: 12, right: 17, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="#e9ecf2"/>
        <XAxis dataKey="financialYear" axisLine={false} tickLine={false} tickMargin={12} height={34}
          minTickGap={narrow ? 16 : 5} interval="preserveStartEnd" padding={{ left: 5, right: 6 }}
          tickFormatter={year => longRange ? fy(year) : 'FY' + year.slice(-2)} tick={{ fontSize: 12, fill: '#5a687e' }}/>
        <YAxis axisLine={false} tickLine={false} tickMargin={10} width="auto" tickCount={5}
          ticks={ticks} domain={[shallowLoss ? Math.min(-step / 4, low * 1.2) : ticks[0], ticks.at(-1) || (low < 0 ? 0 : 1)]}
          tickFormatter={(n: number) => margin ? Number(n.toPrecision(3)) + '%' : axisMoney(n, axisUnit)}
          tick={{ fontSize: 12, fill: '#5a687e' }}/>
        <Tooltip filterNull={false} isAnimationActive={false} cursor={{ stroke: '#a2adc0', strokeDasharray: '3 3' }}
          content={({ active, label }) => {
            const y = years.find(y => y.financialYear === label)
            if (!active || !y) return null
            return <div className="chart-tooltip" role="status" aria-atomic="true">
              <strong>{fy(y.financialYear)}</strong>
              {y.accounts ? <>
                <div>Revenue <b>{money(y.revenue, unit)}</b></div>
                <div>Profit <b>{money(y.profit, unit)}</b></div>
                <div>Margin <b>{percent(y.margin)}</b></div>
                {y.accounts.scope && <p>{y.accounts.scope}</p>}
                {y.accounts.revised && <p>Revised accounts</p>}
                {y.flagged && <p className="amber">Verify reported unit</p>}
              </> : <p>Accounts {y.status}</p>}
            </div>
          }}/>
        <ReferenceLine y={0} stroke="#c5cedc"/>
        {missing.map(y => <ReferenceLine key={y.financialYear} x={y.financialYear}
          stroke="#c3ccdb" strokeDasharray="3 4" label={missing.length === 1 ?
            { value: gapLabels[y.status], position: 'insideTop', fill: '#637087', fontSize: 11, offset: 16, className: 'missing-label',
              textAnchor: y === years[0] ? 'start' : y === years.at(-1) ? 'end' : 'middle' } : undefined}/>)}
        {series.filter(s => active.includes(s.key)).flatMap(({ key, color, name }) => segments.map(segment =>
          <Line key={key + segment} dataKey={segments.length === 1 ? key :
            (row: typeof rows[number]) => row.segment === segment ? row[key] : null} name={name} type="linear" stroke={color}
            strokeWidth={single || key === 'revenue' ? 2.6 : 2.2}
            dot={{ fill: 'white', strokeWidth: 2, r: years.length > 24 ? 1 : 3.25 }}
            activeDot={{ r: !single && key === 'revenue' ? 8 : 5, stroke: 'white', strokeWidth: 2 }}
            connectNulls={false} isAnimationActive={false}/>))}
      </LineChart>
    </ResponsiveContainer>
  </div>
}

function toggle(current: Metric[], key: Metric): Metric[] {
  if (key === 'margin') return current.includes(key) ? ['revenue', 'profit'] : ['margin']
  if (current.includes('margin')) return [key]
  if (current.length === 1) return ['revenue', 'profit']
  return current.filter(item => item !== key)
}

export function Financials(props: ReportProps & { full?: boolean }) {
  const { years, unit, open, issues, full = false } = props
  const [range, setRange] = useState('All years')
  const [table, setTable] = useState(full)
  const [active, setActive] = useState<Metric[]>(['revenue', 'profit'])
  const visible = range === 'All years' ? years : years.slice(range === 'Last 5 years' ? -5 : -3)
  const options = ['All years', ...(years.length > 5 ? ['Last 5 years'] : []), ...(years.length > 3 ? ['Last 3 years'] : [])]
  const flagged = visible.filter(y => y.flagged)
  const latest = years.findLast(y => y.accounts)
  const outside = latest && !visible.includes(latest)
  const visibleYears = new Set(visible.map(y => y.financialYear))
  const scopeChanges = issues.filter(i => i.code === 'SCOPE_CHANGE' &&
    i.financialYear && visibleYears.has(i.financialYear))
  const insight = outside ? 'Summary shows ' + fy(latest.financialYear) + '. No usable accounts in the selected period.'
    : headline(years)
  return <section className={'financial min-w-0' + (full ? ' full' : '')} aria-label="Financial performance">
    <Summary {...props}/>
    {insight && <p className="insight">{insight}</p>}
    <div className="chart-tools">
      {!table ? <div className="legend" role="group" aria-label="Visible series">
        {series.map(({ key, name, color }) => <button key={key} aria-pressed={active.includes(key)}
          onClick={() => setActive(toggle(active, key))} title={active.length === 1 && active.includes(key) ? 'Show revenue and profit' :
            active.includes(key) ? 'Hide ' + name.toLowerCase() : 'Show ' + name.toLowerCase()}
          aria-description={active.length === 1 && active.includes(key) ? 'Show revenue and profit' : undefined}>
          <i style={{ background: active.includes(key) ? color : 'transparent' }}/>{name}
        </button>)}
      </div> : <h2>Annual results</h2>}
      <div className="flex items-center gap-3">
        {options.length > 1 && <Select label="Financial period" options={options} value={range} onChange={setRange}/>}
        <div role="group" aria-label="Financial view" className="segments">
          <button aria-label="Chart view" title="Chart view" aria-pressed={!table} onClick={() => setTable(false)}><ChartLine size={16}/></button>
          <button aria-label="Table view" title="Table view" aria-pressed={table} onClick={() => setTable(true)}><Table2 size={16}/></button>
        </div>
      </div>
    </div>
    {!visible.length ? <p className="empty">No financial years available.</p> : table ?
      <div className="table-wrap" role="region" tabIndex={0} aria-label="Financial figures by year">
        <table>
          <thead><tr><th>Year</th><th>Revenue</th><th>Profit</th><th>Margin</th><th>Accounts</th></tr></thead>
          <tbody>{visible.slice().reverse().map(y =>
            <tr key={y.financialYear} onClick={() => open(yearDetail(y, issues))}>
              <th scope="row"><button>{fy(y.financialYear)}</button></th>
              <td data-label="Revenue">{money(y.revenue, unit)}</td>
              <td data-label="Profit" className={(y.profit ?? 0) < 0 ? 'text-rose-700' : ''}>{money(y.profit, unit)}</td>
              <td data-label="Margin">{percent(y.margin)}</td>
              <td className={y.flagged || !y.accounts ? 'amber' : ''}>{y.flagged ? 'Check unit' : y.accounts?.revised ? 'Revised' : y.status}</td>
            </tr>)}</tbody>
        </table>
      </div> : <Plot years={visible} unit={unit} active={active}/>}
    {scopeChanges.length > 0 && <button className="chart-notice text-left" onClick={() => open({
      title: 'Reporting scope changed', description: '', findings: scopeChanges, sources: [],
    })}>
      <TriangleAlert size={15}/><span>Reporting scope changed. Comparisons may be misleading.</span>
      <span className="action">See filings</span>
    </button>}
    {flagged.length > 0 && <button className="chart-notice text-left" onClick={() => open({
      title: 'Unusual revenue', description: 'Check the reported unit before comparing years.',
      findings: issues.filter(i => i.code === 'REVENUE_OUTLIER' && i.financialYear && visibleYears.has(i.financialYear)),
      sources: flagged.flatMap(y => y.accounts?.sources ?? []),
    })}>
      <TriangleAlert size={15}/><span>Verify the revenue unit for {flagged.map(y => fy(y.financialYear)).join(', ')}.</span>
      <span className="action">See filings</span>
    </button>}
  </section>
}
