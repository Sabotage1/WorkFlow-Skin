import type { ProfileRecord, ShotRecord, Workflow } from "../api/types";
import { selectedProfileIdFromWorkflow } from "./workflowRouting";
import { grindSizeFromShot, shotContext } from "./shotStats";

/**
 * Profile identity for grind memory: the profile title. Profile ids differ between
 * copies of the same profile (library, preset, imported), so the id would split history.
 */
export function profileKeyForWorkflow(workflow: Workflow | undefined, profiles: ProfileRecord[]): string | undefined {
  const id = selectedProfileIdFromWorkflow(workflow, profiles);
  const title = workflow?.profile?.title || profiles.find((profile) => profile.id === id)?.profile?.title;
  return title?.trim() || id || undefined;
}

export function profileKeyForShot(shot: ShotRecord): string | undefined {
  return shot.workflow?.profile?.title?.trim() || undefined;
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
