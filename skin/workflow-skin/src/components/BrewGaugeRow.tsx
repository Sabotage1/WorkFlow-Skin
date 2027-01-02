import type { ShotSnapshot } from "../api/types";
import { BREW_GAUGES, BREW_GAUGE_PREVIEW_READINGS, defaultGaugeRange, limitGaugeRange, type BrewGauge, type BrewGaugeRange } from "../lib/brewGauges";
import type { BrewHomeSettings, MachineModel } from "../lib/brewHome";
import { GAUGE_WIDGET_SIZE, type WidgetColumns, type WidgetLayout } from "../lib/widgetLayout";
import type { StagePeaks } from "../lib/shotStages";
import { BrewWidgetGrid } from "./BrewWidgetGrid";

const GAUGE_RADIUS = 39;

function dialPoint(fraction: number, radius = GAUGE_RADIUS) {
  const angle = (240 + fraction * 240) * Math.PI / 180;
  return [50 + radius * Math.sin(angle), 49 - radius * Math.cos(angle)] as const;
}

function dialArc(start: number, end: number) {
  return `M${dialPoint(start).join(" ")} A${GAUGE_RADIUS} ${GAUGE_RADIUS} 0 ${end - start > 0.75 ? 1 : 0} 1 ${dialPoint(end).join(" ")}`;
}

export function BrewGaugeTile({ id, range, reading, peak }: { id: BrewGauge; range: BrewGaugeRange; reading?: number; peak?: number }) {
  const { label, unit } = BREW_GAUGES[id];
  const thermometer = id === "groupTemperature" || id === "mixTemperature";
  const value = typeof reading === "number" && Number.isFinite(reading) ? reading : null;
  const fraction = (number: number) => Math.min(1, Math.max(0, (number - range.min) / (range.max - range.min)));
  const position = value === null ? null : fraction(value);
  const text = value === null ? "—" : value.toFixed(1);
  const activeZone = value === null ? undefined : range.zones.find(({ from, to }) => value >= from && (value < to || (to === range.max && value === to)));
  const accent = activeZone?.color ?? "var(--skin-accent)";
  const bulb = (amount: number) => 67 - amount * 58;
  return <div className="brew-gauge" data-gauge={id} data-zone-color={activeZone?.color}
    role="img" aria-label={`${label}: ${value === null ? "Waiting for data" : `${text} ${unit}`}. Range ${range.min} to ${range.max} ${unit}${peak === undefined ? "" : `. Stage max ${peak.toFixed(1)} ${unit}`}`}>
    <div className="brew-gauge-art" aria-hidden="true">
      {thermometer ? <svg viewBox="0 0 56 84" className="brew-thermometer">
        <path d="M27 10V70" strokeWidth="12" strokeLinecap="round" className="brew-gauge-track" />
        {range.zones.map(({ from, to, color }) => (
          <path key={from} d={`M13 ${bulb(fraction(from))}V${bulb(fraction(to))}`} stroke={color} strokeWidth="4" />
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => <path key={tick} d={`M38 ${bulb(tick)}h${tick === 0 || tick === 1 ? 8 : 5}`}
          strokeWidth="2" strokeLinecap="round" className="brew-gauge-track" />)}
        <circle cx="27" cy="71" r="10" className="brew-gauge-bulb" />
        {position !== null && <>
          <path d={`M27 71V${bulb(position)}`} stroke={accent} strokeWidth="6" strokeLinecap="round" />
          <circle cx="27" cy="71" r="6" fill={accent} />
        </>}
      </svg> : <svg viewBox="0 0 100 80" className="brew-speedometer">
        <path d={dialArc(0, 1)} strokeWidth="7" fill="none" strokeLinecap="round" className="brew-gauge-track" />
        {range.zones.map(({ from, to, color }) => <path key={from} d={dialArc(fraction(from), fraction(to))}
          fill="none" stroke={color} strokeWidth="5" />)}
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => <path key={tick}
          d={`M${dialPoint(tick, 29).join(" ")} L${dialPoint(tick, 32).join(" ")}`}
          strokeWidth="1.5" strokeLinecap="round" className="brew-gauge-track" />)}
        {position !== null && <>
          <path d={`M50 49 L${dialPoint(position, 34).join(" ")}`} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="50" cy="49" r="4" fill="currentColor" />
        </>}
      </svg>}
    </div>
    <div className="brew-gauge-reading" aria-hidden="true">
      <span>{label}</span>
      <strong>{text} <small>{unit}</small></strong>
      {peak === undefined ? <small className="brew-gauge-range">{range.min}–{range.max}</small> :
        <small className="brew-gauge-peak">Max {peak.toFixed(1)} {unit}</small>}
    </div>
  </div>;
}

export function BrewGaugeRow({ home, machine, peaks, model = home.model, onLayoutChange }: {
  home: BrewHomeSettings;
  machine?: ShotSnapshot["machine"];
  peaks?: StagePeaks;
  model?: MachineModel;
  onLayoutChange?: (columns: WidgetColumns, layout: WidgetLayout<BrewGauge>) => void;
}) {
  if (!home.liveWidgets.length) return null;
  return <section className="brew-live-widgets wide" data-editing={Boolean(onLayoutChange) || undefined}
    aria-label={onLayoutChange ? "Pinned widget layout" : "Pinned brew widgets"}>
    <BrewWidgetGrid ids={home.liveWidgets} layouts={home.widgetLayouts?.live} kind="live"
      sizeFor={() => GAUGE_WIDGET_SIZE} labelFor={(id) => BREW_GAUGES[id].label} onChange={onLayoutChange}
      render={(id) => <BrewGaugeTile id={id}
        range={limitGaugeRange(id, home.gaugeRanges[id], model) ?? defaultGaugeRange(id, model)}
        reading={onLayoutChange ? BREW_GAUGE_PREVIEW_READINGS[id] : machine?.[id]} peak={peaks?.[id]} />} />
  </section>;
}
