import { describe, it, expect } from 'vitest'
import { validatePassword, PASSWORD_MIN_LENGTH } from '../passwordStrength'

describe('validatePassword', () => {
  it('exports a 12-character minimum length', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(12)
  })

  it('accepts a password meeting all four rules', () => {
    const r = validatePassword('Abcdefgh1234')
    expect(r).toEqual({ valid: true, minLength: true, hasLower: true, hasUpper: true, hasDigit: true })
  })

  it('rejects a password that is too short even if it has all char classes', () => {
    const r = validatePassword('Abc123')
    expect(r.minLength).toBe(false)
    expect(r.valid).toBe(false)
  })

  it('flags each missing rule individually', () => {
    expect(validatePassword('abcdefghijkl').hasUpper).toBe(false)
    expect(validatePassword('ABCDEFGHIJKL').hasLower).toBe(false)
    expect(validatePassword('Abcdefghijkl').hasDigit).toBe(false)
  })

  it('treats an empty password as invalid', () => {
    const r = validatePassword('')
    expect(r.valid).toBe(false)
    expect(r.minLength).toBe(false)
  })
})
