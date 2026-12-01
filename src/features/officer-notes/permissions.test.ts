import { describe, expect, it } from 'vitest'
import { officerNotesAccess } from './permissions'

describe('Officer notes permissions', () => {
  it('lets every signed-in alliance member submit a request', () => {
    expect(officerNotesAccess('member', true)).toEqual({ canEdit: false, canRequest: true })
    expect(officerNotesAccess('r4', true)).toEqual({ canEdit: true, canRequest: true })
    expect(officerNotesAccess('r5', true)).toEqual({ canEdit: true, canRequest: true })
  })

  it('keeps notes read-only for visitors and signed-out sessions', () => {
    expect(officerNotesAccess('viewer', true)).toEqual({ canEdit: false, canRequest: false })
    expect(officerNotesAccess('member', false)).toEqual({ canEdit: false, canRequest: false })
  })
})
