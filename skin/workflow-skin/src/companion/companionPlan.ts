import type { ReaPrimeApi } from "../api/reaprime";
import { createDrinkWorkflowId } from "../lib/drinkWorkflows";
import { SKIN_NAMESPACE } from "../state/skinSettings";

export type PlanChoice =
  | { kind: "profile"; profileId: string; bagId?: string }
  | { kind: "combo"; comboId: string; entryId: string }
  | { kind: "workflow"; workflowId: string };

export interface CompanionPlan {
  id: string;
  choice: PlanChoice;
  source?: "profile-save"; // Legacy beta.4 save requests
}

export interface CompanionPlanResult {
  id: string;
  status: "ready" | "error";
  message: string;
}

const planKey = "companion-shot-plan";
const resultKey = "companion-shot-plan-result";

const isId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 256;

function validChoice(choice: PlanChoice | null | undefined): boolean {
  if (choice?.kind === "profile") return isId(choice.profileId) && (choice.bagId === undefined || isId(choice.bagId));
  if (choice?.kind === "combo") return isId(choice.comboId) && isId(choice.entryId);
  if (choice?.kind === "workflow") return isId(choice.workflowId);
  return false;
}

export async function readPlan(api: ReaPrimeApi) {
  const plan = await api.getKv<CompanionPlan>(SKIN_NAMESPACE, planKey);
  return isId(plan?.id) && validChoice(plan?.choice) ? plan : null;
}

export function readPlanResult(api: ReaPrimeApi) {
  return api.getKv<CompanionPlanResult>(SKIN_NAMESPACE, resultKey);
}

export async function submitPlan(api: ReaPrimeApi, choice: PlanChoice) {
  if (!validChoice(choice)) throw new Error("Choose a recipe to send.");
  const plan = { id: createDrinkWorkflowId("plan"), choice };
  await api.putKv(SKIN_NAMESPACE, planKey, plan);
  return plan;
}

export function recordPlanResult(api: ReaPrimeApi, result: CompanionPlanResult) {
  return api.putKv(SKIN_NAMESPACE, resultKey, result);
}
