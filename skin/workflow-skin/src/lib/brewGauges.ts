import type { MachineModel } from "./brewHome";

export const BREW_GAUGES = {
  pressure: { label: "Pressure", unit: "bar", min: 0, max: 12, band: [6, 9] },
  flow: { label: "Flow", unit: "mL/s", min: 0, max: 8, band: [1, 4] },
  groupTemperature: { label: "Group temp", unit: "°C", min: 80, max: 100, band: [88, 96] },
  mixTemperature: { label: "Mix temp", unit: "°C", min: 80, max: 100, band: [88, 96] }
} as const;

export type BrewGauge = keyof typeof BREW_GAUGES;
export type BrewGaugeZone = { from: number; to: number; color: string };
export type BrewGaugeRange = { min: number; max: number; zones: BrewGaugeZone[] };
export type BrewGaugeRanges = Partial<Record<BrewGauge, BrewGaugeRange>>;
export const BREW_GAUGE_IDS = Object.keys(BREW_GAUGES) as BrewGauge[];
export const MAX_GAUGE_ZONES = 6;
export const BREW_GAUGE_PREVIEW_READINGS: Record<BrewGauge, number> = { pressure: 8, flow: 2.5, groupTemperature: 93, mixTemperature: 94 };

export function brewGaugeLimits(id: BrewGauge, model: MachineModel) {
  // Decent's brew control limits and its published pump specifications.
  const { min, max, unit } = BREW_GAUGES[id];
  return { min, max: id === "flow" && model === "bengle" ? 20 : max, unit };
}

export function defaultGaugeRange(id: BrewGauge, model: MachineModel): BrewGaugeRange {
  const { min, max } = brewGaugeLimits(id, model);
  const { band: [low, high] } = BREW_GAUGES[id];
  return { min, max, zones: [
    { from: min, to: low, color: "#72acf2" },
    { from: low, to: high, color: "#70d5a4" },
    { from: high, to: max, color: "#f3a76f" }
  ] };
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validGaugeRange(range: BrewGaugeRange): boolean {
  const { min, max, zones } = range;
  if (!finite(min) || !finite(max) || !Number.isFinite(max - min) || min >= max || zones.length > MAX_GAUGE_ZONES) return false;
  const sorted = [...zones].sort((a, b) => a.from - b.from);
  return sorted.every(({ from, to, color }, index) => finite(from) && finite(to)
    && from >= min && to <= max && from < to && typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
    && (index === 0 || sorted[index - 1].to <= from));
}

export function gaugeRangeError(id: BrewGauge, range: BrewGaugeRange, model: MachineModel): string | undefined {
  const { min, max, unit } = brewGaugeLimits(id, model);
  const outside = (value: number) => finite(value) && (value < min || value > max);
  if (outside(range.min) || outside(range.max) || range.zones.some((zone) => outside(zone.from) || outside(zone.to))) {
    return `Use values between ${min} and ${max} ${unit} for espresso.`;
  }
  if (!validGaugeRange(range)) return "Set a min below the max and keep zones within the range without overlap.";
}

export function limitGaugeRange(id: BrewGauge, range: BrewGaugeRange | undefined, model: MachineModel): BrewGaugeRange | undefined {
  if (!range || !Array.isArray(range.zones) || !range.zones.every((zone) => zone && typeof zone === "object") || !validGaugeRange(range)) return;
  const limits = brewGaugeLimits(id, model);
  const min = Math.max(range.min, limits.min);
  const max = Math.min(range.max, limits.max);
  if (min >= max) return;
  const zones = range.zones.map(({ from, to, color }) => ({ from: Math.max(from, min), to: Math.min(to, max), color }))
    .filter(({ from, to }) => from < to);
  return { min, max, zones };
}

export function normalizeBrewGauges(ids: unknown, ranges: unknown, model: MachineModel = "bengle") {
  const enabled = Array.isArray(ids)
    ? [...new Set(ids.filter((id): id is BrewGauge => BREW_GAUGE_IDS.includes(id)))]
    : BREW_GAUGE_IDS.slice(0, 3);
  const stored = ranges && typeof ranges === "object" ? ranges as BrewGaugeRanges : {};
  const gaugeRanges: BrewGaugeRanges = {};
  for (const id of BREW_GAUGE_IDS) {
    const range = limitGaugeRange(id, stored[id], model);
    if (range) gaugeRanges[id] = range;
  }
  return { liveWidgets: enabled, gaugeRanges };
}
