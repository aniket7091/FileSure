import { readTable } from './importFile.ts'

const year = /(?:FY\s*)?\d{4}\s*[-–]\s*\d{2}\b/gi
const amount = String.raw`\(?[-−]?[₹]?[\d,]+(?:\.\d+)?\)?`
const row = new RegExp('^(?:FY\\s*)?(\\d{4}\\s*[-–]\\s*\\d{2})\\s+(' + amount + ')\\s+(' + amount + ')(?:\\s+(rupees|lakhs|crores))?$','i')
const clean = (s: string) => s.replace(/^FY\s*/i,'').replace(/\s/g,'').replace('–','-')

// Accept only explicit FY and revenue/profit layouts. Never infer financials
// from arbitrary numbers in a narrative or a balance sheet.
export function pdfRows(lines: string[]) {
  const text = lines.join('\n')
  if (/[$€£]|\b(?:USD|EUR|GBP|AUD|CAD|JPY|CNY|millions?|thousands?|billions?)\b/i.test(text))
    throw new Error('Currency or scale needs review. Supply a verified INR table.')
  const names = new Set(lines.map(s => s.match(/^company(?: name)?\s*[:–-]\s*(.+)$/i)?.[1]).filter(Boolean))
  if (names.size > 1) throw new Error('Multiple company labels found. Upload one company at a time.')
  const units = new Set([...text.matchAll(/\b(lakhs?|crores?|rupees?)\b/gi)].map(m => m[1].toLowerCase().replace(/s?$/, 's')))
  if (units.size > 1) throw new Error('Mixed PDF scales. Use CSV with an explicit unit per row.')
  const result: string[][] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const labelledYear = line.match(/^(?:financial year|fiscal year|fy|year)\s*:\s*((?:FY\s*)?\d{4}\s*[-–]\s*\d{2})$/i)
    if (labelledYear) {
      const revenue = lines[i+1]?.match(/^(?:total )?revenue\s*:\s*(.+)$/i)
      const profit = lines[i+2]?.match(/^(?:net )?profit(?: after tax)?\s*:\s*(.+)$/i)
      if (revenue && profit) {
        const figures = [revenue[1],profit[1]].map(v => v.replace(/\s+(lakhs?|crores?|rupees?)$/i,''))
        result.push([clean(labelledYear[1]),...figures])
        continue
      }
    }
    if (/^(financial year|fiscal year|year|fy)\s+(?:total )?revenue\s+(?:net )?profit(?:\s+unit)?$/i.test(line)) {
      for (const candidate of lines.slice(i+1)) {
        const match = candidate.match(row)
        if (!match) {
          if (/^(?:FY\s*)?\d{4}\s*[-–]/i.test(candidate))
            throw new Error('A PDF row could not be aligned. Use a CSV with one row per year.')
          break
        }
        result.push([clean(match[1]),match[2],match[3]])
      }
    }
    const years = line.match(year)
    if (!years || !/^(?:particulars|financial year|year|fy|\d{4})/i.test(line)) continue
    const revenue = lines[i+1]?.match(/^(?:total )?revenue(?: from operations)?\s*:?\s+(.+)$/i)
    const profit = lines[i+2]?.match(/^(?:net profit|profit(?: after tax)?)\s*:?\s+(.+)$/i)
    if (!revenue || !profit) continue
    const values = [revenue,profit].map(m => m[1].split(/\s+/))
    if (values.some(v => v.length !== years.length)) throw new Error('PDF figures do not line up with the years.')
    years.forEach((fy,j) => result.push([clean(fy),values[0][j],values[1][j]]))
  }
  if (!result.length) throw new Error('No readable financial table found. Use a text PDF with Year, Revenue and Profit columns, or export the table to CSV.')
  if (result.some(r => r.some(cell => cell.includes(';')))) throw new Error('Ambiguous PDF table. Use CSV instead.')
  const filings = readTable(['financial_year;revenue;profit',...result.map(r=>r.join(';'))].join('\n'))
  return { company: [...names][0], unit: [...units][0], filings }
}
