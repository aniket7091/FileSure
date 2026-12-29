# Financial storytelling dashboard

The processing layer and responsive dashboard are implemented. The design sections below describe the original plan. The overview summarizes reported highs or a change between profit and loss where supported by the accounts.

## Running the dashboard

Start Vite with `npm run dev`. [useReport](src/dashboard/useReport.ts) fetches the JSON at runtime relative to the Vite base path, or from a configured `VITE_FILINGS_URL`. [App](src/App.tsx) owns the page, display unit and dialog selection. [Dashboard transforms](src/dashboard/report.ts) derive the financial series, margins, warning groups, source links and INR exports from the processed report. The [dashboard components](src/dashboard/) render those values.

The summary uses the latest available accounts. The period selector changes the financial chart and table only. Exports include all reporting years. The revenue and profit lines share a single monetary axis. Margin uses a separate percentage view. The chart labels each financial year by its end year. On narrow screens the financial table presents all values for one year together.

## Using the processor

Pass a parsed JSON value to [processFilings](src/data/processFilings.ts). It performs no I/O. The result has three fields defined in [the domain model](src/domain/model.ts).

- `original` is an independent snapshot in source order, including rejected and duplicate rows.
- `data.filings` is the chronological history of valid, distinct filings, including superseded accounts. **Use `data.years[].accounts` for financial comparisons.** Each year also contains `versions`, `annualReturns` and a status. Missing, invalid and unresolved accounts have a null selection. An invalid envelope produces `data: null`. An empty filings array produces empty history and years.
- `issues` includes a stable code, severity, message, source references and, where available, the field and year. Each source index points to `original.filings[index]`. Coverage gaps have no source row. Informational entries document actions such as deduplication. Warnings identify review items. Errors identify unusable or conflicting data.

Amounts with the `Inr` suffix are numeric rupees. The converter checks integer paise precision on the parsed number. Keep the source file for the exact original JSON text. Dates are ISO calendar strings. Slash dates must be unambiguously day-first, or have equal day and month. An explicit revision requires a note equal to “Revised” after trimming and case normalization. With competing records it must be uniquely later than all other versions in the same scope.

The [review rules](src/domain/quality.ts) flag positive revenue at least ten times above or below **both** adjacent years. This is a screening threshold, never a unit correction. Loan chronology uses the supplied `loan_id` when present, otherwise matching lender and amount only suggest a possible connection. Run `npm test` for the processing tests.

## The central decision

Process each dataset once into a **company report** using plain TypeScript. Every chart, headline, financial table and timeline reads from that same report. A reviewer should be able to trace any displayed amount or story back to the source rows and see why a particular version was used.

For the first version, assume **one company per dataset**, INR amounts and the financial-year labels used by [the current input](public/data/filings.json). The file supplies the company name, years, amounts, parties, IDs and notes. The application owns the supported form definitions, conversion factors, validation rules and presentation conventions.

## Data flow

```text
Dataset URL
    ↓
Load JSON as unknown → validate envelope and individual rows
    ↓
Normalize dates, years and amounts → resolve duplicates and revisions
    ↓
Build year coverage and filing timeline → identify issues → calculate metrics
    ↓
Company report with source references
    ↓
Select dashboard data and supported stories → render React views
```

The flow of dependencies is deliberately simple. The domain imports no React, browser, Zod or Recharts code. The data adapter translates external fields into domain inputs. The dashboard coordinates the adapter and domain. Components consume presentation data and emit user actions.

## Modules and responsibilities

All paths below are proposed under `src/`. Keep each module small and give each decision a single owner.

| Module | Responsibility | Output |
| --- | --- | --- |
| `data/source.ts` | Resolve the dataset URL from configuration, fetch with cancellation, check HTTP status and parse JSON. | Unknown payload or a load error |
| `data/filingsAdapter.ts` | Validate the envelope and each form with Zod. Translate external field names, preserve original values and assign each row a source reference before sorting. | Company metadata, typed filing inputs, rejected or unsupported rows and validation issues |
| `domain/model.ts` | Define the shared TypeScript contracts for filing variants, money, fiscal years, source references, issues, metrics and the company report. | Types shared across processing stages |
| `domain/normalize.ts` | Parse supported dates strictly, validate year labels and convert declared monetary units. Retain both reported and normalized values. | Comparable filings and conversion issues |
| `domain/resolve.ts` | Compare repeated IDs, group accounts by reporting year and select versions according to documented revision rules. Preserve all versions and selection reasons. | Unique filings, account histories and unresolved conflicts |
| `domain/coverage.ts` | Derive the period range, track accounts and annual returns separately, and order dated filings. | One entry per year and a separate filing timeline |
| `domain/quality.ts` | Run checks that require multiple records, such as unusual changes in scale or inconsistent loan chronology. Attach evidence and mark affected comparisons. | Review findings linked to years, records and metrics |
| `domain/metrics.ts` | Calculate revenue, profit, margins and comparable year-on-year changes. Propagate missing, disputed and review states. | Numeric results with status, reasons and evidence |
| `domain/buildReport.ts` | Run the processing stages in order and collect their results. Keep individual business rules in their owning modules. | One read-only company report |
| `dashboard/selectors.ts` | Apply filters, choose headline periods, produce chart points and table rows, and select evidence-backed story candidates. | A dashboard view model for the current selection |
| `dashboard/format.ts` | Format INR, percentages, dates, financial years and story text consistently. Round only for display. | Display strings and labels |
| `dashboard/useCompanyReport.ts` | Coordinate loading, adaptation and report construction. Cancel stale requests on source changes and expose loading, error, empty and ready states. | State for the dashboard page |
| `App.tsx` and `dashboard/components/` | Compose the page, manage selections and render accessible cards, charts, tables, timeline and evidence details. | Interactive UI |

## What crosses the boundary

The **company report** is the contract between processing and presentation. It contains the following information.

- **Company and source** carry the supplied name, optional source note and dataset identity.
- **Years** contain separate account and annual-return coverage. An account year can be available, missing, invalid or unresolved. An available year carries the selected version, its history and any review flags.
- **Metrics** carry a numeric value when supported, the unit, a status, a reason when needed and references to all inputs. A missing value is distinct from a reported zero.
- **Timeline** contains unique dated filings with the original form, parties and source references. A filing date describes when a record was filed. Effective transaction dates need their own fields.
- **Issues and evidence** retain the issue category, severity, affected source rows and an explanation. Use source identity plus original row position for traceability because filing IDs can repeat. Keep the original data accessible even when a row is excluded from calculations.

The **dashboard view model** contains the selected period, headlines with explicit year labels, numeric chart points, table rows, timeline items, story candidates and issue references. A story candidate identifies the type of observation, the relevant periods, its metrics and supporting records. The formatter turns it into a sentence. Components never inspect source JSON to decide what happened.

## Financial rules

| Situation | Processing decision | Visible result |
| --- | --- | --- |
| Mixed monetary units | Convert rupees, lakhs and crores using their declared factors. Fields ending in `_inr` are already in rupees. Use exact decimal conversion to integer paise with safe-range and precision checks. Flag unsupported units or unrepresentable amounts. | Consistent comparisons with original amounts available in details |
| Mixed dates | Accept valid ISO calendar dates and unambiguous supported day-first dates. Preserve date-only values without timezone shifts. Flag ambiguous or impossible dates. | A chronological timeline with undated or invalid entries shown separately |
| Repeated ID | Collapse only records that agree on all meaningful fields after normalization. Keep all original references. Hold conflicting records out of affected calculations. | One contribution per confirmed duplicate, with conflicts visible |
| Multiple accounts in a year | Prefer a clearly identified later revision for the same reporting scope. Keep the earlier filing and explain the selection. If the revision order or scope is unclear, leave the selection unresolved. | A revision badge and version history, or a review warning |
| Coverage gaps | Derive the observed range from valid reporting years on year-based forms. Track each form separately. Preserve null years on event forms. Never infer a reporting year from a filing date. | Gaps in charts, no invented values and no claim that a missing filing was never submitted |
| Growth and margin | Require adjacent comparable years and a positive prior revenue for revenue growth. Calculate margin only for positive revenue. Preserve losses. Use absolute profit changes across a loss or zero baseline. | Unavailable comparisons have reasons. Charts and cards use the same values |
| Suspicious scale | Use an explicit, tested review rule for unusually large movements. Keep thresholds in one policy location and document them before enabling the rule. Never infer a replacement unit from trend continuity. | Show the reported amount with a warning and withhold confident growth narratives involving it |
| Loan chronology | Use a loan identifier when available. Shared lender and amount alone support only a possible match. Preserve both filing dates. | A review note without an inferred outstanding balance or settlement claim |

### Example of a story decision

If a replacement dataset has accounts before and after a missing year, the chart shows a gap. The table explains that the intervening accounts are unavailable. The headline can show the latest reported revenue with its year. The story selector cannot describe the change across that gap as annual growth. This decision comes from the metric status and applies to every company.

## React and rendering

| View | Inputs and behavior |
| --- | --- |
| `CompanyHeader` | Show the supplied company name, source note and observed coverage. |
| `FinancialSummary` | Show headline metrics with their reporting periods, comparison availability and warnings. Label any fallback to an earlier available period. |
| `FinancialTrend` and `FinancialTable` | Share the same ordered year series. Pass numeric values to Recharts, keep missing points disconnected and provide a readable table alternative. |
| `StoryHighlights` | Render supported observations and link to the underlying filings. Avoid causal claims unless the source explicitly supports them. |
| `FilingTimeline` | Present filings by date, including original and revised versions. Keep distinct same-day events. |
| `QualityPanel` and `FilingDetails` | Explain missing data, exclusions, conflicts, original units and revision choices. Make the evidence reachable from affected views. |

Start with the report hook and local React state for period filters, display units and selected evidence. Derive filtered views from the report. A filter change should never re-fetch the dataset or change which filing is authoritative for a year. Reset stale selections when the dataset changes. No additional state library is needed for this scope.

## Replacing the dataset

1. **Same schema, same location** — replace `public/data/filings.json` in development or the corresponding served JSON in a deployment. Reload the dashboard. Resolve the default URL relative to Vite's base path so hosting under a subdirectory works.
2. **Same schema, different location** — supply a different URL to the source module. A Vite environment override is a build-time setting. For runtime switching, pass the selected URL to the hook.
3. **Different external schema** — add an adapter that produces the same validated domain inputs. New financial concepts, currencies or reporting conventions need explicit domain support before comparison.

An unreadable file or invalid envelope produces a dataset-level error with retry. An empty filings array produces an empty dashboard. A malformed or unsupported row remains visible in diagnostics while independent valid rows remain usable. If a rejected row could affect a selected account or revision, mark that period for review. Never substitute demo figures after an error.

## Implementation and verification order

1. Define domain contracts and the Zod adapter. Test valid, empty, partial and invalid datasets with Vitest.
2. Implement pure normalization, resolution and coverage functions. Test mixed units, ambiguous dates, repeated IDs, revision conflicts, missing years, negative profit and shuffled inputs.
3. Build quality checks, metrics and report assembly. Test zero denominators, unsupported amounts, suspected scale errors and uncertain loan matches.
4. Build selectors and formatters. Verify that headlines, chart points, tables and stories agree on the same period and evidence.
5. Connect the hook and React views. Check loading, retry, empty results, partial data, source changes and keyboard access to evidence.
6. Run a replacement test with a second synthetic company, different IDs, different years, different figures, reordered filings and missing optional forms. Confirm the output follows the new data without editing application code. Run Vitest, TypeScript/Vite build and lint.
