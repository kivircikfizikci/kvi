export type Availability = "round1" | "round2" | "both" | "unavailable";
export type RoundId = 1 | 2;
export type FormationId = 1 | 2 | 3 | 4;
export type OptimizationMode = "maximum" | "balanced";
export type AllianceRank = "R1" | "R2" | "R3" | "R4" | "R5";

export interface PlayerRename {
  previousName: string;
  newName: string;
  detectedAt: string;
}
export interface Player {
  id: string;
  uid?: string;
  name: string;
  totalPower: number;
  totalKills?: number | null;
  rallyCapacity: number | null;
  formations: Record<FormationId, { power: number | null }>;
  availability: Availability;
  allowLeader: boolean;
  active: boolean;
  notes: string;
  gameAliases?: string[];
  nameChanges?: PlayerRename[];
  allianceRank?: AllianceRank;
  mainBuildingLevel?: number | null;
  sex?: 0 | 1 | 2 | null;
  country?: string;
  gameSyncedAt?: string;
}

export interface Assignment {
  playerId: string;
  formation: FormationId;
  locked: boolean;
}
export interface Rally {
  id: string;
  name: string;
  leader: Assignment | null;
  participants: Assignment[];
}
export interface RuleConfig {
  enforceRoundExclusivity: boolean;
  enforceCapacity: boolean;
  enforceAvailability: boolean;
  maxRalliesPerRound: number;
  minimumRallyPower: number | null;
}
export interface Plan {
  id: string;
  name: string;
  rounds: Record<RoundId, Rally[]>;
  roundTimes: Record<RoundId, string>;
  rules: RuleConfig;
  optimizationMode: OptimizationMode;
  objectiveScore: number;
  createdAt: string;
  updatedAt: string;
}
export interface ValidationIssue {
  code: string;
  message: string;
  severity: "error" | "warning";
  playerId?: string;
  rallyId?: string;
}
export interface RallyMetrics {
  power: number;
  capacity: number | null;
}
export interface AppExport {
  version: 1;
  exportedAt: string;
  players: Player[];
  plans: Plan[];
}
export interface MapTower {
  id: string;
  playerId?: string;
  name: string;
  x: number;
  y: number;
  color: string;
  createdAt: string;
  updatedAt: string;
}
export type SupremacyMode = 'alliance' | 'power'
export interface SupremacyPlan {
  id: SupremacyMode
  capturedAt: string
  towers: (MapTower & { tag: string; power: number; rank: number })[]
}
export interface TerritoryBoundary {
  territoryId: string;
  /** Legacy polygon vertices, retained so older saved plans still render. */
  points?: { x: number; y: number }[];
  cells?: { x: number; y: number }[];
  runs?: { y: number; x1: number; x2: number }[];
  cellSize?: number;
  cellAnchor?: "center";
  owner?: { allianceUid?: string; name: string; tag: string; color: string };
  updatedAt: string;
}
export interface StoredTerritoryBoundaryPlan {
  id: "primary";
  boundaries: TerritoryBoundary[];
  ownershipSeasonId?: string;
  ownershipStrategyVersion?: number;
  ownershipStatus?: "generated" | "reset";
  capitalOwner?: TerritoryBoundary["owner"] | null;
  updatedAt: string;
}
export type HiveLayout = "compact" | "cross" | "lanes" | "winged" | "rings";
export interface HivePlan {
  id: "primary";
  layout: HiveLayout;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  /** Southwest tile of the 4×4 Frankenstein chamber. */
  chamber: { x: number; y: number };
  placements: { playerId: string; name: string; x: number; y: number; manual?: boolean }[];
  updatedAt: string;
}
export type StoredHivePlan = Omit<HivePlan, "layout"> & { layout: HiveLayout | "stepped-cross" };
export type BlackGoldTeamId = "team-a" | "team-b";
export type BlackGoldParticipantRole = "active" | "reserve";
export interface BlackGoldParticipant {
  id: string;
  playerId?: string;
  name: string;
  role: BlackGoldParticipantRole;
  x?: number;
  y?: number;
  positionLocked?: boolean;
  color: string;
  createdAt: string;
  updatedAt: string;
}
export type BlackGoldBaseSideType = "south-west" | "north-east";
export interface BlackGoldTiming {
  objectives: number;
  center: number;
  finalPush: number;
  end: number;
  /** Legacy fields kept so plans saved before the objective rename still load. */
  buildings?: number;
  firstBall?: number;
  secondBall?: number;
}
export interface BlackGoldTeam {
  id: BlackGoldTeamId;
  /** Coordinate/objective layout version used by the saved plan. */
  mapVersion?: number;
  name: string;
  eventTime: string;
  participants: BlackGoldParticipant[];
  /** Alliance colour, used for markers. */
  side?: "red" | "blue";
  /** The base this alliance starts from; decides "our" and "enemy" on the map. */
  ownBase?: BlackGoldBaseSideType;
  timing?: BlackGoldTiming;
  strategy?: BlackGoldAssignment[];
  substitutions?: BlackGoldSubstitution[];
  updatedAt: string;
}
export interface BlackGoldAssignment {
  participantId: string;
  refineryId: string;
  buildingId?: string;
  buildingAction?: "Capture" | "Support";
  centerCrew: boolean;
}
export interface BlackGoldSubstitution {
  slotId: string;
  reserveId: string;
  minute: number;
}
export interface AllianceProfile {
  id: "primary";
  name: string;
  tag: string;
  state: string;
  updatedAt: string;
  gameObservations?: GameObservations;
}
export interface GamePosition {
  uid: string;
  x: number;
  y: number;
}
export interface GameProfileUpdate {
  uid: string;
  lastUpdateTime: number;
}
export interface GameObservations {
  positions: (GamePosition & { capturedAt: string })[];
  profileUpdates: GameProfileUpdate[];
}
export type OfficerNoteStatus = "requested" | "planned" | "done";
export interface OfficerNote {
  id: string;
  title: string;
  details: string;
  status: OfficerNoteStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
export interface StatePlayerRanking {
  uid: string;
  name: string;
  rank: number;
  power: number;
  totalKills?: number | null;
  sex?: 0 | 1 | 2 | null;
  level: number | null;
  allianceName: string;
  allianceTag: string;
  country?: string;
}
export interface StateAllianceRanking {
  uid: string;
  name: string;
  tag: string;
  rank: number;
  power: number;
  totalKills?: number | null;
  leader: string;
  currentMembers: number;
  maxMembers: number;
  country?: string;
}
export interface AllianceMemberSnapshot {
  uid: string;
  name: string;
  power: number;
  totalKills: number | null;
  level: number | null;
  allianceRank?: AllianceRank;
}
export interface AllianceMembershipChange {
  id: string;
  uid: string;
  name: string;
  type: "joined" | "left";
  detectedAt: string;
  power: number;
  totalKills: number | null;
  allianceRank?: AllianceRank;
}
export interface StateSnapshot {
  id: string;
  capturedAt: string;
  playerRanking: StatePlayerRanking[];
  allianceRanking: StateAllianceRanking[];
  allianceMembers?: AllianceMemberSnapshot[];
  membershipChanges?: AllianceMembershipChange[];
}
