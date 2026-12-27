import { BarChart3, ClipboardList, MapPinned, UsersRound, type LucideIcon } from 'lucide-react'

export type PlannerModuleId='battle-map'|'alliance'|'state'|'officer-notes'
export interface PlannerModuleDefinition { id:PlannerModuleId; label:string; description:string; icon:LucideIcon }

export const PLANNER_MODULES:PlannerModuleDefinition[]=[
  {id:'alliance',label:'Alliance',description:'Alliance profile, roster and power rankings',icon:UsersRound},
  {id:'state',label:'State',description:'State player and alliance rankings with update history',icon:BarChart3},
  {id:'battle-map',label:'Battle Map',description:'Alliance Game Map and Black Gold battlefield planning',icon:MapPinned},
  {id:'officer-notes',label:'Officer Notes',description:'Shared requests and development notes',icon:ClipboardList},
]

export function initialModule(search:string):PlannerModuleId{
  const params=new URLSearchParams(search),requested=params.get('module')
  const module = PLANNER_MODULES.find(item => item.id === requested)
  if (module) return module.id
  return params.get('view')==='map'?'battle-map':'alliance'
}

export function moduleUrl(href=window.location.href){const url=new URL(href);url.searchParams.delete('view');url.searchParams.delete('module');return`${url.pathname}${url.search}${url.hash}`}
