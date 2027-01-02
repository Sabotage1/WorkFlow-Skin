import type {
  BurrType,
  AppInfo,
  Bean,
  BeanBatch,
  De1AdvancedMachineSettings,
  De1MachineCalibration,
  De1MachineSettings,
  DecentAccountStatus,
  DeviceInfo,
  DisplayState,
  Grinder,
  JsonMap,
  MachineState,
  PluginManifest,
  Profile,
  ProfileRecord,
  ReaPrimeSettings,
  SensorListItem,
  ShotPage,
  ShotAnnotations,
  ShotRecord,
  SteamRecord,
  UpdateDe1MachineSettings,
  SteamSettings,
  Workflow,
  WorkflowContext
} from "./types";
import { SKIN_RELEASE_ASSET, SKIN_RELEASE_REPO } from "./skinReleases";
import { readFirmwareProgress, type AppUpdateState, type FirmwareCatalog, type FirmwareProgressEvent } from "./updateTypes";

export interface CreateBeanPayload {
  roaster: string;
  name: string;
  country?: string;
  region?: string;
  processing?: string;
  notes?: string;
  extras?: JsonMap;
}

export interface CreateBatchPayload {
  roastDate?: string;
  roastLevel?: string;
  notes?: string;
  extras?: JsonMap;
}

export interface UpdateBeanPayload extends Partial<Omit<CreateBeanPayload, "country" | "region" | "processing" | "notes">> {
  country?: string | null;
  region?: string | null;
  processing?: string | null;
  notes?: string | null;
  archived?: boolean;
}

export interface UpdateBatchPayload extends Partial<Omit<CreateBatchPayload, "roastDate" | "roastLevel" | "notes">> {
  roastDate?: string | null;
  roastLevel?: string | null;
  notes?: string | null;
  archived?: boolean;
  openDate?: string;
  weight?: number;
  weightRemaining?: number;
}

export interface CreateGrinderPayload {
  model: string;
  burrType: BurrType;
  burrs?: string;
  settingType?: "numeric" | "preset";
  notes?: string;
  extras?: JsonMap;
}

export interface UpdateGrinderPayload extends Partial<CreateGrinderPayload> {
  archived?: boolean;
  burrs?: string;
  burrSize?: number;
  burrType?: BurrType;
  settingValues?: string[] | null;
  settingSmallStep?: number | null;
  settingBigStep?: number | null;
}

export interface UpdateProfilePayload {
  profile?: Profile;
  metadata?: JsonMap;
}

export interface CreateProfilePayload {
  profile: Profile;
  parentId?: string;
  metadata?: JsonMap;
}

export interface ScanDevicesOptions {
  connect?: boolean;
  quick?: boolean;
  connectPreferredScaleEarly?: boolean;
}

export function apiBaseUrl(locationUrl?: URL): string {
  if (!locationUrl && typeof window === "undefined") return "http://localhost:8080";
  const url = locationUrl ?? new URL(window.location.href);
  return `${url.protocol}//${url.hostname}:8080`;
}

export function apiWebSocketBaseUrl(locationUrl?: URL): string {
  const url = new URL(apiBaseUrl(locationUrl));
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return `${url.protocol}//${url.hostname}:${url.port}`;
}

export class ReaPrimeApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "ReaPrimeApiError";
  }
}

export function isTransientApiError(error: unknown): boolean {
  return error instanceof TypeError ||
    (error instanceof Error && error.name === "AbortError") ||
    (error instanceof ReaPrimeApiError && [408, 409, 429, 500, 502, 503, 504].includes(error.status));
}

const SETTINGS_KEY = "settings";

function localSettingsKey(namespace: string, key: string): string {
  return `reaprime-skin:${namespace}:${key}`;
}

function storageFallbackAllowed(error: unknown): boolean {
  if (error instanceof ReaPrimeApiError) return error.status === 400 || error.status === 404 || error.status === 405;
  return error instanceof TypeError;
}

function readLocalSetting<T>(namespace: string, key: string): T | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const raw = storage.getItem(localSettingsKey(namespace, key));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalSetting(namespace: string, key: string, value: unknown): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    storage.setItem(localSettingsKey(namespace, key), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export class ReaPrimeApi {
  private readonly listCache = new Map<string, { etag: string; value: unknown }>();

  constructor(private readonly baseUrl = apiBaseUrl(), private readonly deviceOnly = false) {}

  private async request<T>(path: string, init: RequestInit = {}, timeoutMs = this.deviceOnly ? 10000 : undefined, conditionalList = false): Promise<T> {
    const method = init.method ?? "GET";
    const cached = conditionalList ? this.listCache.get(path) : undefined;
    const controller = timeoutMs ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        ...(this.deviceOnly ? { cache: "no-store" as const } : {}),
        ...(controller ? { signal: controller.signal } : {}),
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cached ? { "If-None-Match": cached.etag } : {}),
          ...(init.headers ?? {})
        }
      });
      if (response.status === 304 && cached) return cached.value as T;
      const text = await response.text();
      if (!response.ok) {
        throw new ReaPrimeApiError(`${method} ${path} failed: ${response.status} ${text}`, response.status);
      }
      const value = text ? (JSON.parse(text) as T) : (undefined as T);
      const etag = conditionalList ? response.headers?.get("etag") : null;
      if (etag) {
        this.listCache.set(path, { etag, value });
        if (this.listCache.size > 32) {
          const oldest = this.listCache.keys().next().value;
          if (oldest !== undefined) this.listCache.delete(oldest);
        }
      }
      return value;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  listProfiles() {
    return this.request<ProfileRecord[]>("/api/v1/profiles", {}, undefined, this.deviceOnly);
  }

  getInstalledWorkFlowSkin() {
    return this.request<{ id: string; version: string | null }>("/api/v1/webui/skins/workflow-skin", { cache: "no-store" }, 8000);
  }

  installWorkFlowSkin() {
    return this.request<{ success: boolean }>("/api/v1/webui/skins/install/github-release", {
      method: "POST",
      body: JSON.stringify({ repo: SKIN_RELEASE_REPO, asset: SKIN_RELEASE_ASSET, prerelease: false })
    }, 180000);
  }

  getFirmwareCatalog() {
    return this.request<FirmwareCatalog>("/api/v1/machine/firmware", {}, 8000);
  }

  getFirmwareMachineInfo() {
    return this.request<{ model?: string; version?: string; serialNumber?: string }>("/api/v1/machine/info", {}, 5000);
  }

  getAppUpdateState() {
    return this.request<AppUpdateState>("/api/v1/update", {}, 8000);
  }

  appUpdateSocketUrl() {
    const url = new URL(this.baseUrl);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return `${url.origin}/ws/v1/update`;
  }

  async streamFirmwareUpdate(
    source: { artifactId: string } | { file: Blob },
    onProgress: (event: FirmwareProgressEvent) => void,
    signal: AbortSignal
  ) {
    const managed = "artifactId" in source;
    const path = managed ? "/api/v1/machine/firmware/apply" : "/api/v1/machine/firmware";
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": managed ? "application/json" : "application/octet-stream" },
      body: managed ? JSON.stringify({ artifactId: source.artifactId, force: false }) : source.file,
      signal
    });
    if (!response.ok) throw new ReaPrimeApiError("Decaid could not start the firmware update.", response.status);
    await readFirmwareProgress(response, onProgress);
  }

  cancelFirmwareUpdate() {
    return this.request<{ operation: FirmwareCatalog["operation"] }>("/api/v1/machine/firmware", { method: "DELETE" }, 8000);
  }

  listDefaultProfiles() {
    return this.request<ProfileRecord[]>("/api/v1/profiles/defaults");
  }

  getProfileLineage(id: string) {
    return this.request<ProfileRecord[]>(`/api/v1/profiles/${encodeURIComponent(id)}/lineage`, {}, 8000);
  }

  updateProfile(id: string, payload: UpdateProfilePayload) {
    return this.request<ProfileRecord>(`/api/v1/profiles/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
  }

  createProfile(payload: CreateProfilePayload) {
    return this.request<ProfileRecord>("/api/v1/profiles", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  getWorkflow() {
    return this.request<Workflow>("/api/v1/workflow", {}, 10000);
  }

  updateWorkflow(patch: Omit<Partial<Workflow>, "context" | "steamSettings"> & {
    steamSettings?: Partial<SteamSettings>;
    context?: Omit<WorkflowContext, "targetDoseWeight" | "beanBatchId" | "coffeeName" | "coffeeRoaster"> & {
      targetDoseWeight?: number | null;
      beanBatchId?: string | null;
      coffeeName?: string | null;
      coffeeRoaster?: string | null;
    };
  }) {
    return this.request<Workflow>("/api/v1/workflow", {
      method: "PUT",
      body: JSON.stringify(patch)
    }, 60000);
  }

  listBeans(includeArchived = false) {
    return this.request<Bean[]>(`/api/v1/beans?includeArchived=${includeArchived}`, {}, undefined, this.deviceOnly);
  }

  listAllBatches(includeArchived = false) {
    return this.request<BeanBatch[]>(`/api/v1/bean-batches?includeArchived=${includeArchived}`, {}, undefined, this.deviceOnly);
  }

  createBean(payload: CreateBeanPayload) {
    return this.request<Bean>("/api/v1/beans", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  deleteBean(id: string) {
    return this.request<void>(`/api/v1/beans/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  }

  updateBean(id: string, payload: UpdateBeanPayload) {
    return this.request<Bean>(`/api/v1/beans/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
  }

  listBatches(beanId: string) {
    return this.request<BeanBatch[]>(`/api/v1/beans/${encodeURIComponent(beanId)}/batches?includeArchived=false`);
  }

  createBatch(beanId: string, payload: CreateBatchPayload) {
    return this.request<BeanBatch>(`/api/v1/beans/${encodeURIComponent(beanId)}/batches`, {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  updateBatch(id: string, payload: UpdateBatchPayload) {
    return this.request<BeanBatch>(`/api/v1/bean-batches/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
  }

  listGrinders() {
    return this.request<Grinder[]>("/api/v1/grinders?includeArchived=false");
  }

  createGrinder(payload: CreateGrinderPayload) {
    return this.request<Grinder>("/api/v1/grinders", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  updateGrinder(id: string, payload: UpdateGrinderPayload) {
    return this.request<Grinder>(`/api/v1/grinders/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
  }

  deleteGrinder(id: string) {
    return this.request<void>(`/api/v1/grinders/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  }

  listShots(params: Record<string, string | number | undefined> = {}) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") search.set(key, String(value));
    }
    const query = search.toString();
    return this.request<ShotPage | ShotRecord[]>(`/api/v1/shots${query ? `?${query}` : ""}`, {}, undefined, this.deviceOnly);
  }

  listShotIds() {
    return this.request<Array<string | { id?: string; shotId?: string }>>("/api/v1/shots/ids");
  }

  getShot(id: string) {
    return this.request<ShotRecord>(`/api/v1/shots/${encodeURIComponent(id)}`, {}, 10000);
  }

  getLatestShot() {
    return this.request<ShotRecord | null>("/api/v1/shots/latest", {}, 10000);
  }

  updateShot(id: string, patch: Partial<Omit<ShotRecord, "annotations" | "workflow">> & {
    workflow?: Omit<Workflow, "context"> & {
      context?: Omit<WorkflowContext, "beanBatchId" | "coffeeName" | "coffeeRoaster"> & {
        beanBatchId?: string | null;
        coffeeName?: string | null;
        coffeeRoaster?: string | null;
      };
    };
    annotations?: { [Field in keyof ShotAnnotations]?: ShotAnnotations[Field] | null };
  }) {
    return this.request<ShotRecord>(`/api/v1/shots/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(patch)
    });
  }

  listSteams() {
    return this.request<SteamRecord[]>("/api/v1/steams");
  }

  getSteam(id: string) {
    return this.request<SteamRecord>(`/api/v1/steams/${encodeURIComponent(id)}`);
  }

  async getKv<T>(namespace: string, key: string): Promise<T | null> {
    try {
      const value = await this.request<T>(`/api/v1/store/${encodeURIComponent(namespace)}/${encodeURIComponent(key)}`);
      if (!this.deviceOnly && value !== null && value !== undefined) writeLocalSetting(namespace, key, value);
      return value;
    } catch (error) {
      if ((this.deviceOnly && error instanceof TypeError) || !storageFallbackAllowed(error)) throw error;
    }

    try {
      const value = await this.request<T>(`/api/v1/kv/${encodeURIComponent(namespace)}/${encodeURIComponent(key)}`);
      if (!this.deviceOnly && value !== null && value !== undefined) writeLocalSetting(namespace, key, value);
      return value;
    } catch (error) {
      if ((this.deviceOnly && error instanceof TypeError) || !storageFallbackAllowed(error)) throw error;
    }

    if (key === SETTINGS_KEY) {
      try {
        const value = await this.request<T>(`/api/v1/plugins/${encodeURIComponent(namespace)}/settings`);
        if (value && typeof value === "object" && Object.keys(value as object).length > 0) {
          if (!this.deviceOnly) writeLocalSetting(namespace, key, value);
          return value;
        }
      } catch (error) {
        if ((this.deviceOnly && error instanceof TypeError) || !storageFallbackAllowed(error)) throw error;
      }
    }

    return this.deviceOnly ? null : readLocalSetting<T>(namespace, key);
  }

  listKvKeys(namespace: string) {
    return this.request<string[]>(`/api/v1/store/${encodeURIComponent(namespace)}`);
  }

  async deleteKv(namespace: string, key: string) {
    try {
      const result = await this.request<{ deleted: boolean }>(
        `/api/v1/store/${encodeURIComponent(namespace)}/${encodeURIComponent(key)}`, { method: "DELETE" }
      );
      return result?.deleted !== false;
    } catch (error) {
      if (error instanceof ReaPrimeApiError && error.status === 404) return false;
      throw error;
    }
  }

  async putKv(namespace: string, key: string, value: unknown) {
    try {
      await this.request<void>(`/api/v1/store/${encodeURIComponent(namespace)}/${encodeURIComponent(key)}`, {
        method: "POST",
        body: JSON.stringify(value)
      });
      if (!this.deviceOnly) writeLocalSetting(namespace, key, value);
      return;
    } catch (error) {
      if ((this.deviceOnly && error instanceof TypeError) || !storageFallbackAllowed(error)) throw error;
    }

    try {
      await this.request<void>(`/api/v1/kv/${encodeURIComponent(namespace)}/${encodeURIComponent(key)}`, {
        method: "PUT",
        body: JSON.stringify(value)
      });
      if (!this.deviceOnly) writeLocalSetting(namespace, key, value);
      return;
    } catch (error) {
      if ((this.deviceOnly && error instanceof TypeError) || !storageFallbackAllowed(error)) throw error;
    }

    if (key === SETTINGS_KEY) {
      try {
        await this.request<void>(`/api/v1/plugins/${encodeURIComponent(namespace)}/settings`, {
          method: "POST",
          body: JSON.stringify(value)
        });
        if (!this.deviceOnly) writeLocalSetting(namespace, key, value);
        return;
      } catch (error) {
        if ((this.deviceOnly && error instanceof TypeError) || !storageFallbackAllowed(error)) throw error;
      }
    }

    if (this.deviceOnly) throw new Error("Decaid could not save this on the tablet.");
    if (!writeLocalSetting(namespace, key, value)) {
      throw new Error(`Could not save ${namespace}/${key}: remote storage unavailable and local storage failed`);
    }
  }

  listSensors() {
    return this.request<SensorListItem[]>("/api/v1/sensors");
  }

  executeSensor(id: string, commandId: string, params?: Record<string, unknown>) {
    const sensorId = id.trim().replace(/^\/+|\/+$/g, "");
    return this.request<{ status: "ok" | "error"; result?: unknown; message?: string }>(
      `/api/v1/sensors/${encodeURIComponent(sensorId)}/execute`,
      {
        method: "POST",
        body: JSON.stringify({ commandId, params })
      },
      sensorId.startsWith("plugin:") ? 12000 : 35000
    );
  }

  getMachineState(timeoutMs = 10000) {
    return this.request<MachineState>("/api/v1/machine/state", {}, timeoutMs);
  }

  getDefaultSkin() {
    return this.request<{ id?: string; skinId?: string }>("/api/v1/webui/skins/default", {}, 4000);
  }

  getAppInfo(timeoutMs?: number) {
    return this.request<AppInfo>("/api/v1/info", {}, timeoutMs);
  }

  getSettings() {
    return this.request<ReaPrimeSettings>("/api/v1/settings");
  }

  updateSettings(patch: Partial<ReaPrimeSettings>) {
    return this.request<void>("/api/v1/settings", {
      method: "POST",
      body: JSON.stringify(patch)
    });
  }

  getDecentAccount() {
    return this.request<DecentAccountStatus>("/api/v1/account/decent");
  }

  listDevices() {
    return this.request<DeviceInfo[]>("/api/v1/devices", {}, 10000);
  }

  scanDevices(options: ScanDevicesOptions = {}) {
    const search = new URLSearchParams();
    if (options.connect !== undefined) search.set("connect", String(options.connect));
    if (options.quick !== undefined) search.set("quick", String(options.quick));
    if (options.connectPreferredScaleEarly !== undefined) search.set("connectPreferredScaleEarly", String(options.connectPreferredScaleEarly));
    const query = search.toString();
    return this.request<DeviceInfo[]>(`/api/v1/devices/scan${query ? `?${query}` : ""}`, {}, options.quick ? 10000 : 60000);
  }

  connectDevice(deviceId: string) {
    return this.request<void>("/api/v1/devices/connect", {
      method: "PUT",
      body: JSON.stringify({ deviceId })
    }).catch((primaryError) => {
      // Decaid 0.8.5 reports transport failures/conflicts explicitly. Repeating
      // them with obsolete payloads only competes with native BLE recovery.
      if (!(primaryError instanceof ReaPrimeApiError) || ![400, 404, 405].includes(primaryError.status)) throw primaryError;
      return this.request<void>("/api/v1/devices/connect", {
        method: "PUT",
        body: JSON.stringify({ id: deviceId })
      }).catch(() =>
        this.request<void>("/api/v1/devices/connect", {
          method: "POST",
          body: JSON.stringify({ deviceId })
        }).catch(() => {
          throw primaryError;
        })
      );
    });
  }

  getDisplay() {
    return this.request<DisplayState>("/api/v1/display");
  }

  setDisplayBrightness(brightness: number) {
    return this.request<DisplayState>("/api/v1/display/brightness", {
      method: "PUT",
      body: JSON.stringify({ brightness })
    }, 5000);
  }

  requestWakeLock() {
    return this.request<DisplayState>("/api/v1/display/wakelock", {
      method: "POST"
    }, 5000);
  }

  releaseWakeLock() {
    return this.request<DisplayState>("/api/v1/display/wakelock", {
      method: "DELETE"
    }, 5000);
  }

  getMachineSettings() {
    return this.request<De1MachineSettings>("/api/v1/machine/settings");
  }

  updateMachineSettings(payload: UpdateDe1MachineSettings) {
    const body = {
      ...payload,
      ...(typeof payload.usb === "boolean" ? { usb: payload.usb ? "enable" : "disable" } : {})
    };
    return this.request<void>("/api/v1/machine/settings", {
      method: "POST",
      body: JSON.stringify(body)
    });
  }

  getAdvancedMachineSettings() {
    return this.request<De1AdvancedMachineSettings>("/api/v1/machine/settings/advanced");
  }

  updateAdvancedMachineSettings(payload: De1AdvancedMachineSettings) {
    return this.request<void>("/api/v1/machine/settings/advanced", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  resetMachineSettings() {
    return this.request<void>("/api/v1/machine/settings/reset", {
      method: "DELETE"
    });
  }

  getMachineCalibration() {
    return this.request<De1MachineCalibration>("/api/v1/machine/calibration");
  }

  updateMachineCalibration(payload: De1MachineCalibration) {
    return this.request<void>("/api/v1/machine/calibration", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  listPlugins() {
    return this.request<PluginManifest[]>("/api/v1/plugins");
  }

  getPluginSettings<T = JsonMap>(pluginId: string) {
    return this.request<T>(`/api/v1/plugins/${encodeURIComponent(pluginId)}/settings`);
  }

  callPluginEndpoint<T = JsonMap>(pluginId: string, endpoint: string, body?: unknown, method = body === undefined ? "GET" : "POST", query?: Record<string, string>) {
    const search = query ? `?${new URLSearchParams(query)}` : "";
    return this.request<T>(`/api/v1/plugins/${encodeURIComponent(pluginId)}/${encodeURIComponent(endpoint)}${search}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  }

  tareScale() {
    return this.request<void>("/api/v1/scale/tare", {
      method: "PUT"
    });
  }

  startScaleTimer() {
    return this.request<void>("/api/v1/scale/timer/start", { method: "PUT" });
  }

  stopScaleTimer() {
    return this.request<void>("/api/v1/scale/timer/stop", { method: "PUT" });
  }

  resetScaleTimer() {
    return this.request<void>("/api/v1/scale/timer/reset", { method: "PUT" });
  }

  requestMachineState(state: string) {
    return this.request<void>(`/api/v1/machine/state/${encodeURIComponent(state)}`, {
      method: "PUT"
    });
  }

  sleepMachine() {
    return this.request<void>("/api/v1/machine/state/sleeping", { method: "PUT" }, 15000);
  }

  wakeMachine() {
    return this.requestMachineState("idle");
  }
}
