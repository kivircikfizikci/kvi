import { describe, expect, it } from 'vitest'
import { translateSiteText } from './siteTranslations'

describe('site translations', () => {
  it('translates shared interface copy to Turkish', () => {
    expect(translateSiteText('Alliance', 'tr')).toBe('İttifak')
    expect(translateSiteText('Battle Map', 'tr')).toBe('Savaş Haritası')
    expect(translateSiteText('  Save player  ', 'tr')).toBe('  Oyuncuyu kaydet  ')
  })

  it('supports dynamic interface labels and English fallback', () => {
    expect(translateSiteText('Round 2 event time', 'tr')).toBe('Round 2 etkinlik saati')
    expect(translateSiteText('Updated 06.12.2026 22:10', 'tr')).toBe('Güncellendi: 06.12.2026 22:10')
    expect(translateSiteText('Alliance', 'en')).toBe('Alliance')
    expect(translateSiteText('Future untranslated copy', 'tr')).toBe('Future untranslated copy')
  })
})
