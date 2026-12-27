import { describe,expect,it } from 'vitest'
import { initialModule,moduleUrl,PLANNER_MODULES } from './moduleRegistry'

describe('planner module registry',()=>{
 it('keeps the four active modules and redirects retired links to Alliance',()=>{
  expect(PLANNER_MODULES.map(module => module.id)).toEqual(['alliance','state','battle-map','officer-notes'])
  for (const module of PLANNER_MODULES) expect(initialModule('?module='+module.id)).toBe(module.id)
  expect(initialModule('?module=rally-planner')).toBe('alliance')
 })
 it('keeps the legacy map link working',()=>{expect(initialModule('?view=map')).toBe('battle-map')})
 it('removes module routing from the visible URL',()=>{expect(moduleUrl('https://example.com/kvi/?module=alliance&preview=1')).toBe('/kvi/?preview=1')})
})
