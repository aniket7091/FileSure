/** Calendar dates only. Slash dates must be unambiguously day-first. */
export function parseFilingDate(value: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const slash = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  if (!iso && !slash) return null

  const year = Number(iso?.[1] ?? slash?.[3])
  const month = Number(iso?.[2] ?? slash?.[2])
  const day = Number(iso?.[3] ?? slash?.[1])
  if (slash && day <= 12 && day !== month) return null
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (!year || !days[month - 1] || day < 1 || day > days[month - 1]) return null
  return iso ? value : [slash?.[3], slash?.[2], slash?.[1]].join('-')
}

export function yearLabel(start: number): string {
  return String(start).padStart(4, '0') + '-' + String(start + 1).slice(-2).padStart(2, '0')
}

export function isFinancialYear(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false
  const start = Number(value.slice(0, 4))
  return start > 0 && yearLabel(start) === value
}

const paiseDigits = { rupees: 2, lakhs: 7, crores: 9 }
export type Unit = keyof typeof paiseDigits

export function isUnit(value: string): value is Unit {
  return Object.hasOwn(paiseDigits, value)
}

/** Compare JSON number tokens in decimal, including trailing zeros and exponent notation. */
function decimalParts(token: string) {
  const [mantissa, exponent = '0'] = token.toLowerCase().split('e')
  const [whole, fraction = ''] = mantissa.replace('-', '').split('.')
  const digits = (whole + fraction).replace(/^0+/, '')
  const significant = digits.replace(/0+$/, '')
  const power = Number(exponent) - fraction.length + digits.length - significant.length
  return { significant, power: significant ? power : 0 }
}

export function keepsDecimalValue(token: string, value: number) {
  if (!Number.isFinite(value)) return false
  const rendered = String(value)
  if (token === rendered) return true
  const a = decimalParts(token)
  const b = decimalParts(rendered)
  return a.significant === b.significant && a.power === b.power &&
    (!a.significant || token.startsWith('-') === (value < 0))
}

function scaledPaise(value: number, unit: Unit) {
  const { significant, power } = decimalParts(String(value))
  const shift = paiseDigits[unit] + power
  if (shift < 0 || significant.length + shift > 16) return null
  const paise = Number(significant + '0'.repeat(shift)) * Math.sign(value)
  return Number.isSafeInteger(paise) ? paise : null
}

export function toInr(value: number, unit: Unit): number | null {
  if (!Number.isFinite(value) || !isUnit(unit)) return null
  const paise = scaledPaise(value, unit)
  if (paise === null) return null
  const inr = paise / 100
  return scaledPaise(inr, 'rupees') === paise ? inr : null
}

/** Only for INR amounts already accepted by toInr. */
export function paise(inr: number): bigint {
  const amount = scaledPaise(inr, 'rupees')
  if (amount === null) throw new RangeError('Expected a validated INR amount')
  return BigInt(amount)
}

export function consecutive(first: string, next: string) {
  return Number(next.slice(0, 4)) === Number(first.slice(0, 4)) + 1
}
