import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import skinManifest from "../../skin-manifest.json";
import { App } from "../App";
import type { AppInfo, Bean, BeanBatch, DecentAccountStatus, DeviceInfo, Grinder, MachineState, ProfileRecord, ReaPrimeSettings, SensorListItem, ShotRecord, Workflow } from "../api/types";
import type { CommunityDownloadPayload, CommunityRecommendation } from "../community/types";
import { defaultSkinSettings, type SkinSettings } from "../state/skinSettings";
import { monthlyUsageToken, USAGE_REPORTING_SETTINGS_KEY, USAGE_REPORTING_URL } from "../lib/usageReporting";

let profiles: ProfileRecord[] = [
  { id: "p1", profile: { title: "Blooming" } },
  { id: "p2", profile: { title: "Classic" } }
];

type DeviceScanContext = {
  machineState: MachineState;
  quick: boolean;
  quickParam: boolean | undefined;
  connect: boolean;
  scanCount: number;
  connectCount: number;
};
type DeviceScanRequest = { path: string; quick: boolean; connect: boolean };
type DeviceConnectContext = { machineState: MachineState; deviceId: string; scanCount: number; connectCount: number };
type WebSocketListener = (event: Event | MessageEvent) => void;

class AppFakeWebSocket {
  static instances: AppFakeWebSocket[] = [];

  readonly url: string;
  private listeners = new Map<string, WebSocketListener[]>();

  constructor(url: string) {
    this.url = url;
    AppFakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: WebSocketListener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  close() {
    this.emit("close", new Event("close"));
  }

  emit(type: string, event: Event | MessageEvent) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

const originalUserAgent = navigator.userAgent;
const originalWebSocket = globalThis.WebSocket;

const communityRecommendation: CommunityRecommendation = {
  id: "rec-12345678",
  createdAt: "2026-06-18T00:00:00.000Z",
  updatedAt: "2026-06-18T00:00:00.000Z",
  submittedBy: "Roy",
  shotScore: 8,
  bag: {
    id: "batch-1",
    beanId: "bean-1",
    roaster: "Pilot",
    name: "Halo",
    bean: "Ethiopia Halo",
    country: "Ethiopia",
    region: "Yirgacheffe",
    process: "Washed",
    roastDate: "2026-06-01",
    roastLevel: "Light",
    notes: "floral"
  },
  profile: {
    originalId: "p1",
    originalTitle: "Blooming",
    fileName: "rec-12345678.json",
    installedTitle: "Blooming - Halo - Roy"
  },
  grinder: { id: "g1", model: "ZP6", burrType: "flat", settingType: "numeric" },
  brew: {
    grindSetting: "4.2",
    beansWeight: 18,
    drinkWeight: 42,
    secondsMin: 28,
    secondsMax: 34,
    notes: "Gentle declining pressure"
  }
};

function responseJson(value: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(value), { status }));
}

function mockReaFetch(
  initialSettings: SkinSettings,
  options: {
    failSettingsPut?: boolean;
    failBatchCreate?: boolean;
    settingsStorageMissing?: boolean;
    rejectProfileUpdate?: boolean;
    updatedProfileId?: string;
    machineState?: MachineState;
    machineStateAfterWakeRequest?: MachineState;
    appInfo?: AppInfo;
    devices?: DeviceInfo[];
    devicesAfterScan?: DeviceInfo[] | ((context: DeviceScanContext) => DeviceInfo[]);
    scanDevicesResult?: DeviceInfo[] | ((context: DeviceScanContext) => DeviceInfo[]);
    sensors?: SensorListItem[];
    sensorsAfterScan?: SensorListItem[];
    shots?: ShotRecord[];
    shotsListStatus?: number;
    shotIds?: string[];
    workflow?: unknown;
    workflowUpdateDelay?: (count: number, nextWorkflow: unknown) => Promise<unknown> | undefined;
    workflowUpdateStaleCount?: number;
    workflowUpdateFailures?: Array<number | "network">;
    sleepMachineDelay?: Promise<unknown>;
    sleepMachineUpdatesState?: boolean;
    sleepMachineStatus?: number;
    sleepMachineBody?: string;
    steams?: unknown[];
    plugins?: unknown[];
    pluginSettings?: unknown;
    visualizerStatus?: Record<string, unknown>;
    displayState?: Record<string, unknown>;
    communityStatus?: number;
    communityRecommendations?: CommunityRecommendation[];
    communityDownloadPayloads?: Record<string, CommunityDownloadPayload>;
    decentAccount?: DecentAccountStatus;
    connectDeviceStatus?: number | ((context: DeviceConnectContext) => number | undefined);
    connectDeviceUpdatesState?: boolean;
    sensorExecuteResults?: Array<{ body: unknown; status?: number }>;
    shotDetailsById?: Record<string, ShotRecord>;
    beans?: Bean[];
    batchesByBeanId?: Record<string, BeanBatch[]>;
    grinders?: Grinder[];
    machineSettings?: Record<string, unknown>;
    advancedMachineSettings?: Record<string, unknown>;
    machineCalibration?: Record<string, unknown>;
    nativeSettings?: ReaPrimeSettings;
    scaleTareStatuses?: number[];
  } = {}
) {
  let savedSettings = initialSettings;
  let workflow: unknown = options.workflow ?? { context: { targetDoseWeight: 18, targetYield: 36 } };
  let shots = options.shots ?? [];
  let machineSettings = options.machineSettings ?? {
    usb: true,
    fan: 40,
    flushTemp: 90,
    flushFlow: 6,
    flushTimeout: 5,
    hotWaterFlow: 6,
    steamFlow: 1.2,
    tankTemp: 0,
    steamPurgeMode: 0
  };
  let advancedMachineSettings = options.advancedMachineSettings ?? {
    heaterPh1Flow: 4,
    heaterPh2Flow: 4,
    heaterIdleTemp: 85,
    heaterPh2Timeout: 10,
    heaterVoltage: 230,
    refillKitSetting: 2
  };
  let machineCalibration = options.machineCalibration ?? { flowMultiplier: 1 };
  let nativeSettings: ReaPrimeSettings = options.nativeSettings ?? { gatewayMode: "disabled" };
  let workflowUpdateCount = 0;
  let displayState = options.displayState ?? { brightness: 100, wakeLockOverride: true };
  let machineState = options.machineState ?? { connected: true, wifi: { connected: true, ipAddress: "192.168.1.20" } };
  let devices = options.devices ?? [];
  let sensors = options.sensors ?? [];
  let beans = options.beans ?? [];
  let grinders = options.grinders ?? [];
  let scanCount = 0;
  let connectCount = 0;
  const scanRequests: DeviceScanRequest[] = [];
  let sensorExecuteCount = 0;
  let scaleTareCount = 0;
  const communityDownloadIds: string[] = [];
  const communityCreatePayloads: unknown[] = [];
  const communityUpdatePayloads: unknown[] = [];
  const communityDeletePayloads: unknown[] = [];
  const communityRatePayloads: unknown[] = [];
  const createdProfilePayloads: unknown[] = [];
  const updatedProfilePayloads: unknown[] = [];
  const updatedShotPayloads: Array<{ id: string; patch: Partial<ShotRecord> }> = [];
  const communityStore = new Map<string, unknown>([
    ["/api/v1/store/workflow-skin/community-display-name", ""],
    ["/api/v1/store/workflow-skin/community-downloaded-profiles", []],
    ["/api/v1/store/workflow-skin/community-uploaded-profiles", []],
    ["/api/v1/store/workflow-skin/community-recommendation-ratings", {}],
    ["/api/v1/store/workflow-skin/community-owner-key", "owner-key"]
  ]);
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? "GET";

    if (url.hostname === "workflow-skin-community.sabotage1.workers.dev" && method === "GET" && url.pathname === "/api/recommendations") {
      if (options.communityStatus) return Promise.resolve(new Response("community unavailable", { status: options.communityStatus }));
      return responseJson({ version: 1, updatedAt: "2026-06-18T00:00:00.000Z", items: options.communityRecommendations ?? [] });
    }

    if (url.hostname === "workflow-skin-community.sabotage1.workers.dev" && method === "GET" && url.pathname.startsWith("/api/download/")) {
      const recommendationId = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      communityDownloadIds.push(recommendationId);
      const payload = options.communityDownloadPayloads?.[recommendationId] ?? {
        recommendation: communityRecommendation,
        profileJson: { title: "Community source profile", notes: "Original notes", steps: [{ name: "bloom", pressure: 2 }] }
      };
      return responseJson(payload);
    }

    if (url.hostname === "workflow-skin-community.sabotage1.workers.dev" && method === "POST" && url.pathname === "/api/recommendations") {
      const body = JSON.parse(String(init.body));
      communityCreatePayloads.push(body);
      const recommendation = {
        id: "created-rec-1",
        createdAt: "2026-06-18T01:00:00.000Z",
        updatedAt: "2026-06-18T01:00:00.000Z",
        shotScore: typeof body.evidence?.enjoyment === "number" ? body.evidence.enjoyment : undefined,
        ...body.recommendation
      };
      return responseJson({
        recommendation,
        index: { version: 1, updatedAt: "2026-06-18T01:00:00.000Z", items: [recommendation] }
      });
    }

    if (url.hostname === "workflow-skin-community.sabotage1.workers.dev" && method === "PUT" && url.pathname.startsWith("/api/recommendations/")) {
      const body = JSON.parse(String(init.body));
      communityUpdatePayloads.push(body);
      const recommendationId = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      const previous = options.communityRecommendations?.find((item) => item.id === recommendationId) ?? communityRecommendation;
      const recommendation = {
        ...previous,
        ...body.recommendation,
        id: recommendationId,
        createdAt: previous.createdAt,
        shotScore: typeof body.evidence?.enjoyment === "number" ? body.evidence.enjoyment : previous.shotScore,
        updatedAt: "2026-06-18T02:00:00.000Z"
      };
      return responseJson({
        recommendation,
        index: { version: 1, updatedAt: "2026-06-18T02:00:00.000Z", items: [recommendation] }
      });
    }

    const ratingMatch = url.hostname === "workflow-skin-community.sabotage1.workers.dev" ? url.pathname.match(/^\/api\/recommendations\/([^/]+)\/rating$/) : null;
    if (ratingMatch && method === "POST") {
      const recommendationId = decodeURIComponent(ratingMatch[1]);
      const body = JSON.parse(String(init.body));
      communityRatePayloads.push({ id: recommendationId, ...body });
      const previous = options.communityRecommendations?.find((item) => item.id === recommendationId) ?? communityRecommendation;
      const recommendation = {
        ...previous,
        communityRatingAverage: body.rating,
        communityRatingCount: 1,
        updatedAt: "2026-06-18T04:00:00.000Z"
      };
      return responseJson({
        rating: body.rating,
        recommendation,
        index: { version: 1, updatedAt: "2026-06-18T04:00:00.000Z", items: [recommendation] }
      });
    }

    if (url.hostname === "workflow-skin-community.sabotage1.workers.dev" && method === "DELETE" && url.pathname.startsWith("/api/recommendations/")) {
      const recommendationId = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      const body = JSON.parse(String(init.body));
      communityDeletePayloads.push({ id: recommendationId, ...body });
      const items = (options.communityRecommendations ?? [communityRecommendation]).filter((item) => item.id !== recommendationId);
      return responseJson({
        id: recommendationId,
        index: { version: 1, updatedAt: "2026-06-18T03:00:00.000Z", items }
      });
    }

    if (method === "GET" && url.pathname === "/api/v1/account/decent") return responseJson(options.decentAccount ?? { connected: true, username: "royack" });

    if (method === "GET" && url.pathname === "/api/v1/profiles") return responseJson(profiles);
    if (method === "PUT" && url.pathname.startsWith("/api/v1/profiles/")) {
      const profileId = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      if (options.rejectProfileUpdate) return Promise.resolve(new Response("Cannot modify default profile content", { status: 400 }));
      const body = JSON.parse(String(init.body)) as { profile?: (typeof profiles)[number]["profile"]; metadata?: Record<string, unknown> };
      updatedProfilePayloads.push({ id: profileId, ...body });
      const current = profiles.find((profile) => profile.id === profileId);
      const updated = { id: options.updatedProfileId ?? profileId, profile: body.profile ?? current?.profile ?? {}, metadata: body.metadata };
      profiles = profiles.map((profile) => (profile.id === profileId ? updated : profile));
      return responseJson(updated);
    }
    if (method === "POST" && url.pathname === "/api/v1/profiles") {
      const body = JSON.parse(String(init.body)) as { profile: (typeof profiles)[number]["profile"]; parentId?: string; metadata?: Record<string, unknown> };
      createdProfilePayloads.push(body);
      const created = { id: "p3", parentId: body.parentId, profile: body.profile, metadata: body.metadata };
      profiles = [...profiles, created];
      return responseJson(created, 201);
    }
    if (method === "GET" && url.pathname === "/api/v1/workflow") return responseJson(workflow);
    if (method === "PUT" && url.pathname === "/api/v1/workflow") {
      workflowUpdateCount += 1;
      const failure = options.workflowUpdateFailures?.[workflowUpdateCount - 1];
      if (failure === "network") return Promise.reject(new TypeError("Failed to fetch"));
      if (failure) return responseJson({ error: "Machine unavailable" }, failure);
      const nextWorkflow = JSON.parse(String(init.body));
      const updateWorkflow = () => {
        if (workflowUpdateCount > (options.workflowUpdateStaleCount ?? 0)) {
          const currentWorkflow = workflow as Workflow;
          workflow = nextWorkflow.profile ? nextWorkflow : {
            ...currentWorkflow,
            ...nextWorkflow,
            ...(nextWorkflow.context ? { context: { ...currentWorkflow?.context, ...nextWorkflow.context } } : {})
          };
        }
        return responseJson(workflow);
      };
      const delay = options.workflowUpdateDelay?.(workflowUpdateCount, nextWorkflow);
      return delay ? delay.then(updateWorkflow) : updateWorkflow();
    }
    if (method === "PUT" && url.pathname === "/api/v1/machine/state/sleeping") {
      if (options.sleepMachineStatus) {
        return Promise.resolve(new Response(options.sleepMachineBody ?? "sleep failed", { status: options.sleepMachineStatus }));
      }
      const sleep = () => {
        if (options.sleepMachineUpdatesState !== false) machineState = { ...machineState, connected: true, state: { state: "sleeping", substate: "idle" } };
        return Promise.resolve(new Response("", { status: 200 }));
      };
      return options.sleepMachineDelay ? options.sleepMachineDelay.then(sleep) : sleep();
    }
    if (method === "PUT" && url.pathname === "/api/v1/machine/state/idle") {
      machineState = options.machineStateAfterWakeRequest ?? { ...machineState, connected: true, state: { state: "idle" } };
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "PUT" && url.pathname === "/api/v1/machine/state/espresso") {
      machineState = { ...machineState, connected: true, state: { state: "espresso", substate: "preinfusion" } };
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "PUT" && url.pathname === "/api/v1/machine/state/steam") {
      machineState = { ...machineState, connected: true, state: { state: "steam", substate: "heating" } };
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/machine/state") {
      return responseJson(machineState);
    }
    if (method === "GET" && url.pathname === "/api/v1/machine/settings") return responseJson(machineSettings);
    if (method === "POST" && url.pathname === "/api/v1/machine/settings") {
      const body = JSON.parse(String(init.body));
      machineSettings = { ...machineSettings, ...body, usb: body.usb === "enable" ? true : body.usb === "disable" ? false : body.usb };
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/machine/settings/advanced") return responseJson(advancedMachineSettings);
    if (method === "POST" && url.pathname === "/api/v1/machine/settings/advanced") {
      const body = JSON.parse(String(init.body));
      if (body.refillKitSetting != null && ![0, 1, 2].includes(body.refillKitSetting)) {
        return responseJson({ error: "refillKitSetting must be 0 (force off), 1 (force on) or 2 (auto)" }, 400);
      }
      advancedMachineSettings = { ...advancedMachineSettings, ...body };
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "DELETE" && url.pathname === "/api/v1/machine/settings/reset") {
      machineSettings = {};
      advancedMachineSettings = {};
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/machine/calibration") return responseJson(machineCalibration);
    if (method === "POST" && url.pathname === "/api/v1/machine/calibration") {
      machineCalibration = { ...machineCalibration, ...JSON.parse(String(init.body)) };
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/info") return responseJson(options.appInfo ?? { localIp: "192.168.1.20", version: "0.7.6" });
    if (method === "GET" && url.pathname === "/api/v1/settings") return responseJson(nativeSettings);
    if (method === "POST" && url.pathname === "/api/v1/settings") {
      nativeSettings = { ...nativeSettings, ...JSON.parse(String(init.body)) };
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/devices") return responseJson(devices);
    if (method === "GET" && url.pathname === "/api/v1/devices/scan") {
      const quickParam = url.searchParams.has("quick") ? url.searchParams.get("quick") === "true" : undefined;
      const quick = quickParam === true;
      const connect = url.searchParams.get("connect") === "true";
      scanRequests.push({ path: `${url.pathname}${url.search}`, quick, connect });
      const context = { machineState, quick, quickParam, connect, scanCount, connectCount };
      scanCount += 1;
      devices = typeof options.devicesAfterScan === "function" ? options.devicesAfterScan(context) : options.devicesAfterScan ?? devices;
      sensors = options.sensorsAfterScan ?? sensors;
      const scanResult = typeof options.scanDevicesResult === "function" ? options.scanDevicesResult(context) : options.scanDevicesResult ?? devices;
      if (quickParam === false && options.scanDevicesResult !== undefined) devices = scanResult;
      return responseJson(scanResult);
    }
    if ((method === "PUT" || method === "POST") && url.pathname === "/api/v1/devices/connect") {
      const body = JSON.parse(String(init.body || "{}")) as { deviceId?: string; id?: string };
      const deviceId = body.deviceId ?? body.id ?? "";
      const connectStatus =
        typeof options.connectDeviceStatus === "function"
          ? options.connectDeviceStatus({ machineState, deviceId, scanCount, connectCount })
          : options.connectDeviceStatus;
      if (connectStatus) return Promise.resolve(new Response(`connect failed for ${String(init.body)}`, { status: connectStatus }));
      connectCount += 1;
      if (options.connectDeviceUpdatesState !== false) {
        devices = devices.map((device) => (device.id === deviceId ? { ...device, state: "connected", available: true } : device));
      }
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/display") return responseJson(displayState);
    if (method === "PUT" && url.pathname === "/api/v1/display/brightness") {
      displayState = { ...displayState, ...JSON.parse(String(init.body)) };
      return responseJson(displayState);
    }
    if (method === "POST" && url.pathname === "/api/v1/display/wakelock") {
      displayState = { ...displayState, wakeLockOverride: true };
      return responseJson(displayState);
    }
    if (method === "DELETE" && url.pathname === "/api/v1/display/wakelock") {
      displayState = { ...displayState, wakeLockOverride: false };
      return responseJson(displayState);
    }
    if (method === "GET" && url.pathname === "/api/v1/beans") return responseJson(beans);
    if (method === "GET" && url.pathname === "/api/v1/bean-batches") return responseJson(Object.values(options.batchesByBeanId ?? {}).flat());
    if (method === "GET" && url.pathname.startsWith("/api/v1/beans/") && url.pathname.endsWith("/batches")) {
      const beanId = decodeURIComponent(url.pathname.split("/")[4] ?? "");
      return responseJson(options.batchesByBeanId?.[beanId] ?? []);
    }
    if (method === "GET" && url.pathname === "/api/v1/grinders") return responseJson(grinders);
    if (method === "GET" && url.pathname === "/api/v1/shots") {
      if (options.shotsListStatus) {
        return Promise.resolve(
          new Response('{"error":"Invalid argument(s): Profile must have a non-empty \\"steps\\" array"}', { status: options.shotsListStatus })
        );
      }
      return responseJson({ items: shots, total: shots.length, limit: 100, offset: 0 });
    }
    if (method === "GET" && url.pathname === "/api/v1/shots/ids") return responseJson(options.shotIds ?? shots.map((shot) => shot.id));
    if (method === "GET" && url.pathname === "/api/v1/shots/latest") return responseJson(shots[0] ?? null);
    if (method === "GET" && url.pathname.startsWith("/api/v1/shots/")) {
      const shotId = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      const shot = options.shotDetailsById?.[shotId] ?? shots.find((item) => item.id === shotId);
      return shot ? responseJson(shot) : Promise.resolve(new Response("Shot not found", { status: 404 }));
    }
    if (method === "PUT" && url.pathname.startsWith("/api/v1/shots/")) {
      const shotId = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      const patch = JSON.parse(String(init.body)) as Partial<ShotRecord>;
      updatedShotPayloads.push({ id: shotId, patch });
      const current = options.shotDetailsById?.[shotId] ?? shots.find((item) => item.id === shotId);
      const updated = { ...current, ...patch, id: shotId, timestamp: current?.timestamp ?? new Date(0).toISOString(), workflow: patch.workflow ?? current?.workflow ?? {} };
      shots = shots.map((item) => (item.id === shotId ? updated : item));
      return responseJson(updated);
    }
    if (method === "PUT" && url.pathname === "/api/v1/scale/tare") {
      const status = options.scaleTareStatuses?.[scaleTareCount];
      scaleTareCount += 1;
      if (status) return Promise.resolve(new Response("scale unavailable", { status }));
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "PUT" && url.pathname.startsWith("/api/v1/scale/timer/")) {
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/steams") return responseJson(options.steams ?? []);
    if (method === "GET" && url.pathname === "/api/v1/sensors") return responseJson(sensors);
    if (method === "POST" && url.pathname.startsWith("/api/v1/sensors/") && url.pathname.endsWith("/execute")) {
      const result = options.sensorExecuteResults?.[sensorExecuteCount] ?? { body: { status: "ok", result: { reading: { tds: 9.8 } } } };
      sensorExecuteCount += 1;
      return responseJson(result.body, result.status);
    }
    if (method === "GET" && url.pathname === "/api/v1/plugins") return responseJson(options.plugins ?? []);
    if (method === "GET" && url.pathname === "/api/v1/plugins/visualizer.reaplugin/settings") return responseJson(options.pluginSettings ?? {});
    if (method === "GET" && url.pathname.startsWith("/api/v1/plugins/visualizer.reaplugin/")) {
      const endpoint = url.pathname.split("/").pop() ?? "";
      return responseJson(options.visualizerStatus?.[endpoint] ?? {});
    }
    if (options.settingsStorageMissing && url.pathname === "/api/v1/store/workflow-skin/settings") {
      return Promise.resolve(new Response("Route not found", { status: 404 }));
    }
    if (options.settingsStorageMissing && url.pathname === "/api/v1/plugins/workflow-skin/settings") {
      return Promise.resolve(new Response("Route not found", { status: 404 }));
    }
    if (options.settingsStorageMissing && url.pathname === "/api/v1/kv/workflow-skin/settings") {
      return Promise.resolve(new Response("Route not found", { status: 404 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/store/workflow-skin/settings") return responseJson(savedSettings);
    if (method === "POST" && url.pathname === "/api/v1/store/workflow-skin/settings") {
      if (options.failSettingsPut) return Promise.resolve(new Response("store unavailable", { status: 500 }));
      savedSettings = JSON.parse(String(init.body)) as SkinSettings;
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname === "/api/v1/kv/workflow-skin/settings") return responseJson(savedSettings);
    if (method === "PUT" && url.pathname === "/api/v1/kv/workflow-skin/settings") {
      if (options.failSettingsPut) return Promise.resolve(new Response("kv unavailable", { status: 500 }));
      savedSettings = JSON.parse(String(init.body)) as SkinSettings;
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && (communityStore.has(url.pathname) || url.pathname.startsWith("/api/v1/store/workflow-skin/preset-bag-"))) return responseJson(communityStore.get(url.pathname) ?? null);
    if (method === "POST" && (communityStore.has(url.pathname) || url.pathname.startsWith("/api/v1/store/workflow-skin/preset-bag-"))) {
      communityStore.set(url.pathname, JSON.parse(String(init.body)));
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "GET" && url.pathname.startsWith("/api/v1/kv/workflow-skin/community-")) {
      return responseJson(communityStore.get(url.pathname.replace("/api/v1/kv", "/api/v1/store")) ?? null);
    }
    if (method === "PUT" && url.pathname.startsWith("/api/v1/kv/workflow-skin/community-")) {
      communityStore.set(url.pathname.replace("/api/v1/kv", "/api/v1/store"), JSON.parse(String(init.body)));
      return Promise.resolve(new Response("", { status: 200 }));
    }
    if (method === "POST" && url.pathname === "/api/v1/beans") return responseJson({ id: "bean-1", roaster: "Pilot", name: "Halo" });
    if (method === "POST" && url.pathname === "/api/v1/beans/bean-1/batches") {
      if (options.failBatchCreate) return Promise.resolve(new Response("batch failed", { status: 500 }));
      return responseJson({ id: "batch-1", beanId: "bean-1" });
    }
    if (method === "DELETE" && url.pathname === "/api/v1/beans/bean-1") return Promise.resolve(new Response("", { status: 200 }));

    return Promise.reject(new Error(`Unhandled ${method} ${url.pathname}${url.search}`));
  });

  return {
    fetchMock,
    get savedSettings() {
      return savedSettings;
    },
    get workflow() {
      return workflow;
    },
    get workflowUpdateCount() {
      return workflowUpdateCount;
    },
    get scanCount() {
      return scanCount;
    },
    get scanRequests() {
      return scanRequests;
    },
    get connectCount() {
      return connectCount;
    },
    get sensorExecuteCount() {
      return sensorExecuteCount;
    },
    get scaleTareCount() {
      return scaleTareCount;
    },
    get communityDownloadIds() {
      return communityDownloadIds;
    },
    get communityCreatePayloads() {
      return communityCreatePayloads;
    },
    get communityUpdatePayloads() {
      return communityUpdatePayloads;
    },
    get communityDeletePayloads() {
      return communityDeletePayloads;
    },
    get communityRatePayloads() {
      return communityRatePayloads;
    },
    get createdProfilePayloads() {
      return createdProfilePayloads;
    },
    get updatedProfilePayloads() {
      return updatedProfilePayloads;
    },
    get updatedShotPayloads() {
      return updatedShotPayloads;
    },
    get communityStore() {
      return communityStore;
    },
    get displayState() {
      return displayState;
    },
    get machineSettings() {
      return machineSettings;
    },
    get advancedMachineSettings() {
      return advancedMachineSettings;
    },
    get machineCalibration() {
      return machineCalibration;
    },
    get nativeSettings() {
      return nativeSettings;
    },
    setMachineState(next: MachineState) {
      machineState = next;
    },
    setWorkflow(next: unknown) {
      workflow = next;
    },
    setShots(next: ShotRecord[]) {
      shots = next;
    },
    setDevices(next: DeviceInfo[]) {
      devices = next;
    }
  };
}

const initialSettings: SkinSettings = {
  ...defaultSkinSettings,
  presetSlots: [
    { label: "Light", profileId: "p1" },
    { label: "Sweet" },
    { label: "Turbo" },
    { label: "Classic" }
  ],
  defaultReviewEnabled: true,
  reviewEnabledByProfile: {},
  skinTitle: "WorkFlow",
  shownProfileIds: ["p1", "p2"],
  profileWorkflows: {}
};

const detectedR2Sensor: SensorListItem = {
  id: "F4:12:FA:FA:AC:E3",
  info: {
    name: "DiFluid R2",
    vendor: "DiFluid",
    data: [{ key: "tds", type: "number", unit: "%" }],
    commands: [{ id: "measure" }]
  }
};

const detectedScaleSensor: SensorListItem = {
  id: "scale-sensor-1",
  info: {
    name: "Acaia Lunar",
    vendor: "Acaia",
    data: [{ key: "weight", type: "number", unit: "g" }]
  }
};


function openMore() {
  const more = screen.getByRole("button", { name: "More" });
  if (more.getAttribute("aria-expanded") !== "true") fireEvent.click(more);
}

async function openShotHistory() {
  await userEvent.click(await screen.findByRole("button", { name: "Shots" }));
  await userEvent.click(await screen.findByRole("button", { name: "History" }));
}

async function openBrewEditing(label: "Edit presets" | "Edit recipe") {
  const toggle = label === "Edit recipe" ? screen.getByLabelText(label) : await screen.findByRole("button", { name: /^(Edit presets|Done editing)$/ });
  if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
}

describe("App shell", () => {
  it("remembers each profile's saved Brew recipe instead of returning to the old 18.6 g dose", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings,
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[0].profile, context: { targetDoseWeight: 18.6, targetYield: 37.2, extras: { workflowSkin: { selectedProfileId: "p1" } } } } });
    const view = render(<App />);
    await screen.findByRole("button", { name: "Light Blooming" });
    if (!screen.getByLabelText("Edit recipe").closest("details")?.open) await openBrewEditing("Edit recipe");
    fireEvent.change(screen.getByLabelText("Dose"), { target: { value: "20" } });
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(fetchState.savedSettings.profileWorkflows.p1).toMatchObject({ brewRecipe: { dose: 20, yield: 40 } }));
    await userEvent.click(screen.getByRole("button", { name: "Sweet Classic" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true"));
    fireEvent.change(screen.getByLabelText("Dose"), { target: { value: "21" } });
    if (!screen.getByLabelText("Edit recipe").closest("details")?.open) await openBrewEditing("Edit recipe");
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(fetchState.savedSettings.profileWorkflows.p2).toMatchObject({ brewRecipe: { dose: 21, yield: 42 } }));
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    await waitFor(() => expect(screen.getByLabelText("Dose")).toHaveValue("20"));
    expect(screen.getByLabelText("Yield")).toHaveValue("40");
    view.unmount();
    fetchState.setWorkflow({ profile: profiles[1].profile, context: { targetDoseWeight: 18.6, targetYield: 37.2, extras: { workflowSkin: { selectedProfileId: "p2" } } } });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Light Blooming" }));
    await waitFor(() => expect(screen.getByLabelText("Dose")).toHaveValue("20"));
    expect(screen.getByLabelText("Yield")).toHaveValue("40");
  });

  it.each([false, true])("saves a per-profile brew temperature (full-width recipe: %s)", async (fullWidth) => {
    profiles = profiles.map((record, index) => index === 0
      ? { ...record, profile: { ...record.profile, steps: [{ name: "Fill", temperature: 92 }, { name: "Pour", temperature: 91 }] } } : record);
    const fetchState = mockReaFetch({
      ...initialSettings,
      ...(fullWidth && { brewHome: { ...initialSettings.brewHome!, fullWidthCards: ["recipe"] } }),
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[0].profile, context: { targetDoseWeight: 18, targetYield: 36, extras: { workflowSkin: { selectedProfileId: "p1" } } } } });
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Light Blooming" })).toHaveAttribute("aria-current", "true"));
    if (!fullWidth) await openBrewEditing("Edit recipe");
    const temperatures = () => (fetchState.workflow as { profile?: { steps?: Array<{ temperature?: number }> } }).profile?.steps?.map((step) => step.temperature);
    expect(screen.getByLabelText("Temperature")).toHaveValue("92");
    fireEvent.change(screen.getByLabelText("Temperature"), { target: { value: "9" } });
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    expect(await screen.findByText(/Enter a temperature from 20 to 105/)).toBeInTheDocument();
    expect(temperatures()).toEqual([92, 91]);
    fireEvent.change(screen.getByLabelText("Temperature"), { target: { value: "90" } });
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(fetchState.savedSettings.profileWorkflows.p1).toMatchObject({ brewRecipe: { dose: 18, yield: 36, temperatureOffset: -2 } }));
    expect(temperatures()).toEqual([90, 89]);
    fireEvent.change(screen.getByLabelText("Dose"), { target: { value: "19" } });
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(fetchState.savedSettings.profileWorkflows.p1).toMatchObject({ brewRecipe: { dose: 19, temperatureOffset: -2 } }));
    await userEvent.click(screen.getByRole("button", { name: "Sweet Classic" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true"));
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    await waitFor(() => expect(temperatures()).toEqual([90, 89]));
    await waitFor(() => expect(screen.getByLabelText("Temperature")).toHaveValue("90"));
  });

  it("restores the default water settings when changing profiles after a legacy 200 mL Work Flow", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings,
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }],
      drinkWorkflows: [{ id: "water", name: "200 mL water", steps: [{ id: "pour", type: "hotWater", volumeMl: 200, temperatureC: 82 }] }]
    }, { workflow: {
      profile: profiles[0].profile,
      hotWaterData: { targetTemperature: 82, duration: 44, volume: 200, flow: 6 },
      context: { beanBatchId: "batch-1", targetDoseWeight: 18, targetYield: 36, extras: { workflowSkin: { selectedProfileId: "p1" } } }
    } });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Sweet Classic" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({
      profile: { title: "Classic" },
      hotWaterData: { targetTemperature: 75, duration: 30, volume: 50, flow: 10 },
      context: { beanBatchId: "batch-1", extras: { workflowSkin: { selectedProfileId: "p2", drinkMachineDefaults: null } } }
    }));
  });

  it("restores the startup profile's saved recipe even when its profile is already selected", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: "p1",
      profileWorkflows: { p1: { milkBased: false, steamTimers: {}, brewRecipe: { dose: 20, yield: 44 } } }
    }, { workflow: { profile: profiles[0].profile, context: { targetDoseWeight: 18.6, targetYield: 37.2, extras: { workflowSkin: { selectedProfileId: "p1" } } } } });
    render(<App />);
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ context: { targetDoseWeight: 20, targetYield: 44 } }));
    await waitFor(() => expect(screen.getByLabelText("Dose")).toHaveValue("20"));
  });

  it("keeps profile controls disabled until a recipe save is confirmed", async () => {
    let releaseSave!: () => void;
    const pending = new Promise<void>((resolve) => { releaseSave = resolve; });
    const fetchState = mockReaFetch(initialSettings, {
      workflow: { profile: profiles[0].profile, context: { targetDoseWeight: 18.6, targetYield: 37.2 } },
      workflowUpdateDelay: () => pending
    });
    render(<App />);
    await screen.findByRole("button", { name: "Light Blooming" });
    if (!screen.getByLabelText("Edit recipe").closest("details")?.open) await openBrewEditing("Edit recipe");
    fireEvent.change(screen.getByLabelText("Dose"), { target: { value: "20" } });
    await userEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    expect(screen.getByRole("button", { name: "Light Blooming" })).toBeDisabled();
    expect(screen.getByLabelText("Dose")).toBeDisabled();
    expect(fetchState.savedSettings.profileWorkflows.p1).toBeUndefined();
    await act(async () => { releaseSave(); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Light Blooming" })).toBeEnabled());
    expect(fetchState.savedSettings.profileWorkflows.p1).toMatchObject({ brewRecipe: { dose: 20, yield: 40 } });
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    profiles = [
      { id: "p1", profile: { title: "Blooming" } },
      { id: "p2", profile: { title: "Classic" } }
    ];
  });

  afterEach(() => {
    delete globalThis.__WORKFLOW_SKIN_ENABLE_TEST_LOGS__;
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: originalUserAgent });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: originalWebSocket });
  });

  it("starts on the brew page and switches navigation tabs", async () => {
    mockReaFetch(initialSettings);
    render(<App />);
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(screen.getByText("Loading presets…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Light" })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Light Blooming" })).toBeInTheDocument();

    openMore();
    await userEvent.click(screen.getByRole("button", { name: /Bags/i }));

    expect(screen.getByRole("heading", { name: "Bags" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Bag Filters" })).toBeInTheDocument();
  });

  it("restores native tare, timer, and weight-stop by moving Full gateway mode to Tracking while idle", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      nativeSettings: { gatewayMode: "full" }
    });
    render(<App />);

    await waitFor(() => expect(fetchState.nativeSettings.gatewayMode).toBe("tracking"));

    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/settings",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ gatewayMode: "tracking" }) })
    );
  });

  it("writes structured skin logs to the console for machine log capture", async () => {
    globalThis.__WORKFLOW_SKIN_ENABLE_TEST_LOGS__ = true;
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => undefined);
    mockReaFetch(initialSettings);

    render(<App />);

    await screen.findByRole("button", { name: "Light Blooming" });
    await waitFor(() => expect(consoleLog.mock.calls.some((call) => String(call[0]).includes('"event":"skin_ready"'))).toBe(true));
    const readyLog = consoleLog.mock.calls
      .map((call) => String(call[0]))
      .find((line) => line.startsWith("[WorkFlow Skin] ") && line.includes('"event":"skin_ready"'));

    expect(readyLog).toEqual(expect.any(String));
    expect(readyLog ?? "").toContain(`"version":"${skinManifest.version}"`);
    expect(readyLog ?? "").toContain('"page":"brew"');
  });

  it("renders WorkFlow in the menu and machine status in the fixed top bar", async () => {
    mockReaFetch({
      ...initialSettings,
      menuCollapsed: false
    }, {
      machineState: { connected: true, state: { state: "heating" }, groupTemperature: 91.2, wifi: { connected: true, ipAddress: "192.168.1.20" } }
    });
    render(<App />);

    const topbar = await screen.findByRole("banner", { name: "Machine status bar" });
    const menuTitle = screen.getByRole("button", { name: "WorkFlow menu" });

    expect(menuTitle).toHaveTextContent("WorkFlow");
    expect(topbar).toHaveTextContent("Heating");
    expect(topbar).toHaveTextContent("91.2°C");
    expect(within(topbar).getByRole("button", { name: "WiFi" })).toBeInTheDocument();
    expect(screen.queryByLabelText("App title")).not.toBeInTheDocument();
  });

  it("switches from measured and target temperatures to the measured group temperature when heating finishes", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: {
        connected: true,
        state: { state: "idle", substate: "Heating" },
        groupTemperature: 86.5,
        targetGroupTemperature: 88
      }
    });
    render(<App />);

    expect(await screen.findByText("Heating · 86.5→88.0°C")).toBeInTheDocument();
    fetchState.setMachineState({
      connected: true,
      state: { state: "idle", substate: "idle" },
      groupTemperature: 88.4,
      targetGroupTemperature: 88
    });
    act(() => window.dispatchEvent(new Event("focus")));

    expect(await screen.findByText("Idle · 88.4°C")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Temp" })).toHaveAttribute("title", "Temp: 88.4°C");
  });

  it("refreshes a stale machine substate when the browser returns from sleep", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle", substate: "pouring" } }
    });
    render(<App />);

    const topbar = await screen.findByRole("banner", { name: "Machine status bar" });
    expect(topbar).toHaveTextContent("Pouring");

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    act(() => window.dispatchEvent(new Event("focus")));

    await waitFor(() => expect(topbar).not.toHaveTextContent("Pouring"));
    expect(topbar).toHaveTextContent("Idle");
  });

  it("does not present cached pouring or temperature data until the physical machine sends a fresh snapshot", async () => {
    AppFakeWebSocket.instances = [];
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "WorkFlow machine freshness integration test" });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: AppFakeWebSocket });
    mockReaFetch(initialSettings, {
      machineState: {
        connected: true,
        state: { state: "espresso", substate: "pouring" },
        groupTemperature: 87.8,
        targetGroupTemperature: 93
      }
    });
    render(<App />);

    await screen.findByRole("button", { name: "Light Blooming" });
    const topbar = screen.getByRole("banner", { name: "Machine status bar" });
    const machineSocket = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/ws/v1/machine/snapshot"));
    expect(machineSocket).toBeDefined();

    act(() => machineSocket?.emit("open", new Event("open")));
    expect(topbar).toHaveTextContent("Disconnected");
    expect(topbar).not.toHaveTextContent("Pouring");
    expect(topbar).not.toHaveTextContent("87.8°C");
    expect(within(topbar).getByRole("button", { name: "Machine" })).toHaveAttribute("title", "Machine: Not connected");
    expect(within(topbar).getByRole("button", { name: "State" })).toHaveAttribute("title", "State: Disconnected");
    expect(within(topbar).getByRole("button", { name: "Temp" })).toHaveAttribute("title", "Temp: —");

    act(() => {
      machineSocket?.emit(
        "message",
        new MessageEvent("message", {
          data: JSON.stringify({
            state: { state: "idle", substate: "idle" },
            groupTemperature: 65,
            targetGroupTemperature: 93
          })
        })
      );
    });
    expect(topbar).toHaveTextContent("Idle · 65.0°C");
    expect(within(topbar).getByRole("button", { name: "Machine" })).toHaveAttribute("title", "Machine: Connected");
    expect(within(topbar).getByRole("button", { name: "State" })).toHaveAttribute("title", "State: Idle");
    expect(within(topbar).getByRole("button", { name: "Temp" })).toHaveAttribute("title", "Temp: 65.0°C");
  });

  it("does not show bulk shot history backend errors on the brew page", async () => {
    mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" }, wifi: { connected: true, ipAddress: "192.168.1.20" } },
      shotsListStatus: 500,
      shotIds: []
    });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/Shot history unavailable/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Profile must have a non-empty/i)).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Machine" })).toHaveAttribute("title", "Machine: Connected");
  });

  it("shows the latest skin version at the bottom of the expanded menu", async () => {
    const currentSkinVersion = typeof skinManifest.version === "string" ? skinManifest.version : "0.0.0";
    mockReaFetch(
      {
        ...initialSettings,
        menuCollapsed: false
      }
    );
    render(<App />);

    const skinVersion = await screen.findByLabelText("Skin version");

    expect(skinVersion).toHaveTextContent(`v${currentSkinVersion}`);
    expect(skinVersion).toHaveClass("latest");
    expect(skinVersion).not.toHaveClass("update-available");
  });

  it("opens WorkFlow release notes from the current version footer", async () => {
    mockReaFetch(
      {
        ...initialSettings,
        menuCollapsed: false
      }
    );
    render(<App />);

    const skinVersion = await screen.findByLabelText("Skin version");

    expect(skinVersion).toHaveClass("latest");
    expect(skinVersion).not.toHaveClass("update-available");
    expect(skinVersion).not.toHaveTextContent("Update");
    await userEvent.click(skinVersion);
    expect(await screen.findByRole("tab", { name: "Updates" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "WorkFlow Skin" })).toBeInTheDocument();
  });

  it("hides the skin version when the menu is minimized", async () => {
    mockReaFetch({ ...initialSettings, menuCollapsed: true });
    render(<App />);

    await screen.findByRole("navigation", { name: "Workflow navigation" });

    expect(screen.queryByLabelText("Skin version")).not.toBeInTheDocument();
  });

  it("shows PreparingForShot as Heating in the machine header", async () => {
    mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "PreparingForShot" }, groupTemperature: 88.3 }
    });
    render(<App />);

    const topbar = await screen.findByRole("banner", { name: "Machine status bar" });

    expect(topbar).toHaveTextContent("Heating");
    expect(topbar).not.toHaveTextContent("PreparingForShot");
  });

  it("shows spaced Preparing for shot as Heating when the machine is warming up", async () => {
    mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "Preparing for shot", substate: "heating" }, groupTemperature: 88.3, targetGroupTemperature: 93 }
    });
    render(<App />);

    const topbar = await screen.findByRole("banner", { name: "Machine status bar" });

    expect(topbar).toHaveTextContent("Heating");
    expect(topbar).not.toHaveTextContent("Preparing for shot");
  });

  it("shows measured heat separately from the profile target for idle plus PreparingForShot", async () => {
    mockReaFetch(initialSettings, {
      machineState: {
        connected: true,
        state: { state: "idle", substate: "PreparingForShot" },
        groupTemperature: 34.6,
        mixTemperature: 31.2,
        targetGroupTemperature: 88
      }
    });
    render(<App />);

    const topbar = await screen.findByRole("banner", { name: "Machine status bar" });

    expect(topbar).toHaveTextContent("Heating · 34.6→88.0°C");
    expect(topbar).not.toHaveTextContent("PreparingForShot");
    expect(within(topbar).getByRole("button", { name: "State" })).toHaveAttribute("title", "State: Heating");
    expect(within(topbar).getByRole("button", { name: "Temp" })).toHaveAttribute("title", "Temp: 34.6°C · Target 88.0°C");
  });

  it("renders on older WebViews without Array.prototype.at", async () => {
    const originalAtDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, "at");
    Object.defineProperty(Array.prototype, "at", { configurable: true, value: undefined });
    try {
      mockReaFetch(initialSettings);
      render(<App />);

      expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "WorkFlow menu" })).toHaveTextContent("WorkFlow");
    } finally {
      if (originalAtDescriptor) {
        Object.defineProperty(Array.prototype, "at", originalAtDescriptor);
      } else {
        delete (Array.prototype as unknown as Record<string, unknown>).at;
      }
    }
  });

  it("has a dedicated menu item for profiles", async () => {
    mockReaFetch(initialSettings);
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Profiles" }));

    expect(screen.getByRole("heading", { name: "Profiles", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Blooming profile workflow" })).toBeInTheDocument();
  });

  it("has a dedicated menu item for community recommendations", async () => {
    mockReaFetch(initialSettings);
    render(<App />);

    openMore();
    expect(await screen.findByRole("button", { name: "Community" })).toBeInTheDocument();
  });

  it("shows community offline state when the Worker cannot be reached", async () => {
    mockReaFetch(initialSettings, { communityStatus: 500 });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Community" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("GET /api/recommendations failed: 500");
  });

  it("downloads a community recommendation into local profiles and records it in storage", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      communityRecommendations: [communityRecommendation],
      communityDownloadPayloads: {
        [communityRecommendation.id]: {
          recommendation: communityRecommendation,
          profileJson: { title: "Source Blooming", notes: "Original notes", steps: [{ name: "Bloom", pressure: 2 }] }
        }
      }
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Community" }));
    await userEvent.click(await screen.findByRole("button", { name: "Download Blooming" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Profile downloaded.");
    expect(fetchState.communityDownloadIds).toEqual([communityRecommendation.id]);
    expect(fetchState.createdProfilePayloads[0]).toEqual(
      expect.objectContaining({
        profile: expect.objectContaining({
          title: "Blooming - Halo - Roy - rec-12345678",
          author: "Roy",
          notes: expect.stringContaining("Community recommendation: rec-12345678")
        }),
        metadata: expect.objectContaining({
          communityRecommendationId: "rec-12345678",
          communityRecommendationUpdatedAt: communityRecommendation.updatedAt,
          communitySubmittedBy: "Roy"
        })
      })
    );
    const downloaded = fetchState.communityStore.get("/api/v1/store/workflow-skin/community-downloaded-profiles") as Array<Record<string, unknown>>;
    expect(downloaded).toEqual([
      expect.objectContaining({
        recommendationId: "rec-12345678",
        localProfileId: "p3",
        localProfileTitle: "Blooming - Halo - Roy - rec-12345678",
        updatedAt: communityRecommendation.updatedAt
      })
    ]);
  });

  it("ranks a community recommendation and saves the user's rank locally", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      communityRecommendations: [communityRecommendation]
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Community" }));
    await userEvent.selectOptions(await screen.findByLabelText("Your rank for Blooming"), "4");

    expect(await screen.findByRole("status")).toHaveTextContent("Rank saved.");
    expect(fetchState.communityRatePayloads).toEqual([{ id: "rec-12345678", ownerKey: "owner-key", rating: 4 }]);
    expect(fetchState.communityStore.get("/api/v1/store/workflow-skin/community-recommendation-ratings")).toEqual({ "rec-12345678": 4 });
    expect(screen.getByText("Community rank 4/5 (1)")).toBeInTheDocument();
  });

  it("uploads a local bag profile and grinder as a community recommendation", async () => {
    profiles = [{ id: "p1", profile: { title: "Blooming", notes: "Profile notes", steps: [{ name: "Bloom", pressure: 2 }] } }];
    const fetchState = mockReaFetch(initialSettings, {
      decentAccount: { connected: true, username: "royack" },
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia", region: "Yirgacheffe", processing: "Washed", notes: "floral" }],
      batchesByBeanId: {
        "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01", roastLevel: "Light", notes: "batch notes", extras: { workflowSkin: { name: "Halo" } } }]
      },
      grinders: [{ id: "g1", model: "ZP6", settingType: "numeric", burrType: "flat", burrs: "MP", notes: "travel grinder" }]
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Community" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Recommend Profile" }));
    await userEvent.click(await screen.findByRole("button", { name: "Saved bag: Select saved bag" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: /^Halo/ }));
    await userEvent.selectOptions(screen.getByLabelText("Profile"), "p1");
    await userEvent.selectOptions(screen.getByLabelText("Grinder"), "g1");
    await userEvent.type(screen.getByLabelText("Grind setting"), "4.2");
    await userEvent.type(screen.getByLabelText("Beans weight"), "18");
    await userEvent.type(screen.getByLabelText("Drink weight"), "42");
    await userEvent.type(screen.getByLabelText("Seconds min"), "28");
    await userEvent.type(screen.getByLabelText("Seconds max"), "34");
    await userEvent.type(screen.getByLabelText("Notes"), "Gentle declining pressure");
    await userEvent.click(screen.getByRole("button", { name: "Upload recommendation" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Recommendation uploaded.");
    expect(fetchState.communityCreatePayloads[0]).toEqual(
      expect.objectContaining({
        ownerKey: "owner-key",
        recommendation: expect.objectContaining({
          submittedBy: "royack",
          bag: expect.objectContaining({
            id: "batch-1",
            beanId: "bean-1",
            roaster: "Pilot",
            name: "Halo",
            bean: "Ethiopia Halo",
            country: "Ethiopia",
            process: "Washed",
            roastDate: "2026-06-01"
          }),
          profile: expect.objectContaining({
            originalId: "p1",
            originalTitle: "Blooming",
            installedTitle: "Blooming"
          }),
          grinder: expect.objectContaining({
            id: "g1",
            model: "ZP6",
            burrs: "MP",
            burrType: "flat",
            settingType: "numeric"
          }),
          rating: 5,
          brew: {
            grindSetting: "4.2",
            beansWeight: 18,
            drinkWeight: 42,
            secondsMin: 28,
            secondsMax: 34,
            notes: "Gentle declining pressure"
          }
        }),
        profileJson: expect.objectContaining({ title: "Blooming", notes: "Profile notes" })
      })
    );
    const uploaded = fetchState.communityStore.get("/api/v1/store/workflow-skin/community-uploaded-profiles") as Array<Record<string, unknown>>;
    expect(uploaded).toEqual([
      expect.objectContaining({
        recommendationId: "created-rec-1",
        updatedAt: "2026-06-18T01:00:00.000Z",
        recommendation: expect.objectContaining({ submittedBy: "royack" })
      })
    ]);
  });

  it("loads full shot measurements before uploading selected community shot evidence", async () => {
    profiles = [{ id: "p1", profile: { title: "Blooming", notes: "Profile notes", steps: [{ name: "Bloom", pressure: 2 }] } }];
    const listShot: ShotRecord = {
      id: "history-rec-shot",
      timestamp: "2026-06-18T08:00:00.000Z",
      workflow: { profile: { title: "History espresso" }, context: { beanBatchId: "batch-1", grinderId: "g1" } },
      annotations: { actualDoseWeight: 18, actualYield: 42, enjoyment: 8, espressoNotes: "Sweet citrus" }
    };
    const fullShot: ShotRecord = {
      ...listShot,
      measurements: [
        { machine: { timestamp: "2026-06-18T08:00:00.000Z", pressure: 1, flow: 1 }, scale: { timestamp: "2026-06-18T08:00:00.000Z", weight: 0 } },
        { machine: { timestamp: "2026-06-18T08:00:31.000Z", pressure: 8, flow: 2 }, scale: { timestamp: "2026-06-18T08:00:31.000Z", weight: 42 } }
      ]
    };
    const fetchState = mockReaFetch(initialSettings, {
      decentAccount: { connected: true, username: "royack" },
      shots: [listShot],
      shotDetailsById: { "history-rec-shot": fullShot },
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia", processing: "Washed" }],
      batchesByBeanId: {
        "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01", extras: { workflowSkin: { name: "Halo" } } }]
      },
      grinders: [{ id: "g1", model: "ZP6", settingType: "numeric", burrType: "flat", burrs: "MP" }]
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Community" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Recommend Profile" }));
    await userEvent.click(await screen.findByRole("button", { name: "Saved bag: Select saved bag" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: /^Halo/ }));
    await userEvent.selectOptions(screen.getByLabelText("Profile"), "p1");
    await userEvent.selectOptions(screen.getByLabelText("Grinder"), "g1");
    await userEvent.type(screen.getByLabelText("Grind setting"), "4.2");
    await userEvent.type(screen.getByLabelText("Beans weight"), "18");
    await userEvent.type(screen.getByLabelText("Drink weight"), "42");
    await userEvent.type(screen.getByLabelText("Seconds min"), "28");
    await userEvent.type(screen.getByLabelText("Seconds max"), "34");
    await userEvent.selectOptions(screen.getByLabelText("Shot evidence"), "history-rec-shot");
    await userEvent.type(screen.getByLabelText("Notes"), "Gentle declining pressure");
    await userEvent.click(screen.getByRole("button", { name: "Upload recommendation" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Recommendation uploaded.");
    expect(fetchState.communityCreatePayloads[0]).toEqual(
      expect.objectContaining({
        evidence: expect.objectContaining({
          id: "history-rec-shot",
          measurements: expect.arrayContaining([expect.objectContaining({ machine: expect.objectContaining({ pressure: 8 }) })])
        })
      })
    );
  });

  it("updates an uploaded community recommendation with the local owner key and profile JSON", async () => {
    profiles = [{ id: "p1", profile: { title: "Blooming", notes: "Updated local profile notes", steps: [{ name: "Bloom", pressure: 2 }] } }];
    const fullShot: ShotRecord = {
      id: "history-rec-shot",
      timestamp: "2026-06-18T08:00:00.000Z",
      workflow: { profile: { title: "History espresso" }, context: { beanBatchId: "batch-1", grinderId: "g1" } },
      annotations: { enjoyment: 8 },
      measurements: [{ machine: { timestamp: "2026-06-18T08:00:31.000Z", pressure: 8 } }]
    };
    const fetchState = mockReaFetch(initialSettings, {
      communityRecommendations: [communityRecommendation],
      shotDetailsById: { "history-rec-shot": fullShot },
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia", region: "Yirgacheffe", processing: "Washed", notes: "floral" }],
      batchesByBeanId: {
        "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01", roastLevel: "Light", notes: "batch notes", extras: { workflowSkin: { name: "Halo" } } }]
      },
      grinders: [{ id: "g1", model: "ZP6", settingType: "numeric", burrType: "flat", burrs: "MP", notes: "travel grinder" }]
    });
    fetchState.communityStore.set("/api/v1/store/workflow-skin/community-uploaded-profiles", [
      {
        recommendationId: communityRecommendation.id,
        uploadedAt: "2026-06-18T00:00:00.000Z",
        updatedAt: communityRecommendation.updatedAt,
        recommendation: communityRecommendation,
        evidence: { id: "history-rec-shot" }
      }
    ]);
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Community" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Uploaded Profiles" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Blooming" }));
    expect(await screen.findByRole("heading", { name: "Edit Blooming" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save updated recommendation" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Recommendation updated.");
    expect(fetchState.communityUpdatePayloads[0]).toEqual(
      expect.objectContaining({
        ownerKey: "owner-key",
        recommendation: expect.objectContaining({
          submittedBy: "Roy",
          bag: expect.objectContaining({ id: "batch-1", name: "Halo" }),
          profile: expect.objectContaining({ originalId: "p1", originalTitle: "Blooming" }),
          grinder: expect.objectContaining({ id: "g1", model: "ZP6", burrType: "flat" }),
          brew: expect.objectContaining({ grindSetting: "4.2", beansWeight: 18 })
        }),
        profileJson: expect.objectContaining({ title: "Blooming", notes: "Updated local profile notes" }),
        evidence: expect.objectContaining({
          id: "history-rec-shot",
          measurements: expect.arrayContaining([expect.objectContaining({ machine: expect.objectContaining({ pressure: 8 }) })])
        })
      })
    );
    const uploaded = fetchState.communityStore.get("/api/v1/store/workflow-skin/community-uploaded-profiles") as Array<Record<string, unknown>>;
    expect(uploaded).toEqual([
      expect.objectContaining({
        recommendationId: "rec-12345678",
        updatedAt: "2026-06-18T02:00:00.000Z",
        recommendation: expect.objectContaining({ updatedAt: "2026-06-18T02:00:00.000Z" }),
        evidence: expect.objectContaining({
          id: "history-rec-shot",
          measurements: expect.arrayContaining([expect.objectContaining({ machine: expect.objectContaining({ pressure: 8 }) })])
        })
      })
    ]);
  });

  it("deletes an uploaded community recommendation with the local owner key", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      communityRecommendations: [communityRecommendation],
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia", processing: "Washed" }],
      batchesByBeanId: {
        "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01", extras: { workflowSkin: { name: "Halo" } } }]
      },
      grinders: [{ id: "g1", model: "ZP6", settingType: "numeric", burrType: "flat", burrs: "MP" }]
    });
    fetchState.communityStore.set("/api/v1/store/workflow-skin/community-uploaded-profiles", [
      {
        recommendationId: communityRecommendation.id,
        uploadedAt: "2026-06-18T00:00:00.000Z",
        updatedAt: communityRecommendation.updatedAt,
        recommendation: communityRecommendation
      }
    ]);
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Community" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Uploaded Profiles" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete Blooming" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Recommendation deleted.");
    expect(fetchState.communityDeletePayloads).toEqual([{ id: "rec-12345678", ownerKey: "owner-key" }]);
    expect(fetchState.communityStore.get("/api/v1/store/workflow-skin/community-uploaded-profiles")).toEqual([]);
  });

  it("orders grinders below profiles in the default More menu", async () => {
    mockReaFetch(initialSettings);
    render(<App />);

    const navigation = await screen.findByRole("navigation", { name: "Workflow navigation" });
    const labels = Array.from(navigation.querySelectorAll(".nav-button")).map((button) => button.getAttribute("aria-label"));

    expect(labels).toEqual(["Brew", "Steam", "Shots", "Combos", "More"]);
    openMore();
    const destinations = within(screen.getByRole("region", { name: "More destinations" })).getAllByRole("button").map((button) => button.textContent);
    expect(destinations.indexOf("Profiles")).toBeLessThan(destinations.indexOf("Grinders"));
    expect(destinations.slice(-2)).toEqual(["Community", "Settings"]);
  });

  it("uses saved main menu visibility and order", async () => {
    mockReaFetch({
      ...initialSettings,
      menuLayout: { main: ["profiles", "brew", "review"], more: ["settings", "bags", "workflows", "community"] }
    });
    render(<App />);

    const navigation = await screen.findByRole("navigation", { name: "Workflow navigation" });
    await within(navigation).findByRole("button", { name: "Profiles" });
    const labels = Array.from(navigation.querySelectorAll(".nav-button")).map((button) => button.getAttribute("aria-label"));

    expect(labels).toEqual(["Profiles", "Brew", "Shots", "More"]);
    openMore();
    await waitFor(() => expect(within(screen.getByRole("region", { name: "More destinations" })).queryByRole("button", { name: "Grinders" })).not.toBeInTheDocument());
    const destinations = within(screen.getByRole("region", { name: "More destinations" })).getAllByRole("button").map((button) => button.textContent);
    expect(destinations).toEqual(["Settings", "Bags", "Work Flows", "Community"]);
  });

  it("keeps Brew selected while coffee is brewing", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } }
    });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Live" })).not.toBeInTheDocument();

    vi.useFakeTimers();
    fetchState.setMachineState({ connected: true, state: { state: "espresso", substate: "pouring" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    vi.useRealTimers();

    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Brew" })).toHaveAttribute("aria-current", "page");
  });

  it("uses compact icons for Shots in the collapsed menu", async () => {
    mockReaFetch({ ...initialSettings, menuCollapsed: true });
    render(<App />);

    const reviewButton = await screen.findByRole("button", { name: "Shots" });
    const reviewIcon = reviewButton.querySelector("svg");
    const menuTitle = screen.getByRole("button", { name: "WorkFlow menu" });

    expect(menuTitle).toHaveTextContent("WF");
    expect(reviewIcon).toHaveAttribute("width", "20");
    expect(reviewIcon).toHaveAttribute("height", "20");
  });

  it("hides connection status indicators when the menu is collapsed", async () => {
    mockReaFetch({ ...initialSettings, menuCollapsed: true });
    render(<App />);

    await screen.findByRole("navigation", { name: "Workflow navigation" });

    expect(screen.queryByLabelText("Connection status")).not.toBeInTheDocument();
    expect(screen.getByRole("banner", { name: "Machine status bar" })).toBeInTheDocument();
  });

  it("has a dedicated menu item for grinders", async () => {
    mockReaFetch(initialSettings);
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Grinders" }));

    expect(screen.getByRole("heading", { name: "Grinders", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Add grinder" })).toBeInTheDocument();
  });

  it("toggles the menu from the WorkFlow logo and remembers both states", async () => {
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);

    const logo = await screen.findByRole("button", { name: "WorkFlow menu" });
    expect(logo).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(logo);

    expect(logo).toHaveAttribute("aria-expanded", "false");
    expect(fetchState.savedSettings.menuCollapsed).toBe(true);
    await userEvent.keyboard("{Enter}");

    expect(logo).toHaveAttribute("aria-expanded", "true");
    expect(fetchState.savedSettings.menuCollapsed).toBe(false);
  });

  it("only lists shown profiles when choosing a preset profile", async () => {
    mockReaFetch({ ...initialSettings, shownProfileIds: ["p2"] });
    render(<App />);

    await openBrewEditing("Edit presets");
    await userEvent.click(await screen.findByRole("button", { name: "Edit Light" }));

    expect(screen.getByRole("button", { name: "Use Classic" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use Blooming" })).not.toBeInTheDocument();
  });

  it("does not list profiles already assigned to another preset slot", async () => {
    mockReaFetch(initialSettings);
    render(<App />);

    await openBrewEditing("Edit presets");
    await userEvent.click(await screen.findByRole("button", { name: "Edit Sweet" }));

    expect(screen.getByRole("dialog", { name: "Edit Sweet preset" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use Blooming" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use Classic" })).toBeInTheDocument();
  });

  it("creates an editable copy when saving a default profile is rejected", async () => {
    const fetchState = mockReaFetch(initialSettings, { rejectProfileUpdate: true });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Profiles" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Blooming" }));
    await userEvent.clear(screen.getByLabelText("Profile title"));
    await userEvent.type(screen.getByLabelText("Profile title"), "Blooming Copy");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Profile saved.");
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/profiles/p1",
      expect.objectContaining({ method: "PUT" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/profiles",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"parentId":"p1"')
      })
    );
  });

  it("keeps skin settings attached when ReaPrime changes an edited profile id", async () => {
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        startupProfileId: "p1",
        reviewEnabledByProfile: { p1: false },
        profileWorkflows: { p1: { milkBased: true, steamTimers: { small: 25, medium: 35, large: 45 } } }
      },
      { updatedProfileId: "p1-copy" }
    );
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Profiles" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Blooming" }));
    await userEvent.clear(screen.getByLabelText("Profile title"));
    await userEvent.type(screen.getByLabelText("Profile title"), "Blooming Edited");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Profile saved.");
    expect(fetchState.savedSettings.startupProfileId).toBe("p1-copy");
    expect(fetchState.savedSettings.shownProfileIds).toContain("p1-copy");
    expect(fetchState.savedSettings.shownProfileIds).not.toContain("p1");
    expect(fetchState.savedSettings.presetSlots[0].profileId).toBe("p1-copy");
    expect(fetchState.savedSettings.reviewEnabledByProfile).toEqual({ "p1-copy": false });
    expect(fetchState.savedSettings.profileWorkflows["p1-copy"]).toEqual({ milkBased: true, steamTimers: { small: 25, medium: 35, large: 45 } });
  });

  it("persists preset slot assignment from the edit panel", async () => {
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);

    await openBrewEditing("Edit presets");
    await userEvent.click(await screen.findByRole("button", { name: "Edit Light" }));
    expect(screen.getByRole("dialog", { name: "Edit Light preset" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Use Classic" }));

    expect(await screen.findByRole("button", { name: "Light Classic" })).toBeInTheDocument();
    expect(fetchState.savedSettings.presetSlots[0]).toEqual({ label: "Light", profileId: "p2" });
    expect(screen.queryByRole("dialog", { name: "Edit Light preset" })).not.toBeInTheDocument();
  });

  it("assigns a preset profile when only local settings storage is available", async () => {
    localStorage.setItem("reaprime-skin:workflow-skin:settings", JSON.stringify(initialSettings));
    mockReaFetch(initialSettings, { settingsStorageMissing: true });
    render(<App />);

    await openBrewEditing("Edit presets");
    await userEvent.click(await screen.findByRole("button", { name: "Edit Light" }));
    await userEvent.click(screen.getByRole("button", { name: "Use Classic" }));

    expect(await screen.findByRole("button", { name: "Light Classic" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Edit Light preset" })).not.toBeInTheDocument();
    expect(localStorage.getItem("reaprime-skin:workflow-skin:settings")).toContain('"profileId":"p2"');
  });

  it("stars only one preset, without applying it immediately, and restores it on wake", async () => {
    const fetchState = mockReaFetch({ ...initialSettings,
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[0].profile, context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } } });
    render(<App />);
    const lightStar = await screen.findByRole("button", { name: "Star Light for startup" });
    const sweetStar = screen.getByRole("button", { name: "Star Sweet for startup" });
    await userEvent.click(lightStar);
    await waitFor(() => expect(lightStar).toHaveAttribute("aria-pressed", "true"));
    await userEvent.click(sweetStar);
    await waitFor(() => expect(sweetStar).toHaveAttribute("aria-pressed", "true"));
    expect(lightStar).toHaveAttribute("aria-pressed", "false");
    expect(fetchState.savedSettings.startupPreset).toEqual({ slotIndex: 1, profileId: "p2" });
    expect(fetchState.workflow).toMatchObject({ profile: { title: "Blooming" } });
    await userEvent.click(sweetStar);
    await waitFor(() => expect(sweetStar).toHaveAttribute("aria-pressed", "false"));
    expect(fetchState.savedSettings.startupPreset).toBeUndefined();
    await userEvent.click(sweetStar);
    await waitFor(() => expect(sweetStar).toHaveAttribute("aria-pressed", "true"));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" } }));
    expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
  });

  it("saves the selected startup Combo pairing and restores its profile and older bag on boot", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, defaultGrinderId: "g-default",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Morning", comboId: "combo-1" }, { label: "Sweet", profileId: "p2" }],
      combos: [{ id: "combo-1", name: "Morning coffee", entries: [
        { id: "old-pair", bagId: "old", profileId: "p2" }, { id: "new-pair", bagId: "new", profileId: "p1" }
      ] }]
    }, {
      workflow: { profile: profiles[0].profile, context: { beanBatchId: "new", coffeeName: "Nova", coffeeRoaster: "April", grinderId: "g-default", grinderModel: "Atom" } },
      beans: [{ id: "b1", roaster: "Pilot", name: "Halo" }, { id: "b2", roaster: "April", name: "Nova" }],
      batchesByBeanId: {
        b1: [{ id: "old", beanId: "b1", createdAt: "2026-12-01T08:00:00Z" }],
        b2: [{ id: "new", beanId: "b2", createdAt: "2026-12-20T08:00:00Z" }]
      },
      grinders: [{ id: "g-default", model: "Atom" }],
      shots: [
        { id: "classic-shot", timestamp: "2026-12-24T10:00:00Z", workflow: { profile: profiles[1].profile, context: { beanBatchId: "new" } } },
        { id: "light-shot", timestamp: "2026-12-23T10:00:00Z", workflow: { profile: profiles[0].profile, context: { beanBatchId: "old" } } }
      ]
    });
    const view = render(<App />);
    await screen.findByRole("button", { name: "Current bag: April Nova" });
    await userEvent.click(screen.getByRole("button", { name: "Star Morning for startup" }));
    const dialog = screen.getByRole("dialog", { name: "Startup pairing for Morning coffee" });
    await userEvent.click(within(dialog).getByRole("button", { name: /Pilot Halo.*Classic/ }));
    await waitFor(() => expect(fetchState.savedSettings.startupPreset).toEqual({ slotIndex: 1, comboId: "combo-1", bagId: "old", profileId: "p2" }));
    expect(screen.getByRole("button", { name: "Star Morning for startup" })).toHaveAttribute("aria-pressed", "true");
    expect(fetchState.workflow).toMatchObject({ profile: { title: "Blooming" }, context: { beanBatchId: "new" } });
    view.unmount();
    render(<App />);
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" }, context: { beanBatchId: "old", coffeeName: "Halo", coffeeRoaster: "Pilot", grinderId: "g-default" } }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Morning Morning coffee" })).toHaveAttribute("aria-current", "true"));
    expect(await screen.findByRole("button", { name: "Current bag: Pilot Halo" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Sweet Classic" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" }, context: { beanBatchId: "new" } }));
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Blooming" }, context: { beanBatchId: "old" } }));
    await userEvent.click(await screen.findByRole("button", { name: "Current bag: Pilot Halo" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: /^April Nova/ }));
    await waitFor(() => expect(fetchState.communityStore.get("/api/v1/store/workflow-skin/preset-bag-profile-p1")).toBe("new"));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" }, context: { beanBatchId: "old" } }));
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Blooming" }, context: { beanBatchId: "new", grinderId: "g-default" } }));
  });

  it("gives Wife Mode priority over the starred Combo and restores the pairing when disabled", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, defaultGrinderId: "g-default",
      presetSlots: [{ label: "Morning", comboId: "c1" }],
      combos: [{ id: "c1", name: "Morning", entries: [{ id: "pair", bagId: "normal", profileId: "p2" }] }],
      startupPreset: { slotIndex: 0, comboId: "c1", bagId: "normal", profileId: "p2" },
      wifeMode: { enabled: true, profileId: "p1", bagId: "wife", grinderId: "g-wife" }
    }, {
      beans: [{ id: "b1", roaster: "Pilot", name: "Halo" }, { id: "b2", roaster: "April", name: "Nova" }],
      batchesByBeanId: { b1: [{ id: "normal", beanId: "b1" }], b2: [{ id: "wife", beanId: "b2" }] },
      grinders: [{ id: "g-default", model: "Atom" }, { id: "g-wife", model: "Niche" }]
    });
    render(<App />);
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Blooming" }, context: { beanBatchId: "wife", grinderId: "g-wife" } }));
    expect(screen.getByRole("button", { name: "Morning Morning" })).not.toHaveAttribute("aria-current");
    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "Wife Mode" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Enable Wife Mode" }));
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" }, context: { beanBatchId: "normal", grinderId: "g-default" } }));
    await userEvent.click(screen.getByRole("button", { name: "Brew" }));
    expect(await screen.findByRole("button", { name: "Morning Morning" })).toHaveAttribute("aria-current", "true");
  });

  it("selects a starred Work Flow on boot without starting the machine", async () => {
    const fetchState = mockReaFetch({ ...initialSettings,
      presetSlots: [{ label: "Morning", drinkWorkflowId: "water" }],
      drinkWorkflows: [{ id: "water", name: "Morning water", steps: [{ id: "pour", type: "hotWater", volumeMl: 200, temperatureC: 82 }] }],
      startupPreset: { slotIndex: 0, drinkWorkflowId: "water" }
    });
    render(<App />);
    const preset = await screen.findByRole("button", { name: "Morning Morning water" });
    await waitFor(() => expect(preset).toHaveAttribute("aria-current", "true"));
    expect(fetchState.fetchMock.mock.calls.some(([url, options]) => options?.method === "PUT" && /machine\/state\/(espresso|hotwater|steam)$/.test(String(url)))).toBe(false);
  });

  it("selects the newest active bag and default grinder on boot and wake without a startup profile", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: undefined, defaultGrinderId: "g-default",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }] }, {
      workflow: { profile: profiles[0].profile, context: { beanBatchId: "old", grinderId: "g-other", targetDoseWeight: 18 } },
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Halo" }, { id: "bean-2", roaster: "April", name: "Nova" }],
      batchesByBeanId: {
        "bean-1": [{ id: "old", beanId: "bean-1", createdAt: "2026-12-10T08:00:00Z", roastDate: "2026-12-09" }],
        "bean-2": [
          { id: "new", beanId: "bean-2", createdAt: "2026-12-20T08:00:00Z", roastDate: "2026-12-01" },
          { id: "archived", beanId: "bean-2", createdAt: "2026-12-30T08:00:00Z", archived: true }
        ]
      },
      grinders: [{ id: "g-other", model: "Other" }, { id: "g-default", model: "Atom" }]
    });
    render(<App />);
    const defaults = { beanBatchId: "new", coffeeName: "Nova", coffeeRoaster: "April", grinderId: "g-default", grinderModel: "Atom" };
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Blooming" }, context: defaults }));
    await userEvent.click(await screen.findByRole("button", { name: "Current bag: April Nova" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: /^Pilot Halo/ }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ context: { beanBatchId: "old", grinderId: "g-default" } }));
    await userEvent.click(screen.getByRole("button", { name: "Sweet Classic" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" }, context: { beanBatchId: "new", grinderId: "g-default" } }));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" }, context: defaults }));
  });

  it("waits for the initial settings after a failed boot read before applying coffee defaults", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, defaultGrinderId: "g-default",
      wifeMode: { enabled: true, bagId: "wife", grinderId: "g-wife" } }, {
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Halo" }],
      batchesByBeanId: { "bean-1": [
        { id: "wife", beanId: "bean-1", createdAt: "2026-12-01T08:00:00Z" },
        { id: "new", beanId: "bean-1", createdAt: "2026-12-20T08:00:00Z" }
      ] },
      grinders: [{ id: "g-default", model: "Atom" }, { id: "g-wife", model: "Niche" }]
    });
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let failed = false;
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (!failed && new URL(String(input)).pathname === "/api/v1/profiles") {
        failed = true;
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      return originalFetch(input, init);
    });
    render(<App />);
    await waitFor(() => expect(failed).toBe(true));
    expect(fetchState.workflowUpdateCount).toBe(0);
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ context: { beanBatchId: "wife", grinderId: "g-wife" } }), { timeout: 3000 });
    expect(fetchState.workflowUpdateCount).toBe(1);
  });

  it("applies the usual startup profile with Wife Mode disabled", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: "p2", wifeMode: { enabled: false, profileId: "p1", dose: 19 } });
    render(<App />);

    await waitFor(() => {
      expect(fetchState.workflow).toEqual(
        expect.objectContaining({
          profile: profiles[1].profile,
          context: expect.objectContaining({
            targetDoseWeight: 18,
            extras: { workflowSkin: { selectedProfileId: "p2" } }
          })
        })
      );
    });
  });

  it("waits for shot history before recalling grind and clears it when switching to an unused bag", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, rememberGrindPerBagProfile: true }, {
      workflow: { profile: profiles[0].profile, context: { beanBatchId: "batch-1", grinderSetting: "old", targetYield: 40 } },
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Halo" }, { id: "bean-2", roaster: "Pilot", name: "Nova" }],
      batchesByBeanId: { "bean-1": [{ id: "batch-1", beanId: "bean-1" }], "bean-2": [{ id: "batch-2", beanId: "bean-2" }] },
      shots: [{
        id: "shot-1", timestamp: "2026-11-19T10:00:00Z", measurements: [],
        workflow: { profile: profiles[0].profile, context: { beanBatchId: "batch-1", grinderSetting: "5.2" } }
      }]
    });
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let releaseHistory!: () => void;
    const historyPending = new Promise<void>((resolve) => { releaseHistory = resolve; });
    fetchState.fetchMock.mockImplementation((input, init) =>
      new URL(String(input)).pathname === "/api/v1/shots"
        ? historyPending.then(() => originalFetch(input, init))
        : originalFetch(input, init));

    render(<App />);
    expect(await screen.findByRole("textbox", { name: "Current grind" })).toHaveValue("old");
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ context: { beanBatchId: "batch-1", coffeeName: "Halo", grinderSetting: "old" } }));
    expect(fetchState.workflowUpdateCount).toBe(1);

    releaseHistory();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Current grind" })).toHaveValue("5.2"));
    await userEvent.click(screen.getByRole("button", { name: "Current bag: Pilot Halo" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: "Pilot Nova" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Current grind" })).toHaveValue(""));
    expect(fetchState.workflow).toMatchObject({ context: { beanBatchId: "batch-2", grinderSetting: "", targetYield: 40 } });
  });

  it("applies the Wife Mode profile, coffee recipe, and display defaults on boot", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings,
      defaultGrinderId: "g-default",
      wifeMode: { enabled: true, buttonLabel: "Milk Bar", profileId: "p2", bagId: "batch-1", grinderId: "g1", grindSetting: "4.2",
        dose: 19, yield: 0, awakeBrightness: 68, openingScreen: "steam" }
    }, {
      workflow: { profile: profiles[0].profile, context: { baristaName: "Home", targetDoseWeight: 18, targetYield: 36 } },
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Halo" }, { id: "bean-2", roaster: "April", name: "Nova" }],
      batchesByBeanId: {
        "bean-1": [{ id: "batch-1", beanId: "bean-1", createdAt: "2026-12-10T08:00:00Z" }],
        "bean-2": [{ id: "batch-2", beanId: "bean-2", createdAt: "2026-12-20T08:00:00Z" }]
      },
      grinders: [{ id: "g1", model: "Atom" }, { id: "g-default", model: "Niche" }]
    });
    render(<App />);

    await waitFor(() => expect(fetchState.workflow).toMatchObject({
      profile: { title: "Classic" },
      context: { beanBatchId: "batch-1", coffeeName: "Halo", coffeeRoaster: "Pilot",
        grinderId: "g1", grinderModel: "Atom", grinderSetting: "4.2", targetDoseWeight: 19, targetYield: 0, baristaName: "Home" }
    }));
    expect(await screen.findByRole("heading", { name: "Steam", level: 1 })).toBeInTheDocument();
    expect(fetchState.displayState.brightness).toBe(68);

    await userEvent.click(screen.getByRole("button", { name: "Brew" }));
    fetchState.setWorkflow({ profile: profiles[0].profile, context: { baristaName: "Home", targetDoseWeight: 18, targetYield: 36 } });
    await userEvent.click(within(screen.getByLabelText("Machine status bar")).getByRole("button", { name: "Milk Bar" }));
    await screen.findByText("Wife Mode applied.");
    expect(fetchState.workflow).toMatchObject({
      profile: { title: "Classic" },
      context: { beanBatchId: "batch-1", grinderId: "g1", grinderSetting: "4.2", targetDoseWeight: 19, targetYield: 0 }
    });
    expect(await screen.findByRole("heading", { name: "Steam", level: 1 })).toBeInTheDocument();

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "Wife Mode" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Enable Wife Mode" }));
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({
      profile: { title: "Blooming" }, context: { targetDoseWeight: 18, targetYield: 36, beanBatchId: "batch-2", grinderId: "g-default", grinderModel: "Niche" }
    }));
    expect(fetchState.savedSettings.wifeMode).toMatchObject({ enabled: false, profileId: "p2", dose: 19, yield: 0 });
  });

  it("saves Wife Mode from Settings and uses those defaults on the next wake", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      workflow: { profile: profiles[0].profile, context: { targetDoseWeight: 18, targetYield: 36 } },
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Halo" }],
      batchesByBeanId: { "bean-1": [{ id: "batch-1", beanId: "bean-1" }] }
    });
    render(<App />);
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ context: { beanBatchId: "batch-1", targetYield: 36 } }));
    const startupWrites = fetchState.workflowUpdateCount;
    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "Wife Mode" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Enable Wife Mode" }));
    await userEvent.click(await screen.findByRole("button", { name: "Startup bag: Keep current bag" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: "Pilot Halo" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Brew button label" }), { target: { value: "Morning coffee" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Yield (g)" }), { target: { value: "42" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Awake brightness (%)" }), { target: { value: "72" } });
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(fetchState.savedSettings.wifeMode).toEqual({ enabled: true, buttonLabel: "Morning coffee", bagId: "batch-1", yield: 42, awakeBrightness: 72 }));
    expect(fetchState.workflowUpdateCount).toBe(startupWrites);

    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({
      profile: { title: "Blooming" },
      context: { beanBatchId: "batch-1", targetDoseWeight: 18, targetYield: 42 }
    }));
    expect(await screen.findByRole("button", { name: "Current bag: Pilot Halo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Morning coffee" })).toBeInTheDocument();
    expect(fetchState.displayState.brightness).toBe(72);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "Wife Mode" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Enable Wife Mode" }));
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({
      profile: { title: "Blooming" }, context: { targetDoseWeight: 18, targetYield: 36 }
    }));
  });

  it("re-applies the startup profile when the first startup refresh does not confirm it", async () => {
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        startupProfileId: "p2",
        presetSlots: [
          { label: "Light", profileId: "p1" },
          { label: "Sweet", profileId: "p2" },
          { label: "Turbo" },
          { label: "Classic" }
        ]
      },
      {
        workflow: { context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
        workflowUpdateStaleCount: 1
      }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.workflowUpdateCount).toBeGreaterThanOrEqual(2), { timeout: 2500 });
    expect(await screen.findByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
  });

  it("backs off after wake network and 503 failures, then clears the error after confirmation", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: "p2" }, {
      workflowUpdateFailures: ["network", 503, 503],
      appInfo: { version: "0.8.5" }
    });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(fetchState.workflowUpdateCount).toBe(1);
    expect(screen.queryByText(/Could not apply startup profile/)).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(999); });
    expect(fetchState.workflowUpdateCount).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(fetchState.workflowUpdateCount).toBe(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(fetchState.workflowUpdateCount).toBe(3);
    expect(screen.getByText(/Retrying automatically/)).toBeInTheDocument();
    fetchState.setWorkflow({ context: { targetDoseWeight: 20, targetYield: 44, extras: { otherSkin: "keep" } } });
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(fetchState.workflowUpdateCount).toBe(4);
    expect(fetchState.workflow).toEqual(expect.objectContaining({
      profile: profiles[1].profile,
      context: expect.objectContaining({ targetDoseWeight: 20, targetYield: 44, extras: { otherSkin: "keep", workflowSkin: { selectedProfileId: "p2" } } })
    }));
    expect(screen.queryByText(/Could not apply startup profile/)).not.toBeInTheDocument();
  });

  it("cancels delayed startup retries when a preset is selected manually", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: "p2" }, { workflowUpdateFailures: ["network"] });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(fetchState.workflowUpdateCount).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(fetchState.workflowUpdateCount).toBe(2);
    expect(fetchState.workflow).toEqual(expect.objectContaining({ profile: profiles[0].profile }));
    expect(screen.queryByText(/Could not apply startup profile/)).not.toBeInTheDocument();
  });

  it("does not roll back a manual preset when an older startup request fails late", async () => {
    let rejectStartup: (error: Error) => void = () => undefined;
    const pending = new Promise<void>((_resolve, reject) => { rejectStartup = reject; });
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: "p2" }, {
      workflowUpdateDelay: (count) => count === 1 ? pending : undefined
    });
    render(<App />);
    await waitFor(() => expect(fetchState.workflowUpdateCount).toBe(1));
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    await waitFor(() => expect(fetchState.workflowUpdateCount).toBe(2));
    await act(async () => { rejectStartup(new TypeError("Failed to fetch")); });
    expect(fetchState.workflow).toEqual(expect.objectContaining({ profile: profiles[0].profile }));
    expect(screen.getByRole("button", { name: "Light Blooming" })).toHaveAttribute("aria-current", "true");
    expect(screen.queryByText(/Could not apply startup profile/)).not.toBeInTheDocument();
  });

  it("cancels scheduled startup retries when the skin unloads", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: "p2" }, { workflowUpdateFailures: ["network"] });
    const view = render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(fetchState.workflowUpdateCount).toBe(1);
    view.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(fetchState.workflowUpdateCount).toBe(1);
  });

  it("does not retry a rejected startup profile payload", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: "p2" }, { workflowUpdateFailures: [400, 400] });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const attempts = fetchState.workflowUpdateCount;
    expect(screen.getByText(/Could not apply startup profile/)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(fetchState.workflowUpdateCount).toBe(attempts);
  });

  it("waits for a fresh machine connection before writing the startup profile", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch({ ...initialSettings, startupProfileId: "p2" }, {
      machineState: { connected: false, state: { state: "idle" } }
    });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(fetchState.workflowUpdateCount).toBe(0);
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(fetchState.workflowUpdateCount).toBe(1);
  });

  it("does not wake, scan, or apply startup profile while the machine is sleeping in the background", async () => {
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        startupProfileId: "p2",
        r2SensorId: "F4:12:FA:FA:AC:E3",
        presetSlots: [
          { label: "Light", profileId: "p1" },
          { label: "Sweet", profileId: "p2" },
          { label: "Turbo" },
          { label: "Classic" }
        ]
      },
      {
        workflow: { context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
        machineState: { connected: true, state: { state: "sleeping", substate: "idle" } },
        devices: [{ id: "scale-1", name: "BooKoo", type: "scale", state: "disconnected" }]
      }
    );
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.fetchMock).not.toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" }));
    expect(fetchState.scanCount).toBe(0);
    expect(fetchState.connectCount).toBe(0);
    expect(fetchState.workflowUpdateCount).toBe(0);
  });

  it("starts a full scale scan while an explicit wake request is still settling", async () => {
    const scaleDevice = { id: "scale-1", name: "Acaia", type: "scale", state: "discovered" };
    const fetchState = mockReaFetch({ ...initialSettings, keepScreenAwake: true, screensaverBrightness: 8 } as SkinSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      machineStateAfterWakeRequest: { connected: true, state: { state: "sleeping", substate: "waking" } },
      devices: [],
      scanDevicesResult: [scaleDevice]
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();

    await act(async () => {
      screen.getByRole("button", { name: "Tap the screen to wake" }).click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" }));
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=true&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
    );
  });

  it("does not re-apply the startup profile after a manual preset change", async () => {
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        startupProfileId: "p2",
        presetSlots: [
          { label: "Light", profileId: "p1" },
          { label: "Sweet", profileId: "p2" },
          { label: "Turbo" },
          { label: "Classic" }
        ]
      },
      {
        workflow: { context: { extras: { workflowSkin: { selectedProfileId: "p2" } } } }
      }
    );
    render(<App />);

    expect(await screen.findByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");

    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));

    await waitFor(() => expect(fetchState.workflowUpdateCount).toBe(1));
    expect(await screen.findByRole("button", { name: "Light Blooming" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Sweet Classic" })).not.toHaveAttribute("aria-current");
  });

  it("does not let wake recovery overwrite a manual preset change with the startup profile", async () => {
    const scaleDevice: DeviceInfo = { id: "scale-1", name: "Acaia", type: "scale", state: "discovered" };
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        startupProfileId: "p2",
        keepScreenAwake: true,
        screensaverBrightness: 8,
        presetSlots: [
          { label: "Light", profileId: "p1" },
          { label: "Sweet", profileId: "p2" },
          { label: "Turbo" },
          { label: "Classic" }
        ]
      },
      {
        workflow: { context: { extras: { workflowSkin: { selectedProfileId: "p2" } } } },
        machineState: { connected: true, state: { state: "idle" } },
        devices: [],
        scanDevicesResult: [scaleDevice]
      }
    );
    render(<App />);

    expect(await screen.findByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");

    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await userEvent.click(await screen.findByRole("button", { name: "Light Blooming" }));
    await waitFor(() =>
      expect(fetchState.workflow).toEqual(
        expect.objectContaining({
          context: expect.objectContaining({ extras: { workflowSkin: { selectedProfileId: "p1" } } })
        })
      )
    );

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 750));
    });

    expect(screen.getByRole("button", { name: "Light Blooming" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Sweet Classic" })).not.toHaveAttribute("aria-current");
    expect(fetchState.workflow).toEqual(
      expect.objectContaining({
        context: expect.objectContaining({ extras: { workflowSkin: { selectedProfileId: "p1" } } })
      })
    );
  });

  it("restores the configured startup preset after a different preset was manually selected before sleep", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: "p2",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[1].profile, context: { extras: { workflowSkin: { selectedProfileId: "p2" } } } } });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Light Blooming" }));
    await waitFor(() => expect(fetchState.workflowUpdateCount).toBe(1));
    expect(screen.getByRole("button", { name: "Light Blooming" })).toHaveAttribute("aria-current", "true");
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" } }));
    expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Light Blooming" })).not.toHaveAttribute("aria-current");
  });

  it("rechecks the startup preset when a pre-sleep manual selection finishes after wake", async () => {
    let finishOldSelection!: () => void;
    const oldSelection = new Promise<void>((resolve) => { finishOldSelection = resolve; });
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: "p2",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, {
      workflow: { profile: profiles[1].profile, context: { extras: { workflowSkin: { selectedProfileId: "p2" } } } },
      workflowUpdateDelay: (count) => count === 1 ? oldSelection : undefined
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Light Blooming" }));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await screen.findByRole("heading", { name: "Brew" });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
    await act(async () => { finishOldSelection(); });
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" } }));
    expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
  });

  it("keeps the last selection on wake when no startup preset is configured", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: undefined,
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Sweet Classic" }));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
    expect(fetchState.workflowUpdateCount).toBe(1);
    expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
  });

  it("restores the startup preset even while wake device discovery is blocked", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: "p2",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[1].profile } });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Light Blooming" }));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let releaseScan!: () => void;
    const scanGate = new Promise<void>((resolve) => { releaseScan = resolve; });
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (String(input).includes("/devices/scan")) return scanGate.then(() => originalFetch(input, init));
      return originalFetch(input, init);
    });
    try {
      await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
      await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" } }));
      expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
    } finally {
      await act(async () => { releaseScan(); });
    }
  });

  it("restores the startup preset after a native machine sleep/wake without resetting choices on ordinary focus", async () => {
    AppFakeWebSocket.instances = [];
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "WorkFlow wake integration test" });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: AppFakeWebSocket });
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: "p2",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[1].profile } });
    render(<App />);
    await screen.findByRole("button", { name: "Light Blooming" });
    const machine = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/machine/snapshot"))!;
    const setMode = (mode: string) => {
      fetchState.setMachineState({ connected: true, state: { state: mode } });
      machine.emit("message", new MessageEvent("message", { data: JSON.stringify({ state: { state: mode } }) }));
    };
    act(() => setMode("idle"));
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    act(() => window.dispatchEvent(new Event("focus")));
    expect(screen.getByRole("button", { name: "Light Blooming" })).toHaveAttribute("aria-current", "true");
    await act(async () => setMode("sleeping"));
    await act(async () => setMode("idle"));
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" } }));
    expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
  });

  it("re-applies the startup profile and reconnects devices after waking from screensaver sleep", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings,
      startupProfileId: "p2",
      r2SensorId: "F4:12:FA:FA:AC:E3",
      presetSlots: [
        { label: "Light", profileId: "p1" },
        { label: "Sweet", profileId: "p2" },
        { label: "Turbo" },
        { label: "Classic" }
      ]
    });
    render(<App />);

    await waitFor(() => expect(fetchState.workflowUpdateCount).toBe(1));

    await userEvent.click(await screen.findByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Machine sleeping")).toBeInTheDocument();
    fetchState.setWorkflow({ context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } });
    const scansBeforeWake = fetchState.scanCount;

    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));

    await waitFor(() => expect(fetchState.scanCount).toBeGreaterThan(scansBeforeWake));
    await waitFor(() => expect(fetchState.workflowUpdateCount).toBeGreaterThan(1));
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 800));
    });
    expect(fetchState.scanCount).toBe(scansBeforeWake + 1);
    expect(fetchState.workflow).toEqual(
      expect.objectContaining({
        context: expect.objectContaining({
          extras: { workflowSkin: { selectedProfileId: "p2" } }
        })
      })
    );
  });

  it("keeps the startup preset selected through stale wake refreshes", async () => {
    let resolveWorkflowUpdate: (() => void) | undefined;
    const blockedWorkflowUpdate = new Promise<void>((resolve) => {
      resolveWorkflowUpdate = resolve;
    });
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        startupProfileId: "p2",
        presetSlots: [
          { label: "Light", profileId: "p1" },
          { label: "Sweet", profileId: "p2" },
          { label: "Turbo" },
          { label: "Classic" }
        ]
      },
      {
        workflow: { context: { extras: { workflowSkin: { selectedProfileId: "p2" } } } },
        workflowUpdateDelay: (count) => (count === 1 ? blockedWorkflowUpdate : undefined),
        machineState: { connected: true, state: { state: "idle" } },
        devices: []
      }
    );
    render(<App />);

    expect(await screen.findByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");

    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();
    fetchState.setWorkflow({ context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } });

    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.workflowUpdateCount).toBe(1));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Light Blooming" })).not.toHaveAttribute("aria-current");

    resolveWorkflowUpdate?.();
    await waitFor(() =>
      expect(fetchState.workflow).toEqual(
        expect.objectContaining({
          context: expect.objectContaining({ extras: { workflowSkin: { selectedProfileId: "p2" } } })
        })
      )
    );
  });

  it("auto-connects machine and scale devices on startup when the machine is already awake", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      devices: [
        { id: "machine-1", name: "DE1", type: "machine", state: "disconnected" },
        { id: "scale-1", name: "Acaia", type: "scale", state: "discovered" }
      ]
    });
    render(<App />);

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/scan?connect=true&quick=false",
        expect.objectContaining({ method: "GET" })
      );
    });
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "machine-1" }) })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
    );
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" }));
  });

  it("auto-connects a configured R2 on startup using the full scan when needed", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        devices: [],
        scanDevicesResult: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered" }]
      }
    );
    render(<App />);

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/scan?connect=true&quick=false",
        expect.objectContaining({ method: "GET" })
      );
    });
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
    );
  });

  it("uses the startup device recovery sequence after waking from sleep", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        machineState: { connected: true, state: { state: "sleeping", substate: "idle" } },
        devices: [],
        scanDevicesResult: [
          { id: "scale-1", name: "Acaia Lunar", type: "scale", state: "discovered", available: true },
          { id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered", available: true }
        ]
      }
    );
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchState.scanRequests).toEqual([]);

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_300);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.scanRequests.map((request) => request.path)).toEqual([
      "/api/v1/devices/scan?connect=true&quick=false"
    ]);
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
    );
  });

  it("keeps the brew page after a preset is pressed until brewing starts", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" }, wifi: { connected: true, ipAddress: "192.168.1.20" } }
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Light Blooming" }));

    expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Live graph" })).not.toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/workflow",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("does not expose a main-page Start Brew button", async () => {
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start Brew" })).not.toBeInTheDocument();

    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/espresso",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("opens live data when the machine is already brewing", async () => {
    mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "espresso", substate: "pouring" } }
    });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Live graph" })).toBeInTheDocument();
  });

  it("opens review as soon as espresso returns idle without sending non-milk shots to steam", async () => {
    vi.useFakeTimers();
    const shot: ShotRecord = {
      id: "shot-idle-1",
      timestamp: "2026-06-12T10:00:00.000Z",
      workflow: {
        profile: profiles[0].profile,
        context: { extras: { workflowSkin: { selectedProfileId: "p1" } } }
      },
      measurements: []
    };
    const fetchState = mockReaFetch(
      { ...initialSettings, defaultReviewEnabled: false },
      {
        machineState: { connected: true, state: { state: "espresso", substate: "pouring" } },
        shots: [shot]
      }
    );
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Live graph" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Brew" })).not.toBeInTheDocument();
    expect(screen.queryByText("Steam Workflow")).not.toBeInTheDocument();
  });

  it("returns to Brew after a shot when that setting is on", async () => {
    vi.useFakeTimers();
    const shot: ShotRecord = {
      id: "shot-back-to-brew",
      timestamp: "2026-06-12T10:00:00.000Z",
      workflow: { profile: profiles[0].profile, context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
      measurements: []
    };
    const fetchState = mockReaFetch({ ...initialSettings, returnToBrewAfterShot: true }, {
      machineState: { connected: true, state: { state: "espresso", substate: "pouring" } },
      shots: [shot]
    });
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.queryByRole("heading", { name: "Live graph" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Shot Review" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Shot station" })).toBeInTheDocument();
  });

  it("keeps Review stable when stale pouring state alternates with idle after the shot", async () => {
    AppFakeWebSocket.instances = [];
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "WorkFlow lifecycle integration test" });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: AppFakeWebSocket });
    const completedShot: ShotRecord = {
      id: "completed-oscillation-shot",
      timestamp: "2026-08-11T12:00:00.000Z",
      workflow: { profile: profiles[0].profile, context: { targetYield: 36 } },
      measurements: [
        { machine: { timestamp: "2026-08-11T12:00:00.000Z", pressure: 2 }, scale: { weight: 0 } },
        { machine: { timestamp: "2026-08-11T12:00:25.000Z", pressure: 8 }, scale: { weight: 36 } }
      ]
    };
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      shots: []
    });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();
    const machineSocket = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/ws/v1/machine/snapshot"));
    const shotSocket = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/ws/v1/machine/shotState"));
    expect(machineSocket).toBeDefined();
    expect(shotSocket).toBeDefined();

    act(() => {
      machineSocket?.emit("open", new Event("open"));
      machineSocket?.emit(
        "message",
        new MessageEvent("message", { data: JSON.stringify({ state: { state: "espresso", substate: "pouring" } }) })
      );
      shotSocket?.emit(
        "message",
        new MessageEvent("message", { data: JSON.stringify({ state: "pouring", shotId: completedShot.id }) })
      );
    });
    expect(await screen.findByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setShots([completedShot]);
    act(() => {
      shotSocket?.emit(
        "message",
        new MessageEvent("message", { data: JSON.stringify({ state: "finished", shotId: completedShot.id }) })
      );
      machineSocket?.emit(
        "message",
        new MessageEvent("message", { data: JSON.stringify({ state: { state: "idle", substate: "idle" } }) })
      );
    });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument());

    for (let cycle = 0; cycle < 4; cycle += 1) {
      act(() => {
        shotSocket?.emit(
          "message",
          new MessageEvent("message", { data: JSON.stringify({ state: "pouring", shotId: completedShot.id }) })
        );
        machineSocket?.emit(
          "message",
          new MessageEvent("message", { data: JSON.stringify({ state: { state: "espresso", substate: "pouring" } }) })
        );
      });
      expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Live graph" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "State" })).toHaveAttribute("title", "State: Idle");

      act(() => {
        shotSocket?.emit(
          "message",
          new MessageEvent("message", { data: JSON.stringify({ state: "finished", shotId: completedShot.id }) })
        );
        machineSocket?.emit(
          "message",
          new MessageEvent("message", { data: JSON.stringify({ state: { state: "idle", substate: "idle" } }) })
        );
      });
      expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    }

    act(() => {
      shotSocket?.emit(
        "message",
        new MessageEvent("message", { data: JSON.stringify({ state: "pouring", shotId: "next-shot" }) })
      );
      machineSocket?.emit(
        "message",
        new MessageEvent("message", { data: JSON.stringify({ state: { state: "espresso", substate: "pouring" } }) })
      );
    });
    expect(await screen.findByRole("heading", { name: "Live graph" })).toBeInTheDocument();
  });

  it("reviews the completed latest shot with the captured live graph after brew returns idle", async () => {
    vi.useFakeTimers();
    const previousShot: ShotRecord = {
      id: "previous-shot",
      timestamp: "2026-06-12T09:30:00.000Z",
      workflow: { context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
      measurements: [
        { machine: { timestamp: "2026-06-12T09:30:00.000Z", pressure: 1, flow: 1 }, scale: { weight: 2 } },
        { machine: { timestamp: "2026-06-12T09:30:20.000Z", pressure: 7, flow: 2 }, scale: { weight: 30 } }
      ]
    };
    const completedShot: ShotRecord = {
      id: "completed-shot",
      timestamp: "2026-06-12T10:00:00.000Z",
      workflow: {
        profile: profiles[0].profile,
        context: { extras: { workflowSkin: { selectedProfileId: "p1" } } }
      },
      measurements: [
        { machine: { timestamp: "2026-06-12T10:00:00.000Z", pressure: 2, flow: 1 }, scale: { weight: 5 } },
        { machine: { timestamp: "2026-06-12T10:00:28.000Z", pressure: 9, flow: 2 }, scale: { weight: 40 } }
      ]
    };
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "espresso", substate: "pouring" } },
      shots: [previousShot]
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    fetchState.setShots([completedShot, previousShot]);
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });

    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.getByText("Duration: 28s")).toBeInTheDocument();
    expect(screen.getByText("Yield: 40 g")).toBeInTheDocument();
    expect(screen.queryByText("Duration: 20s")).not.toBeInTheDocument();
    expect(fetchState.scaleTareCount).toBe(0);
  });

  it("loads the completed shot while unrelated history refresh is stalled", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "espresso", substate: "pouring" } }
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Live graph" });
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let releaseHistory!: () => void;
    const historyPending = new Promise<void>((resolve) => { releaseHistory = resolve; });
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (new URL(String(input)).pathname === "/api/v1/shots") {
        return historyPending.then(() => originalFetch(input, init));
      }
      return originalFetch(input, init);
    });
    act(() => window.dispatchEvent(new Event("online")));
    fetchState.setShots([{
      id: "fast-review", timestamp: "2026-09-07T10:00:00Z", workflow: { context: { targetDoseWeight: 18 } },
      measurements: [
        { machine: { timestamp: "2026-09-07T10:00:00Z", pressure: 2 } },
        { machine: { timestamp: "2026-09-07T10:00:25Z", pressure: 8 } }
      ]
    }]);
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await waitFor(() => expect(screen.getByText("Duration: 25s")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Save Review" })).toBeEnabled();
    expect(screen.getByLabelText("Yield", { exact: true })).toHaveValue("");
    await act(async () => { releaseHistory(); });
  });

  it("does not interrupt navigation when a late completed-shot response arrives", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "espresso", substate: "pouring" } }
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Live graph" });
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let finishSaving!: () => void;
    const saved = new Promise<void>((resolve) => { finishSaving = resolve; });
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (String(input).endsWith("/shots/latest")) return saved.then(() => responseJson({
        id: "late-shot", timestamp: "2026-09-07T10:00:00Z", workflow: {}, measurements: []
      }));
      return originalFetch(input, init);
    });
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await screen.findByText(/Waiting for the app to save this shot/);
    await userEvent.click(screen.getByRole("button", { name: "Brew" }));
    await act(async () => { finishSaving(); });
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Shot Review" })).not.toBeInTheDocument();
  });

  it("waits on Review for delayed shot persistence instead of flashing back to Brew", async () => {
    vi.useFakeTimers();
    const previousShot: ShotRecord = {
      id: "previous-shot",
      timestamp: "2026-06-12T09:30:00.000Z",
      workflow: { context: { targetYield: 36 } },
      measurements: []
    };
    const completedShot: ShotRecord = {
      id: "delayed-shot",
      timestamp: "2026-06-12T10:00:00.000Z",
      workflow: { profile: profiles[0].profile, context: { targetYield: 36 } },
      measurements: [
        { machine: { timestamp: "2026-06-12T10:00:00.000Z", pressure: 1, state: { state: "espresso", substate: "preinfusion" } }, scale: { weight: 0 } },
        { machine: { timestamp: "2026-06-12T10:00:25.000Z", pressure: 8, state: { state: "espresso", substate: "pouring" } }, scale: { weight: 36 } }
      ]
    };
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      shots: [previousShot]
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "espresso", substate: "pouring" } });
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    window.setTimeout(() => fetchState.setShots([completedShot, previousShot]), 1200);
    await act(async () => vi.advanceTimersByTimeAsync(2500));

    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Brew" })).not.toBeInTheDocument();
    expect(screen.getByText("Duration: 25s")).toBeInTheDocument();
  });

  it("saves a corrected review bag to the shot workflow context", async () => {
    const latestShot: ShotRecord = {
      id: "wrong-bag-shot",
      timestamp: "2026-06-20T08:00:00.000Z",
      workflow: { profile: profiles[0].profile, context: { beanBatchId: "batch-1", targetDoseWeight: 18, targetYield: 40 } },
      annotations: { actualYield: 40 },
      measurements: []
    };
    const fetchState = mockReaFetch(initialSettings, {
      shots: [latestShot],
      beans: [
        { id: "bean-1", roaster: "Pilot", name: "Halo" },
        { id: "bean-2", roaster: "April", name: "Nansebo" }
      ],
      batchesByBeanId: {
        "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01" }],
        "bean-2": [{ id: "batch-2", beanId: "bean-2", roastDate: "2026-06-02", extras: { workflowSkin: { name: "Correct bag" } } }]
      }
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Shots" }));
    await userEvent.click(await screen.findByRole("button", { name: "Shot bag: Pilot Halo" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Choose a bag" })).getByRole("button", { name: /^Correct bag/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save Review" }));

    await waitFor(() =>
      expect(fetchState.updatedShotPayloads).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "wrong-bag-shot",
            patch: expect.objectContaining({
              workflow: expect.objectContaining({
                context: expect.objectContaining({
                  beanBatchId: "batch-2",
                  coffeeName: "Nansebo",
                  coffeeRoaster: "April"
                })
              })
            })
          })
        ])
      )
    );
  });

  it("keeps Review available without a scale, samples or a saved shot and never shows the previous shot", async () => {
    vi.useFakeTimers();
    const previousShot: ShotRecord = {
      id: "previous-shot",
      timestamp: "2026-06-12T09:30:00.000Z",
      workflow: { context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
      measurements: [
        { machine: { timestamp: "2026-06-12T09:30:00.000Z", pressure: 1, flow: 1 }, scale: { weight: 2 } },
        { machine: { timestamp: "2026-06-12T09:30:20.000Z", pressure: 7, flow: 2 }, scale: { weight: 30 } }
      ]
    };
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      shots: [previousShot]
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "espresso", substate: "pouring" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });

    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => vi.advanceTimersByTimeAsync(10_500));

    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Brew" })).not.toBeInTheDocument();
    expect(screen.getByText(/Waiting for the app to save this shot/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Review" })).toBeDisabled();
    expect(screen.getByLabelText("Yield", { exact: true })).toHaveValue("");
    expect(screen.queryByText("Yield: 30 g")).not.toBeInTheDocument();
    expect(fetchState.scaleTareCount).toBe(0);
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith("http://localhost:8080/api/v1/scale/tare", expect.anything());
  });

  it.each(["native", "plugin"])("measures %s R2 twenty seconds after the shot reaches the review page", async (driver) => {
    vi.useFakeTimers();
    const sensorId = driver === "plugin" ? "plugin:difluid-r2.reaplugin:difluid-r2:F4:12:FA:FA:AC:E3" : detectedR2Sensor.id;
    const completedShot: ShotRecord = {
      id: "completed-shot-r2-auto",
      timestamp: "2026-06-17T08:00:00.000Z",
      workflow: {
        profile: profiles[0].profile,
        context: { extras: { workflowSkin: { selectedProfileId: "p1" } } }
      },
      measurements: []
    };
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        sensors: [{ ...detectedR2Sensor, id: sensorId }],
        devices: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "connected" }],
        machineState: { connected: true, state: { state: "espresso", substate: "pouring" } },
        shots: [],
        ...(driver === "plugin" ? { sensorExecuteResults: [
          { body: { status: "ok", result: { started: true } } },
          { status: 500, body: { status: "error", message: "DiFluid R2 has no completed reading" } },
          { body: { status: "ok", result: { reading: { tds: 9.8 } } } }
        ] } : {})
      }
    );
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setShots([completedShot]);
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });

    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(fetchState.sensorExecuteCount).toBe(0);

    await act(async () => {
      vi.advanceTimersByTime(19_999);
      await Promise.resolve();
    });
    expect(fetchState.sensorExecuteCount).toBe(0);

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.sensorExecuteCount).toBe(1);
    if (driver === "plugin") {
      expect(screen.getByRole("button", { name: "Reading R2" })).toBeDisabled();
      await act(async () => vi.advanceTimersByTimeAsync(1000));
      expect(fetchState.sensorExecuteCount).toBe(3);
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        `http://localhost:8080/api/v1/sensors/${encodeURIComponent(sensorId)}/execute`,
        expect.objectContaining({ method: "POST", body: JSON.stringify({ commandId: "measure", params: {} }) })
      );
    }
    expect(screen.getByLabelText("TDS")).toHaveValue("9.8");
  });

  it.each(["saved ID only", "stale sensor metadata", "disconnected device", "unavailable device"])(
    "does not automatically measure an offline R2 after a brew: %s", async (scenario) => {
      vi.useFakeTimers();
      const id = "plugin:difluid-r2.reaplugin:difluid-r2:F4:12:FA:FA:AC:E3";
      const fetchState = mockReaFetch({ ...initialSettings, r2SensorId: id }, {
        sensors: scenario === "saved ID only" ? [] : [{ ...detectedR2Sensor, id }],
        devices: scenario.endsWith("device")
          ? [{ id, name: "DiFluid R2", type: "sensor", state: scenario === "disconnected device" ? "disconnected" : "connected", available: false }]
          : [],
        machineState: { connected: true, state: { state: "espresso", substate: "pouring" } },
        shots: []
      });
      render(<App />);
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      fetchState.setShots([{ id: "shot-with-r2-off", timestamp: "2026-10-31T10:00:00Z", workflow: {}, measurements: [] }]);
      fetchState.setMachineState({ connected: true, state: { state: "idle" } });
      await act(async () => vi.advanceTimersByTimeAsync(500));
      expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
      await act(async () => vi.advanceTimersByTimeAsync(60_000));
      expect(fetchState.sensorExecuteCount).toBe(0);
      expect(screen.queryByText(/Could not read R2|Sensor not found|R2 did not return|\/api\/v1\/sensors/)).not.toBeInTheDocument();
      expect(screen.getByLabelText("TDS")).toHaveValue("");
    }
  );

  it("opens review as soon as espresso returns idle for milk profiles too", async () => {
    vi.useFakeTimers();
    const shot: ShotRecord = {
      id: "shot-milk-1",
      timestamp: "2026-06-12T10:00:00.000Z",
      workflow: {
        profile: profiles[0].profile,
        context: { extras: { workflowSkin: { selectedProfileId: "p1" } } }
      },
      measurements: []
    };
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        defaultReviewEnabled: false,
        profileWorkflows: { p1: { milkBased: true, steamTimers: { small: 20, medium: 30, large: 40 } } }
      },
      {
        machineState: { connected: true, state: { state: "espresso", substate: "pouring" } },
        shots: [shot]
      }
    );
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });

    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.queryByText("Steam Workflow")).not.toBeInTheDocument();
  });

  it("does not wake the machine when an R2 reading fails after entering sleep", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, r2SensorId: "r2" }, {
      sensors: [detectedR2Sensor],
      devices: [{ id: detectedR2Sensor.id, name: "DiFluid R2", type: "sensor", state: "connected" }],
      shots: [{ id: "r2-sleep-shot", timestamp: "2026-09-07T10:00:00Z", workflow: {}, measurements: [] }]
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Shots" }));
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let failMeasurement!: () => void;
    const delayedFailure = new Promise<void>((resolve) => { failMeasurement = resolve; });
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (String(input).endsWith("/execute")) return delayedFailure.then(() => new Response("Timed out", { status: 500 }));
      return originalFetch(input, init);
    });
    fireEvent.click(screen.getByText("Measurements and R2", { selector: "summary" }));
    await userEvent.click(screen.getByRole("button", { name: "Read from R2" }));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Machine sleeping")).toBeInTheDocument();
    await act(async () => { failMeasurement(); });
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
    );
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
  });

  it("reconnects and retries R2 when the native measure command times out", async () => {
    const shot: ShotRecord = {
      id: "shot-r2-retry",
      timestamp: "2026-06-15T08:00:00.000Z",
      workflow: {
        profile: profiles[0].profile,
        context: { extras: { workflowSkin: { selectedProfileId: "p1" } } }
      },
      measurements: []
    };
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        sensors: [detectedR2Sensor],
        devices: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "connected" }],
        scanDevicesResult: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered" }],
        devicesAfterScan: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "connected" }],
        shots: [shot],
        sensorExecuteResults: [
          { status: 500, body: { error: "FlutterBluePlusException | connect | fbp-code: 1 | Timed out after 15s" } },
          { body: { status: "ok", result: { reading: { tds: 9.7 } } } }
        ]
      }
    );
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Shots" }));
    await userEvent.click(await screen.findByRole("button", { name: "Read from R2" }));

    await waitFor(() => expect(screen.getByLabelText("TDS")).toHaveValue("9.7"));
    expect(fetchState.sensorExecuteCount).toBe(2);
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=true&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
    );
  });

  it("starts native steaming and stops it when the selected steam timer ends", async () => {
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        profileWorkflows: { p1: { milkBased: true, steamTimers: { small: 2, medium: 30, large: 40 } } }
      },
      {
        workflow: { profile: profiles[0].profile, context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
        machineState: { connected: true, state: { state: "idle" } }
      }
    );
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Steam" }));
    fireEvent.click(within(screen.getByLabelText("Steam timer presets")).getByRole("button", { name: /Small jug/i }));

    vi.useFakeTimers();
    await act(async () => {
      screen.getByRole("button", { name: "Start" }).click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/steam", expect.objectContaining({ method: "PUT" }));

    const countdown = screen.getByRole("timer", { name: "Preset countdown" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(countdown).toHaveTextContent("0:02");
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" }));
    fetchState.setMachineState({ connected: true, state: { state: "steam", substate: "pouring" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" }));
  });

  it.each(["steam", "steamRinse"])("stays on Steam after a standalone %s cycle with an old shot in history", async (mode) => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: mode, substate: "steaming" } },
      shots: [{ id: "previous-shot", timestamp: "2026-06-12T09:30:00.000Z", workflow: {} }]
    });
    render(<App />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Steam" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => vi.advanceTimersByTimeAsync(500));
    await act(async () => vi.advanceTimersByTimeAsync(2_000));

    expect(screen.getByRole("button", { name: "Steam" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("heading", { name: "Shot Review" })).not.toBeInTheDocument();
  });

  it("reviews the new espresso when the machine switches directly from brewing to steam", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "espresso", substate: "pouring" } },
      shots: [{ id: "previous-shot", timestamp: "2026-06-12T09:30:00.000Z", workflow: {} }]
    });
    render(<App />);
    await act(async () => {});
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setMachineState({ connected: true, state: { state: "steam" } });
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();

    fetchState.setShots([{
      id: "new-espresso",
      timestamp: "2026-06-12T10:00:00.000Z",
      workflow: { profile: { title: "New espresso" } },
      measurements: []
    }]);
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => vi.advanceTimersByTimeAsync(500));

    expect(screen.getByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.getByText("New espresso")).toBeInTheDocument();
  });

  it("returns to Work Flows after a steam-only recipe instead of reviewing an old shot", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch({
      ...initialSettings,
      drinkWorkflows: [{
        id: "steam-only",
        name: "Steam milk",
        steps: [{ id: "steam-step", type: "steam", durationSeconds: 5, temperatureC: 150 }]
      }]
    }, {
      machineState: { connected: true, state: { state: "idle" } },
      shots: [{ id: "previous-shot", timestamp: "2026-06-12T09:30:00.000Z", workflow: {} }]
    });
    render(<App />);
    await act(async () => {});
    openMore();
    fireEvent.click(screen.getByRole("button", { name: "Work Flows" }));
    const savedRecipe = screen.getByText("Steam milk", { selector: "strong" }).closest("article")!;
    await act(async () => fireEvent.click(within(savedRecipe).getByRole("button", { name: "Start" })));
    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/steam", expect.objectContaining({ method: "PUT" }));

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => vi.advanceTimersByTimeAsync(500));

    expect(screen.getByText("Steam milk complete.")).toBeInTheDocument();
    openMore();
    expect(screen.getByRole("button", { name: "Work Flows" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("heading", { name: "Shot Review" })).not.toBeInTheDocument();
  });

  it("persists steam timer edits from the steam page to the active profile workflow", async () => {
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        profileWorkflows: { p1: { milkBased: true, steamTimers: { small: 20, medium: 30, large: 40 } } }
      },
      {
        workflow: { profile: profiles[0].profile, context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
        machineState: { connected: true, state: { state: "idle" } }
      }
    );
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Steam" }));
    fireEvent.change(screen.getByLabelText("Timer seconds Medium jug"), { target: { value: "38" } });

    await waitFor(() => {
      expect(fetchState.savedSettings.profileWorkflows.p1.steamTimers).toEqual({ small: 20, medium: 38, large: 40 });
    });
  });

  it("persists Steam presets when no coffee profile is selected", async () => {
    const fetchState = mockReaFetch(initialSettings, { workflow: {} });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Steam" }));
    fireEvent.change(screen.getByLabelText("Timer seconds Medium jug"), { target: { value: "34" } });
    await waitFor(() => {
      expect(fetchState.savedSettings.defaultSteamTimers).toEqual({ small: 20, medium: 34, large: 40 });
    });
  });

  it("starts the steam timer for GHC steam-like native state names", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(
      {
        ...initialSettings,
        profileWorkflows: { p1: { milkBased: true, steamTimers: { small: 20, medium: 2, large: 40 } } }
      },
      {
        workflow: { profile: profiles[0].profile, context: { extras: { workflowSkin: { selectedProfileId: "p1" } } } },
        machineState: { connected: true, state: { state: "idle" } }
      }
    );
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "Steam" }));
    const countdown = screen.getByRole("timer", { name: "Preset countdown" });
    expect(countdown).toHaveTextContent("0:02");

    fetchState.fetchMock.mockClear();
    fetchState.setMachineState({ connected: true, state: { state: "steamRinse", substate: "steaming" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    const elapsed = screen.getByRole("timer", { name: "Steam elapsed time" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
      await Promise.resolve();
    });
    expect(countdown).toHaveTextContent("0:01");
    expect(elapsed).toHaveTextContent("0:01");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" }));
  });

  it("auto sleeps the machine after the configured idle timer", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, autoSleepMinutes: 0.001, screensaverBrightness: 13 },
      {
        machineState: { connected: true, state: { state: "idle" }, wifi: { connected: true, ipAddress: "192.168.1.20" } }
      }
    );
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();

    await waitFor(
      () => {
        expect(fetchState.fetchMock).toHaveBeenCalledWith(
          "http://localhost:8080/api/v1/machine/state/sleeping",
          expect.objectContaining({ method: "PUT" })
        );
      },
      { timeout: 1500 }
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/display/brightness",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ brightness: 13 }) })
    );
    expect(fetchState.displayState).toEqual(expect.objectContaining({ brightness: 13, wakeLockOverride: false }));
    expect(await screen.findByText("Machine sleeping")).toBeInTheDocument();
  });

  it("auto sleeps from settings after the configured idle timer", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(
      { ...initialSettings, autoSleepMinutes: 1, screensaverBrightness: 13 },
      {
        machineState: { connected: true, state: { state: "idle" }, wifi: { connected: true, ipAddress: "192.168.1.20" } }
      }
    );
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    openMore();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("heading", { name: "Settings", level: 1 })).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(59_999);
      await Promise.resolve();
    });
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/sleeping",
      expect.objectContaining({ method: "PUT" })
    );

    await act(async () => {
      vi.advanceTimersByTime(1_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/sleeping",
      expect.objectContaining({ method: "PUT" })
    );
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
  });

  it("enters the screensaver after Apple Home puts the machine to sleep from settings", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, screensaverBrightness: 11 });
    render(<App />);
    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    vi.useFakeTimers();
    fetchState.setMachineState({ connected: true, state: { state: "sleeping" } });
    await act(async () => window.dispatchEvent(new Event("pageshow")));
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
    expect(fetchState.displayState).toMatchObject({ brightness: 11, wakeLockOverride: false });
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/sleeping", expect.objectContaining({ method: "PUT" })
    );
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(fetchState.displayState).toMatchObject({ brightness: 100, wakeLockOverride: true });
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
    );
  });

  it("confirms an Apple Home sleep from live telemetry before dimming the skin", async () => {
    AppFakeWebSocket.instances = [];
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "WorkFlow Apple Home sleep test" });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: AppFakeWebSocket });
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);
    await screen.findByRole("heading", { name: "Brew" });
    const machine = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/machine/snapshot"))!;
    const emitMode = (state: string) => machine.emit("message", new MessageEvent("message", { data: JSON.stringify({ state: { state } }) }));
    await act(async () => emitMode("idle"));
    // A stale sleep frame must not dim an awake machine.
    await act(async () => emitMode("sleeping"));
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(fetchState.displayState.brightness).toBe(100);
    await act(async () => emitMode("idle"));
    fetchState.setMachineState({ connected: true, state: { state: "sleeping" } });
    await act(async () => emitMode("sleeping"));
    await screen.findByText("Machine sleeping");
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/sleeping", expect.objectContaining({ method: "PUT" })
    );
  });

  it("polls for Apple Home sleep without live telemetry and ignores disconnected or missing state", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);
    await act(async () => vi.advanceTimersByTimeAsync(0));
    fetchState.setMachineState({ connected: false, state: { state: "sleeping" } });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    fetchState.setMachineState({ connected: true });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    fetchState.setMachineState({ connected: true, state: { state: "sleeping" } });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
  });

  it("discards an old Apple Home sleep read after the user starts waking the machine", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let releaseRead!: () => void;
    const readGate = new Promise<void>((resolve) => { releaseRead = resolve; });
    let intercepted = false;
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (!intercepted && String(input).endsWith("/machine/state")) {
        intercepted = true;
        return readGate.then(() => responseJson({ connected: true, state: { state: "sleeping" } }));
      }
      return originalFetch(input, init);
    });
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    await act(async () => { screen.getByRole("button", { name: "Sleep machine" }).click(); });
    await act(async () => { screen.getByRole("button", { name: "Tap the screen to wake" }).click(); });
    await act(async () => { releaseRead(); await vi.advanceTimersByTimeAsync(300); });
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(fetchState.displayState.brightness).toBe(100);
  });

  it("puts the machine to sleep and moves into screensaver mode", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, keepScreenAwake: true, screensaverBrightness: 8 } as SkinSettings);
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Sleep machine" }));

    expect(await screen.findByRole("heading", { name: "WorkFlow" })).toBeInTheDocument();
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
    expect(screen.getByText("Tap the screen to wake")).toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/display/brightness",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ brightness: 8 }) })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/display/wakelock", expect.objectContaining({ method: "DELETE" }));
    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/sleeping", expect.objectContaining({ method: "PUT" }));

    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));

    expect(await screen.findByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/display/brightness",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ brightness: 100 }) })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/display/wakelock", expect.objectContaining({ method: "POST" }));
  });

  it("continues explicit wake when sleeping telemetry arrives before the wake state read completes", async () => {
    AppFakeWebSocket.instances = [];
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "WorkFlow wake integration test" });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: AppFakeWebSocket });
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);
    await screen.findByRole("heading", { name: "Brew" });
    const machine = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/machine/snapshot"))!;
    const emitMode = (state: string) => machine.emit("message", new MessageEvent("message", { data: JSON.stringify({ state: { state } }) }));
    act(() => emitMode("idle"));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");

    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let releaseState!: () => void;
    const stateGate = new Promise<void>((resolve) => { releaseState = resolve; });
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (String(input).endsWith("/machine/state")) return stateGate.then(() => originalFetch(input, init));
      return originalFetch(input, init);
    });
    try {
      await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
      await act(async () => emitMode("sleeping"));
      await act(async () => { releaseState(); });
      await waitFor(() => expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
      ));
      await act(async () => emitMode("idle"));
      expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    } finally {
      await act(async () => { releaseState(); });
    }
  });

  it("shows the screensaver immediately while the native sleep request is still pending", async () => {
    let resolveSleep: (() => void) | undefined;
    const sleepPending = new Promise<void>((resolve) => {
      resolveSleep = resolve;
    });
    mockReaFetch({ ...initialSettings, keepScreenAwake: true, screensaverBrightness: 8 } as SkinSettings, {
      sleepMachineDelay: sleepPending
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Sleep machine" }));

    expect(screen.getByText("Requesting machine sleep…")).toBeInTheDocument();
    expect(screen.queryByText("Machine sleeping")).not.toBeInTheDocument();
    expect(screen.getByText("Tap the screen to wake")).toBeInTheDocument();

    resolveSleep?.();
  });

  it("does not confirm an acknowledged sleep command until the machine reports sleep, and supports retry", async () => {
    const fetchState = mockReaFetch(initialSettings, { sleepMachineUpdatesState: false });
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Sleep machine" })).toBeEnabled());
    vi.useFakeTimers();
    await act(async () => { screen.getByRole("button", { name: "Sleep machine" }).click(); });
    expect(screen.getByText("Requesting machine sleep…")).toBeInTheDocument();
    expect(screen.queryByText("Machine sleeping")).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(screen.getByText("Sleep not confirmed")).toBeInTheDocument();
    fetchState.setMachineState({ connected: true, state: { state: "sleeping" } });
    await act(async () => { screen.getByRole("button", { name: "Retry machine sleep" }).click(); });
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Brew" })).not.toBeInTheDocument();
  });

  it("restores the screen and startup preset after Home Assistant wakes a confirmed sleeping machine", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings, autoSleepMinutes: 1, startupProfileId: "p2",
      keepScreenAwake: true, screensaverBrightness: 8,
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[1].profile } });
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Sleep machine" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    vi.useFakeTimers();
    await act(async () => { screen.getByRole("button", { name: "Sleep machine" }).click(); });
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(65_000));
    const scansBeforeWake = fetchState.scanCount;
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sweet Classic" })).toHaveAttribute("aria-current", "true");
    expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" } });
    expect(fetchState.displayState).toMatchObject({ brightness: 100, wakeLockOverride: true });
    expect(fetchState.scanCount).toBeGreaterThan(scansBeforeWake);
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
    );
    expect(screen.queryByText("Machine sleeping")).not.toBeInTheDocument();
  });

  it("checks an external wake from live telemetry without waiting for the screensaver poll", async () => {
    AppFakeWebSocket.instances = [];
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "WorkFlow Home Assistant wake test" });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: AppFakeWebSocket });
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);
    await screen.findByRole("heading", { name: "Brew" });
    const machine = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/machine/snapshot"))!;
    const emitMode = (state: string) => machine.emit("message", new MessageEvent("message", { data: JSON.stringify({ state: { state } }) }));
    act(() => emitMode("idle"));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    act(() => emitMode("sleeping"));
    // A stale idle frame alone must not dismiss a machine still asleep in REST.
    await act(async () => emitMode("idle"));
    expect(screen.getByRole("button", { name: "Tap the screen to wake" })).toBeInTheDocument();
    act(() => emitMode("sleeping"));
    fetchState.setMachineState({ connected: true, state: { state: "idle", substate: "heating" } });
    act(() => emitMode("idle"));
    await screen.findByRole("heading", { name: "Brew" });
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
    );
  });

  it("keeps the screensaver when a sleeping machine becomes disconnected or its state is unknown", async () => {
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Sleep machine" })).toBeEnabled());
    vi.useFakeTimers();
    await act(async () => { screen.getByRole("button", { name: "Sleep machine" }).click(); });
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
    fetchState.setMachineState({ connected: false, state: { state: "idle" } });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByText("Sleep not confirmed")).toBeInTheDocument();
    fetchState.setMachineState({ connected: true });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("button", { name: "Tap the screen to wake" })).toBeInTheDocument();
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
  });

  it("restores an external wake on resume while machine telemetry reconnects", async () => {
    AppFakeWebSocket.instances = [];
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "WorkFlow Home Assistant wake test" });
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: AppFakeWebSocket });
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: "p2",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[1].profile } });
    render(<App />);
    await screen.findByRole("heading", { name: "Brew" });
    const machine = AppFakeWebSocket.instances.find((socket) => socket.url.endsWith("/machine/snapshot"))!;
    const emitMode = (state: string) => machine.emit("message", new MessageEvent("message", { data: JSON.stringify({ state: { state } }) }));
    act(() => emitMode("idle"));
    await userEvent.click(screen.getByRole("button", { name: "Light Blooming" }));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    await screen.findByText("Machine sleeping");
    await act(async () => emitMode("sleeping"));
    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => window.dispatchEvent(new Event("pageshow")));
    await screen.findByRole("heading", { name: "Brew" });
    await waitFor(() => expect(fetchState.workflow).toMatchObject({ profile: { title: "Classic" } }));
    const reconnectedMachine = AppFakeWebSocket.instances.slice().reverse().find((socket) => socket.url.endsWith("/machine/snapshot"))!;
    await act(async () => reconnectedMachine.emit("message", new MessageEvent("message", { data: JSON.stringify({ state: { state: "idle" } }) })));
    expect(screen.getByRole("button", { name: /^State$/ })).toHaveAttribute("title", expect.stringContaining("Idle"));
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
    );
  });

  it("discards a previous external-wake read when a newer sleep request starts", async () => {
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Sleep machine" })).toBeEnabled());
    vi.useFakeTimers();
    await act(async () => { screen.getByRole("button", { name: "Sleep machine" }).click(); });
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
    const originalFetch = fetchState.fetchMock.getMockImplementation()!;
    let resolveOldRead!: () => void;
    const oldRead = new Promise<void>((resolve) => { resolveOldRead = resolve; });
    let intercepted = false;
    fetchState.fetchMock.mockImplementation((input, init) => {
      if (!intercepted && String(input).endsWith("/machine/state")) {
        intercepted = true;
        return oldRead.then(() => responseJson({ connected: true, state: { state: "idle" } }));
      }
      return originalFetch(input, init);
    });
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(intercepted).toBe(true);
    await act(async () => { screen.getByRole("button", { name: "Tap the screen to wake" }).click(); });
    await act(async () => { screen.getByRole("button", { name: "Sleep machine" }).click(); });
    expect(screen.getByText("Machine sleeping")).toBeInTheDocument();
    await act(async () => { resolveOldRead(); });
    expect(screen.getByRole("button", { name: "Tap the screen to wake" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Brew" })).not.toBeInTheDocument();
  });

  it("leaves the screensaver without interrupting a brew started after an external wake", async () => {
    const fetchState = mockReaFetch({
      ...initialSettings, startupProfileId: "p2",
      presetSlots: [{ label: "Light", profileId: "p1" }, { label: "Sweet", profileId: "p2" }]
    }, { workflow: { profile: profiles[1].profile } });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Light Blooming" }));
    vi.useFakeTimers();
    await act(async () => { screen.getByRole("button", { name: "Sleep machine" }).click(); });
    fetchState.setMachineState({ connected: true, state: { state: "espresso", substate: "pouring" } });
    await act(async () => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("heading", { name: "Live graph" })).toBeInTheDocument();
    expect(fetchState.workflow).toMatchObject({ profile: { title: "Blooming" } });
    expect(fetchState.workflowUpdateCount).toBe(1);
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
    );
  });

  it("wakes after an earlier pending sleep command settles without returning to the screensaver", async () => {
    let resolveSleep!: () => void;
    const fetchState = mockReaFetch(initialSettings, {
      sleepMachineDelay: new Promise<void>((resolve) => { resolveSleep = resolve; })
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Sleep machine" }));
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    await act(async () => { resolveSleep(); });
    await waitFor(() => expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" })
    ));
    expect(screen.queryByText("Machine sleeping")).not.toBeInTheDocument();
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/display/brightness", expect.objectContaining({ body: JSON.stringify({ brightness: 8 }) })
    );
  });

  it("keeps the screensaver visible when the native sleep request fails because the machine is disconnected", async () => {
    const fetchState = mockReaFetch({ ...initialSettings, keepScreenAwake: true, screensaverBrightness: 8 } as SkinSettings, {
      sleepMachineStatus: 500,
      sleepMachineBody:
        '{"error":"DeviceNotConnectedException: machine not connected\\n#0 De1Controller.connectedDe1 (package:reaprime/src/controllers/de1_controller.dart:230)"}'
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Sleep machine" }));

    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Brew" })).not.toBeInTheDocument();
    expect(screen.getByText("Sleep not confirmed")).toBeInTheDocument();
    expect(screen.queryByText("Machine sleeping")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry machine sleep" })).toBeInTheDocument();
    expect(screen.queryByText(/De1Controller\.connectedDe1/i)).not.toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/display/brightness",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ brightness: 8 }) })
    );
  });

  it("does not loop auto sleep requests after the native sleep endpoint fails", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, autoSleepMinutes: 0.001, screensaverBrightness: 8 },
      {
        machineState: { connected: true, state: { state: "idle" }, wifi: { connected: true, ipAddress: "192.168.1.20" } },
        sleepMachineStatus: 500,
        sleepMachineBody: '{"error":"DeviceNotConnectedException: machine not connected"}'
      }
    );
    render(<App />);

    expect(await screen.findByText("Tap the screen to wake", {}, { timeout: 1500 })).toBeInTheDocument();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    const laterSleepCalls = fetchState.fetchMock.mock.calls.filter(
      ([input, init]) => String(input) === "http://localhost:8080/api/v1/machine/state/sleeping" && init?.method === "PUT"
    ).length;
    expect(laterSleepCalls).toBe(1);
    expect(screen.queryByRole("heading", { name: "Brew" })).not.toBeInTheDocument();
  });

  it("dismisses the screensaver immediately while wake polling is still pending", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, keepScreenAwake: true, screensaverBrightness: 8 } as SkinSettings,
      {
        machineState: { connected: true, state: { state: "idle" }, wifi: { connected: true, ipAddress: "192.168.1.20" } },
        machineStateAfterWakeRequest: { connected: true, state: { state: "sleeping", substate: "waking" } }
      }
    );
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();

    vi.useFakeTimers();
    await act(async () => {
      screen.getByRole("button", { name: "Tap the screen to wake" }).click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByText("Tap the screen to wake")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Brew" })).toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/machine/state/idle", expect.objectContaining({ method: "PUT" }));
  });

  it("shows a fullscreen button to the right of sleep and toggles native fullscreen", async () => {
    let fullscreenElement: Element | null = null;
    const requestFullscreen = vi.fn().mockImplementation(() => {
      fullscreenElement = document.documentElement;
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    const exitFullscreen = vi.fn().mockImplementation(() => {
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: requestFullscreen });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exitFullscreen });

    mockReaFetch(initialSettings);
    const { container } = render(<App />);
    const actions = container.querySelector(".top-status-actions") as HTMLElement;

    expect(actions).toBeInTheDocument();
    expect(within(actions).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Sleep machine", "Enter fullscreen"]);

    await userEvent.click(await within(actions).findByRole("button", { name: "Enter fullscreen" }));

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(await within(actions).findByRole("button", { name: "Exit fullscreen" })).toBeInTheDocument();

    await userEvent.click(within(actions).getByRole("button", { name: "Exit fullscreen" }));

    expect(exitFullscreen).toHaveBeenCalledTimes(1);
  });

  it("keeps the machine status screen-level and top action buttons grouped", async () => {
    mockReaFetch(initialSettings);
    const { container } = render(<App />);

    await screen.findByRole("heading", { name: "Brew" });
    const shell = container.querySelector(".app-shell") as HTMLElement;
    const topbar = screen.getByRole("banner", { name: "Machine status bar" });
    const actions = container.querySelector(".top-status-actions") as HTMLElement;
    const machineStatus = screen.getByLabelText("Machine current status");

    expect(shell).toContainElement(topbar);
    expect(topbar).toContainElement(machineStatus);
    expect(topbar).toBeInTheDocument();
    expect(topbar).toContainElement(actions);
    expect(within(actions).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Sleep machine", "Enter fullscreen"]);
    expect(within(actions).getByRole("button", { name: "Enter fullscreen" })).not.toHaveTextContent(/Full|Exit/);
  });

  it("opens a history shot in review with full shot details", async () => {
    const listShot: ShotRecord = {
      id: "history-shot",
      timestamp: "2026-06-18T08:00:00.000Z",
      workflow: {
        profile: { title: "History espresso" },
        context: { extras: { workflowSkin: { selectedProfileId: "p1" } }, targetDoseWeight: 18 }
      },
      annotations: { actualYield: 0, enjoyment: 8 }
    };
    const fullShot: ShotRecord = {
      ...listShot,
      annotations: { ...listShot.annotations, actualYield: 24 },
      measurements: [
        { machine: { timestamp: "2026-06-18T08:00:00.000Z", pressure: 1, flow: 1 }, scale: { weight: 0 } },
        { machine: { timestamp: "2026-06-18T08:00:12.000Z", pressure: 8, flow: 2 }, scale: { weight: 24 } }
      ]
    };
    mockReaFetch(initialSettings, {
      shots: [listShot],
      shotDetailsById: { "history-shot": fullShot }
    });
    render(<App />);

    await openShotHistory();
    await userEvent.click(await screen.findByRole("button", { name: "Open shot review for History espresso" }));

    expect(await screen.findByRole("heading", { name: "Shot Review" })).toBeInTheDocument();
    expect(screen.getByText("Duration: 12s")).toBeInTheDocument();
    expect(screen.getByText("Yield: 24 g")).toBeInTheDocument();
  });

  it("prefills a community recommendation from history shot data", async () => {
    profiles = [{ id: "p1", profile: { title: "Blooming", notes: "Profile notes", steps: [{ name: "Bloom", pressure: 2 }] } }];
    const shot: ShotRecord = {
      id: "history-rec-shot",
      timestamp: "2026-06-18T08:00:00.000Z",
      workflow: {
        profile: { title: "History espresso" },
        context: {
          extras: { workflowSkin: { selectedProfileId: "p1", grindSize: "4.4" } },
          beanBatchId: "batch-1",
          grinderId: "g1",
          targetDoseWeight: 18,
          targetYield: 42
        }
      },
      annotations: { actualDoseWeight: 18.2, actualYield: 41.8, espressoNotes: "Sweet citrus", enjoyment: 8 },
      measurements: [
        { machine: { timestamp: "2026-06-18T08:00:00.000Z", pressure: 1 }, scale: { weight: 0 } },
        { machine: { timestamp: "2026-06-18T08:00:31.000Z", pressure: 8 }, scale: { weight: 41.8 } }
      ]
    };
    const fetchState = mockReaFetch(initialSettings, {
      decentAccount: { connected: true, username: "royack" },
      shots: [shot],
      beans: [{ id: "bean-1", roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia", region: "Yirgacheffe", processing: "Washed", notes: "floral" }],
      batchesByBeanId: {
        "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01", roastLevel: "Light", notes: "batch notes", extras: { workflowSkin: { name: "Halo" } } }]
      },
      grinders: [{ id: "g1", model: "ZP6", settingType: "numeric", burrType: "flat", burrs: "MP", notes: "travel grinder" }]
    });
    render(<App />);

    await openShotHistory();
    await userEvent.click(await screen.findByRole("button", { name: "Recommend profile from History espresso" }));

    expect(await screen.findByRole("heading", { name: "Community" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Recommend Profile" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("button", { name: "Saved bag: Halo" })).toBeInTheDocument();
    expect(screen.getByLabelText("Profile")).toHaveValue("p1");
    expect(screen.getByLabelText("Grinder")).toHaveValue("g1");
    expect(screen.getByLabelText("Grind setting")).toHaveValue("4.4");
    expect(screen.getByLabelText("Beans weight")).toHaveValue("18.2");
    expect(screen.getByLabelText("Drink weight")).toHaveValue("41.8");
    expect(screen.getByLabelText("Seconds min")).toHaveValue("31");
    expect(screen.getByLabelText("Seconds max")).toHaveValue("31");
    expect(screen.getByLabelText("Shot evidence")).toHaveValue("history-rec-shot");
    expect(screen.getByRole("option", { name: /8\/10/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveValue("Sweet citrus");

    await userEvent.click(screen.getByRole("button", { name: "Upload recommendation" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Recommendation uploaded.");
    expect(fetchState.communityCreatePayloads[0]).toEqual(
      expect.objectContaining({
        recommendation: expect.objectContaining({
          grinder: expect.objectContaining({ id: "g1", burrType: "flat" }),
          brew: expect.objectContaining({
            grindSetting: "4.4",
            beansWeight: 18.2,
            drinkWeight: 41.8,
            secondsMin: 31,
            secondsMax: 31,
            notes: "Sweet citrus"
          })
        }),
        evidence: expect.objectContaining({ id: "history-rec-shot", enjoyment: 8, grindSetting: "4.4", grinderId: "g1" })
      })
    );
    const uploaded = fetchState.communityStore.get("/api/v1/store/workflow-skin/community-uploaded-profiles") as Array<Record<string, unknown>>;
    expect(uploaded).toEqual([
      expect.objectContaining({
        recommendationId: "created-rec-1",
        evidence: expect.objectContaining({ id: "history-rec-shot", enjoyment: 8, grindSetting: "4.4", grinderId: "g1" })
      })
    ]);
  });

  it("prefills history recommendations with the saved shot grinder before falling back to the default grinder", async () => {
    profiles = [{ id: "p1", profile: { title: "Blooming", notes: "Profile notes", steps: [{ name: "Bloom", pressure: 2 }] } }];
    const baseShot: ShotRecord = {
      id: "history-rec-shot",
      timestamp: "2026-06-18T08:00:00.000Z",
      workflow: {
        profile: { title: "History espresso" },
        context: {
          extras: { workflowSkin: { selectedProfileId: "p1", grindSize: "4.4" } },
          beanBatchId: "batch-1",
          targetDoseWeight: 18,
          targetYield: 42
        }
      },
      annotations: { actualDoseWeight: 18, actualYield: 42, espressoNotes: "Sweet citrus", extras: { workflowSkin: { grinderId: "g2" } } }
    };
    const fetchState = mockReaFetch(
      { ...initialSettings, defaultGrinderId: "g1" },
      {
        shots: [baseShot],
        beans: [{ id: "bean-1", roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia", region: "Yirgacheffe", processing: "Washed" }],
        batchesByBeanId: {
          "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01", roastLevel: "Light", extras: { workflowSkin: { name: "Halo" } } }]
        },
        grinders: [
          { id: "g1", model: "ZP6", settingType: "numeric", burrType: "flat", burrs: "MP" },
          { id: "g2", model: "EK43", settingType: "numeric", burrType: "flat", burrs: "SSP HU" }
        ]
      }
    );
    const { unmount } = render(<App />);

    await openShotHistory();
    await userEvent.click(await screen.findByRole("button", { name: "Recommend profile from History espresso" }));

    expect(await screen.findByLabelText("Grinder")).toHaveValue("g2");

    fetchState.fetchMock.mockRestore();
    unmount();
    profiles = [{ id: "p1", profile: { title: "Blooming", notes: "Profile notes", steps: [{ name: "Bloom", pressure: 2 }] } }];
    mockReaFetch(
      { ...initialSettings, defaultGrinderId: "g1" },
      {
        shots: [{ ...baseShot, annotations: { actualDoseWeight: 18, actualYield: 42, espressoNotes: "Sweet citrus" } }],
        beans: [{ id: "bean-1", roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia", region: "Yirgacheffe", processing: "Washed" }],
        batchesByBeanId: {
          "bean-1": [{ id: "batch-1", beanId: "bean-1", roastDate: "2026-06-01", roastLevel: "Light", extras: { workflowSkin: { name: "Halo" } } }]
        },
        grinders: [
          { id: "g1", model: "ZP6", settingType: "numeric", burrType: "flat", burrs: "MP" },
          { id: "g2", model: "EK43", settingType: "numeric", burrType: "flat", burrs: "SSP HU" }
        ]
      }
    );
    render(<App />);

    await openShotHistory();
    await userEvent.click(await screen.findByRole("button", { name: "Recommend profile from History espresso" }));

    expect(await screen.findByLabelText("Grinder")).toHaveValue("g1");
  });

  it("reports only after saving opt-in and sends a rotating token without the local seed", async () => {
    vi.stubGlobal("crypto", webcrypto);
    try {
      const state = mockReaFetch(initialSettings);
      const captured = vi.fn<(init?: RequestInit) => void>();
      const baseFetch = state.fetchMock.getMockImplementation()!;
      const path = `/api/v1/store/workflow-skin/${USAGE_REPORTING_SETTINGS_KEY}`;
      state.communityStore.set(path, null);
      let acceptPreference!: () => void;
      const waitingForSave = new Promise<void>((resolve) => { acceptPreference = resolve; });
      state.fetchMock.mockImplementation((input, init) => {
        if (new URL(String(input)).pathname === path && init?.method === "POST") {
          return waitingForSave.then(() => baseFetch(input, init));
        }
        if (String(input) !== USAGE_REPORTING_URL) return baseFetch(input, init);
        captured(init);
        return Promise.resolve(new Response(null, { status: 204 }));
      });
      render(<App />);
      openMore();
      await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
      await userEvent.click(screen.getByRole("tab", { name: "Skin settings" }));
      const optIn = screen.getByRole("checkbox", { name: "Share anonymous usage counts" });

      expect(optIn).not.toBeChecked();
      expect(state.communityStore.get(path)).toBeNull();
      await waitFor(() => expect(optIn).toBeEnabled());
      await userEvent.click(optIn);
      expect(captured).not.toHaveBeenCalled();
      acceptPreference();
      await waitFor(() => expect(captured).toHaveBeenCalledTimes(1));

      const sent = captured.mock.calls[0][0]!;
      const body = JSON.parse(String(sent.body));
      expect(body).toEqual({ month: new Date().toISOString().slice(0, 7), token: expect.stringMatching(/^[a-f0-9]{64}$/) });
      const { seed } = state.communityStore.get(path) as { seed: string };
      expect(seed).toMatch(/^[a-f0-9]{64}$/);
      expect(body.token).not.toBe(seed);
      expect(body.token).toBe(await monthlyUsageToken(seed, body.month));
      expect(await monthlyUsageToken(seed, "2000-01")).not.toBe(await monthlyUsageToken(seed, "2000-02"));
      expect(sent).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });

      await waitFor(() => expect(optIn).toBeEnabled());
      await userEvent.click(optIn);
      await waitFor(() => expect(state.communityStore.get(path)).toEqual({ enabled: false, seed }));
      await waitFor(() => expect(sent.signal?.aborted).toBe(true));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens the Plugins tab from Settings without hiding the Bags tab", async () => {
    mockReaFetch(initialSettings, {
      plugins: [{ id: "example.reaplugin", name: "Example plugin", loaded: true, api: [{ id: "ui", type: "http" }] }]
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    expect(screen.getByRole("tab", { name: "Bags" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Plugins" }));
    const panel = screen.getByRole("tabpanel", { name: "Plugins" });
    expect(await within(panel).findByRole("link", { name: "Open page" }))
      .toHaveAttribute("href", expect.stringMatching(/:8080\/api\/v1\/plugins\/example\.reaplugin\/ui$/));
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
  });

  it("saves Beanie machine settings through native machine endpoints", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineSettings: {
        usb: true,
        fan: 40,
        flushTemp: 90,
        flushFlow: 6,
        flushTimeout: 5,
        hotWaterFlow: 6,
        steamFlow: 1.2,
        tankTemp: 0,
        steamPurgeMode: 0
      },
      advancedMachineSettings: {
        heaterPh1Flow: 4,
        heaterPh2Flow: 4,
        heaterIdleTemp: 85,
        heaterPh2Timeout: 10,
        heaterVoltage: 230,
        refillKitSetting: 2
      }
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    fireEvent.change(await screen.findByLabelText("Steam flow"), { target: { value: "1.6" } });
    await userEvent.click(screen.getByRole("checkbox", { name: /I understand these advanced settings/i }));
    await userEvent.click(screen.getByRole("button", { name: "Save machine settings" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/machine/settings",
        expect.objectContaining({ method: "POST", body: expect.stringContaining('"steamFlow":1.6') })
      );
    });
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/settings/advanced",
      expect.objectContaining({ method: "POST", body: expect.stringContaining('"heaterPh1Flow":4') })
    );
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/calibration", expect.objectContaining({ method: "POST" })
    );
  });

  it("keeps Always on after saving and reopening refill kit settings", async () => {
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /I understand these advanced settings/i }));
    await userEvent.selectOptions(screen.getByLabelText("Refill kit"), screen.getByRole("option", { name: "Always on" }));
    await userEvent.click(screen.getByRole("button", { name: "Save machine settings" }));

    expect(await screen.findByText("Machine settings saved.")).toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/machine/settings/advanced",
      expect.objectContaining({ method: "POST", body: expect.stringContaining('"refillKitSetting":1') })
    );

    await userEvent.click(screen.getByRole("button", { name: "Brew" }));
    openMore();
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /I understand these advanced settings/i }));
    expect(screen.getByLabelText("Refill kit")).toHaveValue("1");
    expect(within(screen.getByLabelText("Refill kit")).getByRole("option", { selected: true })).toHaveTextContent("Always on");
  });

  it("refreshes and connects the R2 sensor from settings", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      sensors: [],
      sensorsAfterScan: [detectedR2Sensor],
      devicesAfterScan: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered" }]
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Skin settings" }));
    await userEvent.click(await screen.findByRole("button", { name: "Refresh R2" }));

    await waitFor(() => expect(fetchState.savedSettings.r2SensorId).toBe("F4:12:FA:FA:AC:E3"));
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
    );
  });

  it("connects an R2 device returned only by the scan response from settings refresh", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      sensors: [],
      sensorsAfterScan: [detectedR2Sensor],
      scanDevicesResult: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered" }]
    });
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Skin settings" }));
    await userEvent.click(await screen.findByRole("button", { name: "Refresh R2" }));

    await waitFor(() => expect(fetchState.savedSettings.r2SensorId).toBe("F4:12:FA:FA:AC:E3"));
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
    );
  });

  it("refreshes the native R2 connection when the disconnected R2 status is pressed", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        sensors: [],
        sensorsAfterScan: [detectedR2Sensor],
        scanDevicesResult: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered" }]
      }
    );
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "R2" }));

    await waitFor(() => expect(fetchState.savedSettings.r2SensorId).toBe("F4:12:FA:FA:AC:E3"));
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
    );
  });

  it("discovers the configured R2 before requesting its connection", async () => {
    let poweredOn = false;
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        sensors: [],
        devices: [],
        sensorsAfterScan: [detectedR2Sensor],
        scanDevicesResult: () =>
          poweredOn
            ? [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered", available: true }]
            : []
      }
    );
    render(<App />);

    expect(await screen.findByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Not connected");
    poweredOn = true;
    fetchState.fetchMock.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "R2" }));

    await waitFor(
      () => {
        const connectIndex = fetchState.fetchMock.mock.calls.findIndex(
          ([url, init]) =>
            url === "http://localhost:8080/api/v1/devices/connect" &&
            init?.method === "PUT" &&
            init.body === JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" })
        );
        const scanIndex = fetchState.fetchMock.mock.calls.findIndex(([url]) => String(url).includes("/api/v1/devices/scan"));
        expect(scanIndex).toBeGreaterThanOrEqual(0);
        expect(connectIndex).toBeGreaterThan(scanIndex);
      },
      { timeout: 2500 }
    );
  });

  it("runs the startup discovery sequence when pressing R2 after it was powered on late", async () => {
    let poweredOn = false;
    const r2Device: DeviceInfo = { id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered", available: true };
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        devices: [],
        sensorsAfterScan: [detectedR2Sensor],
        scanDevicesResult: ({ quickParam }) => (poweredOn && quickParam === false ? [r2Device] : [])
      }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    poweredOn = true;
    const scansBeforePress = fetchState.scanRequests.length;

    await userEvent.click(await screen.findByRole("button", { name: "R2" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
      );
    });
    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(scansBeforePress + 1));
    expect(fetchState.scanRequests.slice(scansBeforePress, scansBeforePress + 1).map((request) => request.path)).toEqual([
      "/api/v1/devices/scan?connect=false&quick=false"
    ]);
  });

  it("uses only one R2 scan when an indicator search finds no powered device", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      { devices: [], sensors: [], scanDevicesResult: [] }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    fetchState.fetchMock.mockClear();
    const scansBeforePress = fetchState.scanCount;
    await userEvent.click(await screen.findByRole("button", { name: "R2" }));

    await waitFor(() => expect(fetchState.scanCount).toBe(scansBeforePress + 1));
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 900));
    });
    expect(fetchState.scanCount).toBe(scansBeforePress + 1);
  });

  it("reserves BLE scan capacity by using one R2 scan from the indicator after wake", async () => {
    let poweredOn = false;
    let manualScanCount = 0;
    const r2Device: DeviceInfo = { id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered", available: true };
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3", screensaverBrightness: 8 },
      {
        devices: [],
        sensorsAfterScan: [detectedR2Sensor],
        scanDevicesResult: ({ connect, quickParam }) => {
          if (!poweredOn || connect || quickParam !== false) return [];
          manualScanCount += 1;
          return manualScanCount === 1 ? [r2Device] : [];
        }
      }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();

    const scansBeforeWake = fetchState.scanRequests.length;
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThan(scansBeforeWake));

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 1800));
    });
    poweredOn = true;
    fetchState.fetchMock.mockClear();
    const scansBeforeIndicatorPress = fetchState.scanCount;
    await userEvent.click(await screen.findByRole("button", { name: "R2" }));

    await waitFor(() => expect(fetchState.connectCount).toBeGreaterThan(0), { timeout: 5000 });
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=true",
      expect.anything()
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
    );
    expect(
      fetchState.fetchMock.mock.calls.filter(
        ([url]) => url === "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false"
      ).length
    ).toBe(1);
    expect(fetchState.connectCount).toBeGreaterThan(0);
    expect(fetchState.scanCount).toBe(scansBeforeIndicatorPress + 1);
  });

  it("ignores an unavailable remembered R2 and connects it after it is powered on", async () => {
    let poweredOn = false;
    const r2Device = (state: string, available: boolean): DeviceInfo => ({
      id: "F4:12:FA:FA:AC:E3",
      name: "DiFluid R2",
      type: "sensor",
      state,
      available
    });
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        devices: [r2Device("disconnected", false)],
        sensorsAfterScan: [detectedR2Sensor],
        scanDevicesResult: () => (poweredOn ? [r2Device("discovered", true)] : [])
      }
    );
    render(<App />);

    expect(await screen.findByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Not connected");
    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    poweredOn = true;
    const scansBeforePress = fetchState.scanRequests.length;

    await userEvent.click(screen.getByRole("button", { name: "R2" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
      );
    });
    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(scansBeforePress + 1));
    expect(fetchState.scanRequests.slice(scansBeforePress, scansBeforePress + 1).map((request) => request.path)).toEqual([
      "/api/v1/devices/scan?connect=false&quick=false"
    ]);
  });

  it("treats a stale configured R2 sensor as disconnected when the native device is disconnected", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        sensors: [detectedR2Sensor],
        devices: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "disconnected" }],
        scanDevicesResult: [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered" }],
        connectDeviceUpdatesState: false
      }
    );
    render(<App />);

    expect(await screen.findByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Not connected");
    await userEvent.click(screen.getByRole("button", { name: "R2" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
      );
    });
  });

  it("refreshes R2 when pressing a configured R2 indicator backed only by stale sensor data", async () => {
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        sensors: [detectedR2Sensor],
        devices: [],
        scanDevicesResult: ({ scanCount }) =>
          scanCount < 1 ? [] : [{ id: "F4:12:FA:FA:AC:E3", name: "DiFluid R2", type: "sensor", state: "discovered", available: true }],
        sensorsAfterScan: [detectedR2Sensor]
      }
    );
    render(<App />);

    expect(await screen.findByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Not connected");
    await userEvent.click(screen.getByRole("button", { name: "R2" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "F4:12:FA:FA:AC:E3" }) })
      );
    });
  });

  it("keeps refreshing R2 after the indicator connect until the native device shows connected", async () => {
    let allowConnected = false;
    const r2Device = (state: string, available = true): DeviceInfo => ({
      id: "F4:12:FA:FA:AC:E3",
      name: "DiFluid R2",
      type: "sensor",
      state,
      available
    });
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: "F4:12:FA:FA:AC:E3" },
      {
        sensors: [],
        sensorsAfterScan: [detectedR2Sensor],
        devices: [r2Device("disconnected", false)],
        scanDevicesResult: () => (allowConnected ? [r2Device("discovered")] : [])
      }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.scanCount).toBeGreaterThanOrEqual(1));
    expect(await screen.findByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Not connected");

    allowConnected = true;
    await userEvent.click(screen.getByRole("button", { name: "R2" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Connected"), { timeout: 3500 });
    expect(fetchState.connectCount).toBeGreaterThan(0);
    expect(fetchState.scanCount).toBeGreaterThan(1);
  });

  it("reveals the machine IP when the WiFi status is pressed", async () => {
    mockReaFetch(initialSettings, {
      machineState: { connected: true, wifi: { connected: true, ipAddress: "10.0.0.25" } }
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "WiFi" }));

    expect(screen.getByText("Machine IP address")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.25")).toBeInTheDocument();
  });

  it("uses ReaPrime localIp for the WiFi status when machine state has no IP", async () => {
    mockReaFetch(initialSettings, {
      appInfo: { localIp: "10.0.0.200", version: "0.7.6" },
      machineState: { connected: true, state: { state: "idle" } }
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "WiFi" }));

    expect(screen.getByText("Machine IP address")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.200")).toBeInTheDocument();
    expect(screen.queryByText("localhost")).not.toBeInTheDocument();
  });

  it("tries to force scale connection when the disconnected Scale status is pressed", async () => {
    let poweredOn = false;
    const scaleDevice: DeviceInfo = { id: "scale-1", name: "Acaia", type: "scale", state: "discovered", available: true };
    const fetchState = mockReaFetch(initialSettings, {
      devices: [{ id: "scale-1", name: "Acaia", type: "scale", state: "disconnected", available: false }],
      scanDevicesResult: () => (poweredOn ? [scaleDevice] : [])
    });
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    poweredOn = true;
    fetchState.fetchMock.mockClear();
    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Connected"), { timeout: 2500 });
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=true",
      expect.anything()
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
    );
  });

  it("uses deterministic discovery and explicit connection from the Scale indicator on current Decaid", async () => {
    let poweredOn = false;
    const fetchState = mockReaFetch(initialSettings, {
      appInfo: { localIp: "192.168.1.20", version: "0.7.15" },
      devices: [{ id: "scale-1", name: "Acaia", type: "scale", state: "disconnected", available: false }],
      scanDevicesResult: ({ connect }) =>
        poweredOn && !connect ? [{ id: "scale-1", name: "Acaia", type: "scale", state: "discovered", available: true }] : []
    });
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    poweredOn = true;
    fetchState.fetchMock.mockClear();
    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Connected"), { timeout: 2500 });
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
    );
  });

  it("connects the scale when pressing a Scale indicator backed only by stale sensor data", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      sensors: [detectedScaleSensor],
      devices: [],
      scanDevicesResult: ({ scanCount }) => (scanCount < 1 ? [] : [{ id: "scale-1", name: "Acaia Lunar", type: "scale", state: "discovered" }])
    });
    render(<App />);

    expect(await screen.findByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Not connected");
    await userEvent.click(screen.getByRole("button", { name: "Scale" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
      );
    });
    expect(fetchState.scaleTareCount).toBe(0);
  });

  it("runs the startup discovery sequence when pressing Scale after it was powered on late", async () => {
    let poweredOn = false;
    const scaleDevice: DeviceInfo = { id: "scale-1", name: "Acaia Lunar", type: "scale", state: "discovered", available: true };
    const fetchState = mockReaFetch(initialSettings, {
      devices: [],
      scanDevicesResult: ({ quickParam }) => (poweredOn && quickParam === false ? [scaleDevice] : [])
    });
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    poweredOn = true;
    const scansBeforePress = fetchState.scanRequests.length;

    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
      );
    });
    expect(fetchState.scanRequests.slice(scansBeforePress, scansBeforePress + 1).map((request) => request.path)).toEqual([
      "/api/v1/devices/scan?connect=false&quick=false"
    ]);
    expect(fetchState.scaleTareCount).toBe(0);
  });

  it("uses only one Scale scan when an indicator search finds no powered device", async () => {
    const fetchState = mockReaFetch(initialSettings, { devices: [], sensors: [], scanDevicesResult: [] });
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    fetchState.fetchMock.mockClear();
    const scansBeforePress = fetchState.scanCount;
    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => expect(fetchState.scanCount).toBe(scansBeforePress + 1));
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 900));
    });
    expect(fetchState.scanCount).toBe(scansBeforePress + 1);
  });

  it("recovers Scale and R2 after foreground wake when both were powered on after the skin loaded", async () => {
    let poweredOn = false;
    const scaleDevice: DeviceInfo = {
      id: "scale-after-wake",
      name: "Acaia Lunar",
      type: "scale",
      state: "discovered",
      available: true
    };
    const r2Device: DeviceInfo = {
      id: "F4:12:FA:FA:AC:E3",
      name: "DiFluid R2",
      type: "sensor",
      state: "discovered",
      available: true
    };
    const fetchState = mockReaFetch(
      { ...initialSettings, r2SensorId: r2Device.id },
      {
        nativeSettings: { gatewayMode: "tracking", preferredScaleId: scaleDevice.id },
        devices: [],
        sensors: [],
        sensorsAfterScan: [detectedR2Sensor],
        scanDevicesResult: ({ connect, quickParam }) =>
          poweredOn && !connect && quickParam === false ? [scaleDevice, r2Device] : []
      }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    expect(await screen.findByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Not connected");
    expect(screen.getByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Not connected");

    poweredOn = true;
    fetchState.fetchMock.mockClear();
    act(() => window.dispatchEvent(new Event("focus")));

    await waitFor(
      () => {
        expect(fetchState.fetchMock).toHaveBeenCalledWith(
          "http://localhost:8080/api/v1/devices/connect",
          expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: scaleDevice.id }) })
        );
        expect(fetchState.fetchMock).toHaveBeenCalledWith(
          "http://localhost:8080/api/v1/devices/connect",
          expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: r2Device.id }) })
        );
      },
      { timeout: 5000 }
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Connected"));
    await waitFor(() => expect(screen.getByRole("button", { name: "R2" })).toHaveAttribute("title", "R2: Connected"));
  });

  it("reserves BLE scan capacity by using one Scale scan from the indicator after wake", async () => {
    let poweredOn = false;
    let manualScanCount = 0;
    const scaleDevice: DeviceInfo = { id: "scale-1", name: "Acaia Lunar", type: "scale", state: "discovered", available: true };
    const fetchState = mockReaFetch(
      { ...initialSettings, screensaverBrightness: 8 },
      {
        devices: [],
        scanDevicesResult: ({ connect, quickParam }) => {
          if (!poweredOn || connect || quickParam !== false) return [];
          manualScanCount += 1;
          return manualScanCount === 1 ? [scaleDevice] : [];
        }
      }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();

    const scansBeforeWake = fetchState.scanRequests.length;
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThan(scansBeforeWake));

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 1800));
    });
    poweredOn = true;
    fetchState.fetchMock.mockClear();
    const scansBeforeIndicatorPress = fetchState.scanCount;
    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(
      () => {
        expect(fetchState.fetchMock).toHaveBeenCalledWith(
          "http://localhost:8080/api/v1/devices/connect",
          expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-1" }) })
        );
      },
      { timeout: 5000 }
    );
    expect(fetchState.scanCount).toBe(scansBeforeIndicatorPress + 1);
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(
      fetchState.fetchMock.mock.calls.filter(
        ([url]) => url === "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false"
      )
    ).toHaveLength(1);
    expect(fetchState.scaleTareCount).toBe(0);
  });

  it("keeps scanning for Scale after wake when a stale scale id returns device not found", async () => {
    let poweredOn = false;
    const staleScale: DeviceInfo = { id: "D4:41:89:DB:21:2E", name: "Acaia Pearl", type: "scale", state: "disconnected", available: false };
    const recoveredScale: DeviceInfo = { id: "scale-after-wake", name: "Acaia Pearl", type: "scale", state: "discovered", available: true };
    const fetchState = mockReaFetch(
      { ...initialSettings, screensaverBrightness: 8 },
      {
        devices: [staleScale],
        scanDevicesResult: () => (poweredOn ? [recoveredScale] : [])
      }
    );
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    await userEvent.click(screen.getByRole("button", { name: "Sleep machine" }));
    expect(await screen.findByText("Tap the screen to wake")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tap the screen to wake" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Not connected"));

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 1800));
    });
    poweredOn = true;
    fetchState.fetchMock.mockClear();
    const scansBeforeIndicatorPress = fetchState.scanCount;
    await userEvent.click(screen.getByRole("button", { name: "Scale" }));

    await waitFor(
      () => {
        expect(fetchState.fetchMock).toHaveBeenCalledWith(
          "http://localhost:8080/api/v1/devices/connect",
          expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "scale-after-wake" }) })
        );
      },
      { timeout: 5000 }
    );
    expect(screen.queryByText(/Could not connect scale/i)).not.toBeInTheDocument();
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: staleScale.id }) })
    );
    expect(fetchState.scanCount).toBeGreaterThanOrEqual(scansBeforeIndicatorPress + 1);
  });

  it("tares the scale twice when the connected Scale status is pressed", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      devices: [{ id: "scale-1", name: "Acaia", type: "scale", state: "connected" }]
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => expect(fetchState.scaleTareCount).toBe(2));
    expect(screen.queryByText("Scale tared.")).not.toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/scale/tare", expect.objectContaining({ method: "PUT" }));
  });

  it("tares the scale from live scale status even when the native device list is stale", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" }, scale: { connected: true } },
      devices: []
    });
    render(<App />);

    expect(await screen.findByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Connected");
    await waitFor(() => expect(fetchState.scanCount).toBeGreaterThan(0));
    const scansBeforeTap = fetchState.scanCount;
    await userEvent.click(screen.getByRole("button", { name: "Scale" }));

    await waitFor(() => expect(fetchState.scaleTareCount).toBe(2));
    expect(screen.queryByText("Scale tared.")).not.toBeInTheDocument();
    expect(fetchState.scanCount).toBe(scansBeforeTap);
  });

  it("reconnects and retries tare in one press when connected scale status is stale", async () => {
    const fetchState = mockReaFetch(initialSettings, {
      appInfo: { localIp: "192.168.1.20", version: "0.7.15" },
      machineState: { connected: true, state: { state: "idle" }, scale: { connected: true } },
      devices: [{ id: "scale-1", name: "Acaia", type: "scale", state: "disconnected", available: true }],
      scanDevicesResult: ({ connect }) =>
        !connect ? [{ id: "scale-1", name: "Acaia", type: "scale", state: "discovered", available: true }] : [],
      scaleTareStatuses: [404]
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => expect(fetchState.scaleTareCount).toBe(3), { timeout: 2500 });
    expect(screen.queryByText("Scale connected and tared.")).not.toBeInTheDocument();
  });

  it("connects a scale returned only by the scan response", async () => {
    let poweredOn = false;
    const fetchState = mockReaFetch(initialSettings, {
      devices: [],
      scanDevicesResult: () =>
        poweredOn ? [{ id: "acaia-lunar", name: "Acaia Lunar", type: "sensor", state: "discovered", available: true }] : []
    });
    render(<App />);

    await waitFor(() => expect(fetchState.scanRequests.length).toBeGreaterThanOrEqual(1));
    poweredOn = true;
    fetchState.fetchMock.mockClear();
    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "acaia-lunar" }) })
      );
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Connected"), { timeout: 2500 });
  });

  it.each([404, 500])("logs a scale connect HTTP %s error without displaying it", async (status) => {
    globalThis.__WORKFLOW_SKIN_ENABLE_TEST_LOGS__ = true;
    const fetchState = mockReaFetch(initialSettings, {
      devices: [],
      scanDevicesResult: [{ id: "D4:41:89:DB:21:2E", name: "Acaia Pearl", type: "scale", state: "discovered" }],
      connectDeviceStatus: status
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => expect(console.log).toHaveBeenCalledWith(expect.stringContaining('"event":"scale_connection_failed"')), {
      timeout: 2500
    });
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`failed: ${status}`));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Could not connect scale|\/api\/v1\/devices|Scanning for scale/)).not.toBeInTheDocument();
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
  });

  it.each([404, 500])("logs scale tare and recovery HTTP %s errors without a banner", async (status) => {
    globalThis.__WORKFLOW_SKIN_ENABLE_TEST_LOGS__ = true;
    const fetchState = mockReaFetch(initialSettings, {
      appInfo: { version: "0.9.1" },
      machineState: { connected: true, state: { state: "idle" } },
      devices: [{ id: "primary", name: "BooKoo Mini", type: "scale", state: "connected" }],
      scaleTareStatuses: [status, status]
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));
    await waitFor(() => expect(console.log).toHaveBeenCalledWith(expect.stringContaining('"event":"scale_tare_recovery_failed"')));
    expect(fetchState.scaleTareCount).toBe(2);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`/api/v1/scale/tare failed: ${status}`));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Could not tare|\/api\/v1\/scale|Taring scale|Scale tared/)).not.toBeInTheDocument();
  });

  it.each([
    ["BooKoo Themis", "bookoo-themis"],
    ["Decent Scale", "decent-scale"]
  ])("recognizes %s as a connectable scale", async (scaleName, scaleId) => {
    const fetchState = mockReaFetch(initialSettings, {
      devices: [],
      scanDevicesResult: [{ id: scaleId, name: scaleName, type: "sensor", state: "discovered" }]
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Scale" }));

    await waitFor(() => {
      expect(fetchState.fetchMock).toHaveBeenCalledWith(
        "http://localhost:8080/api/v1/devices/connect",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: scaleId }) })
      );
    });
  });

  it("automatically reconnects a BooKoo scale after it later appears disconnected", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      devices: [{ id: "bookoo-themis", name: "BooKoo Themis", type: "sensor", state: "connected" }]
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Scale" })).toHaveAttribute("title", "Scale: Connected");
    expect(fetchState.connectCount).toBe(0);

    fetchState.setDevices([{ id: "bookoo-themis", name: "BooKoo Themis", type: "sensor", state: "disconnected" }]);
    await act(async () => {
      vi.advanceTimersByTime(30_300);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "bookoo-themis" }) })
    );
  });

  it("runs full discovery when a remembered scale later becomes unavailable", async () => {
    vi.useFakeTimers();
    let recovering = false;
    const connectedScale: DeviceInfo = { id: "bookoo-themis", name: "BooKoo Themis", type: "scale", state: "connected", available: true };
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "idle" } },
      devices: [connectedScale],
      scanDevicesResult: ({ connect }) =>
        recovering && !connect ? [{ ...connectedScale, state: "discovered" }] : [connectedScale]
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    recovering = true;
    fetchState.setDevices([{ ...connectedScale, state: "disconnected", available: false }]);

    await act(async () => vi.advanceTimersByTimeAsync(30_300));

    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=false&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "bookoo-themis" }) })
    );
  });

  it("runs a full scale scan after the machine wakes when the quick startup scan misses the scale", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "sleeping", substate: "idle" } },
      devices: [],
      scanDevicesResult: ({ quick }) => (quick ? [] : [{ id: "acaia-lunar", name: "Acaia Lunar", type: "scale", state: "discovered" }])
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchState.scanCount).toBe(0);

    fetchState.setMachineState({ connected: true, state: { state: "idle" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_300);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/scan?connect=true&quick=false",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/devices/connect",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ deviceId: "acaia-lunar" }) })
    );
  });

  it("does not expose bundled skin update controls or call skin updater endpoints", async () => {
    const fetchState = mockReaFetch(initialSettings);
    render(<App />);

    openMore();
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Skin settings" }));

    expect(screen.queryByText("Skin updates")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Check for skin updates" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Install/update from GitHub release" })).not.toBeInTheDocument();
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith("http://localhost:8080/api/v1/webui/skins/update", expect.anything());
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith("http://localhost:8080/api/v1/webui/skins/install/github-release", expect.anything());
    expect(fetchState.fetchMock).not.toHaveBeenCalledWith("http://localhost:8080/api/v1/webui/skins/install/url", expect.anything());
  });

  it("reveals the current water level when the Water status is pressed", async () => {
    mockReaFetch(initialSettings, {
      machineState: { connected: true, waterLevels: { currentLevel: 38, refillLevel: 15 } }
    });
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Water" }));

    expect(screen.getByText("Current water level")).toBeInTheDocument();
    expect(screen.getByText("38mm · ≈1,270mL · 63%")).toBeInTheDocument();
  });

  it("shows a refill screen when the tank is at the refill level", async () => {
    vi.useFakeTimers();
    mockReaFetch(initialSettings, {
      machineState: { connected: true, waterLevels: { currentLevel: 9, refillLevel: 15 } }
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Water" })).toHaveAttribute("title", "Water: Low 9mm · ≈300mL · 15%");
    expect(screen.queryByRole("dialog", { name: "Water refill needed" })).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9999);
    });
    expect(screen.queryByRole("dialog", { name: "Water refill needed" })).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    const dialog = screen.getByRole("dialog", { name: "Water refill needed" });

    expect(within(dialog).getByText("Hi, I’m getting dry over here… Top me up would ya’?")).toBeInTheDocument();
    expect(within(dialog).getByRole("img", { name: "Water pitcher filling the tank" })).toBeInTheDocument();
    expect(within(dialog).getByText("Water is at 9mm. Refill threshold is 15mm.")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));

    expect(screen.queryByRole("dialog", { name: "Water refill needed" })).not.toBeInTheDocument();
  });

  it("shows a refill screen when the machine reports refill required", async () => {
    vi.useFakeTimers();
    mockReaFetch(initialSettings, {
      machineState: { connected: true, state: { state: "RefillRequired" } }
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "State" })).toHaveAttribute("title", "State: Refill");
    expect(screen.queryByRole("dialog", { name: "Water refill needed" })).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });

    const dialog = screen.getByRole("dialog", { name: "Water refill needed" });

    expect(within(dialog).getByText("The machine is asking for a refill.")).toBeInTheDocument();
  });

  it("never interrupts a brew and starts a fresh ten-second refill delay after the shot", async () => {
    vi.useFakeTimers();
    const fetchState = mockReaFetch(initialSettings, {
      machineState: {
        connected: true,
        state: { state: "espresso", substate: "pouring" },
        waterLevels: { currentLevel: 9, refillLevel: 15 }
      }
    });
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(screen.queryByRole("dialog", { name: "Water refill needed" })).not.toBeInTheDocument();

    fetchState.setMachineState({
      connected: true,
      state: { state: "idle" },
      waterLevels: { currentLevel: 9, refillLevel: 15 }
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9999);
    });
    expect(screen.queryByRole("dialog", { name: "Water refill needed" })).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByRole("dialog", { name: "Water refill needed" })).toBeInTheDocument();
  });

  it("registers touch activity passively so Android WebView can scroll immediately", async () => {
    const addListener = vi.spyOn(window, "addEventListener");
    mockReaFetch(initialSettings);
    render(<App />);

    await screen.findByRole("heading", { name: "Brew" });

    expect(addListener).toHaveBeenCalledWith("touchstart", expect.any(Function), expect.objectContaining({ passive: true }));
    expect(addListener).toHaveBeenCalledWith("pointerdown", expect.any(Function), expect.objectContaining({ passive: true }));
  });

  it("keeps preset editing open when saving the slot fails", async () => {
    mockReaFetch(initialSettings, { failSettingsPut: true });
    render(<App />);

    await openBrewEditing("Edit presets");
    await userEvent.click(await screen.findByRole("button", { name: "Edit Light" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Light preset" });
    await userEvent.click(screen.getByRole("button", { name: "Use Classic" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not save preset");
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Light Blooming" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Light Classic" })).not.toBeInTheDocument();
  });

  it("compensates created beans when batch creation fails and keeps the bag form intact", async () => {
    const fetchState = mockReaFetch(initialSettings, { failBatchCreate: true });
    render(<App />);
    openMore();
    await userEvent.click(screen.getByRole("button", { name: /Bags/i }));
    await userEvent.click(screen.getByRole("button", { name: "Add Bag" }));
    const form = screen.getByRole("form", { name: /Create a bag/i });

    await userEvent.type(within(form).getByLabelText("Roaster"), "Pilot");
    await userEvent.type(within(form).getByLabelText("Bean"), "Halo");
    await userEvent.type(within(form).getByLabelText("Country"), "Ethiopia");
    await userEvent.type(within(form).getByLabelText("Process"), "Washed");
    await userEvent.type(within(form).getByLabelText("Roast Date"), "2026-06-01");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save bag: batch creation failed");
    expect(within(form).getByLabelText("Roaster")).toHaveValue("Pilot");
    expect(within(form).getByLabelText("Bean")).toHaveValue("Halo");
    expect(fetchState.fetchMock).toHaveBeenCalledWith("http://localhost:8080/api/v1/beans/bean-1", expect.objectContaining({ method: "DELETE" }));
    expect(fetchState.fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/beans/bean-1/batches",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          roastDate: "2026-06-01T00:00:00Z",
          roastLevel: undefined,
          notes: undefined,
          extras: { workflowSkin: { createdFromBagForm: true } }
        })
      })
    );
  });
});
