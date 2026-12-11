import { useEffect, useRef } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import { readPlan, readPlanResult, recordPlanResult, type CompanionPlan, type CompanionPlanResult } from "./companionPlan";

export function useTabletPlans(
  api: ReaPrimeApi,
  enabled: boolean,
  prepare: (plan: CompanionPlan) => Promise<string | undefined>
) {
  const prepareRef = useRef(prepare);
  prepareRef.current = prepare;
  const outstandingResult = useRef<CompanionPlanResult | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let checking = false;
    let settledId: string | undefined;

    async function check() {
      if (stopped || checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        if (outstandingResult.current) {
          await recordPlanResult(api, outstandingResult.current);
          settledId = outstandingResult.current.id;
          outstandingResult.current = null;
        }
        const plan = await readPlan(api);
        if (stopped || !plan || plan.id === settledId) return;
        const previous = await readPlanResult(api);
        if (stopped) return;
        if (previous?.id === plan.id) {
          settledId = plan.id;
          return;
        }
        if (plan.source === "profile-save") {
          outstandingResult.current = { id: plan.id, status: "error", message: "Profile saved in the library. Select it in Planner when you want to brew." };
        } else {
          try {
            const message = await prepareRef.current(plan);
            if (message) outstandingResult.current = { id: plan.id, status: "ready", message };
          } catch (error) {
            outstandingResult.current = { id: plan.id, status: "error", message: error instanceof Error ? error.message : String(error) };
          }
        }
        if (outstandingResult.current) {
          await recordPlanResult(api, outstandingResult.current);
          settledId = plan.id;
          outstandingResult.current = null;
        }
      } catch {
        // Retry the read or acknowledgement when Decaid is reachable again.
      } finally {
        checking = false;
      }
    }

    const timer = window.setInterval(() => void check(), 2200);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [api, enabled]);
}
