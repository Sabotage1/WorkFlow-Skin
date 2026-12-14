import { Activity, Bean, BookOpen, ClipboardList, SlidersHorizontal, Sunrise, Wifi, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ReaPrimeApi } from "../api/reaprime";
import type { ProfileRecord } from "../api/types";
import { compareBags, type Bag } from "../lib/bags";
import { readBags } from "../lib/bagPersistence";
import { isSleepingMode } from "../lib/machineMode";
import { machineStateLabel, machineTargetTemperature, machineTemperature, machineTemperatureSummary } from "../lib/machineState";
import { defaultSkinSettings, loadSkinSettings, type SkinSettings } from "../state/skinSettings";
import { CompanionBags } from "./CompanionBags";
import { CompanionLive } from "./CompanionLive";
import { CompanionProfiles } from "./CompanionProfiles";
import { CompanionShots } from "./CompanionShots";
import { ShotPlanner } from "./ShotPlanner";
import { submitPlan } from "./companionPlan";
import { plannerOptions } from "./plannerOptions";
import { companionRefreshMs } from "./sharedLibrary";
import { useCompanionMachine } from "./useCompanionMachine";

const tabs = [
  { id: "plan", label: "Planner", icon: ClipboardList },
  { id: "live", label: "Live", icon: Activity },
  { id: "shots", label: "Shots", icon: BookOpen },
  { id: "bags", label: "Bags", icon: Bean },
  { id: "profiles", label: "Profiles", icon: SlidersHorizontal }
] as const;
type Tab = typeof tabs[number]["id"];

interface TabletLibrary {
  bags: Bag[];
  profiles: ProfileRecord[];
  settings: SkinSettings;
}

export function CompanionApp() {
  const api = useMemo(() => new ReaPrimeApi(window.location.origin, true), []);
  const [tab, setTab] = useState<Tab>("plan");
  const [liveOpened, setLiveOpened] = useState(false);
  const [shotReview, setShotReview] = useState<{ id: string; observedAt?: number } | null>(null);
  const [shotsBagId, setShotsBagId] = useState("");
  const [planProfileId, setPlanProfileId] = useState("");
  const [library, setLibrary] = useState<TabletLibrary>({ profiles: [], bags: [], settings: defaultSkinSettings });
  const { connection, machine, availablePower, pendingPower, powerError, changePower } = useCompanionMachine(api);
  const [showConnection, setShowConnection] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (tab === "live") return;
    let active = true;
    let reading = false;

    async function refresh() {
      if (!active || reading || document.visibilityState === "hidden") return;
      reading = true;
      try {
        const [settings, bagLibrary, profiles] = await Promise.all([
          loadSkinSettings(api),
          tab === "profiles" ? null : readBags(api),
          tab === "plan" || tab === "profiles" ? api.listProfiles() : null
        ]);
        if (!active) return;
        setLibrary((current) => ({
          bags: bagLibrary ? bagLibrary.bags.sort((left, right) => compareBags(left, right, settings.bagSort)) : current.bags,
          profiles: profiles?.filter((profile) => profile.profile && (!profile.visibility || profile.visibility === "visible")) ?? current.profiles,
          settings
        }));
        setLibraryError("");
      } catch {
        if (active) setLibraryError("Could not refresh the tablet’s library. Retrying…");
      } finally {
        reading = false;
      }
    }

    const resume = () => void refresh();
    void refresh();
    const timer = window.setInterval(resume, companionRefreshMs);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [api, revision, tab]);

  function switchTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setShowConnection(false);
    if (next === "live") setLiveOpened(true);
    window.scrollTo(0, 0);
  }

  const openShot = useCallback((id?: string, observedAt?: number) => {
    setShotsBagId("");
    setShotReview({ id: id ?? "latest", observedAt });
    setTab("shots");
    setShowConnection(false);
    window.scrollTo(0, 0);
  }, []);

  const online = connection === "online";
  const machineAvailable = online && machine?.connected !== false && Boolean(machine?.state?.state);
  const sleeping = machineAvailable && isSleepingMode(machine?.state?.state);
  const status = pendingPower === "wake" ? "Waking…" : pendingPower === "sleep" ? "Going to sleep…" : sleeping ? "Sleeping"
    : machineAvailable ? machineStateLabel(machine?.state?.state, machine?.state?.substate) : "Unavailable";
  const powerAction = pendingPower ?? (sleeping ? "wake" : "sleep");
  const powerLabel = powerAction === "wake" ? "Wake machine" : "Put machine to sleep";
  const temperature = machineAvailable
    ? machineTemperatureSummary(status, machineTemperature(machine, undefined), machineTargetTemperature(machine, undefined), " °C")
    : null;

  async function sendProfile(profileId: string) {
    const [settings, profiles] = await Promise.all([loadSkinSettings(api), api.listProfiles()]);
    if (!plannerOptions(settings, profiles).profiles.some(({ id }) => id === profileId)) {
      throw new Error("Enable this profile in the tablet's preset picker to send it.");
    }
    await submitPlan(api, { kind: "profile", profileId });
    setPlanProfileId(profileId);
    switchTab("plan");
  }

  return <div className="companion-app">
    <header className="companion-header" onKeyDown={(event) => {
      if (event.key === "Escape") setShowConnection(false);
    }}>
      <div className="companion-brand">
        <div className="companion-mark"><Bean size={20} aria-hidden="true" /></div>
        <h1>WorkFlow <span>Companion</span></h1>
      </div>
      <div className="companion-header-controls">
        <div className="companion-machine-status" role="group" aria-label="Machine status">
          <strong>{status}</strong>
          <span aria-label="Machine temperature">{temperature ?? "—"}</span>
        </div>
        {online && (machineAvailable || pendingPower) &&
          <button type="button" className="companion-power-button" disabled={Boolean(pendingPower) || availablePower !== powerAction}
            aria-label={powerLabel} title={powerLabel} onClick={() => void changePower(powerAction)}>
            {powerAction === "wake" ? <Sunrise size={21} aria-hidden="true" /> :
              <span className="companion-sleep-symbol" aria-hidden="true"><span>z</span><span>z</span><span>z</span></span>}
          </button>}
        <div className="companion-connection">
          <button type="button" className="companion-connection-button" data-online={online} aria-label="Tablet connection"
            aria-expanded={showConnection} onClick={() => setShowConnection((visible) => !visible)}>
            {online ? <Wifi size={20} aria-hidden="true" /> : <X size={20} aria-hidden="true" />}
          </button>
          {showConnection && <span className="companion-connection-detail" role="status">
            {online ? "Connected to tablet" : "Disconnected from tablet"}
          </span>}
        </div>
      </div>
    </header>
    <main className="companion-content" id="companion-content">
      {powerError && <p className="companion-feedback error" role="alert">{powerError}</p>}
      {online && libraryError && tab !== "live" && <p className="companion-feedback" role="status">{libraryError}</p>}
      {liveOpened && <div className="companion-live-view" hidden={tab !== "live"}><CompanionLive api={api} active={tab === "live"} sleeping={sleeping} onReview={openShot} /></div>}
      {tab === "shots" && <CompanionShots api={api} settings={library.settings} bags={library.bags} reloadLibrary={reload} bagId={shotsBagId} onBag={setShotsBagId} shotId={shotReview?.id ?? null}
        observedShotAt={shotReview?.observedAt} onShot={(id) => setShotReview(id ? { id } : null)} />}
      {tab === "bags" && <CompanionBags api={api} bags={library.bags} settings={library.settings} reload={reload} onShots={(id) => {
        setShotsBagId(id); setShotReview(null); switchTab("shots");
      }} />}
      {tab === "profiles" && <CompanionProfiles api={api} profiles={library.profiles} settings={library.settings} connected={online}
        reload={reload} onSend={sendProfile} />}
      {tab === "plan" && <ShotPlanner api={api} settings={library.settings} profiles={library.profiles} bags={library.bags}
        initialProfileId={planProfileId} connected={online} />}
    </main>
    <nav className="companion-nav" aria-label="Companion views">
      {tabs.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => switchTab(id)}>
        <Icon size={21} aria-hidden="true" /><span>{label}</span>
      </button>)}
    </nav>
  </div>;
}
