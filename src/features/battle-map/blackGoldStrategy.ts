import type { BlackGoldAssignment, BlackGoldParticipant, BlackGoldTeam, BlackGoldTeamId } from "../../types";
import { BLACK_GOLD_BASES, BGB_GRID_SIZE, landingSlots, validateOpeningPosition, validateBlackGoldPosition, type BlackGoldBaseSide, type BlackGoldPoint } from "./blackGoldGeometry";
import { BLACK_GOLD_OBJECTIVES, BGB_MAP_VERSION } from "./blackGoldGeometry";

export function emptyBlackGoldTeam(id: BlackGoldTeamId, updatedAt: string): BlackGoldTeam {
  return {
    id,
    name: id === 'team-a' ? 'Team A' : 'Team B',
    eventTime: '',
    participants: [],
    side: 'blue',
    ownBase: 'south-west',
    mapVersion: BGB_MAP_VERSION,
    updatedAt,
  }
}

export const BGB_PLAN_END = 30;
export const BGB_PRE_START = -1;
export interface BgbTiming {
  objectives: number;
  center: number;
  finalPush: number;
  end: number;
}
export const BGB_DEFAULT_TIMING: BgbTiming = {
  objectives: 5,
  center: 15,
  finalPush: 25,
  end: BGB_PLAN_END,
};

type LegacyTiming = Partial<BgbTiming> & {
  buildings?: number;
  firstBall?: number;
  secondBall?: number;
};

/** Accepts plans saved before the objective rename (buildings / firstBall / secondBall). */
export function normalizeBgbTiming(timing?: LegacyTiming): BgbTiming {
  if (!timing) return BGB_DEFAULT_TIMING;
  return {
    objectives: timing.objectives ?? timing.buildings ?? BGB_DEFAULT_TIMING.objectives,
    center: timing.center ?? timing.firstBall ?? BGB_DEFAULT_TIMING.center,
    finalPush: timing.finalPush ?? timing.secondBall ?? BGB_DEFAULT_TIMING.finalPush,
    end: timing.end ?? BGB_DEFAULT_TIMING.end,
  };
}

export const BGB_PHASES = [
  {
    minute: BGB_PRE_START,
    name: "Pre-Start",
    instruction: "Fill your 6 × 6 base landing zone and confirm every tactical group before the gates open.",
  },
  {
    minute: 0,
    name: "Start",
    instruction: "Groups leave HQ and spread to their assigned Oil Refineries.",
  },
  {
    minute: 5,
    name: "Objectives",
    instruction: "Capture or support your assigned building when objectives unlock.",
  },
  {
    minute: 12,
    name: "Center Prep",
    instruction: "Center crew stages next to the Rare Earth Factory by 13:00. Other players hold their objectives.",
  },
  {
    minute: 15,
    name: "Rare Earth",
    instruction: "The Rare Earth Factory is the main prize. Secure it and hold the middle.",
  },
  {
    minute: 17,
    name: "Control",
    instruction: "Return to your objectives and reinforce contested buildings.",
  },
  {
    minute: 22,
    name: "Final Prep",
    instruction: "Center crew stages next to the Rare Earth Factory by 23:00. Other players hold their objectives.",
  },
  {
    minute: 25,
    name: "Final Push",
    instruction: "Push every objective and keep the Rare Earth Factory through the finish.",
  },
] as const;

const refineryOrder = ["oil-refinery-west", "oil-refinery-north-west", "oil-refinery-north-east", "oil-refinery-east", "oil-refinery-south-east", "oil-refinery-south-west"] as const;
const squadColors = ["#f5b462", "#67d4c3", "#a7abff", "#f78b9a", "#8fd995", "#76c3f5"];
const buildingJobs = [
  ["military-base-north-west", "Capture"],
  ["military-base-north-west", "Support"],
  ["field-hospital-north", "Capture"],
  ["field-hospital-north", "Support"],
  ["military-base-south-east", "Capture"],
  ["field-hospital-south", "Capture"],
] as const;
const mirroredObjective: Record<string, string> = {
  "oil-refinery-west": "oil-refinery-east",
  "oil-refinery-east": "oil-refinery-west",
  "oil-refinery-north-west": "oil-refinery-south-east",
  "oil-refinery-south-east": "oil-refinery-north-west",
  "oil-refinery-north-east": "oil-refinery-south-west",
  "oil-refinery-south-west": "oil-refinery-north-east",
  "military-base-north-west": "military-base-south-east",
  "military-base-south-east": "military-base-north-west",
  "field-hospital-north": "field-hospital-south",
  "field-hospital-south": "field-hospital-north",
  "rare-earth-factory": "rare-earth-factory",
};
const objectives = new Map(BLACK_GOLD_OBJECTIVES.map((value) => [value.id, value]));
const pointOf = (item: BlackGoldParticipant): BlackGoldPoint | undefined => (item.x === undefined || item.y === undefined ? undefined : { x: item.x, y: item.y });

export const ownBaseSide = (team: BlackGoldTeam): BlackGoldBaseSide => team.ownBase ?? "south-west";
export const ownBasePoint = (team: BlackGoldTeam) => BLACK_GOLD_BASES[ownBaseSide(team)];
export const enemyBasePoint = (team: BlackGoldTeam) => BLACK_GOLD_BASES[ownBaseSide(team) === "south-west" ? "north-east" : "south-west"];
/** Rotate a plan target 180° when the team plays from the north-east base. */
const orient = (id: string, side: BlackGoldBaseSide) => (side === "north-east" ? (mirroredObjective[id] ?? id) : id);

export const blackGoldObjectiveName = (id: string) => {
  if (id === "rare-earth-factory") return "Rare Earth Factory";
  const direction = id
    .replace(/^(oil-refinery-|field-hospital-|military-base-|base-)/, "")
    .split("-")
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("-");
  const name = objectives.get(id)?.name ?? "";
  return direction && name ? `${direction} ${name}` : name || direction;
};

export interface BlackGoldTacticalGroup {
  id: string;
  label: string;
  objective: string;
  assignments: BlackGoldAssignment[];
}

function tacticalGroupIds(team: BlackGoldTeam) {
  const side = ownBaseSide(team);
  return refineryOrder.map((id) => orient(id, side));
}

export function blackGoldTacticalGroups(team: BlackGoldTeam): BlackGoldTacticalGroup[] {
  if (!team.strategy?.length) return [];
  const groups = new Map(tacticalGroupIds(team).map((id) => [id, [] as BlackGoldAssignment[]]));
  for (const assignment of team.strategy ?? []) {
    const rows = groups.get(assignment.refineryId) ?? [];
    rows.push(assignment);
    groups.set(assignment.refineryId, rows);
  }
  return [...groups].map(([id, assignments], index) => ({
    id,
    label: `Group ${String.fromCharCode(65 + index)}`,
    objective: blackGoldObjectiveName(id),
    assignments,
  }));
}

function assignmentsForGroups(team: BlackGoldTeam, membersByGroup: Map<string, string[]>) {
  const side = ownBaseSide(team);
  return tacticalGroupIds(team).flatMap((refineryId, groupIndex) => {
    const members = membersByGroup.get(refineryId) ?? [];
    const [building, action] = buildingJobs[groupIndex];
    const buildingId = orient(building, side);
    return members.map((participantId, index): BlackGoldAssignment => ({
      participantId,
      refineryId,
      centerCrew: index === 0 && members.length >= 2,
      ...(index === (members.length >= 3 ? 1 : 0) && members.length >= 2
        ? { buildingId, buildingAction: action }
        : {}),
      ...(buildingId === orient("field-hospital-south", side) && members.length >= 4 && index === 2
        ? {
            buildingId: orient("military-base-south-east", side),
            buildingAction: "Support" as const,
          }
        : {}),
    }));
  });
}

/**
 * Reorder a starter inside a tactical group, swap it with another starter, or
 * append it to a group that still has room. Roles belong to the visual slot,
 * so they are rebuilt after every move instead of following the old player.
 */
export function moveBlackGoldGroupMember(
  team: BlackGoldTeam,
  participantId: string,
  targetGroupId: string,
  targetParticipantId?: string,
): BlackGoldTeam {
  if (!team.strategy?.some((assignment) => assignment.participantId === participantId)) return team;
  const groupIds = tacticalGroupIds(team);
  if (!groupIds.includes(targetGroupId as (typeof groupIds)[number])) return team;
  const membersByGroup = new Map(groupIds.map((id) => [id, [] as string[]]));
  for (const assignment of team.strategy) membersByGroup.get(assignment.refineryId)?.push(assignment.participantId);

  const sourceGroupId = groupIds.find((id) => membersByGroup.get(id)?.includes(participantId));
  if (!sourceGroupId) return team;
  const source = membersByGroup.get(sourceGroupId)!;
  const target = membersByGroup.get(targetGroupId)!;
  const sourceIndex = source.indexOf(participantId);
  const targetIndex = targetParticipantId ? target.indexOf(targetParticipantId) : -1;

  if (targetIndex >= 0) {
    if (sourceGroupId === targetGroupId) {
      source.splice(sourceIndex, 1);
      source.splice(targetIndex, 0, participantId);
    } else {
      source[sourceIndex] = target[targetIndex];
      target[targetIndex] = participantId;
    }
  } else {
    if (sourceGroupId === targetGroupId) return team;
    if (target.length >= 4) throw new Error("A tactical group can contain up to 4 players. Drop the player onto another player to swap them.");
    source.splice(sourceIndex, 1);
    target.push(participantId);
  }

  const strategy = assignmentsForGroups(team, membersByGroup);
  const groupByParticipant = new Map(strategy.map((assignment) => [assignment.participantId, assignment.refineryId]));
  const colorByGroup = new Map(groupIds.map((id, index) => [id, squadColors[index]]));
  return {
    ...team,
    strategy,
    participants: team.participants.map((participant) => {
      const groupId = groupByParticipant.get(participant.id);
      return groupId ? { ...participant, color: colorByGroup.get(groupId) ?? participant.color } : participant;
    }),
  };
}

export const formatBgbMinute = (minute: number) => `${String(minute).padStart(2, "0")}:00`;

export interface BgbClock {
  start?: string;
  current?: string;
  remaining: number;
  remainingLabel: string;
  elapsedLabel: string;
}

/** The game clock counts down; the planner minute counts up. Show both. */
export function bgbClock(eventTime: string, minute: number, end: number): BgbClock {
  const match = /^(\d{1,2}):(\d{2})$/.exec(eventTime.trim());
  const wrap = (total: number) => {
    const value = ((total % 1440) + 1440) % 1440;
    return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
  };
  const start = match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
  const remaining = Math.max(0, end - minute);
  return {
    start: start === undefined ? undefined : wrap(start),
    current: start === undefined ? undefined : wrap(start + minute),
    remaining,
    remainingLabel: formatBgbMinute(remaining),
    elapsedLabel: formatBgbMinute(minute),
  };
}

export function validateBgbTiming(timing: BgbTiming) {
  return Object.values(timing).every(Number.isInteger) && timing.objectives >= 1 && timing.objectives < timing.center - 3 && timing.center + 2 < timing.finalPush - 3 && timing.finalPush < timing.end && timing.end <= 90;
}

export function bgbPhases(timing: BgbTiming = BGB_DEFAULT_TIMING) {
  const { objectives: unlock, center, finalPush } = timing;
  const minutes = [BGB_PRE_START, 0, unlock, center - 3, center, center + 2, finalPush - 3, finalPush];
  return BGB_PHASES.map((phase, index) => ({
    ...phase,
    index,
    minute: minutes[index],
    instruction: index === 3 ? phase.instruction.replace("13:00", formatBgbMinute(center - 2)) : index === 6 ? phase.instruction.replace("23:00", formatBgbMinute(finalPush - 2)) : phase.instruction,
  }));
}

function findPlot(center: BlackGoldPoint, toward: BlackGoldPoint, placed: BlackGoldParticipant[], preferredDistance = 3): BlackGoldPoint | undefined {
  const best = {
    x: center.x + Math.sign(toward.x - center.x) * preferredDistance,
    y: center.y + Math.sign(toward.y - center.y) * preferredDistance,
  };
  for (const radius of [Math.max(6, preferredDistance), 12, BGB_GRID_SIZE]) {
    let nearest: BlackGoldPoint | undefined;
    let nearestDistance = Infinity;
    for (let y = Math.max(1, center.y - radius); y <= Math.min(BGB_GRID_SIZE - 2, center.y + radius); y++) {
      for (let x = Math.max(1, center.x - radius); x <= Math.min(BGB_GRID_SIZE - 2, center.x + radius); x++) {
        const distance = (x - best.x) ** 2 + (y - best.y) ** 2;
        if (distance < nearestDistance && !validateBlackGoldPosition(x, y, placed)) {
          nearest = { x, y };
          nearestDistance = distance;
        }
      }
    }
    if (nearest) return nearest;
  }
}

export function generateBlackGoldOpening(team: BlackGoldTeam, power: (participant: BlackGoldParticipant) => number) {
  const active = team.participants.filter((item) => item.role === "active");
  const side = ownBaseSide(team);
  const slots = landingSlots(side);
  const squadTarget = (index: number) => orient(refineryOrder[index], side);
  const squads = refineryOrder.map((_, index) => ({
    id: squadTarget(index),
    color: squadColors[index],
    job: [orient(buildingJobs[index][0], side), buildingJobs[index][1]] as const,
    members: [] as BlackGoldParticipant[],
    power: 0,
  }));
  const usedSlots = new Set<string>();
  const locked: BlackGoldParticipant[] = [];
  const lockedIds = new Set<string>();
  const slotKey = (point: BlackGoldPoint) => `${point.x},${point.y}`;
  const ranked = [...active].sort((a, b) => power(b) - power(a) || a.id.localeCompare(b.id));
  const capacity = Math.ceil(active.length / squads.length);

  function addToSquad(squad: (typeof squads)[number], item: BlackGoldParticipant) {
    squad.members.push(item);
    squad.power += power(item);
  }

  function nearestSquad(point: BlackGoldPoint) {
    const distance = (id: string) => {
      const target = objectives.get(id)!;
      return (target.x - point.x) ** 2 + (target.y - point.y) ** 2;
    };
    return [...squads].sort((a, b) => distance(a.id) - distance(b.id))[0];
  }

  for (const item of ranked) {
    const point = item.positionLocked && pointOf(item);
    if (!point) continue;
    const error = validateOpeningPosition(side, point.x, point.y, locked);
    if (error) throw new Error(`The locked position for ${item.name} is invalid: ${error}`);
    if (usedSlots.has(slotKey(point))) throw new Error(`The locked position for ${item.name} overlaps another plot.`);
    usedSlots.add(slotKey(point));
    locked.push(item);
    lockedIds.add(item.id);
    addToSquad(nearestSquad(point), item);
  }

  for (const item of ranked.filter((player) => !lockedIds.has(player.id))) {
    const available = squads.filter((squad) => squad.members.length < capacity);
    const target = [...(available.length ? available : squads)].sort((a, b) => Number(Boolean(a.members.length)) - Number(Boolean(b.members.length)) || a.power - b.power || a.members.length - b.members.length)[0];
    const slot = slots.find((candidate) => !usedSlots.has(slotKey(candidate)));
    if (!slot) throw new Error(`No landing plot was available for ${item.name}.`);
    usedSlots.add(slotKey(slot));
    addToSquad(target, { ...item, ...slot });
  }

  const membersByGroup = new Map(squads.map((squad) => [squad.id, [...squad.members].sort((a, b) => power(b) - power(a) || a.id.localeCompare(b.id)).map((item) => item.id)]));
  const assignments = assignmentsForGroups(team, membersByGroup);
  const byId = new Map(squads.flatMap((squad) => squad.members.map((item) => [item.id, { ...item, color: squad.color }] as const)));
  return {
    participants: team.participants.map((item) => byId.get(item.id) ?? item),
    strategy: assignments,
  };
}

export interface BlackGoldPlanRow {
  slot: BlackGoldParticipant;
  occupant: BlackGoldParticipant;
  point?: BlackGoldPoint;
  route?: { from: BlackGoldPoint; to: BlackGoldPoint };
  task: string;
}

function placementsAt(team: BlackGoldTeam, minute: number) {
  const active = team.participants.filter((item) => item.role === "active");
  const hq = ownBasePoint(team);
  const jobs = new Map(team.strategy?.map((item) => [item.participantId, item]));
  const timing = normalizeBgbTiming(team.timing);
  const firstCenterPrep = minute >= timing.center - 3 && minute < timing.center;
  const firstCenterLive = minute >= timing.center && minute < timing.center + 2;
  const finalCenterPrep = minute >= timing.finalPush - 3 && minute < timing.finalPush;
  const finalCenterLive = minute >= timing.finalPush;
  const centerPrep = firstCenterPrep || finalCenterPrep;
  const centerLive = firstCenterLive || finalCenterLive;
  type PlacementOrder = {
    slot: BlackGoldParticipant;
    target?: BlackGoldPoint;
    toward?: BlackGoldPoint;
    preferredDistance?: number;
    task: string;
  };
  const orders: PlacementOrder[] = active.map((slot) => {
    const job = jobs.get(slot.id);
    if (!job || !pointOf(slot)) return { slot, task: "No tactical assignment" };
    const hold = `Hold ${blackGoldObjectiveName(job.refineryId)}`;
    if ((centerPrep || centerLive) && job.centerCrew) {
      return {
        slot,
        target: objectives.get("rare-earth-factory"),
        toward: objectives.get(job.refineryId),
        preferredDistance: centerLive ? 3 : 8,
        task: centerLive ? "Secure the Rare Earth Factory and hold the middle" : `Stage next to the Rare Earth Factory by ${formatBgbMinute(timing.center - 2)}`,
      };
    }
    if (minute >= timing.objectives && job.buildingId) {
      return {
        slot,
        target: objectives.get(job.buildingId),
        task: `${minute < timing.center - 3 ? job.buildingAction : "Hold or reinforce"} ${blackGoldObjectiveName(job.buildingId)}${minute < timing.center - 3 ? " on unlock" : ""}`,
      };
    }
    if (minute >= timing.objectives) {
      return {
        slot,
        target: objectives.get(job.refineryId),
        task: hold,
      };
    }
    if (minute >= 0) {
      return {
        slot,
        target: objectives.get(job.refineryId),
        task: `Stage at ${blackGoldObjectiveName(job.refineryId)} until objectives unlock`,
      };
    }
    return { slot, task: "Hold the assigned HQ landing plot until Start" };
  });
  const placed = orders.filter((order) => !order.target).map((order) => order.slot);
  const result = new Map<string, { point?: BlackGoldPoint; task: string }>();
  for (const order of orders) {
    const plot = order.target ? findPlot(order.target, order.toward ?? hq, placed, order.preferredDistance) : undefined;
    if (plot) placed.push({ ...order.slot, ...plot });
    result.set(order.slot.id, {
      point: plot ?? pointOf(order.slot),
      task: order.task,
    });
  }
  return result;
}

export function blackGoldPlanAt(team: BlackGoldTeam, minute: number): BlackGoldPlanRow[] {
  const phases = bgbPhases(normalizeBgbTiming(team.timing));
  const phase = [...phases].reverse().find((item) => item.minute <= minute) ?? phases[0];
  const current = placementsAt(team, phase.minute);
  const previous = phase.minute > BGB_PRE_START ? placementsAt(team, phase.minute - 1) : current;
  const members = new Map(team.participants.map((item) => [item.id, item]));
  return team.participants
    .filter((item) => item.role === "active")
    .map((slot) => {
      const substitutions = team.substitutions?.filter((change) => change.slotId === slot.id && change.minute <= minute) ?? [];
      const replacement = substitutions.reduce<(typeof substitutions)[number] | undefined>((latest, change) => (!latest || change.minute >= latest.minute ? change : latest), undefined);
      const order = current.get(slot.id)!;
      const before = previous.get(slot.id)?.point;
      const after = order.point;
      const moved = before && after && (before.x !== after.x || before.y !== after.y);
      return {
        slot,
        occupant: (replacement && members.get(replacement.reserveId)) || slot,
        ...order,
        route: moved ? { from: before, to: after } : undefined,
      };
    });
}

export function reserveOptions(team: BlackGoldTeam) {
  const used = new Set(team.substitutions?.map((change) => change.reserveId));
  return team.participants.filter((item) => item.role === "reserve" && !used.has(item.id));
}

export function replaceBlackGoldPlayer(team: BlackGoldTeam, slotId: string, reserveId: string, minute: number): BlackGoldTeam {
  if (!Number.isInteger(minute) || minute < 0 || minute > normalizeBgbTiming(team.timing).end) throw new Error("Invalid match minute.");
  if (!team.participants.some((item) => item.id === slotId && item.role === "active")) throw new Error("Choose an active roster slot.");
  if (!reserveOptions(team).some((item) => item.id === reserveId)) throw new Error("Choose an available reserve from this team.");
  if (team.substitutions?.some((change) => change.slotId === slotId && change.minute > minute)) {
    throw new Error("This slot already has a later replacement. Select that minute or a later one.");
  }
  return {
    ...team,
    substitutions: [...(team.substitutions ?? []), { slotId, reserveId, minute }],
  };
}
