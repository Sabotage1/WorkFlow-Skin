import type { ReaPrimeApi } from "../api/reaprime";
import type { ProfileRecord, ShotRecord } from "../api/types";
import { SKIN_NAMESPACE } from "../state/skinSettings";
import { latestCoffeeBag, type Bag } from "./bags";
import { drinkWorkflowDetailsFromShot, type DrinkWorkflow } from "./drinkWorkflows";
import { wifeModeRecipeSnapshot } from "./profileWorkflow";
import { selectedProfileIdFromWorkflow } from "./workflowRouting";

export interface PresetBagTarget {
  kind: "profile" | "workflow";
  id: string;
  profileTitle?: string;
}

export function profileBagTarget(profile: ProfileRecord): PresetBagTarget {
  return { kind: "profile", id: profile.id, profileTitle: profile.profile.title?.trim() };
}

export function workflowBagTarget(workflow: DrinkWorkflow, profiles: ProfileRecord[]): PresetBagTarget | undefined {
  const brew = workflow.steps.find((step) => step.type === "brew");
  if (!brew) return undefined;
  return { kind: "workflow", id: workflow.id, profileTitle: profiles.find((profile) => profile.id === brew.profileId)?.profile.title?.trim() };
}

export function presetBagKey(target: PresetBagTarget): string {
  return `preset-bag-${target.kind}-${target.id}`;
}

export function lastUsedPresetBag(target: PresetBagTarget, bags: Bag[], shots: ShotRecord[], profiles: ProfileRecord[]): Bag | undefined {
  const available = new Map(bags.map((bag) => [bag.id, bag]));
  let latest: { bag: Bag; timestamp: number } | undefined;
  for (const shot of shots) {
    const bagId = shot.workflow?.context?.beanBatchId;
    const bag = bagId ? available.get(bagId) : undefined;
    if (!bag) continue;
    const drink = drinkWorkflowDetailsFromShot(shot);
    if (target.kind === "workflow") {
      if (drink?.id !== target.id) continue;
    } else {
      if (drink || wifeModeRecipeSnapshot(shot.workflow)) continue;
      const id = selectedProfileIdFromWorkflow(shot.workflow, profiles);
      const knownProfile = id && profiles.some((profile) => profile.id === id);
      if (knownProfile ? id !== target.id : shot.workflow?.profile?.title?.trim() !== target.profileTitle) continue;
    }
    const timestamp = Date.parse(shot.timestamp);
    if (Number.isFinite(timestamp) && (!latest || timestamp > latest.timestamp)) latest = { bag, timestamp };
  }
  return latest?.bag;
}

export async function recallPresetBag(api: ReaPrimeApi, target: PresetBagTarget, bags: Bag[], shots: ShotRecord[],
  profiles: ProfileRecord[], currentBagId?: string, selectedBagId?: string): Promise<Bag | undefined> {
  if (!bags.length) return undefined;
  const saved = selectedBagId ?? await api.getKv<unknown>(SKIN_NAMESPACE, presetBagKey(target)).catch(() => undefined);
  const remembered = typeof saved === "string" ? bags.find((bag) => bag.id === saved) : undefined;
  if (remembered) return remembered;
  const recent = lastUsedPresetBag(target, bags, shots, profiles);
  if (recent) return recent;
  // The shared history view contains only the most recent shots across all
  // profiles. Search the saved profile's history if it is not represented there.
  if (target.profileTitle) {
    const history = await api.listShots({ profileTitle: target.profileTitle, limit: 100, order: "desc" }).catch(() => undefined);
    const savedShots = Array.isArray(history) ? history : history?.items;
    if (Array.isArray(savedShots)) {
      const previous = lastUsedPresetBag(target, bags, savedShots, profiles);
      if (previous) return previous;
    }
  }
  return latestCoffeeBag(bags, currentBagId);
}
