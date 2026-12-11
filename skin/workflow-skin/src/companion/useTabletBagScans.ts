import { useEffect } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import { getGeminiBagKey, readBagLabels } from "../api/geminiBagScan";
import { cropFrontLabel } from "../lib/bagPhotos";
import { announceScanner, createScanIdentity, GEMINI_SETUP_REMINDER, nextPhoneBagScan, type PhoneScanResult } from "./phoneScanRelay";

export function useTabletBagScans(api: ReaPrimeApi, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const tablet = createScanIdentity();
    const controller = new AbortController();
    let busy = false;
    let announcing = false;
    let announcedAt = 0;
    let announcedReady: boolean | undefined;

    async function updateStatus(configured: boolean) {
      if (announcing || (announcedReady === configured && Date.now() - announcedAt < 8000)) return;
      announcing = true;
      try {
        await announceScanner(api, tablet.publicKey, configured);
        announcedReady = configured;
        announcedAt = Date.now();
      } catch {
        // Publish the scanner status when Decaid reconnects.
      } finally {
        announcing = false;
      }
    }

    async function processRequest(configured: boolean) {
      if (busy || controller.signal.aborted || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const job = await nextPhoneBagScan(api, tablet, configured);
        if (!job || controller.signal.aborted || job.expiresAt <= Date.now()) return;
        let result: PhoneScanResult;
        try {
          const key = getGeminiBagKey();
          if (!key) throw new Error(GEMINI_SETUP_REMINDER);
          const { front, back } = job.photos;
          const label = await readBagLabels(key, front, back, controller.signal);
          const photo = label.frontLabelBox
            ? await cropFrontLabel(front, label.frontLabelBox).catch(() => undefined) : undefined;
          result = { fields: label.fields, ...(photo ? { photo } : {}) };
        } catch (error) {
          result = { error: error instanceof Error ? error.message : "Gemini could not read the bag." };
        }
        if (!controller.signal.aborted && job.expiresAt > Date.now()) await job.respond(result);
      } catch {
        // A request that has not been claimed can be picked up when Decaid reconnects.
      } finally {
        busy = false;
      }
    }

    let lastCleanupAt = 0;
    const check = () => {
      if (controller.signal.aborted || document.visibilityState === "hidden") return;
      const configured = Boolean(getGeminiBagKey());
      void updateStatus(configured);
      if (busy || (!configured && Date.now() - lastCleanupAt < 8000)) return;
      lastCleanupAt = Date.now();
      void processRequest(configured);
    };

    check();
    const timer = window.setInterval(check, 1500);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [api, enabled]);
}
