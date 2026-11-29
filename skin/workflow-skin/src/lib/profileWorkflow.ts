import type { JsonMap, ProfileRecord, Workflow } from "../api/types";
import type { ProfileWorkflowSettings } from "../state/skinSettings";

function isJsonMap(value: unknown): value is JsonMap {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function workflowForSelectedProfile(workflow: Workflow, profile: ProfileRecord, settings?: ProfileWorkflowSettings): Workflow {
  const extras = workflow.context?.extras ?? {};
  const workflowSkin = isJsonMap(extras.workflowSkin) ? extras.workflowSkin : {};
  return {
    profile: profile.profile,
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
