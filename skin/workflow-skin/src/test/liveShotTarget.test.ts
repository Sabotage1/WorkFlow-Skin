import { describe, expect, it } from "vitest";
import { liveShotTarget } from "../companion/liveShotTarget";

describe("companion live shot target", () => {
  const profile = { target_weight: 38, target_volume: 55, steps: [{ seconds: 8 }, { seconds: 24 }] };

  it("uses the active workflow's weight recipe with a scale", () => {
    expect(liveShotTarget({ profile, context: { targetYield: 42 } }, true)).toEqual({
      value: 42, unit: "g", label: "Stop by weight"
    });
  });

  it("shows the volume fallback when the scale is unavailable", () => {
    expect(liveShotTarget({ profile, context: { targetYield: 42 } }, false)).toEqual({
      value: 55, unit: "mL", label: "Stop by volume"
    });
  });

  it("honors explicit zero overrides and shows the profile time limit", () => {
    expect(liveShotTarget({ profile, context: { targetYield: 0, targetWaterVolume: 0 } }, true)).toEqual({
      value: 32, unit: "s", label: "Profile time limit"
    });
  });
});
