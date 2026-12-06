import { describe, expect, it } from 'vitest'
import { BLACK_GOLD_BRIEFING_SIZE } from './blackGoldBriefing'
import { blackGoldBriefingCopy } from './blackGoldBriefingCopy'

describe('Black Gold briefing exports', () => {
  it('offers four downloadable layouts', () => {
    expect(Object.keys(BLACK_GOLD_BRIEFING_SIZE)).toEqual(['command', 'tactical', 'battle', 'roster'])
  })

  it('uses the site locale for briefing copy', () => {
    expect(blackGoldBriefingCopy('en-US').copy.keyRules).toBe('KEY RULES')
    expect(blackGoldBriefingCopy('tr-TR').copy.keyRules).toBe('TEMEL KURALLAR')
    expect(blackGoldBriefingCopy('tr-TR').copy.phases.start.name).toBe('BAŞLANGIÇ')
  })

  it('falls back to English for unsupported languages', () => {
    expect(blackGoldBriefingCopy('de-DE').locale).toBe('en')
  })
})
