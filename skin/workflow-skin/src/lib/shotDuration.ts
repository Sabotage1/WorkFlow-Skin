import { useEffect, useState } from "react";
import type { ShotRecord } from "../api/types";
import { shotStats } from "./shotStats";

/**
 * Shot lists don't include measurements, so their durations are unknown. This loads
 * the full record for a shot once and keeps the duration, so every row can show it.
 */
type ShotLoader = (id: string) => Promise<ShotRecord>;
const caches = new WeakMap<ShotLoader, Map<string, Promise<number | null>>>();
const MAX_CONCURRENT_LOADS = 4;

export function shotDurationSeconds(id: string, loadShot: ShotLoader): Promise<number | null> {
  let cache = caches.get(loadShot);
  if (!cache) {
    cache = new Map();
    caches.set(loadShot, cache);
  }
  let pending = cache.get(id);
  if (!pending) {
    const loaderCache = cache;
    pending = Promise.resolve().then(() => loadShot(id))
      .then((shot) => shotStats(shot).durationSeconds)
      .catch(() => null)
      .then((duration) => {
        // A recent shot may still be saving, and failed requests must be retryable.
        if (duration === null) loaderCache.delete(id);
        return duration;
      });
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
    const ids = missing.split(",");
    let next = 0;
    const loadNext = async () => {
      while (alive && next < ids.length) {
        const id = ids[next++];
        const seconds = await shotDurationSeconds(id, loadShot);
        if (alive && seconds !== null) setDurations((current) => ({ ...current, [id]: seconds }));
      }
    };
    for (let index = 0; index < Math.min(MAX_CONCURRENT_LOADS, ids.length); index++) void loadNext();
    return () => { alive = false; };
  }, [missing, loadShot]);

  return durations;
}
