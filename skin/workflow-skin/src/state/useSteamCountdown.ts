import { useEffect, useRef, useState } from "react";
import { DEFAULT_STEAM_TIMERS, type SteamTimers } from "./skinSettings";
import type { SteamTiming } from "./useSteamTiming";

type CountdownRun = { duration: number; offset: number };

function steamElapsedMs(timing: SteamTiming | undefined, now: number) {
  if (!timing) return 0;
  return timing.elapsedMs + (timing.flowingSince === null ? 0 : Math.max(0, now - timing.flowingSince));
}

export function useSteamCountdown({ timers, timing, active, autoArm, onExpire }: {
  timers: SteamTimers;
  timing?: SteamTiming;
  active: boolean;
  autoArm: boolean;
  onExpire: () => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string>();
  const presetKey = selectedKey && typeof timers[selectedKey] === "number" ? selectedKey
    : timers.medium ? "medium" : Object.keys(timers)[0] ?? "medium";
  const presetSeconds = timers[presetKey] ?? DEFAULT_STEAM_TIMERS.medium;
  const [run, setRun] = useState<CountdownRun>();
  const expiredRef = useRef<CountdownRun | undefined>(undefined);
  const wasActiveRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const [clock, setClock] = useState(() => performance.now());

  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = active;
    if (!active && wasActive) setRun(undefined);
    if (active && !wasActive && autoArm) {
      setRun((current) => current ?? { duration: presetSeconds, offset: 0 });
    }
  }, [active, autoArm, presetSeconds]);

  useEffect(() => {
    if (!run || !active || !timing || timing.flowingSince === null) return;
    let timer: number;
    const update = () => {
      const now = performance.now();
      setClock(now);
      const left = run.duration * 1000 - (steamElapsedMs(timing, now) - run.offset);
      if (left <= 0) {
        if (expiredRef.current !== run) {
          expiredRef.current = run;
          onExpireRef.current();
        }
        return;
      }
      timer = window.setTimeout(update, Math.max(1, left % 1000 || 1000));
    };
    update();
    return () => window.clearTimeout(timer);
  }, [active, run, timing]);

  const arm = (seconds = presetSeconds) => {
    const now = performance.now();
    setClock(now);
    setRun({ duration: seconds, offset: steamElapsedMs(timing, now) });
  };
  const select = (key: string, startCountdown = false) => {
    setSelectedKey(key);
    const duration = timers[key];
    if (duration === undefined) return;
    // A running countdown keeps the time already steamed; only the length changes.
    if (run) setRun({ ...run, duration });
    // Starting from the popup mid-steam counts the time already steamed, not just from now.
    else if (startCountdown) setRun({ duration, offset: active ? 0 : steamElapsedMs(timing, performance.now()) });
  };
  const elapsed = Math.max(0, steamElapsedMs(timing, clock) - (run?.offset ?? 0));
  const remaining = run ? Math.max(0, Math.ceil(run.duration - elapsed / 1000)) : presetSeconds;

  return {
    presetKey,
    remaining,
    armed: Boolean(run),
    arm,
    disarm: () => setRun(undefined),
    select,
    reset: () => { if (run) arm(); }
  };
}

export type SteamCountdown = ReturnType<typeof useSteamCountdown>;
