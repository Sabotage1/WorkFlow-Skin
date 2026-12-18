import type { HotWaterData, JsonMap, SteamSettings, Workflow } from "../api/types";
import { hotWaterSafetyDurationSeconds, type DrinkWorkflow, type HotWaterWorkflowStep, type SteamWorkflowStep } from "./drinkWorkflows";

type DeviceSettings = Pick<Workflow, "hotWaterData" | "steamSettings">;
type DeviceStep = HotWaterWorkflowStep | SteamWorkflowStep;

const HOT_WATER_DEFAULTS: HotWaterData = { targetTemperature: 75, duration: 30, volume: 50, flow: 10 };
const STEAM_DEFAULTS: SteamSettings = { targetTemperature: 150, duration: 50, flow: 0.8, stopAtTemperature: 0 };

function record(value: unknown): JsonMap {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonMap : {};
}

function savedNumbers<T extends object>(value: unknown, fields: T): T | undefined {
  const source = record(value);
  const keys = Object.keys(fields);
  if (!keys.every((key) => typeof source[key] === "number" && Number.isFinite(source[key]))) return undefined;
  return Object.fromEntries(keys.map((key) => [key, source[key]])) as T;
}

function deviceSettingsForStep(step: DeviceStep): DeviceSettings {
  if (step.type === "hotWater") {
    return { hotWaterData: {
      targetTemperature: step.temperatureC,
      duration: hotWaterSafetyDurationSeconds(step.volumeMl),
      volume: step.volumeMl,
      flow: 6
    } };
  }
  return { steamSettings: { ...STEAM_DEFAULTS, targetTemperature: step.temperatureC, duration: step.durationSeconds } };
}

function matchesSettings(current: object | undefined, expected: object | undefined): boolean {
  return Boolean(current && expected && Object.entries(expected).every(([key, value]) => record(current)[key] === value));
}

function defaultsToRestore(workflow: Workflow, drinkWorkflows: readonly DrinkWorkflow[]): DeviceSettings {
  const skin = record(workflow.context?.extras?.workflowSkin);
  if ("drinkMachineDefaults" in skin) {
    const defaults = record(skin.drinkMachineDefaults);
    return {
      hotWaterData: savedNumbers(defaults.hotWaterData, HOT_WATER_DEFAULTS),
      steamSettings: savedNumbers(defaults.steamSettings, STEAM_DEFAULTS)
    };
  }

  // Older builds left no marker. Only reset settings that match a saved
  // Work Flow step, so unrelated machine settings still carry over.
  const legacy = drinkWorkflows.flatMap(({ steps }) => steps)
    .filter((step): step is DeviceStep => step.type !== "brew").map(deviceSettingsForStep);
  return {
    hotWaterData: legacy.some(({ hotWaterData }) => matchesSettings(workflow.hotWaterData, hotWaterData)) ? HOT_WATER_DEFAULTS : undefined,
    steamSettings: legacy.some(({ steamSettings }) => matchesSettings(workflow.steamSettings, steamSettings)) ? STEAM_DEFAULTS : undefined
  };
}

export function temporaryDrinkDeviceSettings(workflow: Workflow, step: DeviceStep, drinkWorkflows: readonly DrinkWorkflow[]): Partial<Workflow> {
  const defaults = defaultsToRestore(workflow, drinkWorkflows);
  const extras = workflow.context?.extras ?? {};
  const hotWaterData = defaults.hotWaterData ?? (step.type === "hotWater" ? workflow.hotWaterData ?? HOT_WATER_DEFAULTS : undefined);
  const steamSettings = defaults.steamSettings ?? (step.type === "steam" ? workflow.steamSettings ?? STEAM_DEFAULTS : undefined);
  return {
    ...deviceSettingsForStep(step),
    context: { extras: { ...extras, workflowSkin: { ...record(extras.workflowSkin), drinkMachineDefaults: {
      ...(hotWaterData && { hotWaterData }),
      ...(steamSettings && { steamSettings: { ...steamSettings, stopAtTemperature: steamSettings.stopAtTemperature ?? 0 } })
    } } } }
  };
}

export function drinkDeviceResetPatch(workflow: Workflow, drinkWorkflows: readonly DrinkWorkflow[]): Partial<Workflow> {
  const { hotWaterData, steamSettings } = defaultsToRestore(workflow, drinkWorkflows);
  if (!hotWaterData && !steamSettings) return {};
  const extras = workflow.context?.extras ?? {};
  const currentSteamFlow = workflow.steamSettings?.flow;
  const preserveSteamFlow = currentSteamFlow !== undefined && currentSteamFlow !== STEAM_DEFAULTS.flow;
  return {
    ...(hotWaterData && { hotWaterData }),
    ...(steamSettings && { steamSettings: { ...steamSettings, flow: preserveSteamFlow ? currentSteamFlow : steamSettings.flow } }),
    context: { extras: { ...extras, workflowSkin: { ...record(extras.workflowSkin), drinkMachineDefaults: null } } }
  };
}
