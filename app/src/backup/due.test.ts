import { describe, expect, test } from 'vitest'
import { backupDue } from './due'

const DAY = 86_400_000
const now = Date.UTC(2026, 10, 17)

describe('backupDue', () => {
  test('sin datos nunca hay que avisar', () => {
    expect(backupDue(undefined, false, now)).toBe(false)
    expect(backupDue(now - 90 * DAY, false, now)).toBe(false)
  })
  test('con datos y sin ninguna copia hay que avisar', () => {
    expect(backupDue(undefined, true, now)).toBe(true)
  })
  test('una copia de hace 29 días es reciente', () => {
    expect(backupDue(now - 29 * DAY, true, now)).toBe(false)
  })
  test('una copia de hace 30 días todavía vale', () => {
    expect(backupDue(now - 30 * DAY, true, now)).toBe(false)
  })
  test('una copia de hace 31 días es antigua', () => {
    expect(backupDue(now - 31 * DAY, true, now)).toBe(true)
  })
})
