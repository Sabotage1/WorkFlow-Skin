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

describe("shot durations in bag history", () => {
  it("loads the full shot for its duration when the list has none", async () => {
    const full = { ...shot, measurements: [
      { machine: { timestamp: "2026-12-27T09:00:00Z", state: { state: "espresso" } } },
      { machine: { timestamp: "2026-12-27T09:00:42.200Z", state: { state: "espresso" } } },
    ] } as unknown as ShotRecord;
    const loadShot = vi.fn().mockResolvedValue(full);

    render(<BagHistory bag={bag} loadBrews={vi.fn().mockResolvedValue({ items: [shot], nextOffset: null })}
      loadGrinds={vi.fn().mockResolvedValue([])} loadShot={loadShot} />);

    await waitFor(() => expect(screen.getByText(/Grind 44 · 20 g → 37\.6 g \(42\.2 s\)/)).toBeInTheDocument());
    expect(loadShot).toHaveBeenCalledWith("shot-dur-1");
  });

  it("caches a shot's duration so it is fetched once", async () => {
    const loadShot = vi.fn().mockResolvedValue({ ...shot, id: "shot-cache-1", measurements: [] });
    await shotDurationSeconds("shot-cache-1", loadShot);
    await shotDurationSeconds("shot-cache-1", loadShot);
    expect(loadShot).toHaveBeenCalledTimes(1);
  });
});
