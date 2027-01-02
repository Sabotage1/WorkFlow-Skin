import type { ShotSnapshot } from "../api/types";
import { preferredTimestampMs, shotGraphMeasurements } from "./shotWindow";

export const STAGE_METRICS = {
  pressure: { label: "Pressure", unit: "bar", read: (shot: ShotSnapshot) => shot.machine?.pressure },
  flow: { label: "Flow", unit: "mL/s", read: (shot: ShotSnapshot) => shot.machine?.flow },
  groupTemperature: { label: "Group temp", unit: "°C", read: (shot: ShotSnapshot) => shot.machine?.groupTemperature },
  mixTemperature: { label: "Mix temp", unit: "°C", read: (shot: ShotSnapshot) => shot.machine?.mixTemperature },
  weightFlow: { label: "Weight flow", unit: "g/s", read: (shot: ShotSnapshot) => shot.scale?.weightFlow },
  yield: { label: "Yield", unit: "g", read: (shot: ShotSnapshot) => shot.scale?.weight }
};

export type StageMetric = keyof typeof STAGE_METRICS;
export type StagePeaks = Partial<Record<StageMetric, number>>;
export interface ShotStage {
  label: string;
  start: number;
  peaks: StagePeaks;
}

const metricKeys = Object.keys(STAGE_METRICS) as StageMetric[];

function reportedFrame(sample: ShotSnapshot): number | undefined {
  const frame = sample.machine?.profileFrame;
  return typeof frame === "number" && Number.isInteger(frame) && frame >= 0 ? frame : undefined;
}

export function shotStages(measurements: ShotSnapshot[]): ShotStage[] {
  const visible = shotGraphMeasurements(measurements);
  const start = visible.map(preferredTimestampMs).find((time): time is number => time !== null);
  const framed = visible.some((sample) => reportedFrame(sample) !== undefined);
  const stages: ShotStage[] = [];
  let previous: number | string | undefined;
  visible.forEach((sample, index) => {
    const substate = sample.machine?.state?.substate?.toLowerCase();
    const marker = framed ? reportedFrame(sample) :
      substate === "preinfusion" || substate === "pouring" ? substate : undefined;
    const time = preferredTimestampMs(sample);
    const elapsed = time !== null && start !== undefined ? Math.max(0, (time - start) / 1000) : index * 0.5;
    if (!stages.length || (marker !== undefined && previous !== undefined && marker !== previous)) {
      stages.push({
        label: framed ? `Step ${stages.length + 1}` : marker === "preinfusion" ? "Preinfusion" :
          marker === "pouring" ? "Pouring" : "Shot",
        start: elapsed,
        peaks: {}
      });
    }
    const stage = stages[stages.length - 1];
    if (marker !== undefined) {
      if (previous === undefined && !framed && stage.label === "Shot") stage.label = marker === "preinfusion" ? "Preinfusion" : "Pouring";
      previous = marker;
    }
    for (const key of metricKeys) {
      const value = STAGE_METRICS[key].read(sample);
      if (typeof value === "number" && Number.isFinite(value)) {
        stage.peaks[key] = Math.max(stage.peaks[key] ?? value, value);
      }
    }
  });
  return stages;
}
