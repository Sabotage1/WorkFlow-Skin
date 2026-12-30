import { useEffect, useState } from "react";
import type { ShotRecord } from "../api/types";
import type { Bag, GrindEntry } from "../lib/bags";
import { grindSizeFromShot, shotContext, shotStats } from "../lib/shotStats";
import { useShotDurations } from "../lib/shotDuration";

export type BagShotPage = { items: ShotRecord[]; nextOffset: number | null };

function displayDate(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Date unavailable";
}

export function BagHistory({ bag, loadBrews, loadGrinds, addGrind, openShot, loadShot }: {
  bag: Bag;
  loadBrews?: (bagId: string, offset: number) => Promise<BagShotPage>;
  loadGrinds?: (bagId: string) => Promise<GrindEntry[]>;
  addGrind?: (bagId: string, entry: GrindEntry) => Promise<GrindEntry[]>;
  openShot?: (shot: ShotRecord) => void;
  loadShot?: (id: string) => Promise<ShotRecord>;
}) {
  const [brews, setBrews] = useState<ShotRecord[]>([]);
  const durations = useShotDurations(brews, loadShot);
  const [loggedGrinds, setLoggedGrinds] = useState<GrindEntry[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(Boolean(loadBrews || loadGrinds));
  const [error, setError] = useState("");
  const [logging, setLogging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [setting, setSetting] = useState("");
  const [grinder, setGrinder] = useState("");
  const [dose, setDose] = useState("");

  useEffect(() => {
    let alive = true;
    void Promise.allSettled([loadBrews?.(bag.id, 0), loadGrinds?.(bag.id)]).then(([shots, grinds]) => {
      if (!alive) return;
      if (shots.status === "fulfilled") {
        setBrews(shots.value?.items ?? []);
        setNextOffset(shots.value?.nextOffset ?? null);
      }
      if (grinds.status === "fulfilled") setLoggedGrinds(grinds.value ?? []);
      if (shots.status === "rejected" || grinds.status === "rejected") setError("Some bag history could not be loaded. Reopen the history to retry.");
      setLoading(false);
    });
    return () => { alive = false; };
  }, [bag.id, loadBrews, loadGrinds]);

  const grinds = [...loggedGrinds, ...brews.flatMap((shot) => {
    const grind = grindSizeFromShot(shot);
    if (!grind?.trim()) return [];
    return [{ id: shot.id, timestamp: shot.timestamp, setting: grind, grinder: shotContext(shot)?.grinderModel,
      dose: shot.annotations?.actualDoseWeight ?? shotContext(shot)?.targetDoseWeight, shot }];
  })].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const loadMore = async () => {
    if (nextOffset === null || !loadBrews) return;
    setLoading(true);
    setError("");
    try {
      const page = await loadBrews(bag.id, nextOffset);
      setBrews((current) => [...current, ...page.items.filter((item) => !current.some(({ id }) => id === item.id))]);
      setNextOffset(page.nextOffset);
    } catch {
      setError("More shots could not be loaded. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const saveGrind = async () => {
    if (!addGrind || !setting.trim() || saving) return;
    const amount = Number(dose);
    if (dose.trim() && (!Number.isFinite(amount) || amount <= 0)) {
      setError("Enter a positive dose or leave it empty.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      setLoggedGrinds(await addGrind(bag.id, {
        id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"), timestamp: new Date().toISOString(), setting: setting.trim(),
        grinder: grinder.trim() || undefined, dose: dose.trim() ? amount : undefined
      }));
      setSetting("");
      setGrinder("");
      setDose("");
      setLogging(false);
    } catch {
      setError("Could not save this grind. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return <div className="bag-history">
    {error && <p role="alert">{error}</p>}
    {loading && <p className="muted" role="status">Loading bag history…</p>}
    <section aria-label="Brew history">
      <h3>Brew history</h3>
      {!loading && brews.length === 0 && <p className="muted">No brews recorded for this bag.</p>}
      {brews.map((shot) => {
        const stats = shotStats(shot);
        const { finalYield } = stats;
        const durationSeconds = stats.durationSeconds ?? durations[shot.id] ?? null;
        const dose = shot.annotations?.actualDoseWeight ?? shotContext(shot)?.targetDoseWeight;
        const grind = grindSizeFromShot(shot);
        const ratio = `${dose ? `${dose} g` : "— g"} → ${finalYield !== null ? `${finalYield} g` : "— g"}`;
        const time = durationSeconds !== null ? ` (${durationSeconds.toFixed(1)} s)` : "";
        return <div className="list-row bag-history-entry" key={shot.id}>
          <div>
            <strong>{shot.workflow?.profile?.title ?? "Espresso"}</strong>
            <span>Grind {grind?.trim() || "—"} · {ratio}{time}</span>
            <small className="muted">{displayDate(shot.timestamp)}</small>
          </div>
          {openShot && <button type="button" className="ghost-button compact-button" onClick={() => openShot(shot)}>Review shot</button>}
        </div>;
      })}
      {nextOffset !== null && <button type="button" className="ghost-button compact-button" disabled={loading} onClick={() => void loadMore()}>
        Load older brews and grind settings
      </button>}
    </section>
    <section aria-label="Grind history">
      <div className="brew-home-section-heading">
        <h3>Grind history</h3>
        {addGrind && <button type="button" className="ghost-button compact-button" aria-expanded={logging}
          onClick={() => setLogging(!logging)} disabled={saving}>{logging ? "Cancel" : "Log grind"}</button>}
      </div>
      {logging && <form className="bag-grind-form" onSubmit={(event) => { event.preventDefault(); void saveGrind(); }}>
        <label className="settings-field">Grind setting<input required value={setting} maxLength={80} onChange={(event) => setSetting(event.target.value)} /></label>
        <label className="settings-field">Grinder<input value={grinder} maxLength={100} onChange={(event) => setGrinder(event.target.value)} /></label>
        <label className="settings-field">Dose (g)<input type="number" min={0.1} step="any" value={dose} onChange={(event) => setDose(event.target.value)} /></label>
        <button type="submit" className="primary-button compact-button" disabled={saving || !setting.trim()}>Save grind</button>
      </form>}
      {!loading && grinds.length === 0 && <p className="muted">No grind settings recorded for this bag.</p>}
      {grinds.map((entry) => {
        const fromShot = "shot" in entry;
        return <div className="list-row bag-history-entry" key={`${fromShot ? "shot" : "log"}-${entry.id}`}>
          <div>
            <strong>{entry.setting}</strong>
            <span className="muted">{[entry.grinder, entry.dose ? `${entry.dose} g` : null, displayDate(entry.timestamp),
              fromShot ? "From brew" : "Logged grind"].filter(Boolean).join(" · ")}</span>
          </div>
        </div>;
      })}
    </section>
  </div>;
}
