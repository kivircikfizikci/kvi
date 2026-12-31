import { db } from '../db'
import { ACTIVE_MAP_SEASON } from '../features/battle-map/mapSeasons'
import { usePlannerStore } from '../store/usePlannerStore'
import type { AllianceProfile, BlackGoldTeam, MapTower, OfficerNote, Plan, Player, StateSnapshot, StoredHivePlan, StoredTerritoryBoundaryPlan } from '../types'

export const CLOUD_API_URL='https://kvi-planner-cloud-api.graciousdrive32.chatgpt.site'
export type CloudRole='viewer'|'member'|'r4'|'r5'
export interface CloudSnapshot{version:1;players:Player[];plans:Plan[];activePlanId:string;mapTowers:MapTower[];blackGoldTeams?:BlackGoldTeam[];hivePlan?:StoredHivePlan;territoryBoundaryPlan?:StoredTerritoryBoundaryPlan;supremacyPlans?:import('../types').SupremacyPlan[];allianceProfile:AllianceProfile|null;officerNotes:OfficerNote[];stateSnapshots:StateSnapshot[]}
export interface CloudStateResponse{state:CloudSnapshot|null;revision:number;updatedAt:string|null}
export interface GuestbookEntry { id:string; authorName:string; message:string; createdAt:string; updatedAt:string; score:number; ownVote:-1|0|1; canDelete:boolean }
export interface MemberProfileCommunity { profile:{uid:string;name:string}; privateNotes?:string; entries:GuestbookEntry[] }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${CLOUD_API_URL}${path}`, init)
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const message = typeof body?.error === 'string' ? body.error : 'Cloud request failed.'
    throw Object.assign(new Error(message), { status: response.status })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Cloud service returned an invalid response.')
  }
  return body as T
}
export async function fetchCloudState(token: string) {
  const result = await request<CloudStateResponse>('/api/state', { headers: { Authorization: `Bearer ${token}` } })
  if (!Number.isSafeInteger(result.revision) || (result.state !== null &&
    (!Array.isArray(result.state?.players) || !Array.isArray(result.state?.plans)))) {
    throw new Error('Cloud service returned an invalid workspace.')
  }
  return result
}

export async function fetchPublicState() {
  const result = await request<{ stateSnapshots: StateSnapshot[]; updatedAt: string | null }>('/api/public-state')
  if (!Array.isArray(result.stateSnapshots)) {
    throw new Error('Cloud service returned invalid public State data.')
  }
  return result
}
export const loginWithUid=(uid:string)=>request<{token:string;role:'member'|'r4'|'r5';label:string;expiresAt:string}>('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid})})
export const validateCloudSession=(token:string)=>request<{role:'member'|'r4'|'r5'}>('/api/session',{headers:{Authorization:`Bearer ${token}`}})
// Each roster capture carries a rolling log. Keep each event on its newest
// snapshot so the current membership history stays intact across reloads.
export function compactMembershipHistory(snapshots: StateSnapshot[]) {
  const seen = new Set<string>()
  return [...snapshots].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt)).map(snapshot => {
    if (!snapshot.membershipChanges?.length) return snapshot
    const membershipChanges = snapshot.membershipChanges.filter(change => {
      const key = JSON.stringify(change)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    return { ...snapshot, membershipChanges }
  })
}

export function compactTerritoryPlan(plan?: StoredTerritoryBoundaryPlan) {
  if (!plan) return undefined
  const templates = new Map(ACTIVE_MAP_SEASON.boundaries.map(item => [item.territoryId, item]))
  const boundaries = plan.boundaries.map(boundary => {
    const template = templates.get(boundary.territoryId)
    if (!template || boundary.cells?.length || boundary.points?.length ||
        boundary.cellSize !== template.cellSize || boundary.cellAnchor !== template.cellAnchor ||
        JSON.stringify(boundary.runs) !== JSON.stringify(template.runs)) return boundary
    // mergeSeasonBoundaries restores the measured geometry from the season template.
    return { ...boundary, runs: undefined }
  })
  return { ...plan, boundaries }
}

export async function saveCloudState(token: string, state: CloudSnapshot, expectedRevision: number) {
  const compact = {
    ...state,
    stateSnapshots: compactMembershipHistory(state.stateSnapshots),
    territoryBoundaryPlan: compactTerritoryPlan(state.territoryBoundaryPlan),
  }
  const result = await request<{ revision: number; updatedAt: string }>('/api/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ state: compact, expectedRevision }),
  })
  if (!Number.isSafeInteger(result.revision)) {
    throw new Error('Cloud service did not confirm the save revision.')
  }
  return result
}

const authJson=(token:string)=>({'Content-Type':'application/json',Authorization:`Bearer ${token}`})
export const createOfficerRequest=(token:string,title:string,details:string)=>request<{note:OfficerNote;revision:number;updatedAt:string}>('/api/officer-notes/requests',{method:'POST',headers:authJson(token),body:JSON.stringify({title,details})})
export const fetchMemberProfile=(token:string,uid:string)=>request<MemberProfileCommunity>(`/api/profile?uid=${encodeURIComponent(uid)}`,{headers:{Authorization:`Bearer ${token}`}})
export const savePrivateNotes=(token:string,notes:string)=>request<{notes:string;updatedAt:string}>('/api/profile/notes',{method:'PUT',headers:authJson(token),body:JSON.stringify({notes})})
export const createGuestbookEntry=(token:string,profileUid:string,message:string)=>request<{entry:GuestbookEntry}>('/api/profile/guestbook',{method:'POST',headers:authJson(token),body:JSON.stringify({profileUid,message})})
export const deleteGuestbookEntry=(token:string,id:string)=>request<{ok:true}>(`/api/profile/guestbook?id=${encodeURIComponent(id)}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}})
export const voteGuestbookEntry=(token:string,entryId:string,vote:-1|0|1)=>request<{score:number;ownVote:-1|0|1}>('/api/profile/guestbook/vote',{method:'PUT',headers:authJson(token),body:JSON.stringify({entryId,vote})})

export async function collectCloudSnapshot(): Promise<CloudSnapshot> {
  const state = usePlannerStore.getState()
  const [mapTowers, blackGoldTeams, hivePlan, territoryBoundaryPlan, allianceProfile, officerNotes, stateSnapshots, supremacyPlans] = await Promise.all([
    db.mapTowers.toArray(), db.blackGoldTeams.toArray(), db.hivePlans.get('primary'),
    db.territoryBoundaryPlans.get('primary'),
    db.allianceProfiles.get('primary'), db.officerNotes.toArray(),
    db.stateSnapshots.orderBy('capturedAt').reverse().limit(30).toArray(),
    db.supremacyPlans.toArray(),
  ])
  return {
    version: 1, players: structuredClone(state.players), plans: structuredClone(state.plans),
    activePlanId: state.activePlanId, mapTowers, blackGoldTeams, hivePlan, territoryBoundaryPlan, supremacyPlans,
    allianceProfile: allianceProfile ?? null, officerNotes, stateSnapshots,
  }
}
export async function applyCloudSnapshot(snapshot: CloudSnapshot) {
  const tables = [
    db.players, db.plans, db.mapTowers, db.blackGoldTeams, db.hivePlans, db.territoryBoundaryPlans,
    db.allianceProfiles, db.officerNotes, db.stateSnapshots, db.supremacyPlans,
  ]
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map(table => table.clear()))
    await Promise.all([
      db.players.bulkPut(snapshot.players),
      db.plans.bulkPut(snapshot.plans),
      db.mapTowers.bulkPut(snapshot.mapTowers ?? []),
      db.supremacyPlans.bulkPut(snapshot.supremacyPlans ?? []),
      db.blackGoldTeams.bulkPut(snapshot.blackGoldTeams ?? []),
      snapshot.hivePlan && db.hivePlans.put(snapshot.hivePlan),
      snapshot.territoryBoundaryPlan && db.territoryBoundaryPlans.put(snapshot.territoryBoundaryPlan),
      snapshot.allianceProfile && db.allianceProfiles.put(snapshot.allianceProfile),
      db.officerNotes.bulkPut(snapshot.officerNotes ?? []),
      db.stateSnapshots.bulkPut(snapshot.stateSnapshots ?? []),
    ])
  })
  usePlannerStore.getState().hydrateCloud(snapshot.players, snapshot.plans, snapshot.activePlanId)
}

export function applyPublicState(stateSnapshots: StateSnapshot[]) {
  return applyCloudSnapshot({
    version: 1,
    players: [],
    plans: [],
    activePlanId: '',
    mapTowers: [],
    allianceProfile: null,
    officerNotes: [],
    stateSnapshots,
  })
}
