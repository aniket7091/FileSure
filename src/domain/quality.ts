import type { Account, Filing, Loan, QualityIssue, YearReport } from './model.ts'
import { consecutive, paise } from './normalize.ts'

// A screening threshold, never a unit correction.
const revenueFactor = 10n

export function sameScope(first: Account, next: Account) {
  return first.scope?.trim().toLowerCase() === next.scope?.trim().toLowerCase()
}

export function reviewFilings(filings: readonly Filing[], years: readonly YearReport[]) {
  const issues: QualityIssue[] = []
  let previous: Account | null = null
  for (const { accounts, annualReturns, financialYear } of years) {
    if (new Set(annualReturns.map(f => f.shareholders)).size > 1) {
      issues.push({
        code: 'RETURN_CONFLICT', severity: 'warning', financialYear,
        sources: annualReturns.flatMap(f => f.sources),
        message: 'Annual returns disagree on shareholder count. Verify which return applies.',
      })
    }
    if (!accounts) continue
    if (previous && !sameScope(previous, accounts)) {
      issues.push({
        code: 'SCOPE_CHANGE', severity: 'warning', financialYear,
        sources: [...previous.sources, ...accounts.sources],
        message: 'Reporting scope changed from ' + (previous.scope ?? 'unspecified') +
          ' to ' + (accounts.scope ?? 'unspecified') + '. Compare like-for-like accounts only.',
      })
    }
    previous = accounts
  }

  for (let i = 1; i < years.length - 1; i++) {
    const before = years[i - 1].accounts
    const current = years[i].accounts
    const after = years[i + 1].accounts
    if (!before || !current || !after ||
      !consecutive(before.financialYear, current.financialYear) ||
      !consecutive(current.financialYear, after.financialYear) ||
      !sameScope(before, current) || !sameScope(current, after)) continue
    const neighbors = [paise(before.revenueInr), paise(after.revenueInr)]
    const amount = paise(current.revenueInr)
    if (amount <= 0n || neighbors.some(value => value <= 0n)) continue
    if (neighbors.every(value => value >= amount * revenueFactor) ||
        neighbors.every(value => amount >= value * revenueFactor)) {
      issues.push({
        code: 'REVENUE_OUTLIER', severity: 'warning', financialYear: current.financialYear,
        sources: [...before.sources, ...current.sources, ...after.sources],
        message: `Revenue differs by at least ${revenueFactor}× in the same direction from both adjacent years. Verify the declared unit and amount.`,
      })
    }
  }

  // Filings are chronological. Retain the earliest plausible registration for each key.
  const identified = new Map<string, Loan>()
  const unidentified = new Map<string, Loan>()
  const all = new Map<string, Loan>()
  const repayments: Loan[] = []
  const terms = (loan: Loan) => JSON.stringify([loan.lender, loan.amountInr])
  for (const filing of filings) {
    if ((filing.form === 'Accounts' || filing.form === 'Annual return') &&
      filing.filed && filing.filed.slice(0, 4) < filing.financialYear.slice(0, 4)) {
      issues.push({
        code: 'FILING_CHRONOLOGY', severity: 'warning', financialYear: filing.financialYear,
        sources: filing.sources, message: 'Filing date precedes the reporting year. Verify both dates.',
      })
    }
    if (filing.form !== 'Loan registered' && filing.form !== 'Loan repaid') continue
    if (filing.amountInr < 0) issues.push({
      code: 'NEGATIVE_LOAN', severity: 'warning', sources: filing.sources,
      message: 'Negative loan amount. Verify the sign convention and the original transaction.',
    })
    if (filing.form === 'Loan repaid') {
      repayments.push(filing)
      continue
    }
    const key = terms(filing)
    if (!all.has(key)) all.set(key, filing)
    if (filing.loanId) {
      if (!identified.has(filing.loanId)) identified.set(filing.loanId, filing)
    } else if (!unidentified.has(key)) unidentified.set(key, filing)
  }
  for (const repayment of repayments) {
    // Fall back to terms only when at least one ID is missing. Never link distinct IDs.
    const key = terms(repayment)
    const registration = repayment.loanId
      ? identified.get(repayment.loanId) ?? unidentified.get(key)
      : all.get(key)
    if (!registration || registration.filed <= repayment.filed) continue
    issues.push({
      code: 'POSSIBLE_LOAN_CHRONOLOGY', severity: 'warning',
      sources: [...repayment.sources, ...registration.sources],
      message: 'Repayment was filed before a possible matching registration. Verify loan identity and effective dates.',
    })
  }
  return issues
}
