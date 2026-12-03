import { describe, expect, it } from "vitest";
import type { BlackGoldParticipant, BlackGoldTeam } from "../../types";
import { validateBlackGoldPosition } from "./blackGoldGeometry";
import { BGB_PHASES, bgbClock, bgbPhases, blackGoldPlanAt, blackGoldTacticalGroups, generateBlackGoldOpening, replaceBlackGoldPlayer, reserveOptions, validateBgbTiming } from "./blackGoldStrategy";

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
    id: "team-a", name: "Team A", eventTime: "", participants: members, side, updatedAt: "",
  };
  return { ...team, ...generateBlackGoldOpening(team, item => 1000 - Number(item.id)) };
}

describe("Black Gold opening and timeline", () => {
  it.each(["red", "blue"] as const)("places all 20 starters in separate legal plots for %s", side => {
    const team = createPlan(side);
    expect(team.strategy.filter(item => item.centerCrew)).toHaveLength(6);
    expect(new Set(team.strategy.map(item => item.refineryId)).size).toBe(6);
    for (const phase of BGB_PHASES) {
      const rows = blackGoldPlanAt(team, phase.minute);
      expect(rows).toHaveLength(20);
      const placed = rows.map(row => ({ ...row.slot, ...row.point }));
      for (const item of placed) {
        expect(item.x).toBeDefined();
        expect(item.y).toBeDefined();
        expect(validateBlackGoldPosition(item.x!, item.y!, placed, item.id)).toBeNull();
      }
    }
  });

  it("exposes every starter in a named tactical group", () => {
    const groups = blackGoldTacticalGroups(createPlan());
    expect(groups.map(group => group.label)).toEqual(["Group A", "Group B", "Group C", "Group D", "Group E", "Group F"]);
    expect(groups.every(group => group.objective.includes("Refinery"))).toBe(true);
    expect(groups.flatMap(group => group.assignments.map(row => row.participantId)).sort()).toEqual(
      members.filter(item => item.role === "active").map(item => item.id).sort(),
    );
  });

  it.each(["south-west", "north-east"] as const)("moves refinery holders to their oil objective from the %s base", ownBase => {
    const initial = createPlan();
    const team = { ...initial, ownBase };
    const assignment = team.strategy.find(item => !item.centerCrew && !item.buildingId)!;
    const opening = blackGoldPlanAt(team, 0).find(row => row.slot.id === assignment.participantId)!;
    const objectives = blackGoldPlanAt(team, BGB_PHASES[1].minute);
    const holder = objectives.find(row => row.slot.id === assignment.participantId)!;

    expect(holder.task).toContain("Oil Refinery");
    expect(holder.point).toBeDefined();
    expect(holder.point).not.toEqual(opening.point);
    expect(holder.route).toEqual({ from: opening.point, to: holder.point });
  });

  it("preserves locked opening positions inside the landing zone", () => {
    const participants = members.map(item => item.id === "0" ? { ...item, x: 16, y: 83, positionLocked: true } : item);
    const plan = generateBlackGoldOpening({ ...createPlan(), participants }, item => 1000 - Number(item.id));
    expect(plan.participants[0]).toMatchObject({ x: 16, y: 83, positionLocked: true });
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
    expect(reserveOptions(updated).map(item => item.id)).toEqual(["21"]);
    expect(() => replaceBlackGoldPlayer(updated, "1", "20", 12)).toThrow();
  });

  it("uses edited match times for phase instructions and center routes", () => {
    const timing = { objectives: 6, center: 16, finalPush: 27, end: 32 };
    expect(validateBgbTiming(timing)).toBe(true);
    expect(validateBgbTiming({ ...timing, finalPush: 17 })).toBe(false);
    const team = { ...createPlan(), timing };
    expect(bgbPhases(timing)[2].instruction).toContain("14:00");
    const center = team.strategy.find(item => item.centerCrew)!.participantId;
    const staging = blackGoldPlanAt(team, 13).find(row => row.slot.id === center)!;
    expect(staging.task).toContain("Rare Earth Factory");
    expect(staging.route?.to).toBeDefined();
    expect(blackGoldPlanAt(team, 16).find(row => row.slot.id === center)?.task).toContain("Secure the Rare Earth Factory");
  });

  it("shows a start clock that counts down with the planner", () => {
    expect(bgbClock("21:50", 5, 30)).toMatchObject({
      start: "21:50", current: "21:55", remaining: 25, remainingLabel: "25:00", elapsedLabel: "05:00",
    });
    expect(bgbClock("23:50", 20, 30)).toMatchObject({ current: "00:10", remainingLabel: "10:00" });
    expect(bgbClock("", 5, 30).start).toBeUndefined();
  });
});
