import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import type {
  AppInfo,
  Bean,
  BeanBatch,
  De1AdvancedMachineSettings,
  De1MachineCalibration,
  De1MachineSettings,
  DeviceInfo,
  DisplayState,
  Grinder,
  JsonMap,
  MachineState,
  PluginManifest,
  ProfileRecord,
  SensorListItem,
  ShotRecord,
  SteamRecord,
  VisualizerStatus,
  Workflow
} from "../api/types";
import { buildBag, type Bag } from "../lib/bags";
import { defaultSkinSettings, loadSkinSettings, saveSkinSettings, type SkinSettings } from "./skinSettings";

const FULL_REFRESH_INTERVAL_MS = 30000;

function shotItemsFromPage(shotPage: ShotRecord[] | { items: ShotRecord[] }): ShotRecord[] {
  return Array.isArray(shotPage) ? shotPage : shotPage.items;
}

function shotIdFromListItem(value: string | { id?: string; shotId?: string }): string | null {
  if (typeof value === "string") return value.trim() || null;
  return value.id?.trim() || value.shotId?.trim() || null;
}

function sortShotsNewestFirst(shots: ShotRecord[]): ShotRecord[] {
  return [...shots].sort((left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp));
}

async function loadShotsById(api: ReaPrimeApi): Promise<ShotRecord[]> {
  const ids = (await api.listShotIds())
    .map(shotIdFromListItem)
    .filter((id): id is string => Boolean(id))
    .slice(0, 100);
  if (ids.length === 0) return [];

  const results = await Promise.allSettled(ids.map((id) => api.getShot(id)));
  return sortShotsNewestFirst(
    results.flatMap((result) => (result.status === "fulfilled" && result.value ? [result.value] : []))
  );
}

async function loadShots(api: ReaPrimeApi): Promise<{ items: ShotRecord[]; error: string | null }> {
  try {
    const shotPage = await api.listShots({ limit: 100, order: "desc" });
    return { items: shotItemsFromPage(shotPage), error: null };
  } catch {
    const shotsById = await loadShotsById(api).catch(() => [] as ShotRecord[]);
    if (shotsById.length > 0) return { items: shotsById, error: null };

    const latestShot = await api.getLatestShot().catch(() => null);
    return {
      items: latestShot ? [latestShot] : [],
      error: null
    };
  }
}

export function useReaData(api: ReaPrimeApi) {
  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const profileRevisionRef = useRef(0);
  const [workflow, setWorkflow] = useState<Workflow>({});
  const workflowRevisionRef = useRef(0);
  const [beans, setBeans] = useState<Bean[]>([]);
  const [batches, setBatches] = useState<BeanBatch[]>([]);
  const [grinders, setGrinders] = useState<Grinder[]>([]);
  const [sensors, setSensors] = useState<SensorListItem[]>([]);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [plugins, setPlugins] = useState<PluginManifest[]>([]);
  const [visualizerSettings, setVisualizerSettings] = useState<JsonMap | null>(null);
  const [visualizerStatus, setVisualizerStatus] = useState<VisualizerStatus | null>(null);
  const [displayState, setDisplayState] = useState<DisplayState | null>(null);
  const [machineSettings, setMachineSettings] = useState<De1MachineSettings | null>(null);
  const [advancedMachineSettings, setAdvancedMachineSettings] = useState<De1AdvancedMachineSettings | null>(null);
  const [machineCalibration, setMachineCalibration] = useState<De1MachineCalibration | null>(null);
  const [machineState, setMachineState] = useState<MachineState | null>(null);
  const [shots, setShots] = useState<ShotRecord[]>([]);
  const [steams, setSteams] = useState<SteamRecord[]>([]);
  const [settings, setSettings] = useState<SkinSettings>(defaultSkinSettings);
  const settingsRevisionRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refreshConnectivity = useCallback(async () => {
    // Publish each result as it arrives so an optional display/sensor read
    // cannot hide a successful machine connection during boot.
    await Promise.all([
      api.listSensors().catch(() => [] as SensorListItem[]).then(setSensors),
      api.listDevices().catch(() => [] as DeviceInfo[]).then(setDevices),
      api.getAppInfo().catch(() => null as AppInfo | null).then(setAppInfo),
      api.getMachineState().catch(() => null as MachineState | null).then(setMachineState),
      api.getDisplay().catch(() => null as DisplayState | null).then(setDisplayState)
    ]);
  }, [api]);

  const refreshWorkflow = useCallback(async () => {
    const revision = workflowRevisionRef.current;
    const workflowData = await api.getWorkflow().catch(() => null);
    if (workflowData && workflowRevisionRef.current === revision) setWorkflow(workflowData);
  }, [api]);

  const refreshSupplemental = useCallback(async () => {
    const [beanList, grinderList, shotResult, steamList, de1Settings, de1AdvancedSettings, de1Calibration, pluginList] =
      await Promise.all([
        api.listBeans(),
        api.listGrinders(),
        loadShots(api),
        api.listSteams().catch(() => [] as SteamRecord[]),
        api.getMachineSettings().catch(() => null as De1MachineSettings | null),
        api.getAdvancedMachineSettings().catch(() => null as De1AdvancedMachineSettings | null),
        api.getMachineCalibration().catch(() => null as De1MachineCalibration | null),
        api.listPlugins().catch(() => [] as PluginManifest[])
      ]);
    const batchLists = await Promise.all(beanList.map((bean) => api.listBatches(bean.id)));
    const visualizerPlugin = pluginList.find((plugin) => plugin.id === "visualizer.reaplugin");
    const [pluginSettings, status, lastUpload, backSyncStatus, forwardSyncStatus] = visualizerPlugin
      ? await Promise.all([
          api.getPluginSettings<JsonMap>("visualizer.reaplugin").catch(() => null),
          api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "status").catch(() => null),
          api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "lastUpload").catch(() => null),
          api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "backSyncStatus").catch(() => null),
          api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "forwardSyncStatus").catch(() => null)
        ])
      : [null, null, null, null, null];
    setBeans(beanList);
    setBatches(batchLists.flat());
    setGrinders(grinderList);
    setShots(shotResult.items);
    setSteams(steamList);
    setMachineSettings(de1Settings);
    setAdvancedMachineSettings(de1AdvancedSettings);
    setMachineCalibration(de1Calibration);
    setPlugins(pluginList);
    setVisualizerSettings(pluginSettings);
    setVisualizerStatus(visualizerPlugin ? { status, lastUpload, backSyncStatus, forwardSyncStatus } : null);
    setError(shotResult.error);
  }, [api]);

  const refreshInitial = useCallback(async () => {
    const revision = workflowRevisionRef.current;
    const profileRevision = profileRevisionRef.current;
    const settingsRevision = settingsRevisionRef.current;
    try {
      const [profileList, workflowData, savedSettings, state] = await Promise.all([
        api.listProfiles(),
        api.getWorkflow(),
        loadSkinSettings(api),
        api.getMachineState().catch(() => null as MachineState | null)
      ]);
      if (profileRevisionRef.current === profileRevision) setProfiles(profileList);
      if (workflowRevisionRef.current === revision) setWorkflow(workflowData);
      setMachineState(state);
      if (settingsRevisionRef.current === settingsRevision) setSettings(savedSettings);
      setError(null);
      setLoaded(true);
      // Optional display and peripheral reads must not block presets at boot.
      void refreshConnectivity();
      void refreshSupplemental().catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      });
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoaded(true);
      return false;
    }
  }, [api, refreshConnectivity, refreshSupplemental]);

  const refreshAll = useCallback(async () => {
    const revision = workflowRevisionRef.current;
    const profileRevision = profileRevisionRef.current;
    const settingsRevision = settingsRevisionRef.current;
    try {
      const [
        profileList,
        workflowData,
        beanList,
        grinderList,
        shotResult,
        steamList,
        savedSettings,
        sensorList,
        deviceList,
        info,
        state,
        display,
        de1Settings,
        de1AdvancedSettings,
        de1Calibration,
        pluginList
      ] = await Promise.all([
        api.listProfiles(),
        api.getWorkflow(),
        api.listBeans(),
        api.listGrinders(),
        loadShots(api),
        api.listSteams().catch(() => [] as SteamRecord[]),
        loadSkinSettings(api),
        api.listSensors().catch(() => [] as SensorListItem[]),
        api.listDevices().catch(() => [] as DeviceInfo[]),
        api.getAppInfo().catch(() => null as AppInfo | null),
        api.getMachineState().catch(() => null as MachineState | null),
        api.getDisplay().catch(() => null as DisplayState | null),
        api.getMachineSettings().catch(() => null as De1MachineSettings | null),
        api.getAdvancedMachineSettings().catch(() => null as De1AdvancedMachineSettings | null),
        api.getMachineCalibration().catch(() => null as De1MachineCalibration | null),
        api.listPlugins().catch(() => [] as PluginManifest[])
      ]);
      const batchLists = await Promise.all(beanList.map((bean) => api.listBatches(bean.id)));
      const visualizerPlugin = pluginList.find((plugin) => plugin.id === "visualizer.reaplugin");
      const [pluginSettings, status, lastUpload, backSyncStatus, forwardSyncStatus] = visualizerPlugin
        ? await Promise.all([
            api.getPluginSettings<JsonMap>("visualizer.reaplugin").catch(() => null),
            api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "status").catch(() => null),
            api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "lastUpload").catch(() => null),
            api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "backSyncStatus").catch(() => null),
            api.callPluginEndpoint<JsonMap>("visualizer.reaplugin", "forwardSyncStatus").catch(() => null)
          ])
        : [null, null, null, null, null];
      if (profileRevisionRef.current === profileRevision) setProfiles(profileList);
      if (workflowRevisionRef.current === revision) setWorkflow(workflowData);
      setBeans(beanList);
      setBatches(batchLists.flat());
      setGrinders(grinderList);
      setSensors(sensorList);
      setDevices(deviceList);
      setAppInfo(info);
      setPlugins(pluginList);
      setVisualizerSettings(pluginSettings);
      setVisualizerStatus(visualizerPlugin ? { status, lastUpload, backSyncStatus, forwardSyncStatus } : null);
      setDisplayState(display);
      setMachineSettings(de1Settings);
      setAdvancedMachineSettings(de1AdvancedSettings);
      setMachineCalibration(de1Calibration);
      setMachineState(state);
      setShots(shotResult.items);
      setSteams(steamList);
      if (settingsRevisionRef.current === settingsRevision) setSettings(savedSettings);
      setError(shotResult.error);
      setLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoaded(true);
    }
  }, [api]);

  const refreshInFlight = useRef<Promise<void> | null>(null);
  const refresh = useCallback(async ({ afterWrite = false } = {}) => {
    if (afterWrite) await refreshInFlight.current;
    if (refreshInFlight.current) return refreshInFlight.current;
    const request = refreshAll().finally(() => {
      if (refreshInFlight.current === request) refreshInFlight.current = null;
    });
    refreshInFlight.current = request;
    return request;
  }, [refreshAll]);

  useEffect(() => {
    let disposed = false;
    let timer: number | undefined;
    let failures = 0;
    const load = async () => {
      const ready = await refreshInitial();
      if (!ready && !disposed) {
        timer = window.setTimeout(load, Math.min(1000 * 2 ** Math.min(failures++, 5), 30000));
      }
    };
    void load();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [refreshInitial]);

  useEffect(() => {
    let lastRefreshAt = -Infinity;
    const resume = () => {
      if (document.visibilityState === "hidden" || Date.now() - lastRefreshAt < 1000) return;
      lastRefreshAt = Date.now();
      void refresh();
    };
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refresh();
    }, FULL_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const bags = useMemo<Bag[]>(() => {
    const beanById = new Map(beans.map((bean) => [bean.id, bean]));
    return batches.flatMap((batch) => {
      const bean = beanById.get(batch.beanId);
      return bean ? [buildBag(bean, batch)] : [];
    });
  }, [beans, batches]);

  const persistSettings = useCallback(
    async (next: SkinSettings) => {
      await saveSkinSettings(api, next);
      settingsRevisionRef.current += 1;
      setSettings(next);
    },
    [api]
  );

  const cacheProfile = useCallback((saved: ProfileRecord, previousId?: string) => {
    profileRevisionRef.current += 1;
    setProfiles((current) => {
      const index = current.findIndex((profile) => profile.id === (previousId ?? saved.id));
      if (index < 0) return [...current.filter((profile) => profile.id !== saved.id), saved];
      return current.flatMap((profile, position) => {
        if (position === index) return [saved];
        return profile.id === saved.id ? [] : [profile];
      });
    });
  }, []);

  const cacheShot = useCallback((shot: ShotRecord) => {
    setShots((current) => sortShotsNewestFirst([shot, ...current.filter((item) => item.id !== shot.id)]));
  }, []);

  const setWorkflowData = useCallback((next: Workflow) => {
    workflowRevisionRef.current += 1;
    setWorkflow(next);
  }, []);

  return {
    api,
    profiles,
    workflow,
    beans,
    batches,
    bags,
    grinders,
    sensors,
    devices,
    appInfo,
    plugins,
    visualizerSettings,
    visualizerStatus,
    displayState,
    machineSettings,
    advancedMachineSettings,
    machineCalibration,
    machineState,
    shots,
    steams,
    settings,
    error,
    loaded,
    refresh,
    refreshConnectivity,
    refreshWorkflow,
    setWorkflow: setWorkflowData,
    cacheProfile,
    cacheShot,
    persistSettings
  };
}
