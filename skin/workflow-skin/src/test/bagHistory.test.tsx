import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BagHistory } from "../components/BagHistory";
import type { ShotRecord } from "../api/types";
import type { Bag } from "../lib/bags";

const bag = { id: "bag-1", beanId: "bean-1", name: "Aji", roaster: "Jera" } as unknown as Bag;
const shot = {
  id: "shot-1",
  timestamp: "2026-12-07T09:00:00Z",
  workflow: { profile: { title: "Adaptive v3" }, context: { beanBatchId: "bag-1", grinderSetting: "44", targetDoseWeight: 20 } },
  annotations: { actualDoseWeight: 20, actualYield: 37.6 },
} as unknown as ShotRecord;

describe("BagHistory brew rows", () => {
  it("shows grind, dose to yield, for every shot", async () => {
    render(<BagHistory bag={bag} loadBrews={vi.fn().mockResolvedValue({ items: [shot], nextOffset: null })} loadGrinds={vi.fn().mockResolvedValue([])} />);

    await waitFor(() => expect(screen.getByText("Adaptive v3")).toBeInTheDocument());
    expect(screen.getByText(/Grind 44 · 20 g → 37\.6 g/)).toBeInTheDocument();
  });

  it("shows a dash for a missing grind or dose", async () => {
    const bare = { ...shot, id: "shot-2", workflow: { profile: { title: "Espresso" }, context: { beanBatchId: "bag-1" } }, annotations: {} } as unknown as ShotRecord;
    render(<BagHistory bag={bag} loadBrews={vi.fn().mockResolvedValue({ items: [bare], nextOffset: null })} loadGrinds={vi.fn().mockResolvedValue([])} />);

    await waitFor(() => expect(screen.getByText("Espresso")).toBeInTheDocument());
    expect(screen.getByText(/Grind — · — g → — g/)).toBeInTheDocument();
  });
});
