import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSteamCountdown } from "../state/useSteamCountdown";

const timers = { small: 20, medium: 30, large: 40 };

describe("useSteamCountdown", () => {
  it("starting a preset mid-steam counts the time already steamed", () => {
    const { result } = renderHook(() => useSteamCountdown({
      timers, active: true, autoArm: false, onExpire: vi.fn(),
      timing: { elapsedMs: 10_000, flowingSince: null } as any,
    }));

    act(() => result.current.select("medium", true));
    expect(result.current.armed).toBe(true);
    expect(result.current.remaining).toBe(20);
  });

  it("changing the preset of a running countdown keeps the time already steamed", () => {
    const { result } = renderHook(() => useSteamCountdown({
      timers, active: true, autoArm: false, onExpire: vi.fn(),
      timing: { elapsedMs: 10_000, flowingSince: null } as any,
    }));

    act(() => result.current.select("small", true));
    expect(result.current.remaining).toBe(10);
    act(() => result.current.select("medium"));
    expect(result.current.remaining).toBe(20);
  });
});
