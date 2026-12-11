import type { Workflow } from "../api/types";
import { profileNumber } from "../lib/profileEditor";

function positive(value: unknown): number | undefined {
  const number = profileNumber(value);
  return number !== undefined && number > 0 ? number : undefined;
}

export function liveShotTarget(workflow: Workflow | undefined, hasScale: boolean) {
  if (!workflow?.profile) return;
  const { profile, context } = workflow;
  const weight = positive(context?.targetYield ?? profile.target_weight);
  const volume = positive(context?.targetWaterVolume ?? profile.target_volume);

  if (hasScale && weight !== undefined) return { value: weight, unit: "g", label: "Stop by weight" };
  if (volume !== undefined) return { value: volume, unit: "mL", label: hasScale ? "Profile volume" : "Stop by volume" };
  if (weight !== undefined) return { value: weight, unit: "g", label: "Weight target · scale unavailable" };

  const lastStep = profile.steps?.slice(-1)[0];
  const finalWeight = positive(lastStep?.weight);
  if (finalWeight !== undefined && hasScale) return { value: finalWeight, unit: "g", label: "Final step weight" };

  const times = profile.steps?.map((step) => positive(step.seconds));
  if (times?.length && times.every((time) => time !== undefined)) {
    return { value: times.reduce((sum, time) => sum + time, 0), unit: "s", label: "Profile time limit" };
  }
}
