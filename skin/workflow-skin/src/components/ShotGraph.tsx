import { useMemo, useState, type PointerEvent } from "react";
import { shotStages, STAGE_METRICS, type StageMetric } from "../lib/shotStages";
import type { ShotSnapshot } from "../api/types";
import { shotGraphMeasurements } from "../lib/shotWindow";

type SeriesKey = "pressure" | "flow" | "targetPressure" | "targetFlow" | "groupTemperature" | "targetTemperature" | "weightFlow" | "yield";

interface SeriesDefinition {
  key: SeriesKey;
  label: string;
  color: string;
  dashArray?: string;
  value: (measurement: ShotSnapshot) => number | null;
  timestamp: (measurement: ShotSnapshot) => number | null;
  scale?: (value: number) => number;
}

interface ChartPoint {
  time: number;
  value: number;
  raw: number;
}

interface ChartSeries extends SeriesDefinition {
  points: ChartPoint[];
}

export const shotSeriesColors = {
  pressure: "#76d99b",
  flow: "#8fb7ff",
  temperature: "#f0a46c",
  yield: "#ec9cd6"
};

const SERIES_DEFINITIONS: SeriesDefinition[] = [
  {
    key: "pressure",
    label: "Pressure",
    color: shotSeriesColors.pressure,
    value: (measurement) => numeric(measurement.machine?.pressure),
    timestamp: machineTimestampMs
  },
  {
    key: "flow",
    label: "Flow",
    color: shotSeriesColors.flow,
    value: (measurement) => numeric(measurement.machine?.flow),
    timestamp: machineTimestampMs
  },
  {
    key: "targetPressure",
    label: "Target pressure",
    color: "#b2e9c5",
    dashArray: "6 5",
    value: (measurement) => numeric(measurement.machine?.targetPressure),
    timestamp: machineTimestampMs
  },
  {
    key: "targetFlow",
    label: "Target flow",
    color: "#c3d8ff",
    dashArray: "6 5",
    value: (measurement) => numeric(measurement.machine?.targetFlow),
    timestamp: machineTimestampMs
  },
  {
    key: "groupTemperature",
    label: "Temp / 10",
    color: shotSeriesColors.temperature,
    value: (measurement) => numeric(measurement.machine?.groupTemperature) ?? numeric(measurement.machine?.mixTemperature),
    timestamp: machineTimestampMs,
    scale: (value) => value / 10
  },
  {
    key: "targetTemperature",
    label: "Target temp",
    color: "#ffd2a8",
    dashArray: "6 5",
    value: (measurement) => numeric(measurement.machine?.targetGroupTemperature) ?? numeric(measurement.machine?.targetMixTemperature),
    timestamp: machineTimestampMs,
    scale: (value) => value / 10
  },
  {
    key: "weightFlow",
    label: "Weight flow",
    color: "#d8c16b",
    value: (measurement) => numeric(measurement.scale?.weightFlow),
    timestamp: scaleTimestampMs
  }
];

const yieldSeries: SeriesDefinition = {
  key: "yield",
  label: "Yield / 10",
  color: shotSeriesColors.yield,
  value: (measurement) => numeric(measurement.scale?.weight),
  timestamp: scaleTimestampMs,
  scale: (value) => value / 10
};

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseTimestampMs(timestamp: string | undefined): number | null {
  if (!timestamp) return null;
  const time = new Date(timestamp).getTime();
  return Number.isFinite(time) ? time : null;
}

function machineTimestampMs(measurement: ShotSnapshot): number | null {
  return parseTimestampMs(measurement.machine?.timestamp);
}

function scaleTimestampMs(measurement: ShotSnapshot): number | null {
  return parseTimestampMs(measurement.scale?.timestamp);
}

function preferredTimestampMs(measurement: ShotSnapshot): number | null {
  return machineTimestampMs(measurement) ?? scaleTimestampMs(measurement);
}

function elapsedSecondsFromTimestamp(time: number | null, index: number, startTime: number | null): number {
  if (time !== null && startTime !== null) return Math.max(0, (time - startTime) / 1000);
  return index * 0.5;
}

function chartSeries(measurements: ShotSnapshot[], showYield: boolean): ChartSeries[] {
  const visibleMeasurements = shotGraphMeasurements(measurements);
  const startTime = visibleMeasurements.map(preferredTimestampMs).find((value): value is number => value !== null) ?? null;

  const definitions = showYield ? [...SERIES_DEFINITIONS, yieldSeries] : SERIES_DEFINITIONS;
  return definitions.map((definition) => {
    const points = visibleMeasurements.flatMap((measurement, index) => {
      const value = definition.value(measurement);
      if (value === null) return [];
      const time = elapsedSecondsFromTimestamp(definition.timestamp(measurement) ?? preferredTimestampMs(measurement), index, startTime);
      return [
        {
          time,
          value: definition.scale ? definition.scale(value) : value,
          raw: value
        }
      ];
    });

    return { ...definition, points };
  }).filter((series) => series.points.length > 0);
}

function ticks(max: number): number[] {
  const safeMax = Math.max(1, max);
  const step = safeMax / 4;
  return [0, step, step * 2, step * 3, safeMax];
}

function formatTick(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function pathForSeries(series: ChartSeries, maxTime: number, maxY: number, plot: { x: number; y: number; width: number; height: number }): string {
  const points = series.points.map((point) => {
    const x = plot.x + (maxTime <= 0 ? 0 : point.time / maxTime) * plot.width;
    const y = plot.y + plot.height - (maxY <= 0 ? 0 : point.value / maxY) * plot.height;
    return { x, y };
  });

  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} h 0.1`;
  if (points.length === 2 || series.dashArray) {
    return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  }

  const [first, ...rest] = points;
  let path = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let index = 0; index < rest.length - 1; index += 1) {
    const current = rest[index];
    const next = rest[index + 1];
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    path += ` Q ${current.x.toFixed(1)} ${current.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = rest[rest.length - 1];
  path += ` T ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return path;
}

const REVIEW_METRIC_KEYS: StageMetric[] = ["pressure", "flow", "groupTemperature", "mixTemperature", "weightFlow", "yield"];
const metricShortLabels: Record<StageMetric, string> = {
  pressure: "Pressure", flow: "Flow", groupTemperature: "Group", mixTemperature: "Mix", weightFlow: "Wt flow", yield: "Yield"
};
const seriesUnits: Record<SeriesKey, string> = {
  pressure: "bar", targetPressure: "bar", flow: "mL/s", targetFlow: "mL/s",
  groupTemperature: "°C", targetTemperature: "°C", weightFlow: "g/s", yield: "g"
};

function nearestTimePoint<T extends { time: number }>(points: T[], time: number): T | undefined {
  return points.reduce<T | undefined>((nearest, point) =>
    !nearest || Math.abs(point.time - time) < Math.abs(nearest.time - time) ? point : nearest, undefined);
}

export function ShotGraph({ measurements, live = false, showYield = false, interactive = false }: {
  measurements: ShotSnapshot[]; live?: boolean; showYield?: boolean; interactive?: boolean;
}) {
  const width = live ? 560 : 640;
  const height = live ? 224 : 270;
  const plot = useMemo(() => ({ x: 42, y: 18, width: width - 66, height: 176 }), [width]);
  const series = useMemo(() => chartSeries(measurements, showYield), [measurements, showYield]);
  const maxTime = useMemo(() => Math.max(1, ...series.flatMap((item) => item.points.map((point) => point.time))), [series]);
  const maxY = useMemo(() => Math.max(12, Math.ceil(Math.max(0, ...series.flatMap((item) => item.points.map((point) => point.value))))), [series]);
  const paths = useMemo(() => series.map((item) => pathForSeries(item, maxTime, maxY, plot)), [series, maxTime, maxY, plot]);
  const [selectedTime, setSelectedTime] = useState<number>();
  const stages = useMemo(() => interactive ? shotStages(measurements) : [], [measurements, interactive]);
  const timeline = useMemo(() => interactive ? [...new Set(series.flatMap((item) => item.points.map((point) => point.time)))].sort((a, b) => a - b).map((time) => ({ time })) : [], [series, interactive]);
  const selected = selectedTime === undefined ? undefined : nearestTimePoint(timeline, selectedTime);
  const selectedPoints = selected ? series.flatMap((item) => {
    const point = nearestTimePoint(item.points, selected.time);
    return point && Math.abs(point.time - selected.time) <= 0.5 ? [{ item, point }] : [];
  }) : [];
  const xAt = (time: number) => plot.x + time / maxTime * plot.width;
  const yAt = (value: number) => plot.y + plot.height - value / maxY * plot.height;
  function inspect(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(bounds.width / width, bounds.height / height);
    if (!scale || !timeline.length) return;
    const x = (event.clientX - bounds.left - (bounds.width - width * scale) / 2) / scale;
    const time = Math.max(0, Math.min(maxTime, (x - plot.x) / plot.width * maxTime));
    setSelectedTime(nearestTimePoint(timeline, time)?.time);
  }


  const chart = (
    <svg className={interactive ? "shot-graph shot-graph-interactive" : "shot-graph"} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Shot pressure graph"
      tabIndex={interactive && timeline.length ? 0 : undefined}
      onPointerDown={interactive ? (event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        inspect(event);
      } : undefined}
      onPointerMove={interactive ? (event) => {
        if (event.pointerType === "mouse" || event.currentTarget.hasPointerCapture?.(event.pointerId)) inspect(event);
      } : undefined}
      onKeyDown={interactive ? (event) => {
        if (!timeline.length || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const index = selected ? timeline.indexOf(selected) : -1;
        const next = event.key === "Home" ? 0 : event.key === "End" ? timeline.length - 1 :
          Math.max(0, Math.min(timeline.length - 1, index + (event.key === "ArrowRight" ? 1 : -1)));
        setSelectedTime(timeline[next].time);
      } : undefined}>
      <defs>
        <clipPath id="shot-graph-plot-clip">
          <rect x={plot.x} y={plot.y} width={plot.width} height={plot.height} rx="4" />
        </clipPath>
      </defs>
      <rect width={width} height={height} rx="8" fill="#0d141a" />
      {series.length ? (
        <>
          <rect className="shot-graph-plot" x={plot.x} y={plot.y} width={plot.width} height={plot.height} rx="4" />
          {ticks(maxTime).map((tick) => {
            const x = plot.x + (tick / maxTime) * plot.width;
            return (
              <g key={`x-${tick}`}>
                <line className="shot-graph-grid" x1={x} y1={plot.y} x2={x} y2={plot.y + plot.height} />
                <text className="shot-graph-axis-label" x={x} y={plot.y + plot.height + 18} textAnchor="middle">
                  {formatTick(tick)}s
                </text>
              </g>
            );
          })}
          {ticks(maxY).map((tick) => {
            const y = plot.y + plot.height - (tick / maxY) * plot.height;
            return (
              <g key={`y-${tick}`}>
                <line className="shot-graph-grid" x1={plot.x} y1={y} x2={plot.x + plot.width} y2={y} />
                <text className="shot-graph-axis-label" x={plot.x - 10} y={y + 4} textAnchor="end">
                  {formatTick(tick)}
                </text>
              </g>
            );
          })}
          {stages.map((stage, index) => (
            <g key={index} className="shot-graph-stage-boundary">
              {index > 0 && <line x1={xAt(stage.start)} x2={xAt(stage.start)} y1={plot.y} y2={plot.y + plot.height} />}
              <text x={Math.min(xAt(stage.start) + 3, width - 24)} y={plot.y - 4}>{index + 1}</text>
            </g>
          ))}
          <g className="shot-graph-series-clip" clipPath="url(#shot-graph-plot-clip)">
            {series.map((item, index) => (
              <path
                key={item.key}
                className={`shot-graph-series ${item.key}`}
                d={paths[index]}
                fill="none"
                stroke={item.color}
                strokeWidth={item.dashArray ? 1.8 : 3}
                strokeLinecap={item.dashArray ? "butt" : "round"}
                strokeLinejoin="round"
                strokeDasharray={item.dashArray}
              />
            ))}
          </g>
          {selected && <g className="shot-graph-crosshair" pointerEvents="none" clipPath="url(#shot-graph-plot-clip)">
            <line x1={xAt(selected.time)} x2={xAt(selected.time)} y1={plot.y} y2={plot.y + plot.height} />
            {selectedPoints.map(({ item, point }) => <circle key={item.key} cx={xAt(point.time)} cy={yAt(point.value)} r={4} fill={item.color} />)}
          </g>}
          {!live && <g className="shot-graph-legend">
            {series.map((item, index) => {
              const column = index % 4;
              const row = Math.floor(index / 4);
              const x = plot.x + column * 142;
              const y = 228 + row * 18;
              return (
                <g key={`legend-${item.key}`}>
                  <line x1={x} y1={y} x2={x + 24} y2={y} stroke={item.color} strokeWidth="2" strokeDasharray={item.dashArray} />
                  <text x={x + 31} y={y + 4}>
                    {item.label}
                  </text>
                </g>
              );
            })}
          </g>}
        </>
      ) : (
        <>
          <line x1="32" y1={height - 46} x2={width - 32} y2="40" stroke="#2a343c" strokeWidth="2" strokeDasharray="10 10" />
          <text x={width / 2} y={height / 2} fill="#7f8b94" fontSize="18" fontWeight="800" textAnchor="middle">
            Waiting for live data
          </text>
        </>
      )}
    </svg>
  );

  if (interactive) return <div className="review-shot-chart">
    {stages.length > 0 && <div className="shot-stage-peaks" aria-label="Recorded step maximums">
      {stages.map((stage, index) => {
        const end = stages[index + 1]?.start ?? maxTime;
        return <section className="shot-stage-peak" key={index} style={{ flexGrow: Math.max(1, end - stage.start) }}>
          <strong>{stage.label.startsWith("Step ") ? stage.label : `${index + 1}. ${stage.label}`} max</strong>
          <div>{REVIEW_METRIC_KEYS.flatMap((metric) => {
            const value = stage.peaks[metric];
            if (value === undefined) return [];
            return [<span key={metric} title={STAGE_METRICS[metric].label}>{metricShortLabels[metric]} <b>{value.toFixed(1)} {STAGE_METRICS[metric].unit}</b></span>];
          })}</div>
        </section>;
      })}
    </div>}
    {chart}
    {series.length > 0 && <div className="shot-graph-inspection" aria-label="Selected graph sample">
      {selected ? <>
        <strong>{selected.time.toFixed(1)}s</strong>
        {selectedPoints.map(({ item, point }) => <span key={item.key} style={{ borderColor: item.color }}>
          {item.label.replace(" / 10", "")} <b>{point.raw.toFixed(1)} {seriesUnits[item.key]}</b>
        </span>)}
      </> : <span>Drag across the graph to inspect readings.</span>}
    </div>}
  </div>;
  if (!live) return chart;
  return (
    <div className="live-shot-chart">
      {chart}
      {series.length > 0 && <ul className="live-shot-legend" aria-label="Graph legend">
        {series.map((item) => (
          <li key={item.key}>
            <span aria-hidden="true" style={{ borderColor: item.color, borderTopStyle: item.dashArray ? "dashed" : "solid" }} />
            {item.label}
          </li>
        ))}
      </ul>}
    </div>
  );
}
