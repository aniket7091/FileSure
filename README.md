# FileSure

FileSure is a company intelligence dashboard for business owners, chartered accountants and legal teams. It turns one company’s filings into a financial timeline and lets you trace figures, revisions and warnings back to their source records.

[Quick start](#quick-start) · [Import data](#import-data) · [Financial rules](#financial-rules) · [Development](#development)

![FileSure showing revenue and profit trends, a missing year, review items and recent filings for a fictional company](docs/dashboard.png)

## Quick start

Use Node.js 22.13 or newer and npm. From the directory containing `package.json`, run the following commands.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The app starts with [fictional sample filings](public/data/filings.json). No backend or API key is required.

### Explore the sample

- **Overview** shows the latest usable accounts, reporting coverage and outstanding checks. Select a figure to inspect the source records.
- **Financials** compares revenue, profit and margin. Switch to the table for exact rupee values, or focus the chart and use the arrow keys. The period selector affects the chart and table only.
- **Filing history** lets you search by ID, date, year or party. Search for `S1081` to see how two source rows became one filing.
- **Data quality** explains why a record needs review. Open the FY 2023–24 revenue warning to inspect the declared unit and the adjacent years.

## Import data

Select **Upload data**, choose a file, check the extracted figures and warnings, then select **Use data**. Supply the company name or INR unit when prompted. Each file can contain one company and must be 20 MB or smaller.

| Format | Expected input |
| --- | --- |
| JSON | An object with `company` and `filings`, or an array of filing or summary records |
| CSV or TSV | A header row followed by one record per row. Quote amounts containing commas in CSV. |
| PDF | Selectable text with a simple financial table. Use Year, Revenue and Profit columns in that order for best results. |

The browser processes uploads locally. Refresh the page or choose **Upload data → Restore default** to return to the original report.

**PDF limitations** — The importer reads recognized financial rows only. Scans, handwriting and complex layouts need conversion to a supported table first. Check the extracted years, units and amounts against the document before applying them.

### Try a CSV

Save this example as `accounts.csv`. The second row should show ₹5 crore in revenue, ₹25 lakh in profit and a 5.00% margin.

```csv
company,financial_year,revenue,profit,unit
Example Industries,2022-23,410,20,lakhs
Example Industries,2023-24,500,25,lakhs
```

Summary rows without filing metadata use row references and display **Undated**. An accounts-only file can trigger missing annual return warnings because it contains no annual returns.

### Try a complete JSON filing

```json
{
  "company": "Example Industries",
  "filings": [
    {
      "id": "ACC-2024",
      "form": "Accounts",
      "financial_year": "2023-24",
      "filed": "2024-10-30",
      "unit": "lakhs",
      "revenue": 500,
      "profit": 25
    }
  ]
}
```

Use `YYYY-YY` for financial years and prefer `YYYY-MM-DD` for filing dates. The [sample dataset](public/data/filings.json) also demonstrates annual returns, incorporation, share allotments, loan filings and director changes.

### Export a report

**Export report** offers an all-years financial CSV in INR, a processed JSON report with quality findings, and the original source file. The current chart filter does not limit the export.

## Financial rules

| Topic | How FileSure handles it |
| --- | --- |
| Currency | Accepts INR in `rupees`, `lakhs` or `crores`. One lakh equals ₹1,00,000 and one crore equals ₹1,00,00,000. Amounts that cannot be represented safely are flagged. |
| Margin | Calculates profit ÷ revenue × 100 for positive revenue. A dash indicates an unavailable margin. Losses retain their sign. |
| Duplicates | Equivalent rows with the same ID count once. Conflicting copies are withheld and remain available for review. |
| Revisions | Among competing accounts, a uniquely later filing marked `"note": "Revised"` can replace earlier versions in the same scope. History retains the prior filings. |
| Gaps | Missing accounts stay blank. If more than 100 missing years would be generated, the dashboard warns and shows submitted periods only. |
| Comparisons | A scope change breaks the trend line. Positive revenue at least ten times higher or lower than both comparable neighboring years triggers a unit check. The declared value is preserved. |

A missing record means the supplied dataset lacks that filing. It does not establish a compliance failure. Similarly, matching loan amounts and lenders alone cannot establish that two filings describe the same loan.

## Development

The frontend uses React, TypeScript, Vite, Tailwind CSS, Recharts and Lucide. Zod validates records, Papa Parse reads delimited tables and PDF.js extracts text from PDFs.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run the Vitest suite once |
| `npm run lint` | Check the code with Oxlint |
| `npm run build` | Type-check and build the production site in `dist/` |
| `npm run preview` | Serve the production build locally |

### Change the default dataset

Replace `public/data/filings.json` with a compatible JSON object, or set `VITE_FILINGS_URL` in a local `.env.local` file. Restart Vite after changing the variable. Rebuild before deploying a new configuration.

Files in `public/` ship with the site, and Vite exposes client-side configuration to visitors. Keep confidential filings and credentials out of the repository and public build.

### Code guide

| Location | Responsibility |
| --- | --- |
| [src/data](src/data/) | Read files, validate inputs and pass records to the processor |
| [src/domain](src/domain/) | Normalize amounts and dates, resolve versions, determine coverage and flag inconsistencies |
| [src/dashboard](src/dashboard/) | Derive metrics and render charts, tables, source details and exports |
| [src/App.tsx](src/App.tsx) | Coordinate navigation, display units and the active report |
| [tests](tests/) | Exercise imports, transformations, edge cases and dashboard calculations |

See [ARCHITECTURE.md](ARCHITECTURE.md) for the processing model and design decisions.
