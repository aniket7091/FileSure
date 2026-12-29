import type { Account, InputRow } from '../src/domain/model.ts'

// Domain fixtures deliberately bypass the adapter to isolate each processing step.
export function account(index: number, overrides: Partial<Account> = {}): Account {
  const fields = {
    id: 'filing-' + index, financialYear: '2008-09', filed: '2009-10-15',
    revenueInr: 100, profitInr: -5, revised: false, ...overrides,
  }
  const { id, financialYear } = fields
  return { ...fields, form: 'Accounts', sources: [{ id, index, form: 'Accounts', financialYear }] }
}

export function inputRow(filing: Account, fingerprint: string): InputRow {
  return { source: filing.sources[0], filing, fingerprint }
}
