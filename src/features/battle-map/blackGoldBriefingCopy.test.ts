import { describe, expect, it } from 'vitest'
import { BLACK_GOLD_BRIEFING_SIZE } from './blackGoldBriefing'
import { blackGoldBriefingCopy } from './blackGoldBriefingCopy'

describe('Black Gold briefing exports', () => {
  it('offers two focused downloadable layouts', () => {
    expect(Object.keys(BLACK_GOLD_BRIEFING_SIZE)).toEqual(['battle', 'roster'])
  })

  it('uses the site locale for briefing copy', () => {
    expect(blackGoldBriefingCopy('en-US').copy.keyRules).toBe('KEY RULES')
    expect(blackGoldBriefingCopy('tr-TR').copy.keyRules).toBe('TEMEL KURALLAR')
    expect(blackGoldBriefingCopy('tr-TR').copy.phases.start.name).toBe('BAŞLANGIÇ')
    expect(blackGoldBriefingCopy('tr-TR').copy.objectives['field-hospital-north']).toBe('FIELD HOSPITAL')
    expect(blackGoldBriefingCopy('tr-TR').copy.objectives['rare-earth-factory']).toBe('RARE EARTH FACTORY')
    expect(blackGoldBriefingCopy('tr-TR').copy.goldenBall).toBe('ALTIN TOP')
  })

  it('falls back to English for unsupported languages', () => {
    expect(blackGoldBriefingCopy('de-DE').locale).toBe('en')
  })
})
