import { useEffect, useRef } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import { createDrinkWorkflowId } from "../lib/drinkWorkflows";
import { isProfileShown, loadSkinSettings, replaceProfileIdInSettings, saveSkinSettings, SKIN_NAMESPACE } from "../state/skinSettings";

const changeKey = "companion-library-change";
export const companionRefreshMs = 5000;

export async function notifySharedLibraryChanged(api: ReaPrimeApi) {
  try {
    await api.putKv(SKIN_NAMESPACE, changeKey, createDrinkWorkflowId("library"));
  } catch {
    // The library write already succeeded. The tablet's regular refresh can still pick it up.
  }
}

export async function updateSharedProfilePicker(api: ReaPrimeApi, profileId: string, previousId?: string) {
  const settings = await loadSkinSettings(api);
  const next = previousId
    ? replaceProfileIdInSettings(settings, previousId, profileId)
    : isProfileShown(settings, profileId) ? settings : { ...settings, shownProfileIds: [...settings.shownProfileIds, profileId] };
  if (next !== settings) await saveSkinSettings(api, next);
}

export function useSharedLibraryUpdates(api: ReaPrimeApi, enabled: boolean, refresh: () => Promise<void>) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let checking = false;
    let lastChange: string | null = null;
    async function check() {
      if (!active || checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        const change = await api.getKv<string>(SKIN_NAMESPACE, changeKey);
        if (!active || typeof change !== "string" || change === lastChange) return;
        await refreshRef.current();
        lastChange = change;
      } catch {
        // Retry on reconnect or on the next check.
      } finally {
        checking = false;
      }
    }

    void check();
    const timer = window.setInterval(check, 2200);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [api, enabled]);
}
