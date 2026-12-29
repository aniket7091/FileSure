import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import { filingDetail, matchingFilings, type ReportProps } from './report'

export function Select({ label, value, onChange, options, icon }: {
  label: string, value: string, onChange: (value: string) => void,
  options: readonly string[], icon?: ReactNode
}) {
  return <label className="choice">
    {icon}<span>{value}</span><ChevronDown size={15}/>
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option}>{option}</option>)}
    </select>
  </label>
}

export function Modal({ title, close, children }: { title: string, close: () => void, children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])
  return <dialog ref={ref} aria-labelledby="detail-title" onCancel={close}
    onClick={event => { if (event.target === ref.current) close() }}>
    <div className="bg-white">
      <div className="sticky top-0 flex items-center justify-between gap-4 border-b bg-white px-6 py-4">
        <h2 id="detail-title">{title}</h2>
        <button aria-label="Close dialog" className="icon-btn" onClick={close}><X size={19}/></button>
      </div>
      <div className="space-y-5 p-6 text-sm leading-relaxed">{children}</div>
    </div>
  </dialog>
}

export function FilingSearch({ data, query, setQuery, isHistory, unit, issues, open }: ReportProps & {
  query: string, setQuery: (text: string) => void, isHistory: boolean
}) {
  const [focused, setFocused] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const expanded = focused && !!query.trim() && !isHistory
  const matches = expanded ? matchingFilings(data, query, unit) : []
  function closeSearch() {
    setQuery('')
    setSearchOpen(false)
    setFocused(false)
    trigger.current?.focus()
  }
  const visible = searchOpen || !!query
  return <>
    <button className="icon-btn search-toggle" aria-label="Search filings" aria-controls="filing-search"
      aria-expanded={visible} onClick={() => {
        if (visible) return closeSearch()
        setSearchOpen(true)
        requestAnimationFrame(() => input.current?.focus())
      }}><Search size={20}/></button>
    <form className="search-box" id="filing-search" role="search" data-visible={visible}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false) }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          if (trigger.current?.offsetWidth) return closeSearch()
          setQuery('')
          input.current?.focus()
        }
      }}
      onSubmit={e => {
        e.preventDefault()
        window.location.hash = 'filings'
        setFocused(false)
        if (trigger.current?.offsetWidth) input.current?.blur()
      }}>
      <Search size={18}/>
      <input type="search" ref={input} value={query} placeholder="Search filings…"
        aria-label="Search filings" onFocus={() => setFocused(true)}
        onChange={e => { setQuery(e.target.value); setFocused(true) }}/>
      <button className="icon-btn search-close" aria-label="Close search" type="button" onClick={closeSearch}><X size={19}/></button>
      {expanded && <div className="results">
        <p role="status">{matches.length} {matches.length === 1 ? 'match' : 'matches'}</p>
        {matches.slice(0, 5).map(f => {
          const detail = filingDetail(f, unit, issues)
          return <button key={f.id} type="button" onClick={() => {
            setFocused(false)
            input.current?.focus()
            setQuery('')
            open(detail)
          }}><strong>{detail.title}</strong><span>{f.id}</span></button>
        })}
        {matches.length > 0 && <button type="submit" className="action">Show in filing history</button>}
      </div>}
    </form>
  </>
}
