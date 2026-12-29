import { expect, it } from 'vitest'
import { resolveIds, selectAccounts } from '../src/domain/resolve.ts'
import { account, inputRow } from './fixtures.ts'

it('counts three identical rows once and preserves all source indices in the duplicate notice', () => {
  const rows = [0, 1, 2].map(i => inputRow(account(i, { id: 'same' }), 'same payload'))
  const sources = rows.map(row => row.source)
  const { filings, issues } = resolveIds(rows)
  expect(filings).toMatchObject([{ id: 'same', revenueInr: 100, sources }])
  expect(issues).toMatchObject([{ code: 'DUPLICATE', severity: 'info', sources }])
  expect(rows[0].filing?.sources).toHaveLength(1)
})

it('excludes a repeated ID even when just one copy is invalid', () => {
  const first = inputRow(account(0), 'valid')
  const rejected = { source: { ...first.source, index: 1 }, filing: null, fingerprint: '' }
  const { filings, issues } = resolveIds([first, rejected])
  expect(filings).toEqual([])
  expect(issues).toMatchObject([{
    code: 'ID_CONFLICT', severity: 'error', sources: [first.source, rejected.source],
  }])
})

it('orders distinct IDs by date, retaining source order for same-day filings', () => {
  const rows = [
    inputRow(account(0), 'late'),
    inputRow(account(1, { filed: '2009-01-01', id: 'Z' }), 'early'),
    inputRow(account(2, { filed: '2009-01-01', id: 'A' }), 'early'),
  ]
  const { filings, issues } = resolveIds(rows)
  expect(filings.map(f => f.id)).toEqual(['Z', 'A', 'filing-0'])
  expect(issues).toEqual([])
  expect(rows.map(row => row.source.index)).toEqual([0, 1, 2])
})

const original = account(0)
const revision = account(1, { revised: true, filed: '2009-12-01', revenueInr: 120 })

it('returns null for no versions and keeps a sole original or revision', () => {
  expect(selectAccounts([])).toBeNull()
  expect(selectAccounts([original])).toEqual(original)
  expect(selectAccounts([revision])).toEqual(revision)
})

it('selects the uniquely latest revision irrespective of input order', () => {
  const earlier = account(2, { revised: true, filed: '2009-11-16' })
  expect(selectAccounts([revision, original, earlier])).toEqual(revision)
  expect(selectAccounts([earlier, original, revision])).toEqual(revision)
})

it.each([
  { reason: 'a later unmarked account', changes: { filed: '2009-12-02' } },
  { reason: 'a tied filing date', changes: { filed: revision.filed } },
  { reason: 'different reporting scopes', changes: { scope: 'standalone' } },
  { reason: 'different financial years', changes: { financialYear: '2007-08' } },
])('leaves selection unresolved for $reason', ({ changes }) => {
  expect(selectAccounts([account(0, changes), revision])).toBeNull()
})
