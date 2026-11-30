import { steamTimerLabel, type SteamTimerPreset } from "../lib/steamTimers";

export function SteamPresetButtons({ presets, selectedKey, onSelect }: {
  presets: SteamTimerPreset[];
  selectedKey?: string;
  onSelect: (key: string) => void;
}) {
  return <div className="jug-grid" role="group" aria-label="Steam timer presets">
    {presets.map(({ key, label, seconds }) => <button key={key} type="button"
      className={selectedKey === key ? "jug-button active" : "jug-button"}
      aria-pressed={selectedKey === key} onClick={() => onSelect(key)}>
      <span>{label || steamTimerLabel(key)}</span>
      <strong>{seconds}s</strong>
    </button>)}
  </div>;
}
