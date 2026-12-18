import { STEAM_POWER_LEVELS, steamPowerForFlow } from "../lib/steamPower";

export function SteamPowerButtons({ flow, onSelect }: {
  flow?: number;
  onSelect: (flow: number) => void;
}) {
  const selected = steamPowerForFlow(flow);
  return <div className="steam-power" role="group" aria-label="Steam power">
    <div className="steam-power-heading"><span>Steam power</span>{selected && <strong>{selected.label}</strong>}</div>
    <div className="steam-power-levels">
      {STEAM_POWER_LEVELS.map(({ level, label, flow: levelFlow }) => <button key={level} type="button"
        className="ghost-button" aria-label={`${label}, power ${level}`} aria-pressed={selected?.level === level}
        title={`${label}: ${levelFlow} ml/s`} onClick={() => onSelect(levelFlow)}>{level}</button>)}
    </div>
  </div>;
}
