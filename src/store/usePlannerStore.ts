import { create } from 'zustand'
import { db, replacePlayers } from '../db'
import { seedPlayers } from '../db/seed'
import type { AllianceRank, FormationId, Plan, Player } from '../types'
import { now, uid } from '../utils/format'
import { MAX_PLAYERS } from '../features/players/constants'

type LegacyPlayer=Player&{participationTime?:string;priority?:number;formations:Record<FormationId,{power:number|null;troops?:number|null}>}
const normalizePower=(power:number|null|undefined)=>power!=null&&power>0&&power<1_000_000?power*1_000_000:power??null
const normalizePlayer=(source:LegacyPlayer):Player=>{const {participationTime:_participationTime,priority:_priority,...player}=source;return{...player,uid:player.uid?String(player.uid):undefined,totalKills:player.totalKills??null,mainBuildingLevel:player.mainBuildingLevel??null,sex:player.sex??null,country:player.country??'',formations:{1:{power:normalizePower(player.formations?.[1]?.power)},2:{power:normalizePower(player.formations?.[2]?.power)},3:{power:normalizePower(player.formations?.[3]?.power)},4:{power:normalizePower(player.formations?.[4]?.power)}}} as Player}
export interface GameRosterEntry{name:string;power:number;totalKills?:number|null;rank:number;uid?:string;allianceRank?:AllianceRank;mainBuildingLevel?:number|null;sex?:0|1|2|null;allianceTag?:string;allianceName?:string;country?:string}
export type GameRosterMatch='new'|'skip'|string
export const normalizeGameName=(name:string)=>name.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFE0E\uFE0F\uFEFF]/gu,'').replace(/\s+/gu,' ').trim().toLocaleLowerCase('en-US')
export function matchedGamePlayer(players: Player[], name: string, gameUid?: string) {
  const byUid = gameUid ? players.find(player => player.uid === gameUid) : undefined;
  if (byUid) return byUid;
  const normalized = normalizeGameName(name);
  return players.find(player =>
    (!gameUid || !player.uid) &&
    (normalizeGameName(player.name) === normalized ||
      player.gameAliases?.some(alias => normalizeGameName(alias) === normalized)),
  );
}
interface PlannerState {
  players: Player[]
  // Retain legacy cloud data without creating or modifying archived plans.
  plans: Plan[]
  activePlanId: string
  loaded: boolean
  error: string | null
  cloudCanEdit: boolean
  initialize: () => Promise<void>
  hydrateCloud: (players: Player[], plans: Plan[], activePlanId: string) => void
  setCloudCanEdit: (value: boolean) => void
  setError: (value: string | null) => void
  savePlayer: (player: Player) => void
  deletePlayer: (id: string) => void
  archivePlayersByUid: (uids: string[]) => void
  syncGameRoster: (entries: GameRosterEntry[], matches?: Record<string, GameRosterMatch>, capturedAt?: string) =>
    { added: number; updated: number; skipped: number; aliased: number }
  saveNow: () => Promise<void>
}
let persistTimer:number|undefined
let initializationInFlight=false
const persist = (get: () => PlannerState) => {
  clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    const state = get();
    if (!state.cloudCanEdit) return;
    void state.saveNow().catch(() => {
      state.setError("Changes could not be saved to this browser.");
    });
  }, 180);
};
export const usePlannerStore=create<PlannerState>((set,get)=>{
 const commit = (change: (state: PlannerState) => Partial<PlannerState>) => {
   if (!get().cloudCanEdit) {
     set({ error: 'Read-only mode. Sign in with an R4 or R5 User ID to make changes.' })
     return
   }
   set(change)
   persist(get)
 }
 return {
   players: [],
   plans: [],
   activePlanId: "",
   loaded: false,
   error: null,
   cloudCanEdit: false,
   initialize: async () => {
     if (initializationInFlight || get().loaded) return;
     initializationInFlight = true;
     try {
       let players = (await db.players.toArray())
         .map((p) => normalizePlayer(p as LegacyPlayer))
         .slice(0, MAX_PLAYERS);
       const plans = await db.plans.toArray()
       if (!players.length) {
         players = seedPlayers().slice(0, MAX_PLAYERS);
         await db.players.bulkPut(players);
       }
       await replacePlayers(players)
       set({ players, plans, activePlanId: plans[0]?.id ?? '', loaded: true })
     } catch (e) {
       set({
         error:
           e instanceof Error ? e.message : "Unable to open local database",
         loaded: true,
       });
     } finally {
       initializationInFlight = false;
     }
   },
   hydrateCloud: (players, plans, activePlanId) =>
     set({
       players: players.map((p) => normalizePlayer(p as LegacyPlayer)),
       plans,
       activePlanId: plans.some((p) => p.id === activePlanId)
         ? activePlanId
         : (plans[0]?.id ?? ""),
     }),
   setCloudCanEdit: (value) => set({ cloudCanEdit: value }),
   setError: (v) => set({ error: v }),
   savePlayer: (p) => {
     const exists = get().players.some((x) => x.id === p.id);
     if (!exists && get().players.length >= MAX_PLAYERS) {
       set({ error: `Alliance roster is limited to ${MAX_PLAYERS} players.` });
       return;
     }
     commit((s) => ({
       players: exists
         ? s.players.map((x) => (x.id === p.id ? normalizePlayer(p) : x))
         : [...s.players, normalizePlayer(p)],
     }));
   },
   deletePlayer: (id) =>
     commit((s) => ({
       players: s.players.filter((p) => p.id !== id),
     })),
   archivePlayersByUid: (uids) => {
     if (!uids.length) return;
     const departing = new Set(uids);
     commit((s) => ({
       players: s.players.filter(player => !player.uid || !departing.has(player.uid)),
     }));
   },
   syncGameRoster: (entries, matches = {}, capturedAt = now()) => {
     const current = get().players;
     const unique = new Map(
       entries
         .filter(
           (entry) =>
             entry.name.trim() &&
             Number.isFinite(entry.power) &&
             entry.power >= 0,
         )
         .map((entry) => [
           entry.uid
             ? `uid:${entry.uid}`
             : `name:${normalizeGameName(entry.name)}`,
           {
             ...entry,
             uid: entry.uid ? String(entry.uid) : undefined,
             name: entry.name.trim(),
           },
         ]),
     );
     let added = 0,
       updated = 0,
       skipped = 0,
       aliased = 0;
     const next = [...current];
     const used = new Set<string>();
     for (const entry of unique.values()) {
       let existing = matchedGamePlayer(next, entry.name, entry.uid);
       const decision = matches[entry.uid ?? entry.name] ?? matches[entry.name];
       if (!existing && decision && decision !== "new" && decision !== "skip")
         existing = next.find((player) => player.id === decision);
       if (existing) {
         if (used.has(existing.id)) {
           skipped++;
           continue;
         }
         used.add(existing.id);
         const index = next.findIndex((player) => player.id === existing.id);
         if (index < 0) continue;
         const before = next[index],
           aliases = before.gameAliases ?? [],
           sameName =
             normalizeGameName(before.name) === normalizeGameName(entry.name),
           hasOldAlias = aliases.some(
             (alias) =>
               normalizeGameName(alias) === normalizeGameName(before.name),
           );
         const nextAliases =
           sameName || hasOldAlias ? aliases : [...aliases, before.name];
         const renamed = !sameName && before.uid === entry.uid && Boolean(entry.uid);
         const nameChanges = renamed
           ? [...(before.nameChanges ?? []), { previousName: before.name, newName: entry.name, detectedAt: capturedAt }]
           : before.nameChanges;
         const changed =
           before.name !== entry.name ||
           before.totalPower !== entry.power ||
           before.totalKills !== (entry.totalKills ?? before.totalKills) ||
           before.uid !== entry.uid ||
           before.allianceRank !== entry.allianceRank ||
           before.mainBuildingLevel !==
             (entry.mainBuildingLevel ?? before.mainBuildingLevel) ||
           before.sex !== (entry.sex ?? before.sex);
         next[index] = {
           ...before,
           uid: entry.uid ?? before.uid,
           name: entry.name,
           totalPower: entry.power,
           totalKills: entry.totalKills ?? before.totalKills,
           allianceRank: entry.allianceRank ?? before.allianceRank,
           mainBuildingLevel:
             entry.mainBuildingLevel ?? before.mainBuildingLevel,
           sex: entry.sex ?? before.sex,
           country: entry.country ?? before.country,
           gameSyncedAt: now(),
           gameAliases: nextAliases,
           nameChanges,
         };
         if (changed) updated++;
         if (renamed) aliased++;
         continue;
       }
       if (decision === "skip" || (!entry.uid && decision !== "new")) {
         skipped++;
         continue;
       }
       if (next.length >= MAX_PLAYERS) {
         skipped++;
         continue;
       }
       next.push({
         id: uid(),
         uid: entry.uid,
         name: entry.name,
         totalPower: entry.power,
         totalKills: entry.totalKills ?? null,
         rallyCapacity: null,
         formations: {
           1: { power: null },
           2: { power: null },
           3: { power: null },
           4: { power: null },
         },
         availability: "both",
         allowLeader: false,
         active: true,
         notes: "",
         gameAliases: [],
         allianceRank: entry.allianceRank ?? "R1",
         mainBuildingLevel: entry.mainBuildingLevel ?? null,
         sex: entry.sex ?? null,
         country: entry.country ?? "",
         gameSyncedAt: now(),
       });
       added++;
     }
     if (added || updated || aliased) commit(() => ({ players: next }));
     return { added, updated, skipped, aliased };
   },
   saveNow: async () => {
     if (!get().cloudCanEdit) return;
     await replacePlayers(get().players)
     window.dispatchEvent(new Event("planner-local-change"));
   },
 };
})
