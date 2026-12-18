import type { JsonMap, Profile, ProfileRecord, Workflow } from "../api/types";
import type { ProfileWorkflowSettings } from "../state/skinSettings";
import { drinkDeviceResetPatch } from "./drinkWorkflowDeviceSettings";
import type { DrinkWorkflow } from "./drinkWorkflows";
import { MAX_STEP_TEMPERATURE, profileNumber } from "./profileEditor";

function isJsonMap(value: unknown): value is JsonMap {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

const roundTemperature = (value: number) => Math.round(value * 10) / 10;

/** The temperature of the first step, shown as the brew temperature. */
export function brewTemperature(profile?: Profile): number | undefined {
  const temperature = profileNumber(profile?.steps?.[0]?.temperature);
  return temperature === undefined ? undefined : roundTemperature(temperature);
}

export function temperatureOffsetFor(profile: Profile, temperature: number): number {
  return roundTemperature(temperature - (brewTemperature(profile) ?? temperature));
}

export function profileWithTemperatureOffset(profile: Profile, offset = 0): Profile {
  if (!offset || !profile.steps) return profile;
  return {
    ...profile,
    steps: profile.steps.map((step) => {
      const temperature = profileNumber(step.temperature);
      return temperature === undefined ? step
        : { ...step, temperature: Math.min(MAX_STEP_TEMPERATURE, Math.max(0, roundTemperature(temperature + offset))) };
    })
  };
}

export function workflowForSelectedProfile(workflow: Workflow, profile: ProfileRecord, settings?: ProfileWorkflowSettings,
  drinkWorkflows?: readonly DrinkWorkflow[]): Workflow {
  const reset = drinkWorkflows ? drinkDeviceResetPatch(workflow, drinkWorkflows) : {};
  const extras = reset.context?.extras ?? workflow.context?.extras ?? {};
  const workflowSkin = isJsonMap(extras.workflowSkin) ? extras.workflowSkin : {};
  return {
    ...reset,
    profile: profileWithTemperatureOffset(profile.profile, settings?.brewRecipe?.temperatureOffset),
    context: {
      ...workflow.context,
      ...(settings?.brewRecipe ? { targetDoseWeight: settings.brewRecipe.dose, targetYield: settings.brewRecipe.yield } : {}),
      extras: { ...extras, workflowSkin: { ...workflowSkin, selectedProfileId: profile.id } }
    }
  };
}

export function wifeModeRecipeSnapshot(workflow: Workflow) {
  const skin = workflow.context?.extras?.workflowSkin;
  if (!isJsonMap(skin)) return;
  const snapshot = skin.wifeModeRecipe;
  if (!isJsonMap(snapshot)) return;
  return {
    profileId: typeof snapshot.profileId === "string" ? snapshot.profileId : undefined,
    appliedProfileId: typeof snapshot.appliedProfileId === "string" ? snapshot.appliedProfileId : undefined,
    dose: typeof snapshot.dose === "number" && Number.isFinite(snapshot.dose) ? snapshot.dose : undefined,
    yield: typeof snapshot.yield === "number" && Number.isFinite(snapshot.yield) ? snapshot.yield : undefined
  };
}

export function withWifeModeRecipeSnapshot(workflow: Workflow, snapshot: JsonMap | null): Workflow {
  const extras = workflow.context?.extras ?? {};
  const workflowSkin = isJsonMap(extras.workflowSkin) ? extras.workflowSkin : {};
  return { ...workflow, context: { ...workflow.context, extras: { ...extras, workflowSkin: { ...workflowSkin, wifeModeRecipe: snapshot } } } };
}

export function workflowNeedsScale(workflow: Workflow): boolean {
  const beverage = workflow.profile?.beverage_type?.toLowerCase();
  if (beverage === "cleaning" || beverage === "calibrate") return false;
  const target = workflow.context?.targetYield ?? workflow.profile?.target_weight;
  return (typeof target === "number" && Number.isFinite(target) && target > 0) ||
    Boolean(workflow.profile?.steps?.some((step) => {
      const weight = step.weight;
      const value = typeof weight === "number" || typeof weight === "string" ? Number(weight) : 0;
      return Number.isFinite(value) && value > 0;
    }));
}
