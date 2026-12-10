import { useEffect, useState } from "react";

export type SteamTiming = {
  elapsedMs: number;
  flowingSince: number | null;
};

export function useSteamTiming(active: boolean, flowing: boolean) {
  const [timing, setTiming] = useState<SteamTiming>();

  useEffect(() => {
    const now = performance.now();
    setTiming((current) => {
      if (!active) return undefined;
      if (!current) return { elapsedMs: 0, flowingSince: flowing ? now : null };
      if (flowing && current.flowingSince === null) return { ...current, flowingSince: now };
      if (!flowing && current.flowingSince !== null) {
        return { elapsedMs: current.elapsedMs + now - current.flowingSince, flowingSince: null };
      }
      return current;
    });
  }, [active, flowing]);

  return active ? timing : undefined;
}
