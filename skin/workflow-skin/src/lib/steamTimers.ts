import { MAX_STEAM_TIMERS, type SteamTimers } from "../state/skinSettings";

const defaultTimerLabels: Record<string, string> = { small: "Small jug", medium: "Medium jug", large: "Large jug" };

export type SteamTimerPreset = { key: string; label: string; seconds: number };

export function steamTimerLabel(key: string): string {
  return defaultTimerLabels[key] ??
    (key.replace(/[-_]+/g, " ").trim().replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) || "Timer");
}

export function normalizeTimerSeconds(value: number): number {
  return Number.isFinite(value) && value >= 1 ? Math.round(value) : 1;
}

export function steamTimerPresets(timers: SteamTimers): SteamTimerPreset[] {
  return Object.entries(timers).filter(([key]) => key.trim()).slice(0, MAX_STEAM_TIMERS)
    .map(([key, seconds]) => ({ key, label: steamTimerLabel(key), seconds: normalizeTimerSeconds(seconds) }));
}

export function formatSteamTime(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
