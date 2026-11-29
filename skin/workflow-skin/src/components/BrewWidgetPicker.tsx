import { Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { BREW_GAUGES, BREW_GAUGE_IDS, MAX_GAUGE_ZONES, brewGaugeLimits, defaultGaugeRange, gaugeRangeError, type BrewGauge, type BrewGaugeRange } from "../lib/brewGauges";
import { HOME_WIDGETS, LIVE_BAG_FIELDS, type BrewHomeSettings, type HomeWidget, type LiveBagField, type MachineModel } from "../lib/brewHome";
import { BrewGaugeTile } from "./BrewGaugeRow";
import { BrewHomeWidget } from "./BrewHomeWidget";

function RangeInput({ label, value, min, max, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return <label>{label}<input type="number" step="any" inputMode="decimal" min={min} max={max}
    value={Number.isFinite(value) ? value : ""} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} /></label>;
}

const sampleReadings: Record<BrewGauge, number> = { pressure: 8, flow: 2.5, groupTemperature: 93, mixTemperature: 94 };

function GaugePreview({ id, range, model }: { id: BrewGauge; range: BrewGaugeRange; model: MachineModel }) {
  const [sample, setSample] = useState(sampleReadings[id]);
  if (gaugeRangeError(id, range, model)) return <p className="muted">Enter a valid range and zones to preview this gauge.</p>;
  const reading = Math.max(range.min, Math.min(range.max, sample));
  return <>
    <BrewGaugeTile id={id} range={range} reading={reading} />
    <label className="brew-preview-reading">Sample reading
      <input type="range" min={range.min} max={range.max} step="any" value={reading}
        onChange={(event) => setSample(event.currentTarget.valueAsNumber)} />
    </label>
  </>;
}

export function BrewWidgetPicker({ home, model, onChange }: {
  home: BrewHomeSettings;
  model: MachineModel;
  onChange: (home: BrewHomeSettings) => void;
}) {
  const [preview, setPreview] = useState<HomeWidget | BrewGauge | null>(null);
  const previewId = useId();
  const previewButton = (id: HomeWidget | BrewGauge, label: string) => (
    <button type="button" className="ghost-button compact-button"
      aria-label={preview === id ? `Hide preview for ${label}` : `Preview ${label}`}
      aria-expanded={preview === id} aria-controls={preview === id ? previewId : undefined}
      onClick={() => setPreview(preview === id ? null : id)}>{preview === id ? "Hide preview" : "Preview"}</button>
  );
  return <div className="brew-widget-settings">
    <fieldset className="brew-widget-picker">
      <legend>Home widgets</legend>
      {(Object.entries(HOME_WIDGETS) as [HomeWidget, string][]).map(([id, label]) => (
        <div className="brew-widget-option" key={id}>
          <div className="brew-widget-option-row">
            <label className="inline-toggle">
              <input type="checkbox" checked={home.widgets.includes(id)}
                onChange={(event) => onChange({ ...home, widgets: event.target.checked
                  ? [...home.widgets, id] : home.widgets.filter((widget) => widget !== id) })} />
              {label}
            </label>
            {previewButton(id, label)}
          </div>
          {preview === id && <div className="brew-widget-preview" id={previewId} role="group" aria-label={`${label} preview`}>
            <p className="muted">Example data</p>
            <BrewHomeWidget widget={id} />
          </div>}
        </div>
      ))}
    </fieldset>
    <fieldset className="brew-live-widget-picker">
      <legend>Pinned while brewing</legend>
      {BREW_GAUGE_IDS.map((id) => {
        const { label, unit } = BREW_GAUGES[id];
        const range = home.gaugeRanges[id] ?? defaultGaugeRange(id, model);
        const limits = brewGaugeLimits(id, model);
        const error = gaugeRangeError(id, range, model);
        const update = (next: BrewGaugeRange) => onChange({ ...home, gaugeRanges: { ...home.gaugeRanges, [id]: next } });
        return <div className="brew-widget-option" key={id}>
          <div className="brew-widget-option-row">
            <label className="inline-toggle">
              <input type="checkbox" checked={home.liveWidgets.includes(id)}
                onChange={(event) => onChange({ ...home, liveWidgets: event.target.checked
                  ? [...home.liveWidgets, id] : home.liveWidgets.filter((widget) => widget !== id) })} />
              {label}
            </label>
            {previewButton(id, label)}
          </div>
          {preview === id && <div className="brew-widget-preview" id={previewId} role="group" aria-label={`${label} preview`}>
            <GaugePreview id={id} range={range} model={model} />
          </div>}
          {home.liveWidgets.includes(id) && <details className="brew-gauge-settings">
            <summary>{label} range &amp; zones <small>{unit}</small></summary>
            <p className="muted brew-gauge-bounds">Espresso limits {limits.min}–{limits.max} {unit}</p>
            <div className="brew-gauge-limits">
              <RangeInput label="Min" value={range.min} {...limits} onChange={(min) => update({ ...range, min })} />
              <RangeInput label="Max" value={range.max} {...limits} onChange={(max) => update({ ...range, max })} />
            </div>
            {range.zones.map((zone, index) => {
              const editZone = (delta: Partial<typeof zone>) => update({ ...range,
                zones: range.zones.map((item, zoneIndex) => zoneIndex === index ? { ...item, ...delta } : item) });
              return <fieldset className="brew-gauge-zone" key={index}>
                <legend>Zone {index + 1}</legend>
                <RangeInput label="From" value={zone.from} {...limits} onChange={(from) => editZone({ from })} />
                <RangeInput label="To" value={zone.to} {...limits} onChange={(to) => editZone({ to })} />
                <label>Color<input type="color" value={zone.color} onChange={(event) => editZone({ color: event.target.value })} /></label>
                <button className="ghost-button compact-button" type="button" aria-label={`Remove zone ${index + 1}`}
                  onClick={() => update({ ...range, zones: range.zones.filter((_, zoneIndex) => zoneIndex !== index) })}>
                  <X size={15} aria-hidden="true" />
                </button>
              </fieldset>;
            })}
            <button className="ghost-button compact-button" type="button" disabled={range.zones.length >= MAX_GAUGE_ZONES}
              onClick={() => update({ ...range, zones: [...range.zones, { from: NaN, to: NaN, color: "#70d5a4" }] })}>
              <Plus size={15} aria-hidden="true" /> Add zone
            </button>
            {home.gaugeRanges[id] && <button className="ghost-button compact-button" type="button" onClick={() => {
              const gaugeRanges = { ...home.gaugeRanges };
              delete gaugeRanges[id];
              onChange({ ...home, gaugeRanges });
            }}>Reset range and zones</button>}
            {error && <p className="brew-gauge-error">{error}</p>}
          </details>}
        </div>;
      })}
    </fieldset>
    <fieldset className="brew-widget-picker">
      <legend>Bag details above the live machine</legend>
      <div className="brew-bag-field-toggles">
        {(Object.entries(LIVE_BAG_FIELDS) as [LiveBagField, string][]).map(([id, label]) => (
          <label className="inline-toggle" key={id}>
            <input type="checkbox" checked={home.liveBagFields.includes(id)} onChange={(event) => onChange({
              ...home, liveBagFields: event.target.checked ? [...home.liveBagFields, id] : home.liveBagFields.filter((field) => field !== id)
            })} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  </div>;
}
