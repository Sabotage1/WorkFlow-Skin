import type { ProfileRecord } from "../api/types";
import { isProfileShown, type SkinSettings } from "../state/skinSettings";
import type { PlanChoice } from "./companionPlan";

export function plannerOptions(settings: SkinSettings, records: ProfileRecord[]) {
  const profiles = records.filter((profile) => (!profile.visibility || profile.visibility === "visible") && isProfileShown(settings, profile.id));
  const profileIds = new Set(profiles.map(({ id }) => id));
  const combos = settings.combos
    .map((combo) => ({ ...combo, entries: combo.entries.filter(({ profileId }) => !profileId || profileIds.has(profileId)) }))
    .filter(({ entries }) => entries.length > 0);
  const workflows = settings.drinkWorkflows.filter(({ steps }) =>
    steps.every((step) => step.type !== "brew" || profileIds.has(step.profileId)));
  return { profiles, combos, workflows };
}

export function isPlannerChoiceShown(choice: PlanChoice, options: ReturnType<typeof plannerOptions>) {
  if (choice.kind === "profile") return options.profiles.some(({ id }) => id === choice.profileId);
  if (choice.kind === "combo") {
    return options.combos.some(({ id, entries }) => id === choice.comboId && entries.some((entry) => entry.id === choice.entryId));
  }
  return options.workflows.some(({ id }) => id === choice.workflowId);
}
