import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BagHistory } from "../components/BagHistory";
import { shotDurationSeconds } from "../lib/shotDuration";
import type { ShotRecord } from "../api/types";
import type { Bag } from "../lib/bags";

const bag = { id: "bag-1", beanId: "bean-1", name: "Aji", roaster: "Jera" } as unknown as Bag;
const shot = {
  id: "shot-dur-1",
  timestamp: "2026-12-27T09:00:00Z",
  workflow: { profile: { title: "Adaptive v3" }, context: { beanBatchId: "bag-1", grinderSetting: "44", targetDoseWeight: 20 } },
  annotations: { actualDoseWeight: 20, actualYield: 37.6 },
} as unknown as ShotRecord;
const fullShot = { ...shot, measurements: [
  { machine: { timestamp: "2026-12-27T09:00:00Z", state: { state: "espresso", substate: "pouring" } } },
  { machine: { timestamp: "2026-12-27T09:00:42.200Z", state: { state: "espresso", substate: "pouring" } } },
] } as unknown as ShotRecord;

describe("shot durations in bag history", () => {
  it("loads the full shot for its duration when the list has none", async () => {
    const loadShot = vi.fn().mockResolvedValue(fullShot);

    render(<BagHistory bag={bag} loadBrews={vi.fn().mockResolvedValue({ items: [shot], nextOffset: null })}
      loadGrinds={vi.fn().mockResolvedValue([])} loadShot={loadShot} />);

    await waitFor(() => expect(screen.getByText(/Grind 44 · 20 g → 37\.6 g \(42\.2 s\)/)).toBeInTheDocument());
    expect(loadShot).toHaveBeenCalledWith("shot-dur-1");
  });

  it("caches a shot's duration so it is fetched once", async () => {
    const loadShot = vi.fn().mockResolvedValue(fullShot);
    expect(await Promise.all([shotDurationSeconds("shot-cache-1", loadShot), shotDurationSeconds("shot-cache-1", loadShot)])).toEqual([42.2, 42.2]);
    expect(await shotDurationSeconds("shot-cache-1", loadShot)).toBe(42.2);
    expect(loadShot).toHaveBeenCalledTimes(1);
  });

  it("retries when a request fails or the shot is not yet fully saved", async () => {
    const loadShot = vi.fn().mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(shot).mockResolvedValue(fullShot);
    expect(await shotDurationSeconds(shot.id, loadShot)).toBeNull();
    expect(await shotDurationSeconds(shot.id, loadShot)).toBeNull();
    expect(await shotDurationSeconds(shot.id, loadShot)).toBe(42.2);
    expect(await shotDurationSeconds(shot.id, loadShot)).toBe(42.2);
    expect(loadShot).toHaveBeenCalledTimes(3);
  });

  it("limits simultaneous requests when loading a long bag history", async () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ ...shot, id: `bag-shot-${index}` }));
    let active = 0;
    let peak = 0;
    const loadShot = vi.fn(async (id: string) => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      return { ...fullShot, id };
    });
    render(<BagHistory bag={bag} loadBrews={vi.fn().mockResolvedValue({ items: rows, nextOffset: null })} loadShot={loadShot} />);
    await waitFor(() => expect(screen.getAllByText(/42\.2 s/)).toHaveLength(50));
    expect(peak).toBeLessThanOrEqual(4);
    expect(loadShot).toHaveBeenCalledTimes(50);
  });
});
