import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import { executeR2Measurement, extractR2Tds, findDifluidR2Sensor, isPluginR2Sensor } from "../api/sensors";
import type { Grinder, SensorListItem, ShotRecord } from "../api/types";
import { bagTitle, type Bag } from "../lib/bags";
import { createBag } from "../lib/bagPersistence";
import { shotContext } from "../lib/shotStats";
import { machineTimestampMs } from "../lib/shotWindow";
import { ReviewPage } from "../pages/ReviewPage";
import type { SkinSettings } from "../state/skinSettings";
import { companionRefreshMs, notifySharedLibraryChanged } from "./sharedLibrary";

const pageSize = 25;

function profileTitle(shot: ShotRecord) {
  return shot.workflow?.profile?.title?.trim() || "Espresso shot";
}

function dateLabel(timestamp: string) {
  const time = new Date(timestamp);
  return Number.isNaN(time.valueOf()) ? "Unknown date" : time.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

const noHistory: ShotRecord[] = [];

async function connectedR2(api: ReaPrimeApi, configuredId?: string): Promise<SensorListItem | null> {
  const [sensors, devices] = await Promise.all([api.listSensors(), api.listDevices()]);
  const detected = findDifluidR2Sensor(sensors);
  const configured = sensors.find(({ id }) => id === configuredId);
  const sensor = detected && isPluginR2Sensor(detected.id) ? detected : configured ?? detected;
  if (!sensor) return null;
  const connected = devices.some((device) => device.state === "connected" && device.available !== false &&
    (device.id === sensor.id || device.id === configuredId || /difluid|\br2\b/i.test(device.name ?? "")));
  return connected ? sensor : null;
}

function ShotReview({ api, shot, bags, settings, reloadLibrary, onBack, onSaved }: {
  api: ReaPrimeApi; shot: ShotRecord; bags: Bag[]; settings: SkinSettings; reloadLibrary: () => void;
  onBack: () => void; onSaved: (shot: ShotRecord) => void;
}) {
  const [grinders, setGrinders] = useState<Grinder[]>([]);
  const [r2Sensor, setR2Sensor] = useState<SensorListItem | null>(null);
  const configuredR2 = settings.r2SensorId;

  useEffect(() => {
    let active = true;
    async function refresh() {
      if (document.visibilityState === "hidden") return;
      const [grindersResult, sensorResult] = await Promise.allSettled([api.listGrinders(), connectedR2(api, configuredR2)]);
      if (!active) return;
      if (grindersResult.status === "fulfilled") setGrinders(grindersResult.value.filter(({ archived }) => !archived));
      setR2Sensor(sensorResult.status === "fulfilled" ? sensorResult.value : null);
    }
    void refresh();
    const timer = window.setInterval(refresh, companionRefreshMs);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [api, configuredR2]);

  const loadShot = useCallback((id: string) => api.getShot(id), [api]);
  const loadBagHistory = useCallback(async (id: string) => {
    const result = await api.listShots({ beanBatchId: id, limit: 6, order: "desc" });
    return Array.isArray(result) ? result : result.items;
  }, [api]);

  async function readR2() {
    const sensor = await connectedR2(api, configuredR2);
    if (!sensor) throw new Error("Connect the R2 in Decaid to read TDS.");
    const result = await executeR2Measurement(api, sensor.id);
    if (result.status === "error") throw new Error(result.message ?? "Could not read from the R2.");
    return extractR2Tds(result.result);
  }

  return <>
    <button type="button" className="ghost-button companion-back" onClick={onBack}><ChevronLeft size={18} /> Shots</button>
    <ReviewPage shot={shot} previousShots={noHistory} deviceOnly
      bags={bags} bagSort={settings.bagSort} requiredBagFields={settings.requiredBagFields}
      grinders={grinders} defaultGrinderId={settings.defaultGrinderId ?? settings.lastGrinderId}
      r2Sensor={r2Sensor} onReadR2={readR2}
      onLoadShot={loadShot} onLoadBagHistory={loadBagHistory}
      onCreateBag={async (bag) => {
        const saved = await createBag(api, bag);
        void notifySharedLibraryChanged(api);
        reloadLibrary();
        return saved;
      }}
      onSaveReview={async ({ annotations, bag }) => {
        const updated = await api.updateShot(shot.id, {
          annotations,
          ...(bag !== undefined ? {
            workflow: { context: { beanBatchId: bag?.id ?? null, coffeeName: bag?.bean ?? null, coffeeRoaster: bag?.roaster ?? null } }
          } : {})
        });
        if (updated?.id !== shot.id) throw new Error("Decaid did not confirm the review was saved.");
        onSaved(updated);
        void notifySharedLibraryChanged(api);
      }} />
  </>;
}

export function CompanionShots({ api, bags, settings, reloadLibrary, bagId, onBag, shotId, observedShotAt, onShot }: {
  api: ReaPrimeApi; bags: Bag[]; settings: SkinSettings; reloadLibrary: () => void;
  bagId: string; onBag: (id: string) => void; shotId: string | null;
  observedShotAt?: number; onShot: (id: string | null) => void;
}) {
  const [page, setPage] = useState(0);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [shots, setShots] = useState<ShotRecord[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [review, setReview] = useState<ShotRecord>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const reviewRevision = useRef(0);

  useEffect(() => {
    let active = true;
    let reading = false;
    let initial = true;
    let retries = 0;
    let retry: number | undefined;
    let reviewId = shotId === "latest" ? null : shotId;
    setLoading(true);
    setError("");
    setReview(undefined);

    async function read() {
      if (!active || reading || document.visibilityState === "hidden") return;
      reading = true;
      const revision = reviewRevision.current;
      try {
        if (shotId !== null) {
          const candidateId = reviewId ?? (await api.getLatestShot())?.id;
          if (!candidateId) throw new Error("Waiting for Decaid to save the completed shot.");
          const shot = await api.getShot(candidateId);
          if (!active) return;
          // A legacy stream may finish before the new shot appears in history.
          if (!reviewId && observedShotAt !== undefined &&
            !(Date.parse(shot.timestamp) >= observedShotAt) &&
            !shot.measurements?.some((sample) => (machineTimestampMs(sample) ?? -Infinity) >= observedShotAt)) {
            throw new Error("Waiting for Decaid to save the completed shot.");
          }
          reviewId = shot.id;
          if (revision === reviewRevision.current) setReview(shot);
        } else {
          const result = await api.listShots({ search, beanBatchId: bagId, limit: pageSize, offset: page * pageSize, order: "desc" });
          if (!active) return;
          const items = Array.isArray(result) ? result : result.items;
          setShots(items);
          setHasNext(Array.isArray(result) ? items.length === pageSize : result.total > (page + 1) * pageSize);
        }
        setError("");
        setLoading(false);
        initial = false;
      } catch (failure) {
        if (!active || !initial) return;
        if (shotId !== null && retries++ < 3) {
          retry = window.setTimeout(() => void read(), 850);
          return;
        }
        setError(shotId === null ? "Could not load shots from the tablet."
          : failure instanceof Error ? failure.message : "Could not load the shot.");
        setLoading(false);
      } finally {
        reading = false;
      }
    }

    const resume = () => void read();
    resume();
    const timer = window.setInterval(resume, companionRefreshMs);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearTimeout(retry);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [api, attempt, bagId, observedShotAt, page, search, shotId]);

  if (shotId !== null) return review
    ? <ShotReview key={review.id} api={api} shot={review} bags={bags} settings={settings} reloadLibrary={reloadLibrary} onBack={() => onShot(null)}
      onSaved={(updated) => {
        reviewRevision.current += 1;
        setReview((current) => current?.id === updated.id ? { ...updated, measurements: updated.measurements ?? current.measurements } : current);
      }} />
    : <>
      <button type="button" className="ghost-button companion-back" onClick={() => onShot(null)}><ChevronLeft size={18} /> Shots</button>
      {loading ? <p role="status">Loading shot…</p> : <p role="alert">{error}</p>}
      {error && <button type="button" className="ghost-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button>}
    </>;

  return <>
    <div className="companion-section-heading"><div><h2>Shots</h2><p>Review your extractions</p></div></div>
    <form className="companion-search" onSubmit={(event) => { event.preventDefault(); setPage(0); setSearch(searchDraft.trim()); setAttempt((value) => value + 1); }}>
      <label className="companion-field">Search shots
        <input type="search" placeholder="Profile, coffee or roaster" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} />
      </label>
      <button className="ghost-button" type="submit" aria-label="Search"><Search size={19} /></button>
    </form>
    <label className="companion-field">Coffee bag
      <select value={bagId} onChange={(event) => { setPage(0); onBag(event.target.value); }}>
        <option value="">All bags</option>
        {bags.map((bag) => <option key={bag.id} value={bag.id}>{bagTitle(bag)}</option>)}
      </select>
    </label>
    {error ? <p role="alert">{error} <button type="button" className="ghost-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button></p> :
      loading ? <p role="status">Loading shots…</p> :
      shots.length ? <div className="companion-list">
        {shots.map((shot) => <button className="companion-row companion-shot-row" type="button" key={shot.id} onClick={() => onShot(shot.id)}>
          <div><strong>{profileTitle(shot)}</strong><small>{[shotContext(shot)?.coffeeName, dateLabel(shot.timestamp)].filter(Boolean).join(" · ")}</small></div>
          <ChevronRight size={18} aria-hidden="true" />
        </button>)}
      </div> : <p className="companion-empty">No shots match your selection.</p>}
    {(hasNext || page > 0) && <div className="companion-actions">
      <button type="button" className="ghost-button" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>Previous</button>
      <button type="button" className="ghost-button" disabled={!hasNext || loading} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </>;
}
