import type { ProfileRecord, ShotRecord, Workflow } from "../api/types";
import { selectedProfileIdFromWorkflow } from "./workflowRouting";
import { grindSizeFromShot, shotContext } from "./shotStats";

/** Profile identity used for grind memory: the selected profile id, else its title. */
export function profileKeyForWorkflow(workflow: Workflow | undefined, profiles: ProfileRecord[]): string | undefined {
  return selectedProfileIdFromWorkflow(workflow, profiles) || workflow?.profile?.title || undefined;
}

export function profileKeyForShot(shot: ShotRecord): string | undefined {
  const selected = (shotContext(shot)?.extras?.workflowSkin as { selectedProfileId?: string } | undefined)?.selectedProfileId;
  return selected || shot.workflow?.profile?.title || undefined;
}

/** Grind of the newest shot with this bag and profile, if any. */
export function lastGrindForBagAndProfile(shots: ShotRecord[], bagId: string | undefined, profileKey: string | undefined): string | undefined {
  if (!bagId || !profileKey) return undefined;
  const matching = shots
    .filter((shot) => shotContext(shot)?.beanBatchId === bagId && profileKeyForShot(shot) === profileKey)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  for (const shot of matching) {
    const grind = grindSizeFromShot(shot)?.trim();
    if (grind) return grind;
  }
  return undefined;
}
