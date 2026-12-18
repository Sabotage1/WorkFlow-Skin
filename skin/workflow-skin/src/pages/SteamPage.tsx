import { Pause, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { SteamRecord } from "../api/types";
import { SteamPowerButtons } from "../components/SteamPowerButtons";
import { SteamPresetButtons } from "../components/SteamPresetButtons";
import { formatSteamTime, normalizeTimerSeconds, steamTimerLabel, steamTimerPresets, type SteamTimerPreset } from "../lib/steamTimers";
import type { SteamCountdown } from "../state/useSteamCountdown";
import { DEFAULT_STEAM_TIMERS, MAX_STEAM_TIMERS, type SteamTimers } from "../state/skinSettings";

function steamRecordTitle(record: SteamRecord): string {
  const date = new Date(record.timestamp);
  if (Number.isNaN(date.getTime())) return record.id;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function steamNotes(record: SteamRecord): string {
  const notes = record.annotations?.notes ?? record.annotations?.steamNotes ?? record.annotations?.milkNotes;
  return typeof notes === "string" && notes.trim() ? notes : "No notes";
}

function keyFromTimerLabel(label: string): string {
  const key = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return key || "timer";
}

function uniqueTimerKey(baseKey: string, existingKeys: Set<string>): string {
  let key = baseKey;
  let index = 2;
  while (existingKeys.has(key)) {
    key = `${baseKey}-${index}`;
    index += 1;
  }
  return key;
}

function timersFromEntries(entries: SteamTimerPreset[]): SteamTimers {
  const timers: SteamTimers = {};
  for (const entry of entries.slice(0, MAX_STEAM_TIMERS)) {
    timers[entry.key] = normalizeTimerSeconds(entry.seconds);
  }
  return timers;
}

export function SteamPage({
  profileTitle,
  timers,
  onReview,
  countdown,
  onToggleSteam,
  onUpdateTimers,
  steamActive = false,
  steamFlowing = false,
  steamFlow,
  onSteamFlow,
  station,
  steamHistory = []
}: {
  profileTitle: string;
  timers: SteamTimers;
  onReview: () => void;
  countdown: SteamCountdown;
  onToggleSteam: () => void;
  onUpdateTimers?: (timers: SteamTimers) => Promise<void> | void;
  steamActive?: boolean;
  steamFlowing?: boolean;
  steamFlow?: number;
  onSteamFlow?: (flow: number) => void;
  station?: ReactNode;
  steamHistory?: SteamRecord[];
}) {
  const [timerEntries, setTimerEntries] = useState(() => steamTimerPresets(timers));
  const selectedTimerKey = countdown.presetKey;
  const running = steamActive || countdown.armed;

  useEffect(() => setTimerEntries(steamTimerPresets(timers)), [timers]);

  const applyTimerEntries = (nextEntries: SteamTimerPreset[], nextSelectedKey = selectedTimerKey) => {
    const cappedEntries = nextEntries.slice(0, MAX_STEAM_TIMERS);
    setTimerEntries(cappedEntries);
    const key = cappedEntries.some((entry) => entry.key === nextSelectedKey) ? nextSelectedKey : cappedEntries[0]?.key ?? "medium";
    if (key !== selectedTimerKey) countdown.select(key);
    void onUpdateTimers?.(timersFromEntries(cappedEntries));
  };
  const updateTimerName = (timerKey: string, label: string) => {
    const existingKeys = new Set(timerEntries.filter((entry) => entry.key !== timerKey).map((entry) => entry.key));
    const nextKey = label.trim() ? uniqueTimerKey(keyFromTimerLabel(label), existingKeys) : timerKey;
    const nextEntries = timerEntries.map((entry) => (entry.key === timerKey ? { ...entry, key: nextKey, label } : entry));
    applyTimerEntries(nextEntries, selectedTimerKey === timerKey ? nextKey : selectedTimerKey);
  };
  const updateTimerSeconds = (timerKey: string, seconds: number) => {
    applyTimerEntries(timerEntries.map((entry) => (entry.key === timerKey ? { ...entry, seconds: normalizeTimerSeconds(seconds) } : entry)));
  };
  const addTimer = () => {
    if (timerEntries.length >= MAX_STEAM_TIMERS) return;
    const existingKeys = new Set(timerEntries.map((entry) => entry.key));
    const label = `Timer ${timerEntries.length + 1}`;
    const key = uniqueTimerKey(keyFromTimerLabel(label), existingKeys);
    applyTimerEntries([...timerEntries, { key, label, seconds: DEFAULT_STEAM_TIMERS.medium }], key);
  };
  const removeTimer = (timerKey: string) => {
    if (timerEntries.length <= 1) return;
    applyTimerEntries(timerEntries.filter((entry) => entry.key !== timerKey));
  };
  return (
    <div className="workflow-grid steam-workspace" data-with-station={Boolean(station) || undefined}>
      <section className="panel steam-panel">
        <div>
          <span className="eyebrow">Steam Workflow</span>
          <h2>{profileTitle}</h2>
        </div>
        <div>
          <span className="muted">Preset countdown</span>
          <div className="steam-timer" role="timer" aria-label="Preset countdown">{formatSteamTime(countdown.remaining)}</div>
          {countdown.armed && !steamFlowing && <small className="muted">Waiting for steam flow</small>}
        </div>
        <div className="steam-actions">
          <button type="button" className="primary-button" onClick={onToggleSteam}>
            {running ? <Pause size={18} /> : <Play size={18} />}
            {running ? "Pause" : "Start"}
          </button>
          <button type="button" className="ghost-button" onClick={countdown.reset}>
            <RotateCcw size={18} />
            Reset
          </button>
          <button type="button" className="ghost-button" onClick={onReview}>
            Shot Review
          </button>
        </div>
        <SteamPresetButtons presets={timerEntries} selectedKey={selectedTimerKey} onSelect={(key) => countdown.select(key)} />
        {onSteamFlow && <SteamPowerButtons flow={steamFlow} onSelect={onSteamFlow} />}
        <div className="steam-timer-editor" aria-label="Steam timers">
          {timerEntries.map((timer) => {
            const displayLabel = timer.label || steamTimerLabel(timer.key);
            return (
              <div className="steam-timer-row" key={timer.key}>
                <label>
                  <span>Name</span>
                  <input
                    aria-label={`Timer name ${displayLabel}`}
                    value={timer.label}
                    onChange={(event) => updateTimerName(timer.key, event.target.value)}
                  />
                </label>
                <label>
                  <span>Seconds</span>
                  <input
                    aria-label={`Timer seconds ${displayLabel}`}
                    type="number"
                    min="1"
                    value={timer.seconds}
                    onChange={(event) => updateTimerSeconds(timer.key, Number(event.target.value))}
                  />
                </label>
                <button
                  type="button"
                  className="icon-button timer-remove-button"
                  aria-label={`Remove ${displayLabel} timer`}
                  title={`Remove ${displayLabel} timer`}
                  disabled={timerEntries.length <= 1}
                  onClick={() => removeTimer(timer.key)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            );
          })}
          <button type="button" className="ghost-button compact-button" disabled={timerEntries.length >= MAX_STEAM_TIMERS} onClick={addTimer}>
            <Plus size={17} />
            Add timer
          </button>
        </div>
      </section>
      {station}
      <section className="panel wide">
        <h2>Steam History</h2>
        {steamHistory.length === 0 ? (
          <p className="muted">No steam sessions recorded yet.</p>
        ) : (
          steamHistory.slice(0, 5).map((record) => {
            const sampleCount = record.measurements?.length ?? 0;
            return (
              <div className="list-row" key={record.id}>
                <strong>{steamRecordTitle(record)}</strong>
                <span>{steamNotes(record)}</span>
                <span>{sampleCount} samples</span>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
