import { useEffect, useRef, useState } from 'react'
import {
  ChartNoAxesCombined, CircleHelp, Download, Files, House, IndianRupee, Layers,
  LoaderCircle, Menu, RefreshCw, ShieldCheck, TriangleAlert, Upload as UploadIcon, X,
} from 'lucide-react'
import { Upload } from './dashboard/Upload'
import { useReport } from './dashboard/useReport'
import { FilingSearch, Modal, Select } from './dashboard/Controls'
import { Evidence, Export, Guide } from './dashboard/Details'
import { Review, Quality } from './dashboard/Quality'
import { Financials } from './dashboard/Financials'
import { Filings } from './dashboard/Filings'
import { date, financialSeries, fy, scales, type Detail, type Unit } from './dashboard/report'
import './App.css'

const tabs = [
  { slug: 'overview', name: 'Overview', icon: House },
  { slug: 'financials', name: 'Financials', icon: ChartNoAxesCombined },
  { slug: 'filings', name: 'Filing history', icon: Files },
  { slug: 'quality', name: 'Data quality', icon: ShieldCheck },
]
function currentPage() {
  return tabs.find(t => '#' + t.slug === window.location.hash)?.slug ?? 'overview'
}

function Brand({ onClick }: { onClick?: () => void }) {
  return <a href="#overview" className="brand" onClick={onClick}><Layers size={25}/>FileSure</a>
}

function Sidebar({ page, alerts }: { page: string, alerts: number }) {
  const drawer = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const close = () => drawer.current?.close()

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 1010px)')
    mobile.addEventListener('change', close)
    window.addEventListener('hashchange', close)
    return () => {
      mobile.removeEventListener('change', close)
      window.removeEventListener('hashchange', close)
    }
  }, [])

  const links = <nav aria-label="Company report">
    {tabs.map(({ name, slug, icon: Icon }) =>
      <a key={slug} aria-current={page === slug ? 'page' : undefined} href={'#' + slug} onClick={close}>
        <Icon size={18}/>{name}
        {slug === 'quality' && alerts > 0 && <span className="alert-count" aria-label={alerts + ' items to review'}>{alerts}</span>}
      </a>)}
  </nav>

  return <>
    <aside className="rail"><Brand/>{links}</aside>
    <div className="mobile-brand">
      <button className="icon-btn" aria-label="Open navigation" aria-controls="navigation"
        aria-haspopup="dialog" aria-expanded={expanded} onClick={() => {
          drawer.current?.showModal()
          closeButton.current?.focus()
          setExpanded(true)
        }}><Menu size={23}/></button>
      <Brand/>
    </div>
    <dialog className="drawer" id="navigation" ref={drawer} aria-label="Navigation"
      onClose={() => setExpanded(false)}
      onClick={event => { if (event.target === event.currentTarget) close() }}>
      <div className="drawer-body">
        <div className="flex items-center justify-between">
          <Brand onClick={close}/>
          <button ref={closeButton} className="icon-btn" aria-label="Close navigation" onClick={close}><X size={22}/></button>
        </div>
        {links}
      </div>
    </dialog>
  </>
}

function App() {
  const { result, error, retry, file, setUploaded } = useReport()
  const [page, setPage] = useState(currentPage)
  const [query, setQuery] = useState('')
  const [unit, setUnit] = useState<Unit>('Crores')
  const [modal, setModal] = useState<'upload' | 'guide' | 'export' | Detail | null>(null)
  const data = result?.data
  useEffect(() => {
    function change() {
      const next = currentPage()
      setPage(next)
      if (next !== 'filings') setQuery('')
      setModal(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    if (data) document.title = data.company + ' · FileSure'
  }, [data])

  const importer = modal === 'upload' && <Upload current={file} close={() => setModal(null)} apply={next => {
    setUploaded(next)
    setQuery('')
    setModal(null)
    window.location.hash = 'overview'
    window.scrollTo(0, 0)
  }}/>
  const uploadButton = <button className="control upload" title="Upload data" aria-label="Upload data" onClick={() => setModal('upload')}>
    <UploadIcon size={15}/><span>Upload data</span>
  </button>

  if (!result || !data) return <main className="grid min-h-screen place-content-center p-8 text-center">
    {error ? <div role="alert" className="max-w-lg">
      <TriangleAlert className="mx-auto mb-4 text-amber-700"/><h2>Couldn’t load filings</h2>
      <p className="my-4">{error}</p><button className="control" onClick={retry}><RefreshCw size={16}/>Retry</button> {uploadButton}
    </div> : <p role="status" className="flex gap-2"><LoaderCircle className="animate-spin"/>Loading filings…</p>}{importer}
  </main>

  const { issues } = result
  const years = financialSeries(data.years, issues)
  const latest = years.findLast(y => y.accounts)
  const newerRejected = latest && years.some(y => y.financialYear > latest.financialYear &&
    (y.status === 'invalid' || y.status === 'unresolved'))
  const rangeWarning = issues.find(i => i.code === 'WIDE_YEAR_RANGE')
  const props = { data, issues, years, unit, open: setModal }
  const incorporation = data.filings.find(f => f.form === 'Incorporation')
  const alerts = issues.filter(i => i.severity !== 'info').length
  const rows = (result.original as { filings: unknown[] }).filings
  return <>
    <a className="skip" href="#content" onClick={event => {
      event.preventDefault()
      document.getElementById('content')?.focus()
    }}>Skip to company report</a>
    <div className="workspace">
      <header>
        <div className="shell toolbar flex items-center justify-between">
          <Sidebar page={page} alerts={alerts}/>
          <FilingSearch query={query} setQuery={setQuery} isHistory={page === 'filings'} {...props}/>
          <button className="guide" aria-label="Data guide" onClick={() => setModal('guide')}>
            <CircleHelp size={17}/><span>Data guide</span>
          </button>
          <Select label="Display monetary unit" icon={<IndianRupee size={15}/>}
            value={unit} options={Object.keys(scales)} onChange={value => setUnit(value as Unit)}/>
        </div>
      </header>
      <main key={file ? 'uploaded-' + file.name + file.lastModified : 'default'} className="shell" id="content" tabIndex={-1}>
        <div className="identity">
          <h1>{data.company}</h1>
          <div className="report-actions">{uploadButton}
          <button className="control export" aria-label="Export report" onClick={() => setModal('export')}>
            <Download size={15}/><span>Export report</span>
          </button></div>
          <div className="meta">
            {incorporation && <span>Incorporation filed {date(incorporation.filed)}</span>}
            <a href="#filings">{data.filings.length} {data.filings.length === 1 ? 'filing' : 'filings'}</a>
            {latest && <span>{newerRejected ? 'Latest usable accounts' : 'Latest accounts'} · {fy(latest.financialYear)}</span>}
          </div>
        </div>
        {rangeWarning && <p className="amber my-4" role="status">{rangeWarning.message}</p>}
        {!rows.length && <p className="empty">This dataset contains no filings.</p>}
        {page === 'overview' && rows.length > 0 && <>
          <div className="overview-grid">
            <Financials {...props}/><Review {...props}/>
          </div>
          <Filings {...props} recent/>
        </>}
        {page === 'financials' && <Financials {...props} full/>}
        {page === 'filings' && <Filings {...props} query={query}/>}
        {page === 'quality' && <Quality {...props}/>}
        <footer>{file && <span>Imported from {file.name}</span>}{data.note && <span>{data.note}</span>}<span>{rows.length} source records</span></footer>
      </main>
    </div>
    {importer}
    {modal && modal !== 'upload' && <Modal title={modal === 'guide' ? 'Data guide' : modal === 'export' ? 'Export report' : modal.title} close={() => setModal(null)}>
      {modal === 'guide' ? <Guide data={data}/> : modal === 'export' ?
        <Export {...props} sourceText={result.sourceText} file={file}/> : <Evidence detail={modal} rows={rows}/>}
    </Modal>}
  </>
}
export default App
