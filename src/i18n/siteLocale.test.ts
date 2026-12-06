import { describe, expect, it } from 'vitest'
import { normalizeSiteLocale } from './siteLocale'

describe('site locale', () => {
  it('supports Turkish and defaults other languages to English', () => {
    expect(normalizeSiteLocale('tr-TR')).toBe('tr')
    expect(normalizeSiteLocale('en-US')).toBe('en')
    expect(normalizeSiteLocale('de-DE')).toBe('en')
  })
})
