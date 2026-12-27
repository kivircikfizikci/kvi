// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { db } from '../../db'
import { BlackGoldBattlefield } from './BlackGoldBattlefield'
import { emptyBlackGoldTeam } from './blackGoldStrategy'

it('confirms a reset for just the active team, including a plan with substitutions', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const teamA = { ...emptyBlackGoldTeam('team-a', ''), eventTime: '12:00' }
  const teamB = {
    ...emptyBlackGoldTeam('team-b', ''), eventTime: '18:00',
    timing: { objectives: 6, center: 15, finalPush: 25, end: 30 },
    participants: [
      { id: 'a', name: 'Starter', role: 'active' as const, color: '#fff', createdAt: '', updatedAt: '', x: 5, y: 5 },
      { id: 'b', name: 'Reserve', role: 'reserve' as const, color: '#fff', createdAt: '', updatedAt: '' },
    ],
    substitutions: [{ slotId: 'a', reserveId: 'b', minute: 10 }],
  }
  const click = (label: string) => {
    const button = [...document.querySelectorAll('button')].find(item => item.textContent === label)
    expect(button).toBeDefined()
    act(() => button!.click())
  }
  try {
    await db.blackGoldTeams.bulkPut([teamA, teamB])
    await act(async () => root.render(<BlackGoldBattlefield />))
    await vi.waitFor(() => expect(document.querySelector('.bgb-reset-team:enabled')).not.toBeNull())
    act(() => document.querySelector<HTMLButtonElement>('.bgb-team-tabs-sidebar button:last-child')!.click())
    click('Reset Team B')
    click('Cancel')
    expect(await db.blackGoldTeams.get('team-b')).toEqual(teamB)
    click('Reset Team B')
    click('Confirm')
    await vi.waitFor(async () => {
      const saved = await db.blackGoldTeams.get('team-b')
      expect(saved).toEqual(emptyBlackGoldTeam('team-b', saved!.updatedAt))
    })
    expect(await db.blackGoldTeams.get('team-a')).toEqual(teamA)
    act(() => root.render(<BlackGoldBattlefield canEdit={false} />))
    expect(document.querySelector('.bgb-reset-team')).toBeNull()
  } finally {
    act(() => root.unmount())
    canvas.mockRestore()
    vi.unstubAllGlobals()
    await db.delete()
  }
})
