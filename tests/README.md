# Filing transformation tests

Run `npm test` from the project directory. Use `npm test -- --reporter=verbose` to see the expected behavior in each test name. All inputs are synthetic so replacing the public dataset does not invalidate the tests.

## [Normalization](normalize.test.ts)

| Input or case | Expected result |
| --- | --- |
| Valid date representations | `2000-02-29` stays unchanged. `29/02/2024`, `31/12/1999` and `03/03/2020` become `2024-02-29`, `1999-12-31` and `2020-03-03` without a timezone shift. |
| Impossible dates | Leap days in 1900 and 2023, April 31, month 13 and day zero each return null. |
| Unsupported dates | Ambiguous `04/05/2022`, US-style `12/31/1999`, unpadded dates, timestamps and empty strings each return null. |
| Year labels | Start years 1999, 2000 and 2029 produce suffixes 00, 01 and 30. |
| Year validation | Accept `1999-00`. Reject a skipped year or a four-digit suffix. |
| Unit recognition | Accept rupees, lakhs and crores. Reject USD, millions, empty strings and inherited property names. |
| Loss of 1.15 in each supported unit | The three INR results are −1.15, −115,000 and −11,500,000. Conversion must preserve the sign. |
| Small amounts | Zero stays zero. One billionth of a crore becomes ₹0.01 and ₹0.29 stays intact. |
| Unsafe amounts | Fractional paise, an unsafe magnitude, NaN and infinity return null to prevent silent rounding. |

## [Validation and adaptation](filingsAdapter.test.ts)

| Input or case | Expected result |
| --- | --- |
| Slash date, padded mixed-case unit and revision note | Normalize the date, produce ₹150,000 revenue and −₹25,000 profit, recognize the revision and emit one informational date issue. |
| Impossible or ambiguous filing date | Reject the affected row with `INVALID_DATE`. |
| Null or nonconsecutive account year | Reject the affected row with `INVALID_YEAR`. |
| USD or millions | Reject with `UNSUPPORTED_UNIT` without guessing a conversion. |
| Sub-paisa profit or string revenue | Report `INVALID_MONEY` for the precision error and `INVALID_ROW` for the type error. |
| Equivalent representations | Normalized dates and amounts produce matching fingerprints. Adding a revision note makes the fingerprint different. |

Every row rejection above must cite the correct field, ID and original index and leave a valid sibling usable.

## [Duplicate and version resolution](resolve.test.ts)

| Input or case | Expected result |
| --- | --- |
| Three identical copies | Count the amount once, retain all three source indices and issue one informational `DUPLICATE`. |
| Valid and invalid copies of one ID | Exclude both and report `ID_CONFLICT` with both sources. |
| Different IDs, including a same-day pair | Sort by date, preserve ties in input order and leave the original array unchanged. |
| Zero or one version | Select null for none. Keep a sole original or a sole revision. |
| Two explicit revisions plus an original | Select the uniquely latest revision in either input order. |
| Later unmarked account, tie, different scope or different year | Each case returns null because the evidence does not justify selecting one account. |

## [Financial year coverage](coverage.test.ts)

| Input or case | Expected result |
| --- | --- |
| Two absent years across a century boundary | Include both missing years in order, each with null accounts, empty history and its own warning. Filing dates cannot extend the range. |
| Rejected accounts | The year is invalid. Only the missing annual return generates a coverage warning. |
| Valid original and rejected revision | Preserve the original in history, withhold selection and cite both sources in `UNRESOLVED_ACCOUNTS`. |
| Empty coverage input | Return no years or findings. |

## [Quality checks](quality.test.ts)

| Input or case | Expected result |
| --- | --- |
| Revenue of ₹10 or ₹1,000 between two ₹100 years | Both touch the inclusive tenfold threshold. Flag the middle year, cite all three sources and preserve the reported amount. |
| Zero revenue or a zero baseline | Skip the ratio-based warning. Zero alone cannot establish a unit problem. |
| Missing neighbor, one-sided change or ₹999.99 between ₹100 years | Each fails the requirement for a tenfold difference from both neighbors, so no warning is emitted. |
| Loan repayment before a potential registration | Flag the chronology. Adding an earlier plausible registration removes the warning. |

## [Report assembly](buildReport.test.ts)

A duplicated revision should appear once in the filing history. The original stays available for review. The selected revision drives the outlier check and its evidence includes both duplicate source rows and both neighboring years.

## [Public processing pipeline](processFilings.test.ts)

| Input or case | Expected result |
| --- | --- |
| Shuffled original, duplicate and revision | Preserve the caller's input and an independent source copy. Keep two versions, select the revision, and issue normalization, duplicate and selection notices. |
| Equivalent dates, units and reordered keys | Merge equivalent copies. A difference in extra metadata creates an ID conflict. |
| Conflicting amounts under one ID | Quarantine the conflicting rows, leave their year invalid and retain the unrelated filing. |
| Negated revision note, same date, earlier revision, different scope, unknown unit or ambiguous date | Each leaves the period unresolved with no selected account and an explicit issue. |
| Multiple revisions | A uniquely latest explicit revision wins. A top-date tie leaves selection empty. |
| Annual return without accounts | Keep the account gap and report missing returns separately in the other two years. |
| Isolated dip | Flag the reported ₹20,000 without changing it. Removing that year leaves a gap without an outlier warning. |
| Corporate events | Keep INR amounts, share counts and both same-day director changes without inventing reporting periods. |
| Potential loan match | Sort by filing date and warn about a possible conflict. Distinct loan IDs suppress the match. |
| Zero revenue with a loss | Keep an available account with ₹0 revenue and −₹15,000 profit. Only the absent annual return merits a warning. |
| USD account | Preserve the raw row, exclude it from normalized history and flag the unit. Its year has invalid accounts. |
| Valid company with an empty filings array | Return the company, empty history, empty years and no issues. |
| Null, undefined, empty object, bare empty array or null filings field | Each lacks a valid dataset envelope. Preserve the supplied input, return null data and report dataset errors without row references. |
| Several independent bad rows | Collect row, unit, precision and year issues together so a single bad record cannot hide the others. |

## [Dashboard calculations and exports](dashboard.test.ts)

- A loss produces a negative margin. A missing year and zero revenue both have no computable margin, with distinct revenue values.
- A later explicit revision provides the margin and the sole CSV row for that year. The details still include both sources.
- Outliers retain their reported amounts and export flags. Grouped alerts include review items and exclude informational transformations.
- Indian currency formatting preserves losses, small values, zero and missing values when changing display units.
- Summary text counts selected reporting years once, skips missing periods and avoids unsupported claims for a flagged latest year.
- A change from profit to loss requires adjacent, usable accounts.
- Filing search matches IDs, displayed dates, fiscal years and names without reordering the report.
