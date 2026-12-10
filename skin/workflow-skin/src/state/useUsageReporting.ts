import { useEffect, useRef, useState } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import {
  createUsageReportingSeed, monthlyUsageToken, normalizeUsageReportingSeed, USAGE_REPORTING_SETTINGS_KEY, USAGE_REPORTING_URL
} from "../lib/usageReporting";
import { SKIN_NAMESPACE } from "./skinSettings";

const RETRY_INTERVAL_MS = 60 * 60 * 1000;

type UsagePreference = { enabled: boolean; seed?: string };

async function readUsagePreference(api: ReaPrimeApi): Promise<UsagePreference> {
  const stored = await api.getKv<UsagePreference>(SKIN_NAMESPACE, USAGE_REPORTING_SETTINGS_KEY);
  const seed = normalizeUsageReportingSeed(stored?.seed);
  return { enabled: Boolean(seed && stored?.enabled === true), seed };
}

export function useUsageReporting(api: ReaPrimeApi) {
  const [preference, setPreference] = useState<UsagePreference>();
  const [saving, setSaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState("");
  const writePending = useRef(false);

  useEffect(() => {
    let active = true;
    void readUsagePreference(api).then(
      (stored) => { if (active) setPreference(stored); },
      () => { if (active) setPreference({ enabled: false }); }
    );
    return () => { active = false; };
  }, [api]);

  const setEnabled = async (enabled: boolean) => {
    if (!preference || writePending.current) return;
    writePending.current = true;
    setSaving(true);
    setError("");
    if (!enabled) setPaused(true);
    try {
      const seed = preference.seed ?? (enabled ? createUsageReportingSeed() : undefined);
      const next = { enabled, seed };
      await api.putKv(SKIN_NAMESPACE, USAGE_REPORTING_SETTINGS_KEY, next);
      setPreference(next);
      setPaused(false);
    } catch {
      setError("Could not save your usage preference. Try again.");
    } finally {
      writePending.current = false;
      setSaving(false);
    }
  };

  const seed = preference?.enabled && !paused ? preference.seed : undefined;
  useEffect(() => {
    if (!seed || !globalThis.crypto?.subtle) return;

    const controller = new AbortController();
    let acceptedMonth: string | undefined;
    let lastAttempt: { month: string; at: number } | undefined;
    let pending = false;

    async function reportIfActive() {
      if (!seed || pending || controller.signal.aborted || document.visibilityState === "hidden" || !navigator.onLine) return;
      const now = new Date();
      const month = now.toISOString().slice(0, 7);
      if (acceptedMonth === month || (lastAttempt?.month === month && now.getTime() - lastAttempt.at < RETRY_INTERVAL_MS)) return;

      lastAttempt = { month, at: now.getTime() };
      pending = true;
      try {
        const stored = await readUsagePreference(api);
        if (!stored.enabled || stored.seed !== seed || controller.signal.aborted) return;
        const token = await monthlyUsageToken(seed, month);
        if (controller.signal.aborted) return;
        const response = await fetch(USAGE_REPORTING_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ month, token }),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: controller.signal
        });
        if (response.status === 204) acceptedMonth = month;
      } catch {
        // Reporting is optional and must never interrupt brewing or settings.
      } finally {
        pending = false;
      }
    }

    const checkUsage = () => { void reportIfActive(); };
    checkUsage();
    const timer = window.setInterval(checkUsage, RETRY_INTERVAL_MS);
    window.addEventListener("online", checkUsage);
    document.addEventListener("visibilitychange", checkUsage);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("online", checkUsage);
      document.removeEventListener("visibilitychange", checkUsage);
    };
  }, [api, seed]);

  return {
    enabled: preference?.enabled === true,
    disabled: !preference || saving || (!preference.enabled && !globalThis.crypto?.subtle),
    error,
    setEnabled
  };
}
