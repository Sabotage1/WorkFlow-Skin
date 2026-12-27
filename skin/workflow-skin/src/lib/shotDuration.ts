import { useEffect, useState } from "react";
import type { ShotRecord } from "../api/types";
import { shotStats } from "./shotStats";

/**
 * Shot lists don't include measurements, so their durations are unknown. This loads
 * the full record for a shot once and keeps the duration, so every row can show it.
 */
const cache = new Map<string, Promise<number | null>>();

export function shotDurationSeconds(id: string, loadShot: (id: string) => Promise<ShotRecord>): Promise<number | null> {
  let pending = cache.get(id);
  if (!pending) {
    pending = loadShot(id).then((shot) => shotStats(shot).durationSeconds).catch(() => null);
    cache.set(id, pending);
  }
  return pending;
}

/** Durations for shots whose list record has none. Missing values stay null. */
export function useShotDurations(shots: ShotRecord[], loadShot?: (id: string) => Promise<ShotRecord>): Record<string, number | null> {
  const [durations, setDurations] = useState<Record<string, number | null>>({});
  const missing = shots.filter((shot) => shotStats(shot).durationSeconds === null).map((shot) => shot.id).join(",");

  useEffect(() => {
    if (!loadShot || !missing) return;
    let alive = true;
    for (const id of missing.split(",")) {
      void shotDurationSeconds(id, loadShot).then((seconds) => {
        if (alive) setDurations((current) => ({ ...current, [id]: seconds }));
      });
    }
    return () => { alive = false; };
  }, [missing, loadShot]);

  return durations;
}
