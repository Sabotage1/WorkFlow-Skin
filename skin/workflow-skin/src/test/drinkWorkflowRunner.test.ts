import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineState, ProfileRecord, ShotRecord, Workflow } from "../api/types";
import { runDrinkWorkflow, type DrinkWorkflowRunnerApi } from "../lib/drinkWorkflowRunner";
import type { DrinkWorkflow, DrinkWorkflowRunState } from "../lib/drinkWorkflows";
import { workflowForSelectedProfile } from "../lib/profileWorkflow";

const profiles: ProfileRecord[] = [
  { id: "p1", profile: { title: "Classic", steps: [{ name: "Pour" }] } }
];

function runnerApi(modes: string[], shots: Array<ShotRecord | null> = []): DrinkWorkflowRunnerApi & {
  updateWorkflow: ReturnType<typeof vi.fn>;
  tareScale: ReturnType<typeof vi.fn>;
  requestMachineState: ReturnType<typeof vi.fn>;
} {
  let modeIndex = 0;
  let shotIndex = 0;
  let currentWorkflow: Workflow = {
    profile: profiles[0].profile,
    hotWaterData: { targetTemperature: 78, duration: 20, volume: 55, flow: 8 },
    steamSettings: { targetTemperature: 155, duration: 45, flow: 1.5, stopAtTemperature: 0 },
    context: { extras: { workflowSkin: { selectedProfileId: "p1" } } }
  };
  return {
    getWorkflow: vi.fn(async () => currentWorkflow),
    updateWorkflow: vi.fn(async (patch: Partial<Workflow>) => {
      currentWorkflow = { ...currentWorkflow, ...patch, context: { ...currentWorkflow.context, ...patch.context } };
      return currentWorkflow;
    }),
    getMachineState: vi.fn(async () => ({ connected: true, state: { state: modes[Math.min(modeIndex++, modes.length - 1)] } }) as MachineState),
    getLatestShot: vi.fn(async () => shots[Math.min(shotIndex++, Math.max(0, shots.length - 1))] ?? null),
    tareScale: vi.fn().mockResolvedValue(undefined),
    requestMachineState: vi.fn().mockResolvedValue(undefined)
  };
}

async function settle<T>(promise: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return promise;
}

describe("drink Work Flow runner", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("brews, tares between actions, then dispenses configured hot water", async () => {
    const oldShot = { id: "old", timestamp: "2026-01-01", workflow: {} } as ShotRecord;
    const newShot = { id: "new", timestamp: "2026-01-02", workflow: {}, stopReason: "targetWeight" } as ShotRecord;
    const api = runnerApi(["idle", "espresso", "idle", "idle", "hotWater", "idle"], [oldShot, newShot]);
    const workflow: DrinkWorkflow = {
      id: "americano",
      name: "Americano",
      steps: [
        { id: "brew", type: "brew", profileId: "p1" },
        { id: "water", type: "hotWater", volumeMl: 120, temperatureC: 82 }
      ]
    };
    const states: DrinkWorkflowRunState[] = [];
    const tareTimes: number[] = [];
    api.tareScale.mockImplementation(async () => { tareTimes.push(Date.now()); });

    await settle(runDrinkWorkflow({ api, workflow, profiles, profileWorkflows: { p1: { milkBased: false, steamTimers: {}, brewRecipe: { dose: 20, yield: 42 } } }, isCanceled: () => false, onState: (state) => states.push(state) }));

    expect(api.tareScale).toHaveBeenCalledTimes(4);
    expect(tareTimes[1] - tareTimes[0]).toBe(1000);
    expect(tareTimes[3] - tareTimes[2]).toBe(500);
    expect(api.requestMachineState.mock.calls.map(([state]) => state)).toEqual(["espresso", "hotWater"]);
    expect(api.updateWorkflow).toHaveBeenCalledWith(expect.objectContaining({ profile: profiles[0].profile, context: expect.objectContaining({ targetDoseWeight: 20, targetYield: 42 }) }));
    expect(api.updateWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      hotWaterData: { targetTemperature: 82, duration: 30, volume: 120, flow: 6 }
    }));
    const anotherProfile = { id: "p2", profile: { title: "Lever" } };
    const restored = workflowForSelectedProfile(await api.getWorkflow(), anotherProfile, undefined, [workflow]);
    expect(restored).toMatchObject({
      profile: anotherProfile.profile,
      hotWaterData: { targetTemperature: 78, duration: 20, volume: 55, flow: 8 },
      context: { extras: { workflowSkin: { selectedProfileId: "p2", drinkMachineDefaults: null } } }
    });
    expect(restored.steamSettings).toBeUndefined();
    expect(states[states.length - 1]).toMatchObject({ phase: "completed", currentStepIndex: 2 });
  });

  it("supports hot water before coffee", async () => {
    const oldShot = { id: "old", timestamp: "2026-01-01", workflow: {} } as ShotRecord;
    const newShot = { id: "new", timestamp: "2026-01-02", workflow: {}, stopReason: "machineEnded" } as ShotRecord;
    const api = runnerApi(["idle", "hotWater", "idle", "idle", "espresso", "idle"], [oldShot, newShot]);
    const workflow: DrinkWorkflow = {
      id: "long-black",
      name: "Long Black",
      steps: [
        { id: "water", type: "hotWater", volumeMl: 100, temperatureC: 80 },
        { id: "brew", type: "brew", profileId: "p1" }
      ]
    };

    await settle(runDrinkWorkflow({ api, workflow, profiles, isCanceled: () => false, onState: vi.fn() }));

    expect(api.requestMachineState.mock.calls.map(([state]) => state)).toEqual(["hotWater", "espresso"]);
    expect(api.tareScale).toHaveBeenCalledTimes(4);
  });

  it("skips the follow-up tare and machine start when canceled during the delay", async () => {
    const api = runnerApi(["idle"]);
    let canceled = false;
    const workflow: DrinkWorkflow = {
      id: "canceled-before-start",
      name: "Canceled",
      steps: [{ id: "water", type: "hotWater", volumeMl: 100, temperatureC: 80 }]
    };
    const run = runDrinkWorkflow({ api, workflow, profiles, isCanceled: () => canceled, onState: vi.fn() });
    const finished = expect(run).rejects.toThrow("Work Flow canceled.");
    await vi.advanceTimersByTimeAsync(250);
    expect(api.tareScale).toHaveBeenCalledTimes(1);
    canceled = true;
    await vi.runAllTimersAsync();
    await finished;
    expect(api.tareScale).toHaveBeenCalledTimes(1);
    expect(api.requestMachineState).not.toHaveBeenCalled();
  });

  it("applies steam settings and runs steam without requiring a scale tare", async () => {
    const api = runnerApi(["idle", "steam", "idle"]);
    const workflow: DrinkWorkflow = {
      id: "milk",
      name: "Milk Drink",
      steps: [{ id: "steam", type: "steam", durationSeconds: 35, temperatureC: 155 }]
    };

    await settle(runDrinkWorkflow({ api, workflow, profiles, isCanceled: () => false, onState: vi.fn() }));

    expect(api.updateWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      steamSettings: { targetTemperature: 155, duration: 35, flow: 0.8, stopAtTemperature: 0 }
    }));
    const completed = await api.getWorkflow();
    const changedSteamPower = { ...completed, steamSettings: { ...completed.steamSettings!, flow: 2 } };
    expect(workflowForSelectedProfile(changedSteamPower, profiles[0], undefined, [workflow]).steamSettings)
      .toEqual({ targetTemperature: 155, duration: 45, flow: 2, stopAtTemperature: 0 });
    expect(api.requestMachineState).toHaveBeenCalledWith("steam");
    expect(api.tareScale).not.toHaveBeenCalled();
  });

  it("uses the tared live scale to stop hot water at the requested amount", async () => {
    const api = runnerApi(["idle", "hotWater", "hotWater", "hotWater", "idle"]);
    const timestamp = new Date(Date.now()).toISOString();
    const snapshots = [
      { timestamp, weight: 0, weightFlow: 0 },
      { timestamp, weight: 118, weightFlow: 10 }
    ];
    let snapshotIndex = 0;
    const workflow: DrinkWorkflow = {
      id: "water-by-weight",
      name: "Water by Weight",
      steps: [{ id: "water", type: "hotWater", volumeMl: 120, temperatureC: 82 }]
    };

    await settle(
      runDrinkWorkflow({
        api,
        workflow,
        profiles,
        isCanceled: () => false,
        onState: vi.fn(),
        getScaleSnapshot: () => snapshots[Math.min(snapshotIndex++, snapshots.length - 1)]
      })
    );

    expect(api.requestMachineState.mock.calls.map(([state]) => state)).toEqual(["hotWater", "idle"]);
  });

  it("does not start the next action after an explicitly canceled brew", async () => {
    const oldShot = { id: "old", timestamp: "2026-01-01", workflow: {} } as ShotRecord;
    const canceledShot = { id: "new", timestamp: "2026-01-02", workflow: {}, stopReason: "appStop" } as ShotRecord;
    const api = runnerApi(["idle", "espresso", "idle"], [oldShot, canceledShot]);
    const workflow: DrinkWorkflow = {
      id: "canceled",
      name: "Canceled",
      steps: [
        { id: "brew", type: "brew", profileId: "p1" },
        { id: "water", type: "hotWater", volumeMl: 120, temperatureC: 80 }
      ]
    };

    const result = runDrinkWorkflow({ api, workflow, profiles, isCanceled: () => false, onState: vi.fn() });
    const rejection = expect(result).rejects.toThrow("appStop");
    await vi.runAllTimersAsync();
    await rejection;
    expect(api.requestMachineState).toHaveBeenCalledTimes(1);
  });
});
