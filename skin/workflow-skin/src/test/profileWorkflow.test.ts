import { describe, expect, it } from "vitest";
import { brewTemperature, profileWithTemperatureOffset, temperatureOffsetFor, workflowForSelectedProfile } from "../lib/profileWorkflow";

const profile = { title: "Lever", tank_temperature: 0, steps: [{ name: "Fill", temperature: 92 }, { name: "Hold", temperature: "91.5" }, { name: "Pour" }] };

describe("recipe temperature", () => {
  it("moves every step by the same amount without changing the profile", () => {
    const offset = temperatureOffsetFor(profile, 90.5);
    expect(offset).toBe(-1.5);
    expect(profileWithTemperatureOffset(profile, offset).steps).toEqual([
      { name: "Fill", temperature: 90.5 }, { name: "Hold", temperature: 90 }, { name: "Pour" }
    ]);
    expect(brewTemperature(profile)).toBe(92);
  });

  it("applies the saved offset when the profile is selected", () => {
    const settings = { milkBased: false, steamTimers: {} as never, brewRecipe: { dose: 18, yield: 36, temperatureOffset: 1 } };
    const record = { id: "p1", profile };
    expect(brewTemperature(workflowForSelectedProfile({}, record, settings).profile)).toBe(93);
    expect(workflowForSelectedProfile({}, record).profile).toBe(profile);
  });
});
