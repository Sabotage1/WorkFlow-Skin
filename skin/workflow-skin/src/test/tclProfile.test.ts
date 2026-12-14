import { describe, expect, it } from "vitest";
import { importEditorProfile, profileForSave, validateEditorProfile } from "../lib/profileEditor";
import { parseTclProfile } from "../lib/tclProfile";

describe("Decent TCL profile import", () => {
  it("preserves advanced steps, limits, exits and stop targets", () => {
    const profile = parseTclProfile(`
# A Decent profile export
profile_title {Afternoon {bloom}}
author Test Author
profile_notes {Keep the first phase short.}
settings_profile_type settings_2c
advanced_shot {
  {name {Wet the puck} pump flow flow 4 temperature 90 seconds 8 exit_if 1 exit_type pressure_over exit_pressure_over 2.5}
  {name Pour pump pressure pressure 8 temperature 92 seconds 24 transition smooth max_flow_or_pressure 3 max_flow_or_pressure_range 0.5}
}
final_desired_shot_weight 0
final_desired_shot_weight_advanced 36
final_desired_shot_volume_advanced 60
final_desired_shot_volume_advanced_count_start 1
`);
    expect(profile).toMatchObject({
      title: "Afternoon {bloom}", author: "Test Author", target_weight: 36, target_volume: 60, target_volume_count_start: 1,
      steps: [
        { name: "Wet the puck", flow: 4, exit: { type: "pressure", condition: "over", value: 2.5 } },
        { name: "Pour", pressure: 8, transition: "smooth", limiter: { value: 3, range: 0.5 } }
      ]
    });
    expect(validateEditorProfile(profileForSave(importEditorProfile(profile)))).toBeNull();
  });

  it.each([
    ["settings_2a", "pressure", "espresso_pressure", "pressure_end", [4, 8, 8, 6], 2],
    ["settings_profile_flow", "flow", "flow_profile_hold", "flow_profile_decline", [4, 8, 6], 1]
  ])("expands a legacy %s profile into brew steps", (type, pump, hold, decline, targets, countStart) => {
    const profile = parseTclProfile(`
profile_title {Simple legacy profile}
settings_profile_type ${type}
advanced_shot {}
espresso_temperature 92
preinfusion_time 8
preinfusion_flow_rate 4
preinfusion_stop_pressure 3
espresso_hold_time 10
espresso_decline_time 15
${hold} 8
${decline} 6
final_desired_shot_weight 36
`);
    expect(profile.target_volume_count_start).toBe(countStart);
    expect(profile.steps?.map((step) => step[String(step.pump)])).toEqual(targets);
    expect(profile.steps?.slice(-1)[0]).toMatchObject({ pump, transition: "smooth", seconds: 15 });
    expect(validateEditorProfile(profileForSave(importEditorProfile(profile)))).toBeNull();
  });

  it("rejects an invalid numeric value instead of creating a partial recipe", () => {
    expect(() => parseTclProfile(`
profile_title Broken
advanced_shot {{name Pour pump pressure pressure [invalid] temperature 92 seconds 10}}
`)).toThrow(/invalid value for pressure/i);
  });
});
