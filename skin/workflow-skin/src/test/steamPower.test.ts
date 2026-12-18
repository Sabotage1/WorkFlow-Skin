import { describe, expect, it } from "vitest";
import { STEAM_POWER_LEVELS, steamPowerForFlow } from "../lib/steamPower";

describe("steamPowerForFlow", () => {
  it("matches every level to its own flow", () => {
    for (const level of STEAM_POWER_LEVELS) expect(steamPowerForFlow(level.flow)).toBe(level);
  });

  it("picks the closest level for flows set elsewhere", () => {
    expect(steamPowerForFlow(0.8)?.level).toBe(2);
    expect(steamPowerForFlow(0.1)?.level).toBe(1);
    expect(steamPowerForFlow(5)?.level).toBe(5);
  });

  it("selects nothing without a usable flow", () => {
    for (const flow of [undefined, null, 0, -1, Number.NaN]) expect(steamPowerForFlow(flow)).toBeUndefined();
  });
});
