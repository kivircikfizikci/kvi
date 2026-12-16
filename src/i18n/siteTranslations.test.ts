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
    expect(translateSiteText('1 saved update', 'tr')).toBe('1 kayıtlı güncelleme')
    expect(translateSiteText('24 saved updates', 'tr')).toBe('24 kayıtlı güncelleme')
    expect(translateSiteText('Visitor login', 'tr')).toBe('Ziyaretçi Girişi')
    expect(translateSiteText('Your User ID is used only to verify current alliance membership and rank. External visitors can access read-only data only.', 'tr'))
      .toBe('Kullanıcı ID’n yalnızca mevcut ittifak üyeliğini ve rütbeni doğrulamak için kullanılır. Harici ziyaretçiler yalnızca salt verilere erişebilir.')
  })

  it('translates map controls and BGB assignments while preserving building names', () => {
    expect(translateSiteText('Middle-drag to pan · Pinch or scroll to zoom', 'tr')).toContain('orta tuşla sürükle')
    expect(translateSiteText('Hold West Oil Refinery', 'tr')).toBe('West Oil Refinery konumunu tut')
    expect(translateSiteText('25:00 remaining', 'tr')).toBe('25:00 kaldı')
    expect(translateSiteText('Group C', 'tr')).toBe('Grup C')
    expect(translateSiteText('12,300 / hour across occupied sites', 'tr')).toContain('12,300')
    expect(translateSiteText('7 territories · Tech expansion · Capital', 'tr')).toBe('7 bölge · Teknoloji genişlemesi · Capital')
  })
})
