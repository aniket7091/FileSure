import { expect, it } from 'vitest'
import { keepsDecimalValue, paise, isFinancialYear, isUnit, parseFilingDate, toInr, yearLabel } from '../src/domain/normalize.ts'

it.each([
  ['2000-02-29', '2000-02-29'],
  ['29/02/2024', '2024-02-29'],
  ['31/12/1999', '1999-12-31'],
  ['03/03/2020', '2020-03-03'],
])('parses %s as a date without timezone conversion', (raw, iso) => {
  expect(parseFilingDate(raw)).toBe(iso)
})

it.each([
  '1900-02-29', '29/02/2023', '31/04/2022', '2020-13-10', '2020-12-00',
  '04/05/2022', '12/31/1999', '2020-1-1', '2021-01-01T00:00:00Z', '',
])('rejects impossible, ambiguous or unsupported date %s', raw => {
  expect(parseFilingDate(raw)).toBeNull()
})

it('formats fiscal years with a two-digit suffix, including century rollover', () => {
  expect(yearLabel(1999)).toBe('1999-00')
  expect(yearLabel(2000)).toBe('2000-01')
  expect(yearLabel(2029)).toBe('2029-30')
})

it('accepts only consecutive years in YYYY-YY format', () => {
  expect(isFinancialYear('1999-00')).toBe(true)
  expect(isFinancialYear('1999-01')).toBe(false)
  expect(isFinancialYear('1999-2000')).toBe(false)
})

it('accepts only supported unit keys, excluding inherited object properties', () => {
  expect(['rupees', 'lakhs', 'crores'].every(isUnit)).toBe(true)
  expect(['USD', 'millions', 'constructor', 'toString', ''].some(isUnit)).toBe(false)
})

it.each([
  { unit: 'rupees', expected: -1.15 },
  { unit: 'lakhs', expected: -115000 },
  { unit: 'crores', expected: -11500000 },
] as const)('preserves a negative profit of -1.15 $unit as INR $expected', ({ unit, expected }) => {
  expect(toInr(-1.15, unit)).toBe(expected)
})

it('preserves zero and amounts down to one paisa', () => {
  expect(toInr(1e-9, 'crores')).toBe(0.01)
  expect(toInr(0.29, 'rupees')).toBe(0.29)
  expect(toInr(0, 'rupees')).toBe(0)
})

it('rejects sub-paisa precision, unsafe magnitudes and non-finite amounts', () => {
  expect(toInr(0.001, 'rupees')).toBeNull()
  expect(toInr(1e15, 'lakhs')).toBeNull()
  expect(toInr(NaN, 'rupees')).toBeNull()
  expect(toInr(Infinity, 'crores')).toBeNull()
})

it.each(['0.29000', '29e-2', '0.0029E2'])('accepts equivalent decimal notation %s', token => {
  expect(keepsDecimalValue(token, 0.29)).toBe(true)
  expect(paise(0.29)).toBe(29n)
})

it.each(['80000000000000.01', '-80000000000000.01', '1.00000000000000001', '1e-500', '1e500'])(
  'detects loss of precision when reading the JSON token %s', token => {
    expect(keepsDecimalValue(token, Number(token))).toBe(false)
  },
)

it('rejects a safe paise integer if conversion to numeric rupees changes a digit', () => {
  expect(toInr(80000000000000.02, 'rupees')).toBe(80000000000000.02)
  expect(toInr(8000000.000000001, 'crores')).toBeNull()
  expect(paise(-1.15)).toBe(-115n)
})
