import { describe, expect, it } from 'vitest'
import { DIGITS } from './Lettering'

describe('pegatina de nivel', () => {
  it('tiene dibujadas las diez cifras', () => {
    expect(DIGITS.filter((d) => d.startsWith('M'))).toHaveLength(10)
  })
})
