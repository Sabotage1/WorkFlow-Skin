import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import type { Grinder, SensorListItem, ShotRecord } from "../api/types";
import type { Bag } from "../lib/bags";
import { ReviewPage } from "../pages/ReviewPage";
import { defaultSkinSettings } from "../state/skinSettings";

const appMocks = vi.hoisted(() => ({
  data: null as null | {
    api: unknown;
    profiles: unknown[];
    workflow: Record<string, unknown>;
    beans: unknown[];
    batches: unknown[];
    bags: unknown[];
    grinders: unknown[];
    devices: unknown[];
    sensors: SensorListItem[];
    shots: ShotRecord[];
    settings: typeof defaultSkinSettings;
    error: string | null;
    refresh: ReturnType<typeof vi.fn>;
    persistSettings: ReturnType<typeof vi.fn>;
  },
  executeSensor: vi.fn(),
  getShot: vi.fn(),
  updateShot: vi.fn()
}));

vi.mock("../api/reaprime", () => ({
  apiBaseUrl: () => "http://machine:8080",
  apiWebSocketBaseUrl: () => "ws://machine:8080",
  ReaPrimeApi: class {
    executeSensor = appMocks.executeSensor;
    getShot = appMocks.getShot;
    updateShot = appMocks.updateShot;
  }
}));

vi.mock("../state/useReaData", () => ({
  useReaData: () => appMocks.data
}));

const shot: ShotRecord = {
  id: "s1",
  timestamp: "2026-06-09T10:00:00Z",
  workflow: { context: { targetDoseWeight: 18, beanBatchId: "batch-1" } },
  annotations: { actualYield: 40 },
  measurements: []
};

const r2Sensor: SensorListItem = {
  id: "sensor-r2",
  info: {
    name: "DiFluid R2",
    vendor: "DiFluid",
    data: [{ key: "tds", type: "number", unit: "%" }],
    commands: [{ id: "measure" }]
  }
};

const nextShot: ShotRecord = {
  id: "s2",
  timestamp: "2026-06-09T10:05:00Z",
  workflow: { context: { targetDoseWeight: 20, beanBatchId: "batch-1" } },
  annotations: { actualYield: 42, drinkTds: 8.1 },
  measurements: []
};

const grinders: Grinder[] = [
  { id: "g1", model: "EK43" },
  { id: "g2", model: "ZP6" }
];

const reviewBags: Bag[] = [
  { id: "batch-1", beanId: "bean-1", roaster: "Pilot", bean: "Halo", process: "Washed", roastDate: "2026-06-01" },
  { id: "batch-2", beanId: "bean-2", name: "Correct bag", roaster: "April", bean: "Nansebo", process: "Natural", roastDate: "2026-06-02" }
];

function appData(overrides: Partial<NonNullable<typeof appMocks.data>> = {}) {
  return {
    api: {},
    profiles: [],
    workflow: {},
    beans: [],
    batches: [],
    bags: [],
    grinders: [],
    devices: overrides.sensors?.map((sensor) => ({ id: sensor.id, name: sensor.info.name, type: "sensor", state: "connected" })) ?? [],
    sensors: [],
    shots: [shot],
    settings: defaultSkinSettings,
    error: null,
    refresh: vi.fn(),
    persistSettings: vi.fn(),
    ...overrides
  };
}

afterEach(() => {
  delete globalThis.__WORKFLOW_SKIN_ENABLE_TEST_LOGS__;
  vi.restoreAllMocks();
  appMocks.data = null;
  appMocks.executeSensor.mockReset();
  appMocks.getShot.mockReset();
  appMocks.updateShot.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ReviewPage", () => {
  it("calculates and saves manual TDS/EY", async () => {
    const onSave = vi.fn();
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        onSaveAnnotations={onSave}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );
    await userEvent.clear(screen.getByLabelText("TDS"));
    await userEvent.type(screen.getByLabelText("TDS"), "9.5");
    await userEvent.click(screen.getByRole("button", { name: /Save Review/i }));
    expect(onSave).toHaveBeenCalledWith("s1", expect.objectContaining({ drinkTds: 9.5, drinkEy: 21.11 }));
  });

  it("saves a corrected bag from the review page when the brew page had the wrong bag", async () => {
    const onSave = vi.fn();
    const onSaveShotBag = vi.fn();
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        bags={reviewBags}
        onSaveAnnotations={onSave}
        onSaveShotBag={onSaveShotBag}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "Shot bag: Pilot Halo" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: /^Correct bag/ }));
    await userEvent.click(screen.getByRole("button", { name: /Save Review/i }));

    expect(onSaveShotBag).toHaveBeenCalledWith("s1", "batch-2");
    expect(onSave).toHaveBeenCalledWith("s1", expect.objectContaining({ actualYield: 40 }));
  });

  it("prefers the grinder saved on the shot before the default grinder", () => {
    render(
      <ReviewPage
        shot={{
          ...shot,
          workflow: { context: { targetDoseWeight: 18, beanBatchId: "batch-1", grinderId: "g2" } },
          annotations: { ...shot.annotations, extras: { workflowSkin: { grinderId: "g1", grindSize: "4.8" } } }
        }}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        grinders={grinders}
        defaultGrinderId="g2"
      />
    );

    expect(screen.getByLabelText("Grinder")).toHaveValue("g1");
    expect(screen.getByLabelText("Grind size")).toHaveValue("4.8");
  });

  it("shares the review shot after saving the latest review annotations", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onRecommendShot = vi.fn();
    render(
      <ReviewPage
        shot={{
          ...shot,
          workflow: { context: { targetDoseWeight: 18, beanBatchId: "batch-1", grinderId: "g1" } },
          measurements: [{ machine: { timestamp: "2026-06-09T10:00:31Z", pressure: 8 }, scale: { weight: 40 } }]
        }}
        previousShots={[]}
        onSaveAnnotations={onSave}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        grinders={grinders}
        onRecommendShot={onRecommendShot}
      />
    );

    await userEvent.clear(screen.getByLabelText("TDS"));
    await userEvent.type(screen.getByLabelText("TDS"), "9.5");
    await userEvent.clear(screen.getByLabelText("Grind size"));
    await userEvent.type(screen.getByLabelText("Grind size"), "4.6");
    await userEvent.clear(screen.getByLabelText("Tasting Notes"));
    await userEvent.type(screen.getByLabelText("Tasting Notes"), "Sweet and clean");
    fireEvent.change(screen.getByLabelText("Taste rating"), { target: { value: "9" } });
    if (!screen.getByText("Sharing", { selector: "summary" }).closest("details")?.open) fireEvent.click(screen.getByText("Sharing", { selector: "summary" }));
    await userEvent.click(screen.getByRole("button", { name: "Share recommendation" }));

    expect(onSave).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({
        drinkTds: 9.5,
        drinkEy: 21.11,
        enjoyment: 9,
        espressoNotes: "Sweet and clean",
        extras: expect.objectContaining({
          workflowSkin: expect.objectContaining({ grinderId: "g1", grinderModel: "EK43", grindSize: "4.6" })
        })
      })
    );
    expect(onRecommendShot).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "s1",
        annotations: expect.objectContaining({
          drinkTds: 9.5,
          drinkEy: 21.11,
          espressoNotes: "Sweet and clean"
        })
      })
    );
  });

  it("does not show the old live graph return button", () => {
    const onBackToGraph = vi.fn();
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        onBackToGraph={onBackToGraph}
      />
    );

    expect(screen.queryByRole("button", { name: "Back to graph" })).not.toBeInTheDocument();
    expect(onBackToGraph).not.toHaveBeenCalled();
  });

  it("shows last shot details and same-bag comparison from previous shots", () => {
    const currentShot: ShotRecord = {
      ...shot,
      annotations: {
        actualDoseWeight: 18,
        actualYield: 40,
        drinkTds: 9,
        drinkEy: 20,
        extras: { workflowSkin: { grindSize: "7.2" } }
      },
      measurements: [
        { machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 2, flow: 1 }, scale: { weight: 5 } },
        { machine: { timestamp: "2026-06-09T10:00:28.000Z", pressure: 9.129, flow: 2 }, scale: { weight: 40 } }
      ]
    };
    const previousSameBag: ShotRecord[] = [
      {
        id: "same-1",
        timestamp: "2026-06-09T09:55:00Z",
        workflow: { context: { beanBatchId: "batch-1" } },
        annotations: { actualYield: 38, drinkTds: 8.8, drinkEy: 18.1, extras: { workflowSkin: { grindSize: "7.0" } } },
        measurements: [
          { machine: { timestamp: "2026-06-09T09:55:00.000Z", pressure: 2, flow: 1 } },
          { machine: { timestamp: "2026-06-09T09:55:27.000Z", pressure: 8, flow: 2 } }
        ]
      },
      {
        id: "same-2",
        timestamp: "2026-06-09T09:45:00Z",
        workflow: { context: { beanBatchId: "batch-1" } },
        annotations: { actualYield: 39, drinkTds: 8.9, drinkEy: 18.3, extras: { workflowSkin: { grindSize: "7.1" } } },
        measurements: [
          { machine: { timestamp: "2026-06-09T09:45:00.000Z", pressure: 2, flow: 1 } },
          { machine: { timestamp: "2026-06-09T09:45:29.000Z", pressure: 8.5, flow: 2.1 } }
        ]
      },
      {
        id: "other-bag",
        timestamp: "2026-06-09T09:35:00Z",
        workflow: { context: { beanBatchId: "batch-2" } },
        annotations: { actualYield: 50, drinkTds: 12, drinkEy: 30 },
        measurements: []
      }
    ];

    const { container } = render(
      <ReviewPage
        shot={currentShot}
        previousShots={previousSameBag}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    expect(screen.getByRole("img", { name: "Shot pressure graph" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Last Shot Details" })).toBeInTheDocument();
    expect(screen.getByText("Measurements and R2", { selector: "summary" })).toBeInTheDocument();
    expect(screen.getByText("Duration: 28s")).toBeInTheDocument();
    expect(screen.getByText("Yield: 40 g")).toBeInTheDocument();
    expect(screen.getByText("TDS: 9%")).toBeInTheDocument();
    expect(screen.getByText("Current EY: 20%")).toBeInTheDocument();
    expect(screen.getByText("Grind: 7.2")).toBeInTheDocument();
    expect(screen.getByText("Peak pressure: 9.13 bar")).toBeInTheDocument();
    expect(screen.getByText("Same Bag Comparison", { selector: "summary" })).toBeInTheDocument();
    expect(screen.getByText("Previous same-bag shots: 2")).toBeInTheDocument();
    expect(screen.getByText("Avg yield: 38.5 g")).toBeInTheDocument();
    expect(screen.getByText("Avg TDS: 8.85%")).toBeInTheDocument();
    expect(screen.getByText("Avg EY: 18.2%")).toBeInTheDocument();
    expect(screen.getByText("Avg duration: 28s")).toBeInTheDocument();
    expect(screen.getByText("Grinds: 7.0, 7.1")).toBeInTheDocument();
    expect(screen.queryByText("50 g")).not.toBeInTheDocument();

    const summary = screen.getByRole("heading", { name: "Last Shot Details" });
    const measurements = screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")!;
    const comparison = screen.getByText("Same Bag Comparison", { selector: "summary" }).closest("details")!;
    expect(measurements).not.toHaveAttribute("open");
    expect(comparison).not.toHaveAttribute("open");
    expect(summary.compareDocumentPosition(measurements) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("starts on the latest shot and scrubs through previous same-bag shot details", () => {
    const currentShot: ShotRecord = {
      ...shot,
      workflow: { profile: { title: "Blooming profile" }, context: { ...shot.workflow.context } },
      annotations: {
        actualDoseWeight: 18,
        actualYield: 40,
        drinkTds: 9,
        drinkEy: 20,
        extras: { workflowSkin: { grindSize: "7.2" } }
      },
      measurements: [
        { machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 2, flow: 1 }, scale: { weight: 5 } },
        { machine: { timestamp: "2026-06-09T10:00:28.000Z", pressure: 9, flow: 2 }, scale: { weight: 40 } }
      ]
    };
    const previousShot: ShotRecord = {
      id: "same-1",
      timestamp: "2026-06-09T09:55:00Z",
      workflow: { profile: { title: "Turbo milk profile" }, context: { beanBatchId: "batch-1" } },
      annotations: { actualYield: 38, drinkTds: 8.8, drinkEy: 18.1, extras: { workflowSkin: { grindSize: "7.0" } } },
      measurements: [
        { machine: { timestamp: "2026-06-09T09:55:00.000Z", pressure: 2, flow: 1 } },
        { machine: { timestamp: "2026-06-09T09:55:27.000Z", pressure: 8, flow: 2 } }
      ]
    };

    render(
      <ReviewPage
        shot={currentShot}
        previousShots={[previousShot]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    expect(screen.getByText("Selected shot: Latest shot")).toBeInTheDocument();
    expect(screen.getByText("Yield: 40 g")).toBeInTheDocument();
    const reviewCard = screen.getByRole("heading", { name: "Shot Review" }).closest("section")!;
    expect(within(reviewCard).getByText("Blooming profile")).toHaveClass("review-profile-title");

    fireEvent.change(screen.getByLabelText("Shot scrubber"), { target: { value: "1" } });

    expect(screen.getByText("Selected shot: 2026-06-09 09:55")).toBeInTheDocument();
    expect(within(reviewCard).getByText("Turbo milk profile")).toHaveClass("review-profile-title");
    expect(screen.getByText("Duration: 27s")).toBeInTheDocument();
    expect(screen.getByText("Yield: 38 g")).toBeInTheDocument();
    expect(screen.getByText("TDS: 8.8%")).toBeInTheDocument();
    expect(screen.getByText("Current EY: 18.1%")).toBeInTheDocument();
    expect(screen.getByText("Grind: 7.0")).toBeInTheDocument();
  });

  it("shows Loading Graph until the scrubbed previous shot graph is loaded", async () => {
    const currentShot: ShotRecord = {
      ...shot,
      measurements: [{ machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 7 } }]
    };
    const previousSummary: ShotRecord = {
      id: "same-1",
      timestamp: "2026-06-09T09:55:00Z",
      workflow: { context: { beanBatchId: "batch-1" } },
      annotations: { actualYield: 38, drinkTds: 8.8, drinkEy: 18.1 },
      measurements: []
    };
    const previousFull: ShotRecord = {
      ...previousSummary,
      measurements: [
        { machine: { timestamp: "2026-06-09T09:55:00.000Z", pressure: 2, flow: 1 } },
        { machine: { timestamp: "2026-06-09T09:55:27.000Z", pressure: 8, flow: 2 } }
      ]
    };
    let resolveLoadShot: (shot: ShotRecord | null) => void = () => undefined;
    const onLoadShot = vi.fn(
      () =>
        new Promise<ShotRecord | null>((resolve) => {
          resolveLoadShot = resolve;
        })
    );

    render(
      <ReviewPage
        shot={currentShot}
        previousShots={[previousSummary]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        onLoadShot={onLoadShot}
      />
    );

    expect(screen.queryByText("Flow")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Shot scrubber"), { target: { value: "1" } });

    await waitFor(() => expect(onLoadShot).toHaveBeenCalledWith("same-1"));
    expect(screen.getByText("Loading Graph")).toBeInTheDocument();
    expect(screen.queryByText("Flow")).not.toBeInTheDocument();

    await act(async () => {
      resolveLoadShot(previousFull);
    });

    expect(await within(screen.getByRole("img", { name: "Shot pressure graph" })).findByText("Flow")).toBeInTheDocument();
    expect(screen.getByText("Duration: 27s")).toBeInTheDocument();
  });

  it("refreshes the latest shot when the opening graph is only a partial live capture", async () => {
    const partialShot: ShotRecord = {
      ...shot,
      measurements: [
        { machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 2, flow: 1 } },
        { machine: { timestamp: "2026-06-09T10:00:09.000Z", pressure: 8, flow: 2 }, scale: { weight: 22 } }
      ]
    };
    const fullShot: ShotRecord = {
      ...partialShot,
      measurements: [
        { machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 2, flow: 1 } },
        { machine: { timestamp: "2026-06-09T10:00:09.000Z", pressure: 8, flow: 2 }, scale: { weight: 22 } },
        { machine: { timestamp: "2026-06-09T10:00:18.000Z", pressure: 7, flow: 1.8 }, scale: { weight: 36 } }
      ]
    };
    const onLoadShot = vi.fn().mockResolvedValue(fullShot);

    render(
      <ReviewPage
        shot={partialShot}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        onLoadShot={onLoadShot}
      />
    );

    expect(screen.getByText("Duration: 9s")).toBeInTheDocument();
    await waitFor(() => expect(onLoadShot).toHaveBeenCalledWith("s1"));
    expect(await screen.findByText("Duration: 18s")).toBeInTheDocument();
    expect(screen.queryByText("Duration: 9s")).not.toBeInTheDocument();
  });

  it("refreshes the selected graph after saving review fields", async () => {
    const currentShot: ShotRecord = {
      ...shot,
      measurements: [
        { machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 2, flow: 1 } },
        { machine: { timestamp: "2026-06-09T10:00:28.000Z", pressure: 4, flow: 2 } }
      ]
    };
    const refreshedShot: ShotRecord = {
      ...currentShot,
      measurements: [
        { machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 2, flow: 1 } },
        { machine: { timestamp: "2026-06-09T10:00:30.000Z", pressure: 9, flow: 2 }, scale: { weight: 42 } }
      ]
    };
    let resolveReload: (shot: ShotRecord | null) => void = () => undefined;
    const onLoadShot = vi.fn(
      () =>
        new Promise<ShotRecord | null>((resolve) => {
          resolveReload = resolve;
        })
    );
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <ReviewPage
        shot={currentShot}
        previousShots={[]}
        onSaveAnnotations={onSave}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        onLoadShot={onLoadShot}
      />
    );

    expect(screen.getByText("Peak pressure: 4.00 bar")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Save Review/i }));

    await waitFor(() => expect(onLoadShot).toHaveBeenCalledWith("s1"));
    expect(screen.getByText("Loading Graph")).toBeInTheDocument();

    await act(async () => {
      resolveReload(refreshedShot);
    });

    expect(await screen.findByText("Peak pressure: 9.00 bar")).toBeInTheDocument();
    expect(screen.getByText("Duration: 30s")).toBeInTheDocument();
  });

  it("preserves unrelated annotation extras when saving review fields", async () => {
    const onSave = vi.fn();
    render(
      <ReviewPage
        shot={{
          ...shot,
          annotations: {
            actualYield: 40,
            extras: {
              visualizer: { id: "vis-1" },
              workflowSkin: { grinderModel: "EK43", grindSize: "7.0" }
            }
          }
        }}
        previousShots={[]}
        onSaveAnnotations={onSave}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    await userEvent.clear(screen.getByLabelText("Grind size"));
    await userEvent.type(screen.getByLabelText("Grind size"), "7.5");
    await userEvent.click(screen.getByRole("button", { name: /Save Review/i }));

    expect(onSave).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({
        extras: {
          visualizer: { id: "vis-1" },
          workflowSkin: { grinderModel: "EK43", grindSize: "7.5" }
        }
      })
    );
  });

  it("saves taste rating and marks a ten as a golden shot", async () => {
    const onSave = vi.fn();
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        onSaveAnnotations={onSave}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "Taste" })).toBeInTheDocument();
    const tasteScore = screen.getByText("7/10");
    const tasteField = tasteScore.closest(".taste-slider-field")!;
    const tasteSlider = screen.getByRole("slider", { name: "Taste rating" });
    expect(tasteScore).toHaveClass("taste-score", "green");
    expect(tasteScore.closest(".taste-slider-shell")).toBeNull();
    expect(tasteField.querySelector(".taste-slider-shell")).toContainElement(tasteSlider);
    expect(tasteField.lastElementChild).toBe(tasteScore);

    fireEvent.change(tasteSlider, { target: { value: "10" } });

    expect(screen.getByRole("slider", { name: "Taste rating" })).toHaveClass("gold");
    expect(screen.getByText("10/10 🔥")).toHaveClass("taste-score", "gold");
    await userEvent.click(screen.getByRole("button", { name: /Save Review/i }));

    expect(onSave).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({
        enjoyment: 10,
        extras: expect.objectContaining({
          workflowSkin: expect.objectContaining({ goldenShot: true })
        })
      })
    );
  });

  it("uses the shot grinder before falling back to the default grinder and saves it with the review", async () => {
    const onSave = vi.fn();
    const { unmount } = render(
      <ReviewPage
        shot={{ ...shot, workflow: { context: { ...shot.workflow.context, grinderId: "g1", grinderModel: "EK43" } } }}
        previousShots={[]}
        onSaveAnnotations={onSave}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        grinders={grinders}
        defaultGrinderId="g2"
      />
    );

    expect(screen.getByLabelText("Grinder")).toHaveValue("g1");
    await userEvent.click(screen.getByRole("button", { name: /Save Review/i }));

    expect(onSave).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({
        extras: expect.objectContaining({
          workflowSkin: expect.objectContaining({ grinderId: "g1", grinderModel: "EK43" })
        })
      })
    );

    unmount();
    render(
      <ReviewPage
        shot={{ ...shot, id: "s-default", workflow: { context: { targetDoseWeight: 18, beanBatchId: "batch-1" } } }}
        previousShots={[]}
        onSaveAnnotations={onSave}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        grinders={grinders}
        defaultGrinderId="g2"
      />
    );

    expect(screen.getByLabelText("Grinder")).toHaveValue("g2");
  });

  it.each(["", "unavailable"])("uses the default grinder when the shot context grinder is %j", (grinderId) => {
    render(<ReviewPage shot={{ ...shot, workflow: { context: { ...shot.workflow.context, grinderId } } }}
      previousShots={[]} r2Sensor={null} onReadR2={vi.fn()} grinders={grinders} defaultGrinderId="g2" />);
    expect(screen.getByLabelText("Grinder")).toHaveValue("g2");
  });

  it("shows the default grinder first when review has no saved shot grinder", () => {
    render(
      <ReviewPage
        shot={{ ...shot, id: "s-default-order", workflow: { context: { targetDoseWeight: 18, beanBatchId: "batch-1" } } }}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
        grinders={grinders}
        defaultGrinderId="g2"
      />
    );

    const grinderSelect = screen.getByLabelText("Grinder") as HTMLSelectElement;
    expect(grinderSelect).toHaveValue("g2");
    expect(Array.from(grinderSelect.options).map((option) => option.textContent)).toEqual(["No grinder selected", "ZP6", "EK43"]);
  });

  it("renders imperfect shot workflow data without crashing", () => {
    const imperfectShot = {
      id: "imperfect",
      timestamp: "2026-06-09T10:10:00Z",
      workflow: null,
      annotations: { actualYield: 33 },
      measurements: [{ machine: { pressure: 8 } }]
    } as unknown as ShotRecord;
    const imperfectPreviousShot = {
      id: "previous",
      timestamp: "2026-06-09T09:50:00Z",
      workflow: null,
      annotations: {}
    } as unknown as ShotRecord;

    render(
      <ReviewPage
        shot={imperfectShot}
        previousShots={[imperfectPreviousShot]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.getByLabelText("Dose")).toHaveValue("");
    expect(screen.getByText("Previous grind sizes: —")).toBeInTheDocument();
  });

  it("ignores previous shots with missing workflow when listing grind sizes", () => {
    const imperfectPreviousShot = {
      id: "previous",
      timestamp: "2026-06-09T09:50:00Z",
      workflow: null,
      annotations: {}
    } as unknown as ShotRecord;

    render(
      <ReviewPage
        shot={shot}
        previousShots={[imperfectPreviousShot]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    expect(screen.getByText("Previous grind sizes: —")).toBeInTheDocument();
  });

  it("remounts the review form when App receives a newer latest shot", async () => {
    const currentShot = {
      ...shot,
      measurements: [{ machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 7 } }]
    };
    const newerShot = {
      ...nextShot,
      measurements: [{ machine: { timestamp: "2026-06-09T10:05:00.000Z", pressure: 8 } }]
    };
    const data = appData({ shots: [currentShot] });
    appMocks.data = data;
    appMocks.getShot.mockImplementation((shotId: string) => Promise.resolve(shotId === "s2" ? newerShot : currentShot));
    const { rerender } = render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    await waitFor(() => expect(appMocks.getShot).toHaveBeenCalledWith("s1"));
    await userEvent.clear(screen.getByLabelText("TDS"));
    await userEvent.type(screen.getByLabelText("TDS"), "9.5");
    expect(screen.getByLabelText("TDS")).toHaveValue("9.5");

    data.shots = [newerShot, currentShot];
    rerender(<App />);

    await waitFor(() => expect(appMocks.getShot).toHaveBeenCalledWith("s2"));
    expect(screen.getByLabelText("TDS")).toHaveValue("8.1");
    expect(screen.getByLabelText("Dose")).toHaveValue("20");
  });

  it("loads a full previous shot through App when scrubbing to a summary-only shot", async () => {
    const currentShot: ShotRecord = {
      ...shot,
      measurements: [{ machine: { timestamp: "2026-06-09T10:00:00.000Z", pressure: 7 } }]
    };
    const previousSummary: ShotRecord = {
      id: "same-1",
      timestamp: "2026-06-09T09:55:00Z",
      workflow: { context: { beanBatchId: "batch-1" } },
      annotations: { actualYield: 38 },
      measurements: []
    };
    const previousFull: ShotRecord = {
      ...previousSummary,
      measurements: [
        { machine: { timestamp: "2026-06-09T09:55:00.000Z", pressure: 2, flow: 1 } },
        { machine: { timestamp: "2026-06-09T09:55:27.000Z", pressure: 8, flow: 2 } }
      ]
    };
    appMocks.data = appData({ shots: [currentShot, previousSummary] });
    appMocks.getShot.mockImplementation((shotId: string) => Promise.resolve(shotId === "same-1" ? previousFull : currentShot));

    render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    expect(screen.queryByText("Flow")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Shot scrubber"), { target: { value: "1" } });

    await waitFor(() => expect(appMocks.getShot).toHaveBeenCalledWith("same-1"));
    expect(await within(screen.getByRole("img", { name: "Shot pressure graph" })).findByText("Flow")).toBeInTheDocument();
    expect(screen.getByText("Duration: 27s")).toBeInTheDocument();
  });

  it("stays quiet when no R2 is connected", async () => {
    appMocks.data = appData();

    render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(appMocks.executeSensor).not.toHaveBeenCalled();
  });

  it("keeps R2 measurement errors in structured logs instead of the page", async () => {
    globalThis.__WORKFLOW_SKIN_ENABLE_TEST_LOGS__ = true;
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    appMocks.data = appData({ sensors: [r2Sensor] });
    appMocks.executeSensor.mockResolvedValue({ status: "error", message: "Measurement command failed" });

    render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    await waitFor(() => expect(log).toHaveBeenCalledWith(expect.stringContaining('"error":"Measurement command failed"')));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Measurement command failed|R2 did not return/)).not.toBeInTheDocument();
    expect(appMocks.executeSensor).toHaveBeenCalledWith("sensor-r2", "measure", { timeout: 30 });
  });

  it("waits for a plugin result from the manual button and replaces the saved native id", async () => {
    vi.useFakeTimers();
    const pluginId = "plugin:difluid-r2.reaplugin:difluid-r2:F4:12:FA:FA:AC:E3";
    appMocks.data = appData({
      sensors: [{ ...r2Sensor, id: "F4:12:FA:FA:AC:E3" }, { ...r2Sensor, id: pluginId }],
      settings: { ...defaultSkinSettings, r2SensorId: "F4:12:FA:FA:AC:E3" }
    });
    appMocks.executeSensor
      .mockResolvedValueOnce({ status: "ok", result: { started: true } })
      .mockResolvedValueOnce({ status: "error", message: "DiFluid R2 has no completed reading" })
      .mockResolvedValueOnce({ status: "ok", result: { reading: { tds: 9.4 } } });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Read from R2" }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("button", { name: "Reading R2" })).toBeDisabled();
    expect(appMocks.executeSensor).toHaveBeenNthCalledWith(1, pluginId, "measure", {});
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByLabelText("TDS")).toHaveValue("9.4");
    expect(appMocks.data.persistSettings).toHaveBeenCalledWith(expect.objectContaining({ r2SensorId: pluginId }));
  });

  it("imports an R2 TDS reading from the native sensor endpoint", async () => {
    appMocks.data = appData({ sensors: [r2Sensor] });
    appMocks.executeSensor.mockResolvedValue({
      status: "ok",
      result: { reading: { tds: 9.7, temperatureC: 27.2, refractiveIndex: 1.3332 } }
    });

    render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    expect(await screen.findByDisplayValue("9.7")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not read from a saved sensor id without a current R2 connection", async () => {
    appMocks.data = appData({ settings: { ...defaultSkinSettings, r2SensorId: "F4:12:FA:FA:AC:E3" } });
    appMocks.executeSensor.mockResolvedValue({
      status: "ok",
      result: { reading: { tds: 9.4 } }
    });

    render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    expect(screen.getByLabelText("TDS")).toHaveValue("");
    expect(appMocks.executeSensor).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("imports an R2 TDS reading from a connected native R2 device when sensors are stale", async () => {
    appMocks.data = appData({ devices: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "connected" }] });
    appMocks.executeSensor.mockResolvedValue({
      status: "ok",
      result: { reading: { tds: 9.5 } }
    });

    render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    expect(await screen.findByDisplayValue("9.5")).toBeInTheDocument();
    expect(appMocks.executeSensor).toHaveBeenCalledWith("F4:12:FA:FA:AC:E3", "measure", { timeout: 30 });
  });

  it("imports TDS directly without an extra R2 status message", async () => {
    const onReadR2 = vi.fn().mockResolvedValue(9.7);
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={r2Sensor}
        onReadR2={onReadR2}
      />
    );

    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    await waitFor(() => expect(screen.getByLabelText("TDS")).toHaveValue("9.7"));
    expect(screen.queryByText(/R2 TDS.*imported/)).not.toBeInTheDocument();
  });

  it("waits for the configured delay before automatically reading R2 after a brew", async () => {
    vi.useFakeTimers();
    const onReadR2 = vi.fn().mockResolvedValue(9.8);
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={r2Sensor}
        onReadR2={onReadR2}
        autoReadR2
        autoReadR2DelaySeconds={30}
      />
    );

    expect(onReadR2).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(29_999);
    });
    expect(onReadR2).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });

    expect(screen.getByLabelText("TDS")).toHaveValue("9.8");
    expect(onReadR2).toHaveBeenCalledTimes(1);
  });

  it("does not start the automatic R2 timer while the device is unavailable", async () => {
    vi.useFakeTimers();
    const onReadR2 = vi.fn().mockResolvedValue(9.6);
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        r2Available={false}
        onReadR2={onReadR2}
        autoReadR2
        autoReadR2DelaySeconds={20}
      />
    );

    await act(async () => {
      vi.advanceTimersByTime(20_000);
      await Promise.resolve();
    });

    expect(onReadR2).not.toHaveBeenCalled();
    expect(screen.getByLabelText("TDS")).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not start a second test when the automatic timer fires during a manual reading", async () => {
    vi.useFakeTimers();
    let finish!: (tds: number) => void;
    const onReadR2 = vi.fn(() => new Promise<number>((resolve) => { finish = resolve; }));
    render(<ReviewPage shot={shot} previousShots={[]} onSaveAnnotations={vi.fn()} onUploadVisualizer={vi.fn()}
      r2Sensor={r2Sensor} onReadR2={onReadR2} autoReadR2 autoReadR2DelaySeconds={20} />);
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Read from R2" }));
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(onReadR2).toHaveBeenCalledTimes(1);
    await act(async () => { finish(9.7); });
    expect(screen.getByLabelText("TDS")).toHaveValue("9.7");
  });

  it("does not display a message when the manual button is pressed without an R2", async () => {
    render(
      <ReviewPage
        shot={shot}
        previousShots={[]}
        onSaveAnnotations={vi.fn()}
        onUploadVisualizer={vi.fn()}
        r2Sensor={null}
        onReadR2={vi.fn()}
      />
    );

    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("leaves the review unchanged without a banner when R2 returns no reading", async () => {
    appMocks.data = appData({ sensors: [r2Sensor] });
    appMocks.executeSensor.mockResolvedValue({ status: "ok", result: { reading: {} } });

    render(<App />);

    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Read from R2" })).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("TDS")).toHaveValue("");
  });

  it("keeps raw API failures in the logs and preserves existing TDS", async () => {
    globalThis.__WORKFLOW_SKIN_ENABLE_TEST_LOGS__ = true;
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const diagnostic = 'POST /api/v1/sensors/plugin%3Adifluid-r2.reaplugin/execute failed: 404 {"error":"Sensor not found"}';
    appMocks.data = appData({ sensors: [r2Sensor], shots: [{ ...shot, annotations: { ...shot.annotations, drinkTds: 8.6 } }] });
    appMocks.executeSensor.mockRejectedValue(new Error(diagnostic));
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "Shots" }));
    if (!screen.getByText("Measurements and R2", { selector: "summary" }).closest("details")?.open) {
      fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));
    await waitFor(() => expect(log).toHaveBeenCalledWith(expect.stringContaining('"event":"r2_measurement_failed"')));
    expect(log.mock.calls.some(([entry]) => JSON.parse(String(entry).slice("[WorkFlow Skin] ".length)).error === diagnostic)).toBe(true);
    expect(screen.getByLabelText("TDS")).toHaveValue("8.6");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/POST \/api|Sensor not found|Could not read R2/)).not.toBeInTheDocument();
  });

  it("cancels a queued automatic reading if the R2 disconnects during the delay", async () => {
    vi.useFakeTimers();
    const onReadR2 = vi.fn().mockResolvedValue(9.7);
    const props = { shot, previousShots: [], onSaveAnnotations: vi.fn(), onUploadVisualizer: vi.fn(),
      r2Sensor, onReadR2, autoReadR2: true, autoReadR2DelaySeconds: 20 };
    const { rerender } = render(<ReviewPage {...props} r2Available />);
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    rerender(<ReviewPage {...props} r2Available={false} />);
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(onReadR2).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
