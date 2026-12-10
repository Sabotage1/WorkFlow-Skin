import { describe, expect, it } from "vitest";
import type { ShotRecord } from "../api/types";
import { lastGrindForBagAndProfile, profileKeyForShot } from "../lib/grindMemory";

function shot(id: string, timestamp: string, bagId: string, profileId: string, grinderSetting?: string, reviewedGrind?: string): ShotRecord {
  return {
    id,
    timestamp,
    workflow: {
      profile: { title: profileId === "p1" ? "Espresso" : "Filter" },
      context: { beanBatchId: bagId, grinderSetting, extras: { workflowSkin: { selectedProfileId: profileId } } }
    },
    annotations: reviewedGrind ? { extras: { workflowSkin: { grindSize: reviewedGrind } } } : undefined
  } as ShotRecord;
}

describe("grind memory", () => {
  it("uses the newest shot with the same bag and profile", () => {
    const shots = [
      shot("old", "2026-11-01T10:00:00Z", "bag-1", "p1", "4.0"),
      shot("new", "2026-11-03T10:00:00Z", "bag-1", "p1", "5.2"),
      shot("other-profile", "2026-11-04T10:00:00Z", "bag-1", "p2", "9.0"),
      shot("other-bag", "2026-11-05T10:00:00Z", "bag-2", "p1", "7.0")
    ];
    expect(lastGrindForBagAndProfile(shots, "bag-1", "Espresso")).toBe("5.2");
  });

  it("prefers the grind set during review over the grind used during the shot", () => {
    const shots = [shot("a", "2026-11-03T10:00:00Z", "bag-1", "p1", "5.2", "5.4")];
    expect(lastGrindForBagAndProfile(shots, "bag-1", "Espresso")).toBe("5.4");
  });

  it("returns nothing when the pair was never brewed or a key is missing", () => {
    const shots = [shot("a", "2026-11-03T10:00:00Z", "bag-1", "p1", "5.2")];
    expect(lastGrindForBagAndProfile(shots, "bag-1", "Filter")).toBeUndefined();
    expect(lastGrindForBagAndProfile(shots, undefined, "Espresso")).toBeUndefined();
    expect(lastGrindForBagAndProfile(shots, "bag-1", undefined)).toBeUndefined();
  });

  it("identifies a shot's profile by its title, so copies of one profile share history", () => {
    expect(profileKeyForShot(shot("a", "2026-11-03T10:00:00Z", "bag-1", "p1"))).toBe("Espresso");
    const titleOnly = { id: "b", timestamp: "", workflow: { profile: { title: "Filter" } } } as ShotRecord;
    expect(profileKeyForShot(titleOnly)).toBe("Filter");
  });

  it("matches the same profile title under different profile ids", () => {
    const shots = [shot("a", "2026-11-03T10:00:00Z", "bag-1", "eb33", "45")];
    expect(lastGrindForBagAndProfile(shots, "bag-1", "Filter")).toBe("45");
  });
});
