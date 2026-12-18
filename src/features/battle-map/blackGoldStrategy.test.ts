import { describe, expect, it } from "vitest";
import type { BlackGoldParticipant, BlackGoldTeam } from "../../types";
import { validateBlackGoldPosition } from "./blackGoldGeometry";
import { BGB_PHASES, BGB_PRE_START, bgbClock, bgbPhases, blackGoldPlanAt, blackGoldTacticalGroups, generateBlackGoldOpening, moveBlackGoldGroupMember, replaceBlackGoldPlayer, reserveOptions, validateBgbTiming } from "./blackGoldStrategy";

const members: BlackGoldParticipant[] = Array.from({ length: 22 }, (_, index) => ({
  id: String(index),
  name: `Member ${index}`,
  role: index < 20 ? "active" : "reserve",
  color: "#38bdf8",
  createdAt: "",
  updatedAt: "",
}));

function createPlan(side: BlackGoldTeam["side"] = "red") {
  const team: BlackGoldTeam = {
    id: "team-a",
    name: "Team A",
    eventTime: "",
    participants: members,
    side,
    updatedAt: "",
  };
  return {
    ...team,
    ...generateBlackGoldOpening(team, (item) => 1000 - Number(item.id)),
  };
}

describe("Black Gold opening and timeline", () => {
  it.each(["red", "blue"] as const)("places all 20 starters in separate legal plots for %s", (side) => {
    const team = createPlan(side);
    expect(team.strategy.filter((item) => item.centerCrew)).toHaveLength(6);
    expect(new Set(team.strategy.map((item) => item.refineryId)).size).toBe(6);
    for (const phase of BGB_PHASES) {
      const rows = blackGoldPlanAt(team, phase.minute);
      expect(rows).toHaveLength(20);
      const placed = rows.map((row) => ({ ...row.slot, ...row.point }));
      for (const item of placed) {
        expect(item.x).toBeDefined();
        expect(item.y).toBeDefined();
        expect(validateBlackGoldPosition(item.x!, item.y!, placed, item.id)).toBeNull();
      }
    }
  });

  it("exposes every starter in a named tactical group", () => {
    const groups = blackGoldTacticalGroups(createPlan());
    expect(groups.map((group) => group.label)).toEqual(["Group A", "Group B", "Group C", "Group D", "Group E", "Group F"]);
    expect(groups.every((group) => group.objective.includes("Refinery"))).toBe(true);
    expect(groups.flatMap((group) => group.assignments.map((row) => row.participantId)).sort()).toEqual(
      members
        .filter((item) => item.role === "active")
        .map((item) => item.id)
        .sort(),
    );
  });

  it("reorders players inside a group and rebuilds their tactical roles", () => {
    const team = createPlan();
    const group = blackGoldTacticalGroups(team)[0];
    const first = group.assignments[0].participantId;
    const second = group.assignments[1].participantId;
    const updated = moveBlackGoldGroupMember(team, second, group.id, first);
    const reordered = blackGoldTacticalGroups(updated)[0].assignments;

    expect(reordered.map((assignment) => assignment.participantId).slice(0, 2)).toEqual([second, first]);
    expect(reordered[0].centerCrew).toBe(true);
    expect(reordered[1].buildingId).toBeDefined();
  });

  it("swaps players between full groups and updates their group colours", () => {
    const team = createPlan();
    const [source, target] = blackGoldTacticalGroups(team);
    const sourceId = source.assignments[0].participantId;
    const targetId = target.assignments[0].participantId;
    const sourceColor = team.participants.find((item) => item.id === sourceId)!.color;
    const targetColor = team.participants.find((item) => item.id === targetId)!.color;
    const updated = moveBlackGoldGroupMember(team, sourceId, target.id, targetId);

    expect(blackGoldTacticalGroups(updated)[0].assignments.some((assignment) => assignment.participantId === targetId)).toBe(true);
    expect(blackGoldTacticalGroups(updated)[1].assignments.some((assignment) => assignment.participantId === sourceId)).toBe(true);
    expect(updated.participants.find((item) => item.id === sourceId)!.color).toBe(targetColor);
    expect(updated.participants.find((item) => item.id === targetId)!.color).toBe(sourceColor);
  });

  it("moves a player into an open group and protects the four-player export limit", () => {
    const team = createPlan();
    const groups = blackGoldTacticalGroups(team);
    const source = groups.find((group) => group.assignments.length === 4)!;
    const target = groups.find((group) => group.assignments.length === 3)!;
    const participantId = source.assignments.at(-1)!.participantId;
    const updated = moveBlackGoldGroupMember(team, participantId, target.id);
    const updatedGroups = blackGoldTacticalGroups(updated);

    expect(updatedGroups.find((group) => group.id === source.id)!.assignments).toHaveLength(3);
    expect(updatedGroups.find((group) => group.id === target.id)!.assignments).toHaveLength(4);
    expect(() => moveBlackGoldGroupMember(updated, source.assignments[0].participantId, target.id)).toThrow(/up to 4 players/);
  });

  it.each(["south-west", "north-east"] as const)("moves refinery holders to their oil objective from the %s base", (ownBase) => {
    const initial = createPlan();
    const team = { ...initial, ownBase };
    const assignment = team.strategy.find((item) => !item.centerCrew && !item.buildingId)!;
    const opening = blackGoldPlanAt(team, BGB_PRE_START).find((row) => row.slot.id === assignment.participantId)!;
    const start = blackGoldPlanAt(team, 0);
    const holder = start.find((row) => row.slot.id === assignment.participantId)!;

    expect(holder.task).toContain("Oil Refinery");
    expect(holder.point).toBeDefined();
    expect(holder.point).not.toEqual(opening.point);
    expect(holder.route).toEqual({ from: opening.point, to: holder.point });
  });

  it("moves center crews for both Golden Ball windows and returns them during Control", () => {
    const team = createPlan();
    const phases = bgbPhases();
    const centerId = team.strategy.find((item) => item.centerCrew)!.participantId;
    const rowAt = (index: number) => blackGoldPlanAt(team, phases[index].minute).find((row) => row.slot.id === centerId)!;
    const preStart = rowAt(0);
    const start = rowAt(1);
    const objectives = rowAt(2);
    const centerPrep = rowAt(3);
    const rareEarth = rowAt(4);
    const control = rowAt(5);
    const finalPrep = rowAt(6);
    const finalPush = rowAt(7);

    expect(start.point).not.toEqual(preStart.point);
    expect(start.route).toEqual({ from: preStart.point, to: start.point });
    expect(centerPrep.point).not.toEqual(objectives.point);
    expect(rareEarth.point).not.toEqual(centerPrep.point);
    expect(rareEarth.route).toEqual({
      from: centerPrep.point,
      to: rareEarth.point,
    });
    expect(control.point).toEqual(objectives.point);
    expect(control.route).toEqual({ from: rareEarth.point, to: control.point });
    expect(finalPrep.point).not.toEqual(control.point);
    expect(finalPush.point).not.toEqual(finalPrep.point);
    expect(finalPush.route).toEqual({
      from: finalPrep.point,
      to: finalPush.point,
    });
  });

  it("preserves locked opening positions inside the landing zone", () => {
    const participants = members.map((item) => (item.id === "0" ? { ...item, x: 16, y: 83, positionLocked: true } : item));
    const plan = generateBlackGoldOpening({ ...createPlan(), participants }, (item) => 1000 - Number(item.id));
    expect(plan.participants[0]).toMatchObject({
      x: 16,
      y: 83,
      positionLocked: true,
    });
  });

  it("replaces one slot without changing its previous assignments or other players", () => {
    const original = createPlan();
    const updated = replaceBlackGoldPlayer(original, "0", "20", 7);
    expect(blackGoldPlanAt(updated, 6)).toEqual(blackGoldPlanAt(original, 6));
    const rows = blackGoldPlanAt(updated, 7);
    const before = blackGoldPlanAt(original, 7);
    expect(rows[0]).toEqual({ ...before[0], occupant: members[20] });
    expect(rows.slice(1)).toEqual(before.slice(1));
    expect(blackGoldPlanAt(updated, 25)[0].occupant.id).toBe("20");
    expect(reserveOptions(updated).map((item) => item.id)).toEqual(["21"]);
    expect(() => replaceBlackGoldPlayer(updated, "1", "20", 12)).toThrow();
  });

  it("uses edited match times for phase instructions and center routes", () => {
    const timing = { objectives: 6, center: 16, finalPush: 27, end: 32 };
    expect(validateBgbTiming(timing)).toBe(true);
    expect(validateBgbTiming({ ...timing, finalPush: 17 })).toBe(false);
    const team = { ...createPlan(), timing };
    expect(bgbPhases(timing)[3].instruction).toContain("14:00");
    const center = team.strategy.find((item) => item.centerCrew)!.participantId;
    const staging = blackGoldPlanAt(team, 13).find((row) => row.slot.id === center)!;
    expect(staging.task).toContain("Rare Earth Factory");
    expect(staging.route?.to).toBeDefined();
    expect(blackGoldPlanAt(team, 16).find((row) => row.slot.id === center)?.task).toContain("Secure the Rare Earth Factory");
  });

  it("shows a start clock that counts down with the planner", () => {
    expect(bgbClock("21:50", 5, 30)).toMatchObject({
      start: "21:50",
      current: "21:55",
      remaining: 25,
      remainingLabel: "25:00",
      elapsedLabel: "05:00",
    });
    expect(bgbClock("23:50", 20, 30)).toMatchObject({
      current: "00:10",
      remainingLabel: "10:00",
    });
    expect(bgbClock("", 5, 30).start).toBeUndefined();
  });
});
