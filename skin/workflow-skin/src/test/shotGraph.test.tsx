import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ShotSnapshot } from "../api/types";
import { shotStages } from "../lib/shotStages";
import { ShotGraph } from "../components/ShotGraph";

function getByTextContent(text: string) {
  return screen.getByText((_content, element) => element?.tagName.toLowerCase() === "text" && element.textContent === text);
}

function queryByTextContent(text: string) {
  return screen.queryByText((_content, element) => element?.tagName.toLowerCase() === "text" && element.textContent === text);
}

describe("ShotGraph", () => {
  it("uses brewing substates for the x-axis instead of post-shot samples", () => {
    const measurements: ShotSnapshot[] = [
      {
        machine: { timestamp: "2026-06-18T10:00:00.000Z", pressure: 1, state: { state: "espresso", substate: "preinfusion" } },
        scale: { timestamp: "2026-06-18T10:00:00.000Z" }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:12.000Z", pressure: 8, flow: 1.4, state: { state: "espresso", substate: "pouring" } },
        scale: { timestamp: "2026-06-18T10:00:12.000Z", weightFlow: 1.3 }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:23.000Z", pressure: 7, flow: 1.2, state: { state: "espresso", substate: "pouring" } },
        scale: { timestamp: "2026-06-18T10:00:23.000Z", weightFlow: 1.1 }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:31.600Z", pressure: 0, flow: 0, state: { state: "idle", substate: "idle" } },
        scale: { timestamp: "2026-06-18T10:00:31.600Z", weightFlow: 0 }
      }
    ];

    render(<ShotGraph measurements={measurements} />);

    expect(getByTextContent("23s")).toBeInTheDocument();
    expect(queryByTextContent("31.6s")).not.toBeInTheDocument();
  });

  it("uses timestamps instead of scale timer values", () => {
    const measurements: ShotSnapshot[] = [
      {
        machine: { timestamp: "2026-06-18T10:00:00.000Z", pressure: 1, flow: 0.1, state: { state: "espresso", substate: "preinfusion" } },
        scale: { timestamp: "2026-06-18T10:00:00.000Z", timerValue: 0 }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:23.000Z", pressure: 8, flow: 1.4, state: { state: "espresso", substate: "pouring" } },
        scale: { timestamp: "2026-06-18T10:00:23.000Z", timerValue: 25000 }
      }
    ];

    render(<ShotGraph measurements={measurements} />);

    expect(getByTextContent("23s")).toBeInTheDocument();
    expect(queryByTextContent("25s")).not.toBeInTheDocument();
  });

  it("falls back to the active brew window when substates are not present", () => {
    const measurements: ShotSnapshot[] = [
      {
        machine: { timestamp: "2026-06-18T10:00:00.000Z", pressure: 0.2, flow: 0 },
        scale: { timestamp: "2026-06-18T10:00:00.000Z", weightFlow: 0 }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:01.000Z", pressure: 2, flow: 0.4 },
        scale: { timestamp: "2026-06-18T10:00:01.000Z", weightFlow: 0.3 }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:24.000Z", pressure: 7, flow: 1.2 },
        scale: { timestamp: "2026-06-18T10:00:24.000Z", weightFlow: 1.1 }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:32.600Z", pressure: 0.1, flow: 0 },
        scale: { timestamp: "2026-06-18T10:00:32.600Z", weightFlow: 0 }
      }
    ];

    render(<ShotGraph measurements={measurements} />);

    expect(getByTextContent("23s")).toBeInTheDocument();
    expect(queryByTextContent("32.6s")).not.toBeInTheDocument();
  });

  it("separates recorded frames even in the same substate and inspects actual unscaled readings", () => {
    const measurements: ShotSnapshot[] = [
      { machine: { profileFrame: 0, pressure: 4, flow: 1, groupTemperature: 92, state: { substate: "pouring" } }, scale: { weight: 2 } },
      { machine: { profileFrame: 0, pressure: 8, flow: 2, groupTemperature: 94, state: { substate: "pouring" } }, scale: { weight: 10 } },
      { machine: { profileFrame: 0, pressure: 5, flow: 1, groupTemperature: 93, state: { substate: "pouring" } }, scale: { weight: 12 } },
      { machine: { profileFrame: 1, pressure: 3, flow: 1, mixTemperature: 95, state: { substate: "pouring" } }, scale: { weight: 14 } },
      { machine: { profileFrame: 1, pressure: 6, flow: 4, groupTemperature: 93, state: { substate: "pouring" } }, scale: { weight: 24 } },
      { machine: { profileFrame: 2, pressure: 10, state: { substate: "idle" } } }
    ];
    expect(shotStages(measurements)).toEqual([
      { label: "Step 1", start: 0, peaks: { pressure: 8, flow: 2, groupTemperature: 94, yield: 12 } },
      { label: "Step 2", start: 1.5, peaks: { pressure: 6, flow: 4, groupTemperature: 93, mixTemperature: 95, yield: 24 } }
    ]);
    const { container } = render(<ShotGraph measurements={measurements} interactive showYield />);
    const summaries = screen.getByLabelText("Recorded step maximums");
    expect(summaries).toHaveTextContent("Step 1 max");
    expect(summaries).toHaveTextContent("8.0 bar");
    expect(summaries).toHaveTextContent("Step 2 max");
    expect(summaries).toHaveTextContent("6.0 bar");
    expect(container.querySelectorAll(".shot-graph-stage-boundary line")).toHaveLength(1);
    const graph = screen.getByRole("img", { name: "Shot pressure graph" });
    fireEvent.keyDown(graph, { key: "End" });
    const sample = screen.getByLabelText("Selected graph sample");
    expect(within(sample).getByText("2.0s")).toBeInTheDocument();
    expect(sample).toHaveTextContent("6.0 bar");
    expect(sample).toHaveTextContent("93.0 °C");
    expect(sample).toHaveTextContent("24.0 g");
    expect(container.querySelector(".shot-graph-crosshair")).toBeInTheDocument();
    fireEvent.keyDown(graph, { key: "Home" });
    expect(sample).toHaveTextContent("4.0 bar");
  });

  it("clips negative scale flow and every series to the plot frame", () => {
    const measurements: ShotSnapshot[] = [
      {
        machine: { timestamp: "2026-06-18T10:00:00.000Z", pressure: 1, state: { state: "espresso", substate: "preinfusion" } },
        scale: { timestamp: "2026-06-18T10:00:00.000Z", weightFlow: -12 }
      },
      {
        machine: { timestamp: "2026-06-18T10:00:20.000Z", pressure: 8, state: { state: "espresso", substate: "pouring" } },
        scale: { timestamp: "2026-06-18T10:00:20.000Z", weightFlow: 1.4 }
      }
    ];

    const { container } = render(<ShotGraph measurements={measurements} />);

    expect(container.querySelector("clipPath#shot-graph-plot-clip rect")).toBeInTheDocument();
    expect(container.querySelector(".shot-graph-series-clip")).toHaveAttribute("clip-path", "url(#shot-graph-plot-clip)");
    expect(container.querySelector("path.weightFlow")?.getAttribute("d")).toContain("370.0");
  });
});
