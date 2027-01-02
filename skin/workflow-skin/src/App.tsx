import { createBag, readBags, updateStoredBag } from "./lib/bagPersistence";
import { isOnDecaidHost } from "./companion/companionLink";
import { useTabletPlans } from "./companion/useTabletPlans";
import { notifySharedLibraryChanged, useSharedLibraryUpdates } from "./companion/sharedLibrary";
import { useTabletBagScans } from "./companion/useTabletBagScans";
import { plannerOptions } from "./companion/plannerOptions";
import {
  Activity,
  Coffee,
  Ellipsis,
  Flame,
  Gauge,
  History,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  PackageOpen,
  Settings,
  Power,
  SlidersHorizontal,
  Users,
  Workflow as WorkflowIcon
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CURRENT_SKIN_VERSION } from "./api/skinReleases";
import { NotificationPopup, notificationTextColor } from "./components/NotificationPopup";
import { CommunityApi } from "./api/community";
import { apiBaseUrl, isTransientApiError, ReaPrimeApi, ReaPrimeApiError, type CreateGrinderPayload } from "./api/reaprime";
import { executeR2Measurement, extractR2Tds, findDifluidR2Sensor, isPluginR2Sensor } from "./api/sensors";
import { skinLog } from "./lib/skinLog";
import type {
  BurrType,
  DecentAccountStatus,
  De1AdvancedMachineSettings,
  DeviceInfo,
  Grinder,
  MachineState,
  Profile,
  ProfileRecord,
  SensorListItem,
  ShotAnnotations,
  ShotRecord,
  ShotSnapshot,
  UpdateDe1MachineSettings,
  WaterLevels,
  Workflow,
  WorkflowContext
} from "./api/types";
import { uploadShotToVisualizer } from "./api/visualizer";
import { sanitizeShotEvidence } from "./community/evidence";
import { publicNameFromDecentAccount } from "./community/identity";
import { installCommunityProfile } from "./community/profileInstall";
import { rateCommunityProfile } from "./community/ratings";
import type { CommunityRecommendation, DownloadedCommunityProfile, UploadedCommunityProfile } from "./community/types";
import { buildBag, latestCoffeeBag, type Bag, type GrindEntry } from "./lib/bags";
import { comboEntryDetails, type Combo, type ComboEntry } from "./lib/combos";
import { ComboChoiceDialog } from "./components/ComboDialog";
import type { MachineModel } from "./lib/brewHome";
import { buildConnectivityStatuses } from "./lib/connectivity";
import type { ConnectivityStatus } from "./lib/connectivity";
import { isPrimaryScaleCandidate, SCALE_SECOND_TARE_DELAY_MS, supportsEarlyScaleReconnect, usesNativeScaleRecovery } from "./lib/scaleConnection";
import {
  DrinkWorkflowCanceledError,
  runDrinkWorkflow as executeDrinkWorkflow
} from "./lib/drinkWorkflowRunner";
import {
  IDLE_DRINK_WORKFLOW_RUN,
  attachDrinkWorkflowToShot,
  drinkWorkflowDetailsFromShot,
  drinkWorkflowStepLabel,
  validateDrinkWorkflow,
  type DrinkWorkflow,
  type DrinkWorkflowRunState
} from "./lib/drinkWorkflows";
import { machineModeLabel, machineTargetTemperature, machineTemperature, machineTemperatureSummary } from "./lib/machineState";
import {
  compactMachineMode,
  isBrewingMode,
  isIdleMode,
  isSleepingMode,
  isSteamFlowing,
  isSteamingMode,
  resolveMachineModeSnapshot,
  shouldPollMachineState,
  workflowActivityForMode
} from "./lib/machineMode";
import { isActiveShotLifecycle, isFinishedShotLifecycle, isPreparingBrew } from "./lib/shotLifecycle";
import { grindSizeFromShot, shotStats } from "./lib/shotStats";
import { lastGrindForBagAndProfile, profileKeyForWorkflow } from "./lib/grindMemory";
import { presetBagKey, profileBagTarget, recallPresetBag, workflowBagTarget, type PresetBagTarget } from "./lib/presetBagMemory";
import { resolveDisplayedProfileId, selectedProfileIdFromWorkflow } from "./lib/workflowRouting";
import { brewTemperature, profileWithTemperatureOffset, temperatureOffsetFor, wifeModeRecipeSnapshot, withWifeModeRecipeSnapshot, workflowForSelectedProfile, workflowNeedsScale } from "./lib/profileWorkflow";
import { BagsPage } from "./pages/BagsPage";
import { BrewPage } from "./pages/BrewPage";
import { CombosPage } from "./pages/CombosPage";
import { CommunityPage, type UploadDraft } from "./pages/CommunityPage";
import { GrindersPage } from "./pages/GrindersPage";
import { HistoryPage } from "./pages/HistoryPage";
import { LivePage } from "./pages/LivePage";
import { ProfilesPage } from "./pages/ProfilesPage";
import { ReviewPage } from "./pages/ReviewPage";
import { ScreensaverPage } from "./pages/ScreensaverPage";
import { SettingsPage } from "./pages/SettingsPage";
import { FlowCalibrationSettings, type LoadedFlowTest } from "./components/FlowCalibrationSettings";
import { FlowCalibration, flowTestProfile, recordedFlowComparison, type FlowTest } from "./lib/flowCalibration";
import { BrewStation } from "./components/BrewStation";
import { machineTimestampMs, scaleTimestampMs, shotWindowDurationSeconds } from "./lib/shotWindow";
import { UpdatesPanel } from "./components/UpdatesPanel";
import { useSoftwareUpdates } from "./state/useSoftwareUpdates";
import { SteamPage } from "./pages/SteamPage";
import { SteamPopup } from "./components/SteamPopup";
import { WorkflowsPage } from "./pages/WorkflowsPage";
import {
  DEFAULT_WIFE_MODE_LABEL,
  DEFAULT_STEAM_TIMERS,
  MAIN_MENU_ITEM_LABELS,
  SKIN_NAMESPACE,
  activeSkinTheme,
  ensurePresetSlots,
  skinBackgroundColor,
  topStatusIndicatorIdsForSettings,
  isProfileShown,
  loadSkinSettings,
  profileWorkflowFor,
  replaceProfileIdInSettings,
  startupPresetForSettings,
  type StartupPreset,
  type MainMenuItemId,
  type ProfileWorkflowSettings,
  type SkinSettings,
  type TopStatusIndicatorId,
  type WifeModeSettings
} from "./state/skinSettings";
import {
  getOrCreateCommunityOwnerKey,
  loadCommunityDisplayName,
  loadCommunityRecommendationRatings,
  loadDownloadedCommunityProfiles,
  loadUploadedCommunityProfiles,
  saveCommunityDisplayName,
  saveUploadedCommunityProfiles
} from "./state/communityStorage";
import { useLiveTelemetry } from "./state/useLiveTelemetry";
import { useReaData } from "./state/useReaData";
import { useUsageReporting } from "./state/useUsageReporting";
import { useSteamTiming } from "./state/useSteamTiming";
import { useSteamCountdown } from "./state/useSteamCountdown";
import { useScaleShotFallback } from "./state/useScaleShotFallback";

type Page = MainMenuItemId;

/** Idle time after which a browse-while-asleep session returns to the sleep overlay. */
const BROWSE_WHILE_ASLEEP_IDLE_MS = 60_000;

async function startupCoffeeContext(api: ReaPrimeApi, workflow: Workflow, mode: WifeModeSettings | null,
  defaultGrinderId?: string, selectBag = true, preferredBagId?: string, availableBags?: Bag[]): Promise<Partial<WorkflowContext>> {
  const grinderId = mode ? mode.grinderId : defaultGrinderId;
  const [bag, grinder] = await Promise.all([
    selectBag && (!mode || mode.bagId) ? (availableBags ? Promise.resolve({ bags: availableBags }) : readBags(api)).then(({ bags }) => mode
      ? bags.find((entry) => entry.id === mode.bagId)
      : bags.find((entry) => entry.id === preferredBagId) ?? latestCoffeeBag(bags, workflow.context?.beanBatchId)) : undefined,
    grinderId ? api.listGrinders().then((grinders) =>
      grinders.find((entry) => entry.id === grinderId && !entry.archived)) : undefined
  ]);
  return {
    ...(bag ? { beanBatchId: bag.id, coffeeName: bag.bean ?? "", coffeeRoaster: bag.roaster ?? "" } : {}),
    ...(grinder ? { grinderId: grinder.id, grinderModel: grinder.model } : {}),
    ...(mode?.grindSetting && (!mode.grinderId || grinder) ? { grinderSetting: mode.grindSetting } : {})
  };
}

type BrewCapture = {
  profileId?: string;
  bagTarget?: PresetBagTarget;
  startLatestShotId?: string | null;
  shotId?: string;
  machineBrewObserved?: boolean;
};
type FlowTestSession = LoadedFlowTest & { previous: Workflow; previousProfileId?: string; serialNumber: string };
const FLOW_TEST_SESSION_KEY = "workflow-skin.flow-test";

function readFlowTestSession(): FlowTestSession | null {
  try {
    const stored = sessionStorage.getItem(FLOW_TEST_SESSION_KEY);
    const session = stored ? JSON.parse(stored) as FlowTestSession : null;
    return session?.previous && session?.serialNumber && session?.test && typeof session.startedAt === "number" ? session : null;
  } catch {
    return null;
  }
}

const POST_ACTIVITY_RECAPTURE_COOLDOWN_MS = 3000;
const ACTIVE_MACHINE_STATE_POLL_MS = 500;
const SCALE_RECONNECT_COOLDOWN_MS = 30_000;
const COMPLETED_SHOT_RETRY_DELAYS_MS: readonly number[] = [0, 150, 450, 900, 1500, 2500, 4000];
const WATER_REFILL_POPUP_DELAY_MS = 10_000;
const DEVICE_WAKE_RECOVERY_DELAYS_MS: readonly number[] = [0];
const FOREGROUND_DEVICE_RECOVERY_DELAYS_MS: readonly number[] = [0];
const FOREGROUND_DEVICE_RECOVERY_COOLDOWN_MS = 5000;
const FOREGROUND_INTERACTION_IDLE_MS = 15_000;
const DEVICE_CONNECTION_VERIFY_DELAYS_MS: readonly number[] = [0, 350, 1000, 2000, 4000];
const MANUAL_DEVICE_DISCOVERY_ATTEMPTS = 1;
const DEVICE_DISCOVERY_RETRY_DELAY_MS = 750;
const DISPLAY_BRIGHTNESS_VERIFY_DELAYS_MS: readonly number[] = [0, 250, 750];
const MANAGED_SCALE_RECOVERY_MIN_VERSION = [0, 7, 13] as const;

interface TopStatusIndicator {
  id: TopStatusIndicatorId;
  label: string;
  detail: string;
  connected: boolean;
}

interface ScaleConnectionResult {
  connected: boolean;
  requested: boolean;
  found: boolean;
  firstError: unknown;
  pending?: boolean;
  canceled?: boolean;
}

const navById: Record<MainMenuItemId, { label: string; icon: React.ComponentType<{ className?: string; size?: number }> }> = {
  brew: { label: MAIN_MENU_ITEM_LABELS.brew, icon: Coffee },
  workflows: { label: MAIN_MENU_ITEM_LABELS.workflows, icon: WorkflowIcon },
  live: { label: MAIN_MENU_ITEM_LABELS.live, icon: Activity },
  review: { label: MAIN_MENU_ITEM_LABELS.review, icon: History },
  steam: { label: MAIN_MENU_ITEM_LABELS.steam, icon: Flame },
  bags: { label: MAIN_MENU_ITEM_LABELS.bags, icon: PackageOpen },
  profiles: { label: MAIN_MENU_ITEM_LABELS.profiles, icon: SlidersHorizontal },
  combos: { label: MAIN_MENU_ITEM_LABELS.combos, icon: Layers },
  grinders: { label: MAIN_MENU_ITEM_LABELS.grinders, icon: Gauge },
  community: { label: MAIN_MENU_ITEM_LABELS.community, icon: Users },
  history: { label: MAIN_MENU_ITEM_LABELS.history, icon: History },
  settings: { label: MAIN_MENU_ITEM_LABELS.settings, icon: Settings }
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function appVersionAtLeast(version: string | null | undefined, minimum: readonly [number, number, number]): boolean {
  const match = version?.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return false;
  const current = [Number(match[1]), Number(match[2]), Number(match[3])];
  for (let index = 0; index < minimum.length; index += 1) {
    if (current[index] > minimum[index]) return true;
    if (current[index] < minimum[index]) return false;
  }
  return true;
}

function versionLabel(value: string | null | undefined): string {
  const clean = value?.trim().replace(/^v/i, "");
  return clean ? `v${clean}` : "Version unknown";
}

function compactStateName(value: string | undefined): string {
  return value?.replace(/[\s_-]/g, "").toLowerCase() ?? "";
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function waterLevelsNeedRefill(waterLevels: WaterLevels | null | undefined): boolean {
  return finiteNumber(waterLevels?.currentLevel) && finiteNumber(waterLevels?.refillLevel) && waterLevels.currentLevel <= waterLevels.refillLevel;
}

function waterRefillState(machineState: MachineState | null | undefined): boolean {
  const state = compactStateName(machineState?.state?.state);
  const substate = compactStateName(machineState?.state?.substate);
  return (
    state === "refillrequired" ||
    state === "refill" ||
    state.includes("lowwater") ||
    substate === "refillrequired" ||
    substate === "refill" ||
    substate.includes("lowwater")
  );
}

function waterRefillRequired(machineState: MachineState | null | undefined, liveWaterLevels: WaterLevels | null | undefined): boolean {
  const waterLevels = liveWaterLevels ?? machineState?.waterLevels;
  return waterLevelsNeedRefill(waterLevels) || waterRefillState(machineState);
}

function waterRefillMessage(machineState: MachineState | null | undefined, liveWaterLevels: WaterLevels | null | undefined): string {
  const waterLevels = liveWaterLevels ?? machineState?.waterLevels;
  if (finiteNumber(waterLevels?.currentLevel) && finiteNumber(waterLevels?.refillLevel)) {
    return `Water is at ${Math.round(waterLevels.currentLevel)}mm. Refill threshold is ${Math.round(waterLevels.refillLevel)}mm.`;
  }
  if (finiteNumber(waterLevels?.currentLevel)) return `Water is at ${Math.round(waterLevels.currentLevel)}mm.`;
  return "The machine is asking for a refill.";
}

function workflowWithBrewBag(workflow: Workflow, bag?: Bag) {
  return { ...workflow, context: {
    ...workflow.context,
    beanBatchId: bag?.id ?? null,
    coffeeName: bag?.bean ?? null,
    coffeeRoaster: bag?.roaster ?? null
  } };
}

function statusPopoverTitle(status: Pick<TopStatusIndicator, "id" | "label">): string {
  if (status.id === "wifi") return "Machine IP address";
  if (status.id === "water") return "Current water level";
  return `${status.label} status`;
}

function deviceLabel(device: DeviceInfo): string {
  return `${device.type ?? ""} ${device.name ?? ""} ${device.id}`.toLowerCase();
}

function isScaleDeviceCandidate(device: DeviceInfo): boolean {
  return isPrimaryScaleCandidate(device);
}

function isConnectedDevice(device: DeviceInfo): boolean {
  return ["connected", "ready", "online"].includes(device.state?.trim().toLowerCase() ?? "");
}

function isAvailableDevice(device: DeviceInfo): boolean {
  return device.available !== false;
}

function isMachineDeviceCandidate(device: DeviceInfo): boolean {
  const label = deviceLabel(device);
  return (
    device.type === "machine" ||
    (!isScaleDeviceCandidate(device) && !isR2Device(device) && (label.includes("machine") || label.includes("de1") || label.includes("decent espresso")))
  );
}

function hasConnectedScale(devices: DeviceInfo[]): boolean {
  return devices.some((device) => isAvailableDevice(device) && isScaleDeviceCandidate(device) && isConnectedDevice(device) && !isR2Device(device));
}

function disconnectedScaleDevices(devices: DeviceInfo[]): DeviceInfo[] {
  return devices.filter((device) => isScaleDeviceCandidate(device) && !isConnectedDevice(device) && !isR2Device(device));
}

function deviceIdSignature(devices: DeviceInfo[]): string {
  return devices
    .map((device) => device.id)
    .sort()
    .join("|");
}

function isConfiguredR2Device(device: DeviceInfo, configuredR2DeviceId: string | undefined): boolean {
  return Boolean(configuredR2DeviceId && device.id === configuredR2DeviceId);
}

function uniqueDevices(devices: DeviceInfo[]): DeviceInfo[] {
  const byId = new Map<string, DeviceInfo>();
  for (const device of devices) {
    const current = byId.get(device.id);
    if (!current) {
      byId.set(device.id, device);
      continue;
    }
    const available = current.available === true || device.available === true ? true : device.available ?? current.available;
    byId.set(device.id, {
      ...current,
      ...device,
      state: isConnectedDevice(current) && !isConnectedDevice(device) ? current.state : device.state,
      available
    });
  }
  return Array.from(byId.values());
}

function isR2Device(device: DeviceInfo): boolean {
  const label = deviceLabel(device);
  return label.includes("difluid") || label.includes("r2");
}

function waitForNativeUpdate(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function discoverAvailableDevices(
  api: ReaPrimeApi,
  options: {
    fallbackDevices: DeviceInfo[];
    predicate: (device: DeviceInfo) => boolean;
    attempts?: number;
    onRetry?: (attempt: number) => void;
  }
): Promise<{ devices: DeviceInfo[]; firstError: unknown | null }> {
  const attempts = Math.max(1, Math.floor(options.attempts ?? 1));
  let devices = options.fallbackDevices;
  let firstError: unknown = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) {
      options.onRetry?.(attempt + 1);
      await waitForNativeUpdate(DEVICE_DISCOVERY_RETRY_DELAY_MS);
    }

    let scanError: unknown = null;
    let listError: unknown = null;
    let scannedDevices: DeviceInfo[] = [];
    let listedDevices: DeviceInfo[] = [];
    try {
      // Discovery-only scans are not discarded by ConnectionManager when its
      // wake recovery is already connecting another device.
      scannedDevices = await api.scanDevices({ connect: false, quick: false });
    } catch (error) {
      scanError = error;
      firstError ??= error;
    }
    try {
      listedDevices = await api.listDevices();
    } catch (error) {
      listError = error;
      firstError ??= error;
    }

    const latestDevices = [
      ...(listError ? [] : listedDevices),
      ...(scanError ? [] : scannedDevices),
      ...(scanError && listError ? devices : [])
    ];
    devices = uniqueDevices(latestDevices).filter(isAvailableDevice);
    if (devices.some(options.predicate)) break;
  }

  return { devices, firstError };
}

async function findR2SensorWithRetry(api: ReaPrimeApi, fallbackSensors: SensorListItem[]): Promise<SensorListItem | null> {
  let latestSensors = fallbackSensors;
  for (const delay of [0, 450, 1200]) {
    if (delay > 0) await waitForNativeUpdate(delay);
    latestSensors = await api.listSensors().catch(() => latestSensors);
    const sensor = findDifluidR2Sensor(latestSensors);
    if (sensor) return sensor;
  }
  return findDifluidR2Sensor(latestSensors);
}

function r2MeasurementNeedsReconnect(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes("flutterblueplus") ||
    normalized.includes("fbp-code") ||
    normalized.includes("timed out") ||
    normalized.includes("timeout") ||
    normalized.includes("not connected") ||
    normalized.includes("disconnected") ||
    normalized.includes("connect failed")
  );
}

function isSleepingMachine(machineState: MachineState | null): boolean {
  return isSleepingMode(machineState?.state?.state);
}

function screensaverBrightnessValue(value: number | undefined): number {
  return Math.min(100, Math.max(0, Math.round(value ?? 8)));
}

async function wakeMachineIfNeeded(api: ReaPrimeApi, fallbackMachineState: MachineState | null, canWake: () => boolean): Promise<MachineState | null> {
  const latestState = await api.getMachineState().catch(() => fallbackMachineState);
  if (!canWake() || !isSleepingMachine(latestState)) return latestState;

  await api.wakeMachine().catch(() => undefined);

  let nextState: MachineState | null = latestState;
  for (const delay of [250, 750, 1500]) {
    await waitForNativeUpdate(delay);
    if (!canWake()) return nextState;
    nextState = await api.getMachineState().catch(() => nextState);
    if (!isSleepingMachine(nextState)) return nextState;
  }

  return nextState;
}

function autoSleepCheckIntervalMs(idleLimitMs: number): number {
  return Math.min(30_000, Math.max(1_000, Math.floor(idleLimitMs / 4)));
}

function shotWithFallbackMeasurements(shot: ShotRecord, fallbackMeasurements: ShotSnapshot[]): ShotRecord {
  if ((shot.measurements?.length ?? 0) > 0 || fallbackMeasurements.length === 0) return shot;
  return { ...shot, measurements: fallbackMeasurements };
}

function mergeReviewShot(cachedShot: ShotRecord | null, refreshedShot: ShotRecord | undefined): ShotRecord | null {
  if (!cachedShot) return refreshedShot ?? null;
  if (!refreshedShot) return cachedShot;

  const cachedMeasurements = cachedShot.measurements ?? [];
  const refreshedMeasurements = refreshedShot.measurements ?? [];
  const preferRefreshed = refreshedMeasurements.length >= cachedMeasurements.length && (refreshedMeasurements.length > 0 || cachedMeasurements.length === 0);
  const primaryShot = preferRefreshed ? refreshedShot : cachedShot;
  const secondaryShot = preferRefreshed ? cachedShot : refreshedShot;
  return {
    ...secondaryShot,
    ...primaryShot,
    annotations: preferRefreshed
      ? { ...cachedShot.annotations, ...refreshedShot.annotations }
      : { ...refreshedShot.annotations, ...cachedShot.annotations },
    measurements: preferRefreshed ? refreshedMeasurements : cachedMeasurements
  };
}

function isBurrType(value: unknown): value is BurrType {
  return value === "flat" || value === "conical";
}

function positiveNumber(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function draftNumber(value: number | null | undefined): string {
  const positive = positiveNumber(value);
  return positive === undefined ? "" : String(Math.round(positive * 100) / 100);
}

function contextWorkflowSkinGrindSize(shot: ShotRecord): string | undefined {
  const workflowSkin = shot.workflow.context?.extras?.workflowSkin;
  if (!workflowSkin || typeof workflowSkin !== "object" || Array.isArray(workflowSkin)) return undefined;
  const grindSize = (workflowSkin as { grindSize?: unknown }).grindSize;
  return typeof grindSize === "string" && grindSize.trim() ? grindSize.trim() : undefined;
}

function workflowSkinExtraString(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.trim() ? field.trim() : undefined;
}

function shotWorkflowSkinGrinderId(shot: ShotRecord): string | undefined {
  return (
    workflowSkinExtraString(shot.annotations?.extras?.workflowSkin, "grinderId") ??
    workflowSkinExtraString(shot.workflow.context?.extras?.workflowSkin, "grinderId")
  );
}

function selectedGrinderIdForCommunityDraft(shot: ShotRecord, settings: SkinSettings, grinders: Grinder[]): string {
  const grinderIds = new Set(grinders.map((grinder) => grinder.id));
  const candidates = [shotWorkflowSkinGrinderId(shot), settings.defaultGrinderId, settings.lastGrinderId, shot.workflow.context?.grinderId];
  return candidates.find((id) => Boolean(id) && (grinderIds.size === 0 || grinderIds.has(id as string))) ?? "";
}

function communityUploadDraftFromShot(shot: ShotRecord, profiles: ProfileRecord[], settings: SkinSettings, grinders: Grinder[]): UploadDraft {
  const context = shot.workflow.context;
  const stats = shotStats(shot);
  const seconds = positiveNumber(stats.durationSeconds);
  const dose = positiveNumber(shot.annotations?.actualDoseWeight) ?? positiveNumber(context?.targetDoseWeight);
  const drinkWeight = positiveNumber(shot.annotations?.actualYield) ?? positiveNumber(stats.finalYield) ?? positiveNumber(context?.targetYield) ?? positiveNumber(shot.workflow.profile?.target_weight);
  const notes = (shot.annotations?.espressoNotes ?? shot.shotNotes ?? "").trim();
  return {
    bagId: context?.beanBatchId ?? "",
    profileId: selectedProfileIdFromWorkflow(shot.workflow, profiles) ?? "",
    grinderId: selectedGrinderIdForCommunityDraft(shot, settings, grinders),
    grindSetting: grindSizeFromShot(shot) ?? contextWorkflowSkinGrindSize(shot) ?? "",
    beansWeight: draftNumber(dose),
    drinkWeight: draftNumber(drinkWeight),
    secondsMin: draftNumber(seconds),
    secondsMax: draftNumber(seconds),
    notes,
    rating: "5",
    visualizerUrl: "",
    shotId: shot.id
  };
}

function formatTopNumber(value: number | null | undefined, unit: string): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(1)}${unit}` : "—";
}

function machineTemperatureDetail(
  status: string,
  temperature: number | null,
  targetTemperature: number | null
): string {
  if (status === "Heating" && targetTemperature !== null) {
    const current = temperature === null ? "—" : `${temperature.toFixed(1)}°C`;
    return `${current} · Target ${targetTemperature.toFixed(1)}°C`;
  }
  return formatTopNumber(temperature, "°C");
}

function machineStatusSummary(status: string, temperature: number | null, targetTemperature: number | null): string {
  const reading = machineTemperatureSummary(status, temperature, targetTemperature);
  return reading === null ? status : `${status} · ${reading}`;
}

function buildTopStatusIndicators({
  statuses,
  indicatorIds,
  machineState,
  liveMachine,
  ignoreLiveMachine = false
}: {
  statuses: ConnectivityStatus[];
  indicatorIds: TopStatusIndicatorId[];
  machineState: MachineState | null;
  liveMachine?: ShotSnapshot["machine"];
  ignoreLiveMachine?: boolean;
}): TopStatusIndicator[] {
  const verifiedLiveMachine = ignoreLiveMachine ? undefined : liveMachine;
  const statusById = new Map(statuses.map((status) => [status.id, status]));
  const machineConnected = Boolean(machineState && machineState.connected !== false);
  const machineStatus = machineModeLabel(machineState, verifiedLiveMachine);
  const temperature = machineTemperature(machineState, verifiedLiveMachine);
  const targetTemperature = machineTargetTemperature(machineState, verifiedLiveMachine);
  const all: Record<TopStatusIndicatorId, TopStatusIndicator | null> = {
    machine: statusById.get("machine") ?? null,
    wifi: statusById.get("wifi") ?? null,
    scale: statusById.get("scale") ?? null,
    water: statusById.get("water") ?? null,
    r2: statusById.get("r2") ?? null,
    state: { id: "state", label: "State", detail: machineStatus, connected: machineConnected },
    temperature: { id: "temperature", label: "Temp", detail: machineTemperatureDetail(machineStatus, temperature, targetTemperature), connected: machineConnected },
    pressure: { id: "pressure", label: "Bar", detail: formatTopNumber(verifiedLiveMachine?.pressure ?? machineState?.pressure, " bar"), connected: machineConnected },
    flow: { id: "flow", label: "Flow", detail: formatTopNumber(verifiedLiveMachine?.flow ?? machineState?.flow, " g/s"), connected: machineConnected }
  };

  return indicatorIds.map((id) => all[id]).filter((indicator): indicator is TopStatusIndicator => Boolean(indicator));
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function currentFullscreenElement(): Element | null {
  const fullscreenDocument = document as FullscreenDocument;
  return document.fullscreenElement ?? fullscreenDocument.webkitFullscreenElement ?? null;
}

function requestAppFullscreen(): Promise<void> {
  const element = document.documentElement as FullscreenElement;
  if (element.requestFullscreen) return element.requestFullscreen();
  if (element.webkitRequestFullscreen) return Promise.resolve(element.webkitRequestFullscreen());
  return Promise.reject(new Error("Fullscreen is not supported on this device."));
}

function exitAppFullscreen(): Promise<void> {
  const fullscreenDocument = document as FullscreenDocument;
  if (document.exitFullscreen) return document.exitFullscreen();
  if (fullscreenDocument.webkitExitFullscreen) return Promise.resolve(fullscreenDocument.webkitExitFullscreen());
  return Promise.reject(new Error("Fullscreen is not supported on this device."));
}

function TopStatusBar({
  indicators,
  expandedStatusId,
  machineSummary,
  onStatusPress,
  children
}: {
  indicators: TopStatusIndicator[];
  expandedStatusId: TopStatusIndicatorId | null;
  machineSummary: string;
  onStatusPress: (status: TopStatusIndicator) => void;
  children: ReactNode;
}) {
  const expandedStatus = indicators.find((status) => status.id === expandedStatusId);

  return (
    <header className="top-status-bar" aria-label="Machine status bar">
      <div className="top-status-indicators" aria-label="Machine indicators">
        {indicators.map((status) => (
          <button
            type="button"
            className="top-status-chip"
            key={status.id}
            title={`${status.label}: ${status.detail}`}
            aria-label={status.label}
            aria-expanded={expandedStatusId === status.id}
            onClick={() => onStatusPress(status)}
          >
            <span className={status.connected ? "status-dot connected" : "status-dot disconnected"} aria-hidden="true" />
            <span>{status.label}</span>
          </button>
        ))}
      </div>
      {expandedStatus && (
        <div className="top-status-popover status-popover" role="status">
          <span>{statusPopoverTitle(expandedStatus)}</span>
          <strong>{expandedStatus.detail}</strong>
        </div>
      )}
      <div className="top-machine-status" aria-label="Machine current status">
        <span>Machine</span>
        <strong>{machineSummary}</strong>
      </div>
      <div className="top-status-actions">{children}</div>
    </header>
  );
}

function WaterRefillOverlay({ detail, onConfirm }: { detail: string; onConfirm: () => void }) {
  return (
    <div className="water-refill-overlay" role="dialog" aria-modal="true" aria-label="Water refill needed">
      <div className="water-refill-card">
        <img className="water-refill-image" src="/water-refill.svg" alt="Water pitcher filling the tank" />
        <div className="water-refill-copy">
          <p className="water-refill-kicker">Water level warning</p>
          <h2>Hi, I’m getting dry over here… Top me up would ya’?</h2>
          <p>{detail}</p>
        </div>
        <button type="button" className="primary-button water-refill-button" onClick={onConfirm}>
          OK
        </button>
      </div>
    </div>
  );
}

export function App() {
  const [page, setPage] = useState<Page>("brew");
  const [settingsUpdateNavigation, setSettingsUpdateNavigation] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const morePanelRef = useRef<HTMLElement>(null);
  const [editingSlotIndex, setEditingSlotIndex] = useState<number | null>(null);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string; source?: "home-editor" } | null>(null);
  const [scaleStartPrompt, setScaleStartPrompt] = useState(false);
  const confirmScalelessStart = useRef<((accepted: boolean) => void) | null>(null);
  const [scalelessAccepted, setScalelessAccepted] = useState(false);
  const [stoppingScalelessShot, setStoppingScalelessShot] = useState(false);
  const [dismissedScaleAbort, setDismissedScaleAbort] = useState<string>();
  const wasBrewingForScalePrompt = useRef(false);
  const [sleepPending, setSleepPending] = useState(false);
  const [sleepStatus, setSleepStatus] = useState<"pending" | "confirmed" | "failed" | "unknown">("unknown");
  // The sleep overlay covers the app while the machine sleeps; the user can open
  // the app underneath without waking the machine (like Beanie's wake-app zone).
  const [sleepOverlayOpen, setSleepOverlayOpen] = useState(false);
  const [browsingWhileAsleep, setBrowsingWhileAsleep] = useState(false);
  const browsingWhileAsleepRef = useRef(false);
  const sleepGenerationRef = useRef(0);
  const machineSleepRequestedRef = useRef(false);
  const sleepConfirmedRef = useRef(false);
  const sleepCommandRef = useRef<Promise<void> | null>(null);
  const sleepDisplayRef = useRef<Promise<void> | null>(null);
  const [expandedStatusId, setExpandedStatusId] = useState<TopStatusIndicatorId | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [lastUseAt, setLastUseAt] = useState(() => Date.now());
  const [startupApplyTick, setStartupApplyTick] = useState(0);
  const [startupProfileHoldId, setStartupProfileHoldId] = useState<string | null>(null);
  const [r2RefreshBusy, setR2RefreshBusy] = useState(false);
  const [lastCompletedProfileId, setLastCompletedProfileId] = useState<string | undefined>();
  const [fastMachineState, setFastMachineState] = useState<MachineState | null>(null);
  const [waterRefillAcknowledged, setWaterRefillAcknowledged] = useState(false);
  const [waterRefillVisible, setWaterRefillVisible] = useState(false);
  const [completedReviewShot, setCompletedReviewShot] = useState<ShotRecord | null>(null);
  const [pendingCompletedReview, setPendingCompletedReview] = useState<{ capture: BrewCapture; shot: ShotRecord } | null>(null);
  const [nativeGatewayMode, setNativeGatewayMode] = useState<string | null | undefined>(undefined);
  const [nativePreferredScaleId, setNativePreferredScaleId] = useState<string | null | undefined>(undefined);
  const [communityRecommendations, setCommunityRecommendations] = useState<CommunityRecommendation[]>([]);
  const [communityError, setCommunityError] = useState<string | null>(null);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityDisplayName, setCommunityDisplayName] = useState("");
  const [communityUserRatings, setCommunityUserRatings] = useState<Record<string, number>>({});
  const [downloadedCommunityProfiles, setDownloadedCommunityProfiles] = useState<DownloadedCommunityProfile[]>([]);
  const [uploadedCommunityProfiles, setUploadedCommunityProfiles] = useState<UploadedCommunityProfile[]>([]);
  const [decentAccount, setDecentAccount] = useState<DecentAccountStatus | null>(null);
  const [communityInitialDraft, setCommunityInitialDraft] = useState<Partial<UploadDraft> | null>(null);
  const [drinkWorkflowRun, setDrinkWorkflowRun] = useState<DrinkWorkflowRunState>(IDLE_DRINK_WORKFLOW_RUN);
  const [selectedPresetWorkflowId, setSelectedPresetWorkflowId] = useState<string | undefined>();
  const [pendingSteamFlow, setPendingSteamFlow] = useState<number | undefined>();
  const steamFlowRequestRef = useRef(0);
  const [presetEditorMode, setPresetEditorMode] = useState<"profile" | "workflow" | "combo">("profile");
  const [choosingComboId, setChoosingComboId] = useState<string>();
  const [choosingStartupPresetIndex, setChoosingStartupPresetIndex] = useState<number>();
  const [startupPresetSaving, setStartupPresetSaving] = useState(false);
  const [startupPresetError, setStartupPresetError] = useState("");
  const startupPresetSavePending = useRef(false);
  const [selectedComboId, setSelectedComboId] = useState<string>();
  const [comboError, setComboError] = useState("");
  const [applyingCombo, setApplyingCombo] = useState(false);
  const comboApplyPending = useRef(false);
  const startupProfileApplyRef = useRef<{ profileId: string | null; attempts: number; pending: boolean; complete: boolean; retryAt?: number; manualWifeMode?: boolean; manualBagSelected?: boolean; manualPresetSelected?: boolean }>({
    profileId: null,
    attempts: 0,
    pending: false,
    complete: false
  });
  const startupWorkflowWriteRef = useRef<Promise<Workflow> | null>(null);
  const bagWorkflowWriteRef = useRef<Promise<Workflow> | null>(null);
  const brewProfileWriteRef = useRef<Promise<void> | null>(null);
  const workflowPresetSelectionRef = useRef(0);
  const presetBagIdsRef = useRef(new Map<string, string>());
  const presetBagWritesRef = useRef(new Map<string, Promise<unknown>>());
  const lastPresetBagShotRef = useRef<{ shotId: string; target?: PresetBagTarget } | undefined>(undefined);
  const manualProfileSelectionRef = useRef<{ version: number; profileId: string | null; bag?: Bag; coffeeContext?: Partial<WorkflowContext> }>({ version: 0, profileId: null });
  const startupConnectRef = useRef(false);
  const startupMountedRef = useRef(true);
  useEffect(() => {
    startupMountedRef.current = true;
    return () => { startupMountedRef.current = false; };
  }, []);
  const startupRecoveryRef = useRef<{ generation: number; promise: Promise<void> } | null>(null);
  const wakeMachinePendingRef = useRef(false);
  const deviceConnectionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const foregroundDeviceRecoveryRef = useRef<Promise<void> | null>(null);
  const foregroundDeviceRecoveryLastAtRef = useRef(0);
  const foregroundInteractionAtRef = useRef(Date.now());
  const knownLatestShotIdRef = useRef<string | null | undefined>(undefined);
  const idleLatestShotIdRef = useRef<string | null | undefined>(undefined);
  const autoReadR2ShotIdRef = useRef<string | null>(null);
  const [autoReadR2ShotId, setAutoReadR2ShotId] = useState<string | null>(null);
  const sleepMachineRef = useRef<(() => Promise<void>) | null>(null);
  const lastUseAtRef = useRef(lastUseAt);
  const lastUseStateAtRef = useRef(lastUseAt);
  const autoSleepPendingRef = useRef(false);
  const brewCaptureRef = useRef<BrewCapture | null>(null);
  const lastHandledShotLifecycleIdRef = useRef<string | null>(null);
  const ignoreActiveActivityUntilAtRef = useRef(0);
  const readyLogRef = useRef(false);
  const lastLoggedPageRef = useRef<Page | null>(null);
  const lastLoggedMachineModeRef = useRef<string | null>(null);
  const wasSleepingRef = useRef<boolean | null>(null);
  const drinkWorkflowRunTokenRef = useRef(0);
  const drinkWorkflowBusyRef = useRef(false);
  const drinkWorkflowExecutionRef = useRef<Promise<unknown> | null>(null);
  const scaleReconnectRef = useRef<{ signature: string | null; lastAttemptAt: number; pending: boolean }>({
    signature: null,
    lastAttemptAt: 0,
    pending: false
  });
  const managedScaleScanRef = useRef<{ lastStartedAt: number; pending: Promise<DeviceInfo[]> | null }>({ lastStartedAt: -Infinity, pending: null });
  const [scaleRecoveryTick, setScaleRecoveryTick] = useState(0);
  const scaleConnectionRequestRef = useRef<{ generation: number; promise: Promise<ScaleConnectionResult> } | null>(null);
  const gatewayModeCheckRef = useRef(false);
  const gatewayModeUpdateRef = useRef(false);
  const api = useMemo(() => new ReaPrimeApi(), []);
  const companionApiOnTablet = useMemo(() => new ReaPrimeApi(undefined, true), []);
  const isCompanionTablet = isOnDecaidHost(window.location.hostname);
  const listInstalledPlugins = useCallback(() => api.listPlugins(), [api]);
  const loadShotRecord = useCallback((id: string) => api.getShot(id), [api]);
  const flowCalibration = useMemo(() => new FlowCalibration(api, SKIN_NAMESPACE), [api]);
  const [loadedFlowTest, setLoadedFlowTest] = useState(readFlowTestSession);
  const data = useReaData(api);
  const presetBagHistoryRef = useRef({ shots: data.shots, profiles: data.profiles });
  presetBagHistoryRef.current = { shots: data.shots, profiles: data.profiles };
  const resolvePresetBag = useCallback(async (target: PresetBagTarget, currentBagId?: string, bags?: Bag[]) => {
    const activeBags = bags ?? (await readBags(api)).bags;
    const { shots, profiles } = presetBagHistoryRef.current;
    return recallPresetBag(api, target, activeBags, shots, profiles, currentBagId, presetBagIdsRef.current.get(presetBagKey(target)));
  }, [api]);
  const rememberPresetBag = useCallback(async (target: PresetBagTarget | undefined, bagId: string) => {
    if (!target) return;
    const key = presetBagKey(target);
    if (presetBagIdsRef.current.get(key) === bagId) return;
    presetBagIdsRef.current.set(key, bagId);
    const pending = (presetBagWritesRef.current.get(key) ?? Promise.resolve()).catch(() => undefined)
      .then(() => api.putKv(SKIN_NAMESPACE, key, bagId));
    presetBagWritesRef.current.set(key, pending);
    try { await pending; }
    catch (error) {
      if (presetBagWritesRef.current.get(key) === pending) {
        presetBagIdsRef.current.delete(key);
        setStatus({ type: "error", message: `Could not remember the preset bag: ${errorMessage(error)}` });
      }
    } finally {
      if (presetBagWritesRef.current.get(key) === pending) presetBagWritesRef.current.delete(key);
    }
  }, [api]);

  useTabletBagScans(companionApiOnTablet, data.loaded);
  const usageReporting = useUsageReporting(api);
  const notificationDurationSeconds = data.settings.notificationDurationSeconds;
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => {
      setStatus((current) => current === status ? null : current);
    }, notificationDurationSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [status, notificationDurationSeconds]);
  const savedWifeMode = data.settings.wifeMode?.enabled ? data.settings.wifeMode : null;
  const [sessionWifeMode, setSessionWifeMode] = useState<WifeModeSettings | null>();
  const wifeMode = sessionWifeMode === undefined ? savedWifeMode : sessionWifeMode;
  const wifeModeDisabled = !wifeMode && data.settings.wifeMode?.enabled === false;
  const savedStartupPreset = startupPresetForSettings(data.settings);
  const [sessionStartupPreset, setSessionStartupPreset] = useState<StartupPreset | null>();
  const startupPreset = sessionStartupPreset === undefined ? savedStartupPreset : sessionStartupPreset;
  const usualStartupProfileId = startupPreset ? startupPreset.profileId : data.settings.startupProfileId;
  const startupPreferencesRef = useRef({ wifeMode, wifeModeDisabled, usualProfileId: usualStartupProfileId });
  startupPreferencesRef.current = { wifeMode, wifeModeDisabled, usualProfileId: usualStartupProfileId };
  const startupProfileId = wifeMode?.profileId ?? usualStartupProfileId;
  const defaultGrinderId = data.settings.defaultGrinderId ?? data.settings.lastGrinderId;
  const defaultGrinderIdRef = useRef(defaultGrinderId);
  defaultGrinderIdRef.current = defaultGrinderId;
  useEffect(() => {
    if (!data.initialReady) return;
    if (sessionWifeMode === undefined) setSessionWifeMode(savedWifeMode);
    if (sessionStartupPreset === undefined) setSessionStartupPreset(savedStartupPreset ?? null);
  }, [data.initialReady, savedWifeMode, sessionWifeMode, savedStartupPreset, sessionStartupPreset]);
  const flowCalibrationUsed = data.settings.flowCalibrationUsed === true;
  const skinReloadAllowed = useRef(true);
  const softwareUpdates = useSoftwareUpdates(api, skinReloadAllowed);
  const communityApi = useMemo(() => new CommunityApi(data.settings.communityApiBaseUrl), [data.settings.communityApiBaseUrl]);
  const liveTelemetry = useLiveTelemetry(undefined, { streamScale: page === "live" });
  const scaleLiveConnectedRef = useRef(liveTelemetry.scaleConnected);
  scaleLiveConnectedRef.current = liveTelemetry.scaleConnected;
  const latestShot = data.shots[0] ?? null;
  const nativeDevices = liveTelemetry.deviceState?.devices ?? data.devices ?? [];
  const nativeDeviceStateRef = useRef(liveTelemetry.deviceState);
  nativeDeviceStateRef.current = liveTelemetry.deviceState;
  const detectedR2Sensor = findDifluidR2Sensor(data.sensors);
  const configuredR2Sensor = data.settings.r2SensorId ? data.sensors.find((sensor) => sensor.id === data.settings.r2SensorId) ?? null : null;
  const r2Sensor = detectedR2Sensor && isPluginR2Sensor(detectedR2Sensor.id) && !isPluginR2Sensor(configuredR2Sensor?.id ?? "")
    ? detectedR2Sensor
    : configuredR2Sensor ?? detectedR2Sensor;
  const connectedR2Device = nativeDevices.find(
    (device) => isAvailableDevice(device) && (isConfiguredR2Device(device, data.settings.r2SensorId) || isR2Device(device)) && isConnectedDevice(device)
  );
  const r2DeviceConnected = Boolean(connectedR2Device && r2Sensor);
  const r2Available = Boolean(connectedR2Device);
  const workflowSelectedProfileId = selectedProfileIdFromWorkflow(data.workflow, data.profiles);
  const selectedProfileId = resolveDisplayedProfileId({
    workflowProfileId: workflowSelectedProfileId,
    startupProfileId,
    startupApplyPending: data.loaded && !startupProfileApplyRef.current.complete,
    startupProfileHoldId,
    manualProfileId: flowCalibrationUsed ? null : manualProfileSelectionRef.current.profileId
  });
  const displayedProfile = selectedProfileId ? data.profiles.find((profile) => profile.id === selectedProfileId) : undefined;
  const activeComboId = data.settings.combos.find(({ id, entries }) => id === selectedComboId && entries.some((entry) =>
    (!entry.bagId || entry.bagId === data.workflow.context?.beanBatchId) &&
    (!entry.profileId || entry.profileId === selectedProfileId)))?.id;
  const selectedWorkflowPreset = data.settings.drinkWorkflows.find(({ id }) => id === selectedPresetWorkflowId);
  const currentPresetBagTarget = !wifeMode && !activeComboId
    ? selectedWorkflowPreset ? workflowBagTarget(selectedWorkflowPreset, data.profiles)
      : displayedProfile ? profileBagTarget(displayedProfile) : undefined
    : undefined;

  const currentPresetBagTargetRef = useRef(currentPresetBagTarget);
  currentPresetBagTargetRef.current = currentPresetBagTarget;
  const displayWorkflow = displayedProfile && selectedProfileId !== workflowSelectedProfileId
    ? workflowForSelectedProfile(data.workflow, displayedProfile, data.settings.profileWorkflows[displayedProfile.id])
    : data.workflow;
  const workflowPageProfileId = selectedProfileId ?? (page === "steam" || page === "review" ? lastCompletedProfileId : undefined);
  const activeProfile = data.profiles.find((profile) => profile.id === workflowPageProfileId);
  const refreshedCompletedReviewShot = completedReviewShot ? data.shots.find((shot) => shot.id === completedReviewShot.id) : undefined;
  const reviewShot = completedReviewShot
    ? mergeReviewShot(completedReviewShot, refreshedCompletedReviewShot)
    : latestShot;
  useSharedLibraryUpdates(companionApiOnTablet, isCompanionTablet && data.loaded, async () => {
    const openReviewId = page === "review" ? reviewShot?.id : undefined;
    await data.refresh({ afterWrite: true });
    if (page === "community") await refreshCommunity();
    if (!openReviewId) return;
    const updated = await companionApiOnTablet.getShot(openReviewId).catch(() => null);
    if (!updated) return;
    data.cacheShot(updated);
    setCompletedReviewShot((current) => current?.id === updated.id
      ? shotWithFallbackMeasurements(updated, current.measurements ?? []) : current);
  });

  const reviewPending = Boolean(reviewShot && pendingCompletedReview?.shot.id === reviewShot.id);
  const activeProfileWorkflow = profileWorkflowFor(data.settings, workflowPageProfileId);
  const steamProfileId = selectedProfileId ?? lastCompletedProfileId;
  const steamTimers = (steamProfileId && data.settings.profileWorkflows[steamProfileId]?.steamTimers)
    || data.settings.defaultSteamTimers || DEFAULT_STEAM_TIMERS;
  const machineLiveConfirmed = !liveTelemetry.machineVerificationActive || liveTelemetry.machineStreamConnected;
  const topLiveMachine = liveTelemetry.machineStreamConnected ? liveTelemetry.machineSnapshot ?? undefined : undefined;
  const liveMachineState = liveTelemetry.machineStreamConnected ? topLiveMachine?.state ?? liveTelemetry.machineMode : null;
  const resolvedMachineMode = resolveMachineModeSnapshot({
    fast: machineLiveConfirmed ? fastMachineState?.state : null,
    live: liveMachineState,
    liveConnected: liveTelemetry.machineStreamConnected,
    fallback: machineLiveConfirmed ? data.machineState?.state : null
  });
  const machineStateForStatus: MachineState | null = !machineLiveConfirmed
    ? { connected: false }
    : fastMachineState
      ? ({ ...(data.machineState ?? {}), ...fastMachineState, waterLevels: fastMachineState.waterLevels ?? data.machineState?.waterLevels } as MachineState)
      : data.machineState ?? (liveMachineState ? { connected: true, state: liveMachineState } : null);
  const shownProfiles = useMemo(
    () => data.profiles.filter((profile) => isProfileShown(data.settings, profile.id)),
    [data.profiles, data.settings.shownProfileIds]
  );
  const presetSlots = useMemo(() => ensurePresetSlots(data.settings.presetSlots, data.settings.presetSlotCount),
    [data.settings.presetSlots, data.settings.presetSlotCount]);
  const presetPickerProfiles = useMemo(() => {
    if (editingSlotIndex === null) return shownProfiles;
    const assignedProfileIds = new Set(
      data.settings.presetSlots
        .map((slot, index) => (index === editingSlotIndex ? undefined : slot.profileId))
        .filter((profileId): profileId is string => Boolean(profileId))
    );
    return shownProfiles.filter((profile) => !assignedProfileIds.has(profile.id));
  }, [data.settings.presetSlots, editingSlotIndex, shownProfiles]);
  const presetPickerDrinkWorkflows = useMemo(() => {
    if (editingSlotIndex === null) return data.settings.drinkWorkflows;
    const assignedWorkflowIds = new Set(
      data.settings.presetSlots
        .map((slot, index) => (index === editingSlotIndex ? undefined : slot.drinkWorkflowId))
        .filter((workflowId): workflowId is string => Boolean(workflowId))
    );
    return data.settings.drinkWorkflows.filter((workflow) => !assignedWorkflowIds.has(workflow.id));
  }, [data.settings.drinkWorkflows, data.settings.presetSlots, editingSlotIndex]);
  const machineConnected = Boolean(machineStateForStatus && machineStateForStatus.connected !== false);
  const connectedBrewMachine = nativeDevices.find((device) => isMachineDeviceCandidate(device) && isConnectedDevice(device));
  const brewMachineId = connectedBrewMachine?.id;
  const brewMachineConnected = machineConnected || Boolean(brewMachineId);
  const [reportedBrewMachine, setReportedBrewMachine] = useState<{ id?: string; model: MachineModel } | null>(null);
  useEffect(() => {
    if (!data.loaded || !brewMachineConnected) {
      setReportedBrewMachine(null);
      return;
    }
    let current = true;
    void api.getFirmwareMachineInfo().then(({ model }) => {
      const name = model?.trim().toLowerCase();
      if (current) setReportedBrewMachine(name?.includes("bengle") ? { id: brewMachineId, model: "bengle" }
        : name?.startsWith("de1") ? { id: brewMachineId, model: "de1" } : null);
    }).catch(() => { if (current) setReportedBrewMachine(null); });
    return () => { current = false; };
  }, [api, data.loaded, brewMachineConnected, brewMachineId]);
  const brewMachineLabel = connectedBrewMachine ? deviceLabel(connectedBrewMachine) : "";
  const brewGaugeModel = reportedBrewMachine && reportedBrewMachine.id === brewMachineId ? reportedBrewMachine.model
    : brewMachineLabel.includes("bengle") ? "bengle" : brewMachineLabel.includes("de1") ? "de1" : undefined;
  const machineStateForWater: MachineState | null = !machineLiveConfirmed
    ? null
    : fastMachineState
      ? ({ ...(data.machineState ?? {}), ...fastMachineState, waterLevels: fastMachineState.waterLevels ?? data.machineState?.waterLevels } as MachineState)
      : data.machineState;
  const currentMachineMode = resolvedMachineMode.state;
  const currentMachineModeRef = useRef(currentMachineMode);
  currentMachineModeRef.current = currentMachineMode;
  const drinkWorkflowBusy =
    drinkWorkflowRun.phase === "preparing" ||
    drinkWorkflowRun.phase === "starting" ||
    drinkWorkflowRun.phase === "running" ||
    drinkWorkflowRun.phase === "between";
  const verifiedWaterLevels = machineLiveConfirmed ? liveTelemetry.waterLevels : null;
  const waterLow = waterRefillRequired(machineStateForWater, verifiedWaterLevels);
  const waterLowDetail = waterRefillMessage(machineStateForWater, verifiedWaterLevels);
  const machineSleeping = isSleepingMode(currentMachineMode);
  const startupProfilePausedRef = useRef(false);
  startupProfilePausedRef.current = machineSleeping || machineSleepRequestedRef.current || wakeMachinePendingRef.current || sleepOverlayOpen || Boolean(currentMachineMode && !isIdleMode(currentMachineMode));
  const rawSequencedBrewActive = isActiveShotLifecycle(liveTelemetry.shotLifecycle);
  const finishedShotLifecycle = isFinishedShotLifecycle(liveTelemetry.shotLifecycle)
    ? liveTelemetry.shotLifecycle
    : liveTelemetry.latestFinishedShotLifecycle;
  const handledShotLifecycleId = lastHandledShotLifecycleIdRef.current;
  // The sequencer can remain in stopping when no scale settles. Once the
  // machine has actually brewed and returned idle, review can start while
  // native persistence finishes. Preheating alone is not a completed brew.
  const machineBrewEnded = Boolean(
    brewCaptureRef.current?.machineBrewObserved && isIdleMode(currentMachineMode) &&
    (!liveTelemetry.machineStreamConnected || isIdleMode(liveTelemetry.machineMode?.state) || liveTelemetry.shotLifecycle?.state === "stopping")
  );
  // Idle and stopping arrive on separate streams. A late stopping event can
  // belong to the shot that has already opened its review from machine idle.
  const reviewingLateStop = liveTelemetry.shotLifecycle?.state === "stopping" &&
    isIdleMode(currentMachineMode) && !brewCaptureRef.current && Boolean(
      (liveTelemetry.shotLifecycle.shotId && completedReviewShot?.id === liveTelemetry.shotLifecycle.shotId) ||
      (pendingCompletedReview && Date.now() < ignoreActiveActivityUntilAtRef.current)
    );
  const sequencedBrewActive = Boolean(
    rawSequencedBrewActive && !machineBrewEnded && !reviewingLateStop &&
    (!liveTelemetry.shotLifecycle?.shotId || liveTelemetry.shotLifecycle.shotId !== handledShotLifecycleId)
  );
  const handledShotLifecycleSettling = Boolean(
    handledShotLifecycleId &&
    (finishedShotLifecycle?.shotId === handledShotLifecycleId || liveTelemetry.shotLifecycle?.shotId === handledShotLifecycleId) &&
    (!rawSequencedBrewActive || liveTelemetry.shotLifecycle?.shotId === handledShotLifecycleId)
  );
  const sequencedBrewFinished = Boolean(
    finishedShotLifecycle &&
    isFinishedShotLifecycle(finishedShotLifecycle) &&
    (finishedShotLifecycle.shotId
      ? finishedShotLifecycle.shotId !== lastHandledShotLifecycleIdRef.current
      : isFinishedShotLifecycle(liveTelemetry.shotLifecycle))
  );
  const brewingCoffee = sequencedBrewActive || (isBrewingMode(currentMachineMode) && !handledShotLifecycleSettling);
  const currentMachineSubstate = resolvedMachineMode.substate;
  const scaleConnectedForShot = liveTelemetry.scaleVerificationActive
    ? liveTelemetry.scaleConnected
    : liveTelemetry.scaleConnected ||
      hasConnectedScale(nativeDevices) ||
      data.machineState?.scaleConnected === true ||
      data.machineState?.scale?.connected === true;
  const scaleAvailable = scaleConnectedForShot || (brewingCoffee && liveTelemetry.shotLifecycle?.scaleConnected === true);
  const scaleAvailableRef = useRef(scaleAvailable);
  scaleAvailableRef.current = scaleAvailable;
  const showScaleDisconnectionAlerts = data.settings.showScaleDisconnectionAlerts;
  const showScaleDisconnectionAlertsRef = useRef(showScaleDisconnectionAlerts);
  showScaleDisconnectionAlertsRef.current = showScaleDisconnectionAlerts;
  const blockedScaleEvent = liveTelemetry.latestScaleBlockedShot;
  const blockedScaleKey = blockedScaleEvent?.shotId ?? blockedScaleEvent?.timestamp;
  const showScaleAbort = Boolean(blockedScaleKey && blockedScaleKey !== dismissedScaleAbort && !brewingCoffee && !scaleAvailable);
  const showScalelessShotPrompt = brewingCoffee && !scalelessAccepted && workflowNeedsScale(data.workflow)
    && (!scaleAvailable || liveTelemetry.shotLifecycle?.scaleLost === true);
  const selectedDrinkWorkflowForScale = data.settings.drinkWorkflows.find(({ id }) => id === selectedPresetWorkflowId);
  const selectedWorkflowNeedsScale = selectedDrinkWorkflowForScale
    ? selectedDrinkWorkflowForScale.steps.some((step) => {
      if (step.type !== "brew") return false;
      const profile = data.profiles.find(({ id }) => id === step.profileId);
      return Boolean(profile && workflowNeedsScale(workflowForSelectedProfile(data.workflow, profile, data.settings.profileWorkflows[profile.id])));
    })
    : workflowNeedsScale(displayWorkflow);
  const scaleShotFallbackActive = useScaleShotFallback({
    api,
    brewing: brewingCoffee,
    machineSubstate: currentMachineSubstate,
    nativeSequencerActive: sequencedBrewActive,
    forceFallback: nativeGatewayMode === "full",
    scaleConnected: scaleConnectedForShot,
    scaleSnapshot: liveTelemetry.scaleSnapshot,
    targetYield: positiveNumber(data.workflow.context?.targetYield)
  });
  const waterRefillAlertSuppressed = brewingCoffee || drinkWorkflowBusy;
  const holdingCompletedBrewOnLivePage = page === "live" && !brewingCoffee && brewCaptureRef.current !== null;
  const workflowLiveVisible = Boolean(drinkWorkflowRun.workflow && drinkWorkflowBusy);
  const showLivePage = page === "live" && (brewingCoffee || holdingCompletedBrewOnLivePage || workflowLiveVisible);
  const preparingWorkflowBrew = workflowLiveVisible &&
    drinkWorkflowRun.workflow?.steps[drinkWorkflowRun.currentStepIndex]?.type === "brew" &&
    ["preparing", "between", "starting"].includes(drinkWorkflowRun.phase) && !brewingCoffee;
  const preparingBrew = showLivePage && (preparingWorkflowBrew ||
    (brewingCoffee && isPreparingBrew(currentMachineSubstate, liveTelemetry.shotLifecycle)));
  const steamingMilk = isSteamingMode(currentMachineMode);
  const skinUpdateBlocked = drinkWorkflowBusy || brewingCoffee || steamingMilk ||
    (machineConnected && Boolean(currentMachineMode) && !isIdleMode(currentMachineMode) && !isSleepingMode(currentMachineMode) && compactMachineMode(currentMachineMode) !== "sleep");
  skinReloadAllowed.current = !skinUpdateBlocked;
  // Follow the live phase for the visual so a short puff between polls is visible.
  const steamMode = liveMachineState?.state ? liveMachineState : resolvedMachineMode;
  const steamActive = isSteamingMode(steamMode.state);
  const steamFlowing = isSteamFlowing(steamMode);
  const steamTiming = useSteamTiming(steamActive, steamFlowing);
  const steamCountdown = useSteamCountdown({
    timers: steamTimers,
    timing: steamTiming,
    active: steamActive,
    autoArm: page === "steam" && !drinkWorkflowBusy,
    onExpire: () => void stopSteam()
  });
  const manualScaleRetareAllowedRef = useRef(false);
  manualScaleRetareAllowedRef.current =
    !brewingCoffee && !steamingMilk && compactMachineMode(currentMachineMode) !== "hotwater" &&
    !machineSleeping && !sleepOverlayOpen && !softwareUpdates.firmwareBusy;
  const statuses = useMemo(
    () =>
      buildConnectivityStatuses({
        apiHost: new URL(apiBaseUrl()).hostname,
        appInfo: data.appInfo,
        machineState: machineStateForStatus,
        sensors: data.sensors,
        devices: nativeDevices,
        scaleConnected: liveTelemetry.scaleConnected,
        requireLiveScaleConfirmation: liveTelemetry.scaleVerificationActive,
        waterLevels: verifiedWaterLevels,
        r2SensorId: data.settings.r2SensorId,
        r2Sensor,
        r2Connected: r2DeviceConnected
      }),
    [nativeDevices, machineStateForStatus, verifiedWaterLevels, data.sensors, data.settings.r2SensorId, liveTelemetry.scaleConnected, liveTelemetry.scaleVerificationActive, r2DeviceConnected, r2Sensor]
  );
  const { main: primaryMenuIds, more: moreMenuIds } = data.settings.menuLayout;
  const menuSkinVersion = CURRENT_SKIN_VERSION;
  const topStatusIndicators = useMemo(
    () =>
      buildTopStatusIndicators({
        statuses,
        indicatorIds: topStatusIndicatorIdsForSettings(data.settings),
        machineState: machineStateForStatus,
        liveMachine: topLiveMachine,
        ignoreLiveMachine: handledShotLifecycleSettling || !machineLiveConfirmed
      }),
    [statuses, data.settings.topStatusIndicatorIds, machineStateForStatus, topLiveMachine, handledShotLifecycleSettling, machineLiveConfirmed]
  );
  const topMachineStatus = machineModeLabel(machineStateForStatus, handledShotLifecycleSettling || !machineLiveConfirmed ? undefined : topLiveMachine);
  const topMachineTemperature = machineTemperature(machineStateForStatus, handledShotLifecycleSettling || !machineLiveConfirmed ? undefined : topLiveMachine);
  const topMachineTargetTemperature = machineTargetTemperature(
    machineStateForStatus,
    handledShotLifecycleSettling || !machineLiveConfirmed ? undefined : topLiveMachine
  );
  const topMachineSummary = machineStatusSummary(topMachineStatus, topMachineTemperature, topMachineTargetTemperature);

  const refreshCommunity = useCallback(async () => {
    setCommunityLoading(true);
    try {
      const [index, account, displayName, downloaded, uploaded, userRatings] = await Promise.all([
        communityApi.listRecommendations(),
        api.getDecentAccount().catch(() => null),
        loadCommunityDisplayName(api),
        loadDownloadedCommunityProfiles(api),
        loadUploadedCommunityProfiles(api),
        loadCommunityRecommendationRatings(api)
      ]);
      setCommunityRecommendations(index.items);
      setDecentAccount(account);
      setCommunityDisplayName(displayName ?? "");
      setDownloadedCommunityProfiles(downloaded);
      setUploadedCommunityProfiles(uploaded);
      setCommunityUserRatings(userRatings);
      setCommunityError(null);
    } catch (error) {
      setCommunityError(error instanceof Error ? error.message : String(error));
    } finally {
      setCommunityLoading(false);
    }
  }, [api, communityApi]);

  useEffect(() => {
    if (page === "community") void refreshCommunity();
  }, [page, refreshCommunity]);

  const downloadCommunityProfile = useCallback(
    async (recommendation: CommunityRecommendation) => {
      const installed = await installCommunityProfile(api, communityApi, recommendation.id);
      setDownloadedCommunityProfiles(installed.records);
      await data.refresh();
      void notifySharedLibraryChanged(companionApiOnTablet);
    },
    [api, communityApi, companionApiOnTablet, data]
  );

  const loadCommunityRecommendationDetails = useCallback(
    async (recommendation: CommunityRecommendation) => {
      return communityApi.download(recommendation.id);
    },
    [communityApi]
  );

  const rateCommunityRecommendation = useCallback(
    async (recommendation: CommunityRecommendation, rating: number) => {
      const result = await rateCommunityProfile(api, communityApi, recommendation.id, rating);
      setCommunityUserRatings(result.userRatings);
      setCommunityRecommendations(result.index.items);
      setDownloadedCommunityProfiles((current) =>
        current.map((item) =>
          item.recommendationId === recommendation.id
            ? {
                ...item,
                updatedAt: result.recommendation.updatedAt,
                recommendation: result.recommendation
              }
            : item
        )
      );
      setUploadedCommunityProfiles((current) =>
        current.map((item) =>
          item.recommendationId === recommendation.id
            ? {
                ...item,
                updatedAt: result.recommendation.updatedAt,
                recommendation: result.recommendation
              }
            : item
        )
      );
      void notifySharedLibraryChanged(companionApiOnTablet);
    },
    [api, communityApi, companionApiOnTablet]
  );

  const uploadCommunityProfile = useCallback(
    async (draft: UploadDraft) => {
      const bag = data.bags.find((item) => item.id === draft.bagId);
      const profile = data.profiles.find((item) => item.id === draft.profileId);
      const grinder = data.grinders.find((item) => item.id === draft.grinderId);
      const accountName = publicNameFromDecentAccount(decentAccount);
      const submittedBy = accountName ?? communityDisplayName.trim();
      if (!bag || !profile || !grinder || !submittedBy) throw new Error("Community upload is missing required local records.");
      if (!isBurrType(grinder.burrType)) throw new Error("Selected grinder is missing Burrs Type.");
      if (!accountName) await saveCommunityDisplayName(api, submittedBy);
      const ownerKey = await getOrCreateCommunityOwnerKey(api);
      const selectedShot = draft.shotId
        ? await api.getShot(draft.shotId).catch(() => data.shots.find((shot) => shot.id === draft.shotId))
        : undefined;
      const evidence = selectedShot ? sanitizeShotEvidence(selectedShot) : undefined;
      const result = await communityApi.create({
        ownerKey,
        recommendation: {
          submittedBy,
          bag: {
            id: bag.id,
            beanId: bag.beanId,
            roaster: bag.roaster ?? "",
            name: bag.name,
            bean: bag.bean ?? "",
            country: bag.country ?? "",
            region: bag.region,
            process: bag.process ?? "",
            roastDate: bag.roastDate ?? "",
            roastLevel: bag.roastLevel,
            notes: bag.notes
          },
          profile: {
            originalId: profile.id,
            originalTitle: profile.profile.title ?? profile.id,
            fileName: "pending.json",
            installedTitle: profile.profile.title ?? profile.id
          },
          grinder: {
            id: grinder.id,
            model: grinder.model,
            burrType: grinder.burrType,
            burrs: grinder.burrs,
            settingType: grinder.settingType,
            notes: grinder.notes
          },
          rating: Number(draft.rating),
          brew: {
            grindSetting: draft.grindSetting.trim(),
            beansWeight: Number(draft.beansWeight),
            drinkWeight: Number(draft.drinkWeight),
            secondsMin: Number(draft.secondsMin),
            secondsMax: Number(draft.secondsMax),
            notes: draft.notes.trim()
          },
          visualizerUrl: draft.visualizerUrl.trim() || undefined
        },
        profileJson: profile.profile,
        evidence
      });
      const record: UploadedCommunityProfile = {
        recommendationId: result.recommendation.id,
        uploadedAt: new Date().toISOString(),
        updatedAt: result.recommendation.updatedAt,
        recommendation: result.recommendation,
        evidence
      };
      const uploadedAfter = await loadUploadedCommunityProfiles(api);
      const next = [record, ...uploadedAfter.filter((item) => item.recommendationId !== record.recommendationId)];
      await saveUploadedCommunityProfiles(api, next);
      setUploadedCommunityProfiles(next);
      setCommunityRecommendations(result.index.items);
    },
    [api, communityApi, communityDisplayName, data.bags, data.grinders, data.profiles, data.shots, decentAccount]
  );

  const editCommunityUpload = useCallback(
    async (recommendation: CommunityRecommendation, draft: UploadDraft) => {
      const ownerKey = await getOrCreateCommunityOwnerKey(api);
      const latestUploads = await loadUploadedCommunityProfiles(api);
      const localUpload =
        latestUploads.find((item) => item.recommendationId === recommendation.id) ?? uploadedCommunityProfiles.find((item) => item.recommendationId === recommendation.id);
      if (!localUpload) throw new Error("This recommendation is not owned by this machine.");

      const bag = data.bags.find((item) => item.id === draft.bagId);
      const profile = data.profiles.find((item) => item.id === draft.profileId);
      const grinder = data.grinders.find((item) => item.id === draft.grinderId);
      if (!bag || !profile || !grinder) throw new Error("Updated recommendation is missing required local records.");
      if (!isBurrType(grinder.burrType)) throw new Error("Selected grinder is missing Burrs Type.");

      const selectedShot = draft.shotId
        ? await api.getShot(draft.shotId).catch(() => data.shots.find((shot) => shot.id === draft.shotId))
        : undefined;
      const refreshedEvidence = selectedShot ? sanitizeShotEvidence(selectedShot) : undefined;
      const result = await communityApi.update(recommendation.id, {
        ownerKey,
        recommendation: {
          submittedBy: recommendation.submittedBy,
          bag: {
            id: bag.id,
            beanId: bag.beanId,
            roaster: bag.roaster ?? "",
            name: bag.name,
            bean: bag.bean ?? "",
            country: bag.country ?? "",
            region: bag.region,
            process: bag.process ?? "",
            roastDate: bag.roastDate ?? "",
            roastLevel: bag.roastLevel,
            notes: bag.notes
          },
          profile: {
            originalId: profile.id,
            originalTitle: profile.profile.title ?? profile.id,
            fileName: recommendation.profile.fileName,
            installedTitle: recommendation.profile.installedTitle || profile.profile.title || profile.id
          },
          grinder: {
            id: grinder.id,
            model: grinder.model,
            burrType: grinder.burrType,
            burrs: grinder.burrs,
            settingType: grinder.settingType,
            notes: grinder.notes
          },
          rating: Number(draft.rating),
          brew: {
            grindSetting: draft.grindSetting.trim(),
            beansWeight: Number(draft.beansWeight),
            drinkWeight: Number(draft.drinkWeight),
            secondsMin: Number(draft.secondsMin),
            secondsMax: Number(draft.secondsMax),
            notes: draft.notes.trim()
          },
          visualizerUrl: draft.visualizerUrl.trim() || undefined
        },
        profileJson: profile.profile,
        evidence: refreshedEvidence
      });
      const sourceUploads = [localUpload, ...latestUploads.filter((item) => item.recommendationId !== recommendation.id)];
      const next = sourceUploads.map((item) =>
        item.recommendationId === recommendation.id
          ? { ...item, updatedAt: result.recommendation.updatedAt, recommendation: result.recommendation, evidence: refreshedEvidence }
          : item
      );
      await saveUploadedCommunityProfiles(api, next);
      setUploadedCommunityProfiles(next);
      setCommunityRecommendations(result.index.items);
    },
    [api, communityApi, data.bags, data.grinders, data.profiles, data.shots, uploadedCommunityProfiles]
  );

  const deleteCommunityUpload = useCallback(
    async (recommendation: CommunityRecommendation) => {
      const ownerKey = await getOrCreateCommunityOwnerKey(api);
      const latestUploads = await loadUploadedCommunityProfiles(api);
      const localUpload =
        latestUploads.find((item) => item.recommendationId === recommendation.id) ?? uploadedCommunityProfiles.find((item) => item.recommendationId === recommendation.id);
      if (!localUpload) throw new Error("This recommendation is not owned by this machine.");

      const result = await communityApi.delete(recommendation.id, { ownerKey });
      const next = latestUploads.filter((item) => item.recommendationId !== recommendation.id);
      await saveUploadedCommunityProfiles(api, next);
      setUploadedCommunityProfiles(next);
      setCommunityRecommendations(result.index.items);
    },
    [api, communityApi, uploadedCommunityProfiles]
  );

  const recommendHistoryShot = (shot: ShotRecord) => {
    setStatus(null);
    setCommunityInitialDraft(communityUploadDraftFromShot(shot, data.profiles, data.settings, data.grinders));
    setPage("community");
  };

  const clearCommunityInitialDraft = useCallback(() => {
    setCommunityInitialDraft(null);
  }, []);

  const applyProfile = async (
    profile: ProfileRecord,
    options: { optimistic?: boolean; baseWorkflow?: Workflow; bag?: Bag; profileWorkflows?: SkinSettings["profileWorkflows"]; commitIf?: () => boolean; onDiscardedUpdate?: () => Promise<void> | void } = {}
  ) => {
    const previousWorkflow = options.baseWorkflow ?? data.workflow;
    const profileSettings = (options.profileWorkflows ?? data.settings.profileWorkflows)[profile.id];
    const nextWorkflow = workflowForSelectedProfile(previousWorkflow, profile, profileSettings, data.settings.drinkWorkflows);
    const optimistic = options.optimistic && !flowCalibrationUsed && !nextWorkflow.hotWaterData && !nextWorkflow.steamSettings;
    if (optimistic) data.setWorkflow(nextWorkflow);

    try {
      const updatedWorkflow = await flowCalibration.select(flowCalibrationUsed, profileSettings?.flowMultiplier,
        () => api.updateWorkflow(options.bag ? workflowWithBrewBag(nextWorkflow, options.bag) : nextWorkflow));
      if (options.commitIf && !options.commitIf()) {
        await options.onDiscardedUpdate?.();
        return;
      }
      if (options.bag && updatedWorkflow.context?.beanBatchId !== options.bag.id) {
        throw new Error("Decaid did not confirm the coffee bag.");
      }
      data.setWorkflow(updatedWorkflow);
    } catch (error) {
      if (optimistic && (!options.commitIf || options.commitIf())) data.setWorkflow(previousWorkflow);
      throw error;
    }
  };

  const resetStartupProfileApply = useCallback((restart = false, mode = startupPreferencesRef.current.wifeMode, manualWifeMode = false) => {
    const profileId = mode?.profileId ?? startupPreferencesRef.current.usualProfileId ?? null;
    if (restart) {
      // A wake or an explicit Wife Mode request supersedes the previous choice.
      workflowPresetSelectionRef.current += 1;
      manualProfileSelectionRef.current = { version: manualProfileSelectionRef.current.version + 1, profileId: null };
      setSelectedPresetWorkflowId(undefined);
      setSelectedComboId(undefined);
    }
    if (!restart && startupProfileApplyRef.current.profileId === profileId && !startupProfileApplyRef.current.complete) return;
    startupProfileApplyRef.current = { profileId, attempts: 0, pending: false, complete: false, manualWifeMode };
    setStartupProfileHoldId(profileId);
    setStartupApplyTick((tick) => tick + 1);
  }, []);

  const wifeModeApplyBlocked = !machineConnected || startupProfilePausedRef.current || brewingCoffee || applyingCombo ||
    drinkWorkflowBusy || softwareUpdates.firmwareBusy;
  const applyingWifeMode = Boolean(startupProfileApplyRef.current.manualWifeMode && !startupProfileApplyRef.current.complete);
  const applySavedWifeMode = () => {
    if (!savedWifeMode || wifeModeApplyBlocked || (startupProfileApplyRef.current.manualWifeMode && !startupProfileApplyRef.current.complete)) return;
    setStatus(null);
    setSessionWifeMode(savedWifeMode);
    resetStartupProfileApply(true, savedWifeMode, true);
  };

  const settleWifeModeWorkflow = async (): Promise<Workflow | undefined> => {
    if (!wifeMode && !wifeModeDisabled) return;
    startupProfileApplyRef.current.complete = true;
    setStartupProfileHoldId(null);
    const pending = startupWorkflowWriteRef.current;
    if (pending) return pending.catch(() => api.getWorkflow().catch(() => undefined));
  };

  const reapplyManualProfileSelection = useCallback(async () => {
    const selection = manualProfileSelectionRef.current;
    // A pre-sleep write can finish after the new startup profile. Verify the
    // new cycle again instead of restoring the previous cycle's manual choice.
    if (!selection.profileId) {
      resetStartupProfileApply();
      return;
    }
    const generation = sleepGenerationRef.current;
    const workflow = await api.getWorkflow();
    if (!startupMountedRef.current || machineSleepRequestedRef.current || generation !== sleepGenerationRef.current ||
      selection !== manualProfileSelectionRef.current) return;
    const manualProfile = data.profiles.find((profile) => profile.id === selection.profileId);
    if (!manualProfile) return;

    setStartupProfileHoldId(null);
    const profileSettings = data.settings.profileWorkflows[manualProfile.id];
    const nextWorkflow = workflowForSelectedProfile(workflow, manualProfile, profileSettings, data.settings.drinkWorkflows);
    if (selection.coffeeContext) nextWorkflow.context = { ...nextWorkflow.context, ...selection.coffeeContext };
    const updatedWorkflow = await flowCalibration.select(flowCalibrationUsed, profileSettings?.flowMultiplier,
      () => api.updateWorkflow(selection.bag ? workflowWithBrewBag(nextWorkflow, selection.bag) : nextWorkflow));
    if (selection === manualProfileSelectionRef.current) data.setWorkflow(updatedWorkflow);
  }, [api, data.profiles, data.settings.drinkWorkflows, data.settings.profileWorkflows, data.setWorkflow, flowCalibration, flowCalibrationUsed, resetStartupProfileApply]);

  const enqueueDeviceConnection = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const result = deviceConnectionQueueRef.current.then(task, task);
    deviceConnectionQueueRef.current = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }, []);

  const scanForManagedScale = useCallback(async (version: string | undefined, includeSensors = false) => {
    // The native inventory socket can arrive just after the core boot reads.
    // Give its initial ownership snapshot a chance to arrive before discovery.
    for (let attempt = 0; attempt < 5 && !nativeDeviceStateRef.current; attempt += 1) await waitForNativeUpdate(100);
    if (machineSleepRequestedRef.current || (currentMachineModeRef.current && !isIdleMode(currentMachineModeRef.current))) return api.listDevices();
    const machine = await api.getMachineState().catch(() => null);
    if (machine?.state?.state && !isIdleMode(machine.state.state)) return api.listDevices();
    if (scaleLiveConnectedRef.current && !includeSensors) return api.listDevices();
    const state = managedScaleScanRef.current;
    if (state.pending) return state.pending;
    // Native discovery and its post-wake watch can outlive the HTTP response.
    // Joining recovery must not restart discovery or steal its BLE ownership.
    const nativeState = nativeDeviceStateRef.current;
    if (!includeSensors && nativeState && hasConnectedScale(nativeState.devices)) return api.listDevices();
    const age = Date.now() - state.lastStartedAt;
    const busy = !nativeState || nativeState.scanning || ["scanning", "connectingMachine", "connectingScale"].includes(nativeState.phase ?? "");
    if (nativeState && busy) return api.listDevices();
    if (age < 60_000 && (busy || age < 2000)) return api.listDevices();
    state.lastStartedAt = Date.now();
    const scan = api.scanDevices({
      connect: true,
      quick: !includeSensors,
      ...(!includeSensors && supportsEarlyScaleReconnect(version) ? { connectPreferredScaleEarly: true } : {})
    });
    state.pending = scan;
    try {
      return await scan;
    } finally {
      if (state.pending === scan) state.pending = null;
    }
  }, [api]);

  const connectConfiguredStartupDevices = useCallback(async (
    options: { recovery?: boolean; preferredScaleId?: string | null; singleAttempt?: boolean } = {}
  ) => {
    const generation = sleepGenerationRef.current;
    const isCurrent = () => startupMountedRef.current && !machineSleepRequestedRef.current && sleepGenerationRef.current === generation;
    const recoveryDelays = options.recovery && !options.singleAttempt ? DEVICE_WAKE_RECOVERY_DELAYS_MS : [0];
    for (const delay of recoveryDelays) {
      if (delay > 0) await waitForNativeUpdate(delay);
      const ready = await enqueueDeviceConnection(async () => {
        if (!isCurrent()) return true;
        const version = data.appInfo?.version ?? (await api.getAppInfo().catch(() => null))?.version;
        const nativeRecovery = usesNativeScaleRecovery(version);
        if (nativeRecovery && scaleLiveConnectedRef.current && !data.settings.r2SensorId) return true;
        const scannedDevices = await (nativeRecovery
          ? scanForManagedScale(version, Boolean(data.settings.r2SensorId))
          : api.scanDevices({ connect: options.recovery !== true, quick: false })).catch((error) => {
          skinLog("startup_device_scan_failed", { recovery: options.recovery === true, error: errorMessage(error) });
          return [] as DeviceInfo[];
        });
        if (!isCurrent()) return true;
        const listedDevices = await api.listDevices().catch(() => data.devices ?? []);
        if (!isCurrent()) return true;
        const devices = uniqueDevices([...listedDevices, ...scannedDevices]).filter(isAvailableDevice);
        const knownScales = devices.filter((item) => isScaleDeviceCandidate(item) && !isR2Device(item));
        const requiresFreshScale = liveTelemetry.scaleVerificationActive && !scaleLiveConnectedRef.current;

        // Startup lets ReaPrime's connection policy take first choice. Wake
        // recovery is discovery-only and explicitly connects the remembered
        // Scale and R2 after the scan has fully released the native BLE guard.
        const disconnectedMachines = devices.filter((item) => !isConnectedDevice(item) && isMachineDeviceCandidate(item));
        const disconnectedScales = knownScales.filter((item) => !isConnectedDevice(item));
        const preferredScaleId = options.preferredScaleId ?? nativePreferredScaleId;
        const eligibleScales = requiresFreshScale ? knownScales : disconnectedScales;
        const preferredScales = preferredScaleId
          ? eligibleScales.filter((item) => item.id === preferredScaleId)
          : [];
        const scaleCandidates = preferredScales.length > 0
          ? preferredScales
          : eligibleScales.length === 1
            ? eligibleScales
            : [];
        const disconnectedR2 = devices.filter(
          (item) =>
            !isConnectedDevice(item) &&
            (isConfiguredR2Device(item, data.settings.r2SensorId) || (Boolean(data.settings.r2SensorId) && isR2Device(item)))
        );
        const startupCandidates = uniqueDevices([
          ...(!nativeRecovery && options.recovery !== true && disconnectedMachines.length === 1 ? disconnectedMachines : []),
          ...(nativeRecovery ? [] : scaleCandidates),
          ...disconnectedR2
        ]);
        for (const device of startupCandidates) {
          if (!isCurrent()) return true;
          await api.connectDevice(device.id).catch((error) => {
            skinLog("startup_device_connect_failed", { deviceId: device.id, error: errorMessage(error) });
          });
        }

        const refreshedDevices = await api.listDevices().catch(() => devices);
        const scaleConfigured = Boolean(preferredScaleId) || knownScales.length > 0;
        const scaleReady =
          !scaleConfigured ||
          (requiresFreshScale ? scaleLiveConnectedRef.current : hasConnectedScale(refreshedDevices));
        const r2Ready =
          !data.settings.r2SensorId ||
          refreshedDevices.some(
            (device) =>
              isAvailableDevice(device) &&
              isConnectedDevice(device) &&
              (isConfiguredR2Device(device, data.settings.r2SensorId) || isR2Device(device))
          );
        return scaleReady && r2Ready;
      });
      if (ready) break;
    }
  }, [api, data.appInfo?.version, data.devices, data.settings.r2SensorId, enqueueDeviceConnection, liveTelemetry.scaleVerificationActive, nativePreferredScaleId, scanForManagedScale]);

  const runStartupRecovery = useCallback(
    (options: { recoverDevices?: boolean } = {}) => {
      const generation = sleepGenerationRef.current;
      if (startupRecoveryRef.current?.generation === generation) return startupRecoveryRef.current.promise;
      const isCurrent = () => startupMountedRef.current && !machineSleepRequestedRef.current && sleepGenerationRef.current === generation;

      let recovery: Promise<void>;
      recovery = (async () => {
        if (!isCurrent()) return;
        // Core workflow restoration is independent of peripheral discovery.
        // The device helper serializes BLE work and discards old wake cycles.
        await connectConfiguredStartupDevices({ recovery: options.recoverDevices === true });
        if (!isCurrent()) return;
        await Promise.all([data.refreshConnectivity(), data.refreshWorkflow()]);
        if (!isCurrent()) return;
        if (options.recoverDevices) foregroundDeviceRecoveryLastAtRef.current = Date.now();
        window.setTimeout(() => {
          if (isCurrent()) void data.refreshConnectivity();
        }, 1500);
      })().finally(() => {
        if (startupRecoveryRef.current?.promise === recovery) startupRecoveryRef.current = null;
      });

      startupRecoveryRef.current = { generation, promise: recovery };
      return recovery;
    },
    [connectConfiguredStartupDevices, data.refreshConnectivity, data.refreshWorkflow]
  );

  const recoverDevicesAfterForeground = useCallback(() => {
    const now = Date.now();
    if (foregroundDeviceRecoveryRef.current) return foregroundDeviceRecoveryRef.current;
    if (now - foregroundDeviceRecoveryLastAtRef.current < FOREGROUND_DEVICE_RECOVERY_COOLDOWN_MS) {
      return Promise.resolve();
    }
    foregroundDeviceRecoveryLastAtRef.current = now;
    liveTelemetry.reconnect();

    let recovery: Promise<void>;
    recovery = (async () => {
      const foregroundMachineState = await api.getMachineState().catch(() => null);
      if (foregroundMachineState) setFastMachineState(foregroundMachineState);
      await data.refreshConnectivity();

      const nativeSettings = await api.getSettings().catch(() => null);
      const preferredScaleId = nativeSettings?.preferredScaleId ?? nativePreferredScaleId ?? null;
      if (nativeSettings) {
        setNativeGatewayMode(nativeSettings.gatewayMode ?? null);
        setNativePreferredScaleId(preferredScaleId);
      }
      const configuredR2Id = data.settings.r2SensorId;
      const scaleRecoveryWanted =
        Boolean(preferredScaleId) ||
        data.devices.some((device) => isScaleDeviceCandidate(device) && !isR2Device(device)) ||
        data.sensors.some((sensor) => isScaleDeviceCandidate({ id: sensor.id, name: sensor.info?.name, type: "sensor" }));
      if (!scaleRecoveryWanted && !configuredR2Id) return;

      for (const delay of FOREGROUND_DEVICE_RECOVERY_DELAYS_MS) {
        if (delay > 0) await waitForNativeUpdate(delay);

        const latestMachineState = await api.getMachineState().catch(() => data.machineState);
        const latestMode = latestMachineState?.state?.state;
        if (isSleepingMode(latestMode)) continue;
        if (isBrewingMode(latestMode) || drinkWorkflowBusyRef.current) return;

        const [devices, sensors] = await Promise.all([
          api.listDevices().catch(() => data.devices ?? []),
          api.listSensors().catch(() => data.sensors)
        ]);
        const scaleReady =
          !scaleRecoveryWanted ||
          (liveTelemetry.scaleVerificationActive ? scaleLiveConnectedRef.current : hasConnectedScale(devices));
        const r2Ready =
          !configuredR2Id ||
          (Boolean(findDifluidR2Sensor(sensors)) &&
            devices.some(
              (device) =>
                isAvailableDevice(device) &&
                isConnectedDevice(device) &&
                (isConfiguredR2Device(device, configuredR2Id) || isR2Device(device))
            ));
        if (scaleReady && r2Ready) {
          await data.refreshConnectivity();
          return;
        }

        await connectConfiguredStartupDevices({
          recovery: true,
          preferredScaleId,
          singleAttempt: true
        });
        await data.refreshConnectivity();
      }
    })().finally(() => {
      if (foregroundDeviceRecoveryRef.current === recovery) foregroundDeviceRecoveryRef.current = null;
    });

    foregroundDeviceRecoveryRef.current = recovery;
    return recovery;
  }, [api, connectConfiguredStartupDevices, data.devices, data.machineState, data.refreshConnectivity, data.sensors, data.settings.r2SensorId, liveTelemetry.reconnect, liveTelemetry.scaleVerificationActive, nativePreferredScaleId]);

  useEffect(() => {
    if (!data.initialReady) {
      startupProfileApplyRef.current = { profileId: null, attempts: 0, pending: false, complete: false };
      setStartupProfileHoldId(null);
      return;
    }

    const profileId = startupProfileId ?? null;
    if (startupProfileApplyRef.current.profileId !== profileId) {
      startupProfileApplyRef.current = { profileId, attempts: 0, pending: false, complete: false };
    }

    if (machineSleeping || machineSleepRequestedRef.current || wakeMachinePendingRef.current || sleepOverlayOpen || drinkWorkflowBusyRef.current || document.visibilityState === "hidden") return;

    const attempt = startupProfileApplyRef.current;
    if (attempt.complete || attempt.pending) return;
    const remainingDelay = (attempt.retryAt ?? 0) - Date.now();
    if (remainingDelay > 0) {
      const timer = window.setTimeout(() => setStartupApplyTick((tick) => tick + 1), remainingDelay);
      return () => window.clearTimeout(timer);
    }

    const requestedStartupPreset = wifeMode ? undefined : startupPreset;
    let configuredProfile = data.profiles.find((profile) => profile.id === startupProfileId);
    const selectionVersion = manualProfileSelectionRef.current.version;
    const generation = sleepGenerationRef.current;
    const isCurrent = () => startupMountedRef.current && startupProfileApplyRef.current === attempt &&
      manualProfileSelectionRef.current.version === selectionVersion && !attempt.complete &&
      sleepGenerationRef.current === generation;
    const errorPrefix = wifeMode ? "Could not apply Wife Mode:" : "Could not apply startup profile:";
    const clearStartupError = () => setStatus((current) => current?.message.startsWith(errorPrefix) ? null : current);
    attempt.pending = true;

    void (async () => {
      if (wifeMode || wifeModeDisabled) await startupWorkflowWriteRef.current?.catch(() => undefined);
      if (attempt.manualWifeMode) await bagWorkflowWriteRef.current?.catch(() => undefined);
      if (!isCurrent()) return;
      // A resumed WebView can retain a selected preset while the gateway and
      // machine are still reconnecting. Confirm both through fresh reads.
      let [workflow, machine] = await Promise.all([api.getWorkflow(), api.getMachineState()]);
      if (!isCurrent()) return;
      setFastMachineState(machine);
      if (machine.connected === false) throw new ReaPrimeApiError("Waiting for the machine to reconnect", 503);
      const mode = machine.state?.state;
      if (startupProfilePausedRef.current || document.visibilityState === "hidden" || (mode && !isIdleMode(mode)) || drinkWorkflowBusyRef.current) {
        attempt.retryAt = Date.now() + 2000;
        return;
      }
      const comboProfileAvailable = !requestedStartupPreset?.comboId || !requestedStartupPreset.profileId || Boolean(configuredProfile);
      const startupDrink = requestedStartupPreset?.drinkWorkflowId
        ? data.settings.drinkWorkflows.find(({ id }) => id === requestedStartupPreset.drinkWorkflowId) : undefined;
      const startupBagTarget = requestedStartupPreset && !requestedStartupPreset.comboId
        ? startupDrink ? workflowBagTarget(startupDrink, data.profiles)
          : configuredProfile ? profileBagTarget(configuredProfile) : undefined
        : undefined;
      const startupBags = startupBagTarget ? (await readBags(api)).bags : undefined;
      const recalled = startupBagTarget ? await resolvePresetBag(startupBagTarget, workflow.context?.beanBatchId, startupBags) : undefined;
      if (!isCurrent()) return;
      const coffeeContext = await startupCoffeeContext(api, workflow, wifeMode, defaultGrinderId, true,
        comboProfileAvailable ? requestedStartupPreset?.bagId ?? recalled?.id : undefined, startupBags);
      if (!isCurrent() || (!wifeMode && defaultGrinderId !== defaultGrinderIdRef.current)) return;
      const startupComboAvailable = !requestedStartupPreset?.comboId || (comboProfileAvailable &&
        (!requestedStartupPreset.bagId || coffeeContext.beanBatchId === requestedStartupPreset.bagId));
      if (!startupComboAvailable) {
        configuredProfile = data.profiles.find((profile) => profile.id === data.settings.startupProfileId);
      }
      if (!wifeMode && attempt.manualBagSelected) {
        const manuallyUpdated = bagWorkflowWriteRef.current
          ? await bagWorkflowWriteRef.current.catch(() => undefined) : await api.getWorkflow();
        if (!isCurrent()) return;
        if (manuallyUpdated) {
          workflow = manuallyUpdated;
          delete coffeeContext.beanBatchId;
          delete coffeeContext.coffeeName;
          delete coffeeContext.coffeeRoaster;
        }
      }
      if (startupProfilePausedRef.current || drinkWorkflowBusyRef.current || document.hidden) {
        attempt.retryAt = Date.now() + 2000;
        return;
      }
      const currentProfileId = selectedProfileIdFromWorkflow(workflow, data.profiles);
      const snapshot = wifeModeRecipeSnapshot(workflow);
      const restoreRecipe = wifeModeDisabled && snapshot && (configuredProfile || currentProfileId === snapshot.appliedProfileId)
        ? snapshot : undefined;
      const startupProfile = configuredProfile ?? (wifeModeDisabled
        ? data.profiles.find((profile) => profile.id === (restoreRecipe?.profileId ?? currentProfileId))
        : undefined);
      const profileSettings = startupProfile && data.settings.profileWorkflows[startupProfile.id];
      let startupWorkflow: Workflow = startupProfile
        ? workflowForSelectedProfile(workflow, startupProfile, profileSettings, startupProfile.id !== currentProfileId
          ? data.settings.drinkWorkflows : undefined)
        : { context: workflow.context };
      const overrides: Partial<WorkflowContext> = {
        ...coffeeContext,
        ...(wifeMode?.dose !== undefined ? { targetDoseWeight: wifeMode.dose } : {}),
        ...(wifeMode?.yield !== undefined ? { targetYield: wifeMode.yield } : {})
      };
      if (restoreRecipe && !profileSettings?.brewRecipe) {
        if (restoreRecipe.dose !== undefined) overrides.targetDoseWeight = restoreRecipe.dose;
        const normalYield = startupProfile?.id === restoreRecipe.profileId
          ? restoreRecipe.yield ?? startupProfile?.profile.target_weight
          : startupProfile?.profile.target_weight ?? restoreRecipe.yield;
        overrides.targetYield = normalYield ?? 0;
      }
      const clearDose = Boolean(restoreRecipe && !profileSettings?.brewRecipe && restoreRecipe.dose === undefined);
      if (Object.keys(overrides).length) startupWorkflow.context = { ...startupWorkflow.context, ...overrides };
      const matchesProfile = (candidate: Workflow) => !startupProfile || selectedProfileIdFromWorkflow(candidate, data.profiles) === startupProfile.id;
      const matchesOverrides = (candidate: Workflow) => Object.entries(overrides).every(([key, value]) =>
        candidate.context?.[key as keyof WorkflowContext] === value);
      const needsRecipeUpdate = !matchesProfile(workflow) ||
        (startupProfile !== undefined && brewTemperature(workflow.profile) !== brewTemperature(startupWorkflow.profile)) ||
        workflow.context?.targetDoseWeight !== startupWorkflow.context?.targetDoseWeight || workflow.context?.targetYield !== startupWorkflow.context?.targetYield;
      if (wifeMode && (needsRecipeUpdate || snapshot)) {
        const previous = snapshot ?? { profileId: currentProfileId, dose: workflow.context?.targetDoseWeight, yield: workflow.context?.targetYield };
        startupWorkflow = withWifeModeRecipeSnapshot(startupWorkflow, {
          profileId: previous.profileId ?? null, dose: previous.dose ?? null, yield: previous.yield ?? null,
          appliedProfileId: startupProfile?.id ?? currentProfileId ?? null
        });
      } else if (wifeModeDisabled && snapshot) {
        startupWorkflow = withWifeModeRecipeSnapshot(startupWorkflow, null);
      }
      const needsUpdate = needsRecipeUpdate || !matchesOverrides(workflow) || Boolean(wifeModeDisabled && snapshot);
      let confirmed = workflow;
      if (needsUpdate || (startupProfile && flowCalibrationUsed)) {
        const update = () => needsUpdate ? api.updateWorkflow(clearDose
          ? { ...startupWorkflow, context: { ...startupWorkflow.context, targetDoseWeight: null } }
          : startupWorkflow) : Promise.resolve(workflow);
        const pending = startupProfile
          ? flowCalibration.select(flowCalibrationUsed, profileSettings?.flowMultiplier, update)
          : update();
        startupWorkflowWriteRef.current = pending;
        try {
          confirmed = await pending;
        } finally {
          if (startupWorkflowWriteRef.current === pending) startupWorkflowWriteRef.current = null;
        }
        if (!isCurrent()) {
          if (!wifeMode && !wifeModeDisabled && startupMountedRef.current &&
              manualProfileSelectionRef.current.version !== selectionVersion) await reapplyManualProfileSelection();
          return;
        }
      }
      if (!matchesProfile(confirmed) || !matchesOverrides(confirmed) ||
          (clearDose && confirmed.context?.targetDoseWeight != null) || (wifeModeDisabled && wifeModeRecipeSnapshot(confirmed)) ||
          (profileSettings?.brewRecipe && (confirmed.context?.targetDoseWeight !== startupWorkflow.context?.targetDoseWeight ||
            confirmed.context?.targetYield !== startupWorkflow.context?.targetYield))) {
        throw new ReaPrimeApiError("Decaid has not confirmed the startup settings yet", 503);
      }
      data.setWorkflow(confirmed);
      if (requestedStartupPreset && startupComboAvailable && !attempt.manualPresetSelected) {
        if (requestedStartupPreset.comboId && !attempt.manualBagSelected) setSelectedComboId(requestedStartupPreset.comboId);
        if (requestedStartupPreset.drinkWorkflowId) setSelectedPresetWorkflowId(requestedStartupPreset.drinkWorkflowId);
      }
      if (attempt.manualWifeMode && wifeMode) {
        if (wifeMode.awakeBrightness !== undefined) await api.setDisplayBrightness(wifeMode.awakeBrightness);
        if (!isCurrent()) return;
        if (wifeMode.openingScreen === "steam") setPage((current) => current === "brew" ? "steam" : current);
        setStatus({ type: "success", message: "Wife Mode applied." });
      } else if (!startupComboAvailable) {
        setStatus({ type: "error", message: "The startup Combo pairing is unavailable. Normal startup defaults were applied." });
      } else clearStartupError();
      attempt.complete = true;
      setStartupProfileHoldId((current) => current === startupProfileId ? null : current);
    })().catch((error) => {
      if (!isCurrent()) return;
      attempt.attempts += 1;
      if (isTransientApiError(error)) {
        const delay = Math.min(1000 * 2 ** Math.min(attempt.attempts - 1, 5), 30000);
        attempt.retryAt = Date.now() + delay;
        skinLog("startup_profile_retry", { attempt: attempt.attempts, delay, error: errorMessage(error) });
        if (attempt.attempts >= 3) {
          setStatus({ type: "error", message: `${errorPrefix} waiting for the app and machine to reconnect. Retrying automatically.` });
        }
      } else {
        attempt.complete = true;
        setStartupProfileHoldId((current) => current === startupProfileId ? null : current);
        setStatus({ type: "error", message: `${errorPrefix} ${errorMessage(error)}` });
      }
    }).finally(() => {
      attempt.pending = false;
      if (startupMountedRef.current && startupProfileApplyRef.current === attempt) setStartupApplyTick((tick) => tick + 1);
    });
  }, [api, data.initialReady, startupProfileId, startupPreset, wifeMode, wifeModeDisabled, defaultGrinderId, data.settings.startupProfileId, data.profiles, data.settings.drinkWorkflows, data.settings.profileWorkflows, data.setWorkflow, flowCalibration, flowCalibrationUsed, resolvePresetBag,
    machineSleeping, page, startupApplyTick, reapplyManualProfileSelection]);

  useEffect(() => {
    if (!flowCalibrationUsed || !data.loaded || !machineConnected || !isIdleMode(currentMachineMode) ||
        drinkWorkflowBusyRef.current || document.visibilityState === "hidden") return;
    let canceled = false;
    void (async () => {
      const actual = await api.getWorkflow();
      const id = selectedProfileIdFromWorkflow(actual, data.profiles);
      await flowCalibration.select(true, id ? data.settings.profileWorkflows[id]?.flowMultiplier : undefined,
        async () => undefined, () => canceled || Boolean(drinkWorkflowBusyRef.current) || !isIdleMode(currentMachineModeRef.current));
    })().catch((error) => {
      if (!canceled) setStatus({ type: "error", message: `Could not sync profile flow calibration: ${errorMessage(error)}` });
    });
    return () => { canceled = true; };
  }, [api, currentMachineMode, data.loaded, data.profiles, data.settings.profileWorkflows, flowCalibration,
    flowCalibrationUsed, liveTelemetry.machineStreamConnected, machineConnected, workflowSelectedProfileId]);

  useEffect(() => {
    if (startupConnectRef.current || !data.initialReady || machineSleeping || machineSleepRequestedRef.current || wakeMachinePendingRef.current) return;
    startupConnectRef.current = true;
    if (wifeMode?.openingScreen === "steam") setPage((current) => current === "brew" ? "steam" : current);
    if (wifeMode?.awakeBrightness !== undefined) void api.setDisplayBrightness(wifeMode.awakeBrightness).catch(() => undefined);
    void runStartupRecovery();
  }, [api, data.initialReady, machineSleeping, runStartupRecovery, wifeMode]);

  useEffect(() => {
    if (!data.loaded) return;

    const requestRecovery = () => {
      if (sleepOverlayOpen || document.visibilityState === "hidden") return;
      setStartupApplyTick((tick) => tick + 1);
      void recoverDevicesAfterForeground().catch((error) => {
        skinLog("foreground_device_recovery_failed", { error: errorMessage(error) });
      });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "hidden") requestRecovery();
    };
    const handleInteraction = () => {
      const now = Date.now();
      const idleFor = now - foregroundInteractionAtRef.current;
      foregroundInteractionAtRef.current = now;
      if (idleFor >= FOREGROUND_INTERACTION_IDLE_MS) requestRecovery();
    };

    window.addEventListener("focus", requestRecovery);
    window.addEventListener("pageshow", requestRecovery);
    window.addEventListener("online", requestRecovery);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pointerdown", handleInteraction, { passive: true });
    window.addEventListener("touchstart", handleInteraction, { passive: true });
    return () => {
      window.removeEventListener("focus", requestRecovery);
      window.removeEventListener("pageshow", requestRecovery);
      window.removeEventListener("online", requestRecovery);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pointerdown", handleInteraction);
      window.removeEventListener("touchstart", handleInteraction);
    };
  }, [data.loaded, page, recoverDevicesAfterForeground]);

  useEffect(() => {
    if (!data.loaded || gatewayModeCheckRef.current) return;
    gatewayModeCheckRef.current = true;
    void api
      .getSettings()
      .then((settings) => {
        setNativeGatewayMode(settings.gatewayMode ?? null);
        setNativePreferredScaleId(settings.preferredScaleId ?? null);
      })
      .catch(() => {
        setNativeGatewayMode(null);
        setNativePreferredScaleId(null);
      });
  }, [api, data.loaded]);

  useEffect(() => {
    if (nativeGatewayMode !== "full" || gatewayModeUpdateRef.current || !isIdleMode(currentMachineMode)) return;
    gatewayModeUpdateRef.current = true;
    void api
      .updateSettings({ gatewayMode: "tracking" })
      .then(() => {
        setNativeGatewayMode("tracking");
        skinLog("gateway_mode_restored_for_scale_control", { previousMode: "full", mode: "tracking" });
      })
      .catch((error) => {
        skinLog("gateway_mode_restore_failed", { error: errorMessage(error) });
      });
  }, [api, currentMachineMode, nativeGatewayMode]);

  useEffect(() => {
    if (scaleShotFallbackActive) {
      skinLog("scale_shot_fallback_active", {
        gatewayMode: nativeGatewayMode ?? null,
        machineSubstate: currentMachineSubstate ?? null
      });
    }
  }, [currentMachineSubstate, nativeGatewayMode, scaleShotFallbackActive]);

  useEffect(() => {
    if (!data.loaded || sleepOverlayOpen) return;

    const request = data.settings.keepScreenAwake !== false ? api.requestWakeLock() : api.releaseWakeLock();
    request.catch(() => {
      // Optional tablet display APIs are absent on some ReaPrime builds/platforms.
    });
  }, [api, data.loaded, data.settings.keepScreenAwake, page]);

  useEffect(() => {
    if (!data.loaded || readyLogRef.current) return;
    const machineMode = currentMachineMode ?? "unknown";
    readyLogRef.current = true;
    lastLoggedPageRef.current = page;
    lastLoggedMachineModeRef.current = machineMode;
    skinLog("skin_ready", { page, machineMode });
  }, [currentMachineMode, data.loaded, page]);

  useEffect(() => {
    if (!data.loaded || !readyLogRef.current || lastLoggedPageRef.current === page) return;
    lastLoggedPageRef.current = page;
    skinLog("page_changed", { page });
  }, [data.loaded, page]);

  useEffect(() => {
    if (!data.loaded || !readyLogRef.current) return;
    const machineMode = currentMachineMode ?? "unknown";
    if (lastLoggedMachineModeRef.current === machineMode) return;
    lastLoggedMachineModeRef.current = machineMode;
    skinLog("machine_mode_changed", { machineMode, page });
  }, [currentMachineMode, data.loaded, page]);

  useEffect(() => {
    if (!data.loaded || page === "live" || sleepOverlayOpen) return;
    if (drinkWorkflowBusyRef.current) return;
    if (brewingCoffee) setPage("live");
  }, [brewingCoffee, data.loaded, page]);

  useEffect(() => {
    if (!brewingCoffee && wasBrewingForScalePrompt.current) setScalelessAccepted(false);
    wasBrewingForScalePrompt.current = brewingCoffee;
  }, [brewingCoffee]);

  useEffect(() => {
    if (scaleAvailable && blockedScaleKey) setDismissedScaleAbort(blockedScaleKey);
  }, [blockedScaleKey, scaleAvailable]);

  const afterShotPage = data.settings.returnToBrewAfterShot ? "brew" : "review";

  const continueWithoutScale = useCallback(() => {
    setScalelessAccepted(true);
    confirmScalelessStart.current?.(true);
    confirmScalelessStart.current = null;
    setScaleStartPrompt(false);
  }, []);

  useEffect(() => {
    if (!showScaleDisconnectionAlerts && scaleStartPrompt) continueWithoutScale();
  }, [continueWithoutScale, scaleStartPrompt, showScaleDisconnectionAlerts]);

  useEffect(() => () => { confirmScalelessStart.current?.(false); }, []);

  useEffect(() => {
    if (!data.loaded || page !== "live" || brewingCoffee) return;
    if (drinkWorkflowBusyRef.current) return;
    if (brewCaptureRef.current) return;
    if (latestShot) {
      const fallbackReviewShot = shotWithFallbackMeasurements(latestShot, liveTelemetry.measurements);
      setCompletedReviewShot(fallbackReviewShot);
      setLastCompletedProfileId(selectedProfileIdFromWorkflow(fallbackReviewShot.workflow, data.profiles));
      setPage(afterShotPage);
      return;
    }
    setPage("brew");
  }, [afterShotPage, brewingCoffee, data.loaded, data.profiles, latestShot, liveTelemetry.measurements, page]);

  useEffect(() => {
    if (!data.loaded) return;
    const shouldPoll = shouldPollMachineState({
      currentMode: currentMachineMode,
      liveMode: liveTelemetry.machineStreamConnected ? liveTelemetry.machineMode?.state : undefined,
      // Keep the fresh idle read until the slower cached snapshot catches up.
      // Clearing it earlier can repeatedly resurrect the previous espresso.
      hasCompletedActivity: steamCountdown.armed || Boolean(brewCaptureRef.current) || sequencedBrewActive || sequencedBrewFinished ||
        Boolean(fastMachineState && !liveTelemetry.machineStreamConnected && data.machineState?.state?.state !== fastMachineState.state?.state)
    });
    if (!shouldPoll) {
      setFastMachineState(null);
      return;
    }

    let cancelled = false;
    const pollMachineState = async () => {
      const nextState = await api.getMachineState().catch(() => null);
      if (!cancelled && nextState) setFastMachineState(nextState);
    };

    void pollMachineState();
    const interval = window.setInterval(() => {
      void pollMachineState();
    }, ACTIVE_MACHINE_STATE_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [api, currentMachineMode, data.loaded, data.machineState?.state?.state, fastMachineState?.state?.state, liveTelemetry.machineMode?.state, liveTelemetry.machineStreamConnected, page, sequencedBrewActive, sequencedBrewFinished, steamCountdown.armed]);

  const reviewCompletedBrew = useCallback(
    (completed: BrewCapture) => {
      if (completed.shotId) lastHandledShotLifecycleIdRef.current = completed.shotId;
      ignoreActiveActivityUntilAtRef.current = Date.now() + POST_ACTIVITY_RECAPTURE_COOLDOWN_MS;
      const pendingShot: ShotRecord = {
        id: `workflow-pending-${Date.now()}`,
        timestamp: new Date().toISOString(),
        workflow: data.workflow,
        measurements: [...liveTelemetry.measurements]
      };
      setCompletedReviewShot(pendingShot);
      setPendingCompletedReview({ capture: completed, shot: pendingShot });
      setLastCompletedProfileId(completed.profileId ?? selectedProfileIdFromWorkflow(data.workflow, data.profiles));
      // A history refresh may already have armed the R2 timer for this shot.
      skinLog("brew_completed_pending_persistence", { shotId: completed.shotId ?? null, pendingShotId: pendingShot.id });
      setPage(afterShotPage);
    },
    [afterShotPage, data.profiles, data.workflow, liveTelemetry.measurements]
  );

  useEffect(() => {
    if (!pendingCompletedReview || completedReviewShot?.id !== pendingCompletedReview.shot.id || (page !== "review" && afterShotPage === "review") || brewingCoffee) return;
    const { capture, shot: pendingShot } = pendingCompletedReview;
    let cancelled = false;
    let timer: number | undefined;
    let attempt = 0;
    const check = async () => {
      // Fetch the one completed shot directly. History, devices and settings
      // refresh independently and must not delay the review screen.
      const saved = await (capture.shotId ? api.getShot(capture.shotId) : api.getLatestShot()).catch(() => null);
      if (cancelled) return;
      const matches = saved && (capture.shotId
        ? saved.id === capture.shotId
        : saved.id !== capture.startLatestShotId);
      if (matches) {
        const completedShot = shotWithFallbackMeasurements(saved, pendingShot.measurements ?? []);
        setCompletedReviewShot(completedShot);
        data.cacheShot(completedShot);
        lastPresetBagShotRef.current = { shotId: completedShot.id, target: capture.bagTarget };
        if (capture.bagTarget && completedShot.workflow?.context?.beanBatchId) {
          void rememberPresetBag(capture.bagTarget, completedShot.workflow.context.beanBatchId);
        }
        setPendingCompletedReview(null);
        setLastCompletedProfileId(capture.profileId ?? selectedProfileIdFromWorkflow(completedShot.workflow, data.profiles));
        if (r2DeviceConnected && autoReadR2ShotIdRef.current !== completedShot.id) {
          autoReadR2ShotIdRef.current = completedShot.id;
          setAutoReadR2ShotId(completedShot.id);
        }
        skinLog("brew_pending_persistence_resolved", { shotId: completedShot.id });
        return;
      }
      attempt += 1;
      timer = window.setTimeout(() => { void check(); }, COMPLETED_SHOT_RETRY_DELAYS_MS[attempt] ?? 5000);
    };
    void check();
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer); };
  }, [afterShotPage, api, brewingCoffee, completedReviewShot?.id, data.cacheShot, data.profiles, page, pendingCompletedReview, r2DeviceConnected, rememberPresetBag]);

  useEffect(() => {
    if (!data.loaded) return;

    if (drinkWorkflowBusyRef.current) {
      brewCaptureRef.current = null;
      return;
    }

    if (
      sequencedBrewFinished &&
      finishedShotLifecycle?.shotId &&
      !brewCaptureRef.current &&
      Date.now() >= ignoreActiveActivityUntilAtRef.current
    ) {
      brewCaptureRef.current = {
        profileId: selectedProfileId,
        bagTarget: currentPresetBagTargetRef.current?.kind === "profile" ? currentPresetBagTargetRef.current : undefined,
        startLatestShotId: idleLatestShotIdRef.current,
        shotId: finishedShotLifecycle.shotId
      };
    }

    const machineBrewing = isBrewingMode(currentMachineMode);
    const capturingBrew = sequencedBrewActive || (machineBrewing && !sequencedBrewFinished && !handledShotLifecycleSettling);
    if (capturingBrew) {
      if (Date.now() < ignoreActiveActivityUntilAtRef.current && (!liveTelemetry.shotLifecycle?.shotId || liveTelemetry.shotLifecycle.shotId === lastHandledShotLifecycleIdRef.current)) return;
      if (!brewCaptureRef.current) {
        brewCaptureRef.current = {
          profileId: selectedProfileId,
          bagTarget: currentPresetBagTargetRef.current?.kind === "profile" ? currentPresetBagTargetRef.current : undefined,
          startLatestShotId: idleLatestShotIdRef.current ?? latestShot?.id ?? null,
          shotId: liveTelemetry.shotLifecycle?.shotId ?? undefined,
          machineBrewObserved: machineBrewing
        };
      } else if (!brewCaptureRef.current.shotId && liveTelemetry.shotLifecycle?.shotId) {
        brewCaptureRef.current.shotId = liveTelemetry.shotLifecycle.shotId;
      }
      if (machineBrewing) brewCaptureRef.current.machineBrewObserved = true;
      return;
    }

    // Steam can follow a brew before we see idle. Keep the brew capture until
    // the shot lifecycle finishes or the machine returns to idle.
    const completed = brewCaptureRef.current;
    if (!completed || (!isIdleMode(currentMachineMode) && !sequencedBrewFinished)) return;
    brewCaptureRef.current = null;
    reviewCompletedBrew(completed);
  }, [
    currentMachineMode,
    data.loaded,
    latestShot?.id,
    liveTelemetry.shotLifecycle,
    finishedShotLifecycle,
    handledShotLifecycleSettling,
    reviewCompletedBrew,
    selectedProfileId,
    sequencedBrewActive,
    sequencedBrewFinished
  ]);

  useEffect(() => {
    const updateFullscreenState = () => setFullscreen(Boolean(currentFullscreenElement()));
    updateFullscreenState();
    document.addEventListener("fullscreenchange", updateFullscreenState);
    document.addEventListener("webkitfullscreenchange", updateFullscreenState);
    return () => {
      document.removeEventListener("fullscreenchange", updateFullscreenState);
      document.removeEventListener("webkitfullscreenchange", updateFullscreenState);
    };
  }, []);

  useEffect(() => {
    if (!workflowActivityForMode(currentMachineMode)) return;
    const now = Date.now();
    autoSleepPendingRef.current = false;
    lastUseAtRef.current = now;
    lastUseStateAtRef.current = now;
    setLastUseAt(now);
  }, [currentMachineMode]);

  useEffect(() => {
    lastUseAtRef.current = lastUseAt;
    lastUseStateAtRef.current = lastUseAt;
  }, [lastUseAt]);

  useEffect(() => {
    const markUse = () => {
      const now = Date.now();
      autoSleepPendingRef.current = false;
      lastUseAtRef.current = now;
      if (now - lastUseStateAtRef.current >= 1000) {
        lastUseStateAtRef.current = now;
        setLastUseAt(now);
      }
    };
    const passiveOptions: AddEventListenerOptions = { passive: true };
    window.addEventListener("pointerdown", markUse, passiveOptions);
    window.addEventListener("keydown", markUse);
    window.addEventListener("touchstart", markUse, passiveOptions);
    return () => {
      window.removeEventListener("pointerdown", markUse, passiveOptions);
      window.removeEventListener("keydown", markUse);
      window.removeEventListener("touchstart", markUse, passiveOptions);
    };
  }, []);

  useEffect(() => {
    if (!waterLow) {
      setWaterRefillAcknowledged(false);
      setWaterRefillVisible(false);
      return;
    }

    if (waterRefillAlertSuppressed) {
      setWaterRefillVisible(false);
      return;
    }

    if (waterRefillAcknowledged || waterRefillVisible) return;

    const timer = window.setTimeout(() => {
      setWaterRefillVisible(true);
    }, WATER_REFILL_POPUP_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [waterLow, waterRefillAcknowledged, waterRefillAlertSuppressed, waterRefillVisible]);

  const confirmWaterRefill = () => {
    setWaterRefillAcknowledged(true);
    setWaterRefillVisible(false);
  };

  useEffect(() => {
    if (!data.loaded) return;
    const latestShotId = latestShot?.id ?? null;
    if (knownLatestShotIdRef.current === undefined) {
      knownLatestShotIdRef.current = latestShotId;
      return;
    }
    if (knownLatestShotIdRef.current === latestShotId) return;
    knownLatestShotIdRef.current = latestShotId;
    if (!latestShot) return;

    if (r2DeviceConnected && autoReadR2ShotIdRef.current !== latestShot.id) {
      autoReadR2ShotIdRef.current = latestShot.id;
      setAutoReadR2ShotId(latestShot.id);
    }
  }, [data.loaded, latestShot, r2DeviceConnected]);

  useEffect(() => {
    if (!data.loaded || !isIdleMode(currentMachineMode)) return;
    idleLatestShotIdRef.current = latestShot?.id ?? null;
  }, [currentMachineMode, data.loaded, latestShot?.id]);

  const toggleReview = async (profileId: string, enabled: boolean) => {
    try {
      await data.persistSettings({
        ...data.settings,
        reviewEnabledByProfile: { ...data.settings.reviewEnabledByProfile, [profileId]: enabled }
      });
    } catch (error) {
      setStatus({ type: "error", message: `Could not save profile setting: ${errorMessage(error)}` });
    }
  };

  const persistSettings = async (next: SkinSettings, successMessage?: string) => {
    try {
      await data.persistSettings(next);
      if (successMessage) setStatus({ type: "success", message: successMessage });
      return true;
    } catch (error) {
      setStatus({ type: "error", message: `Could not save setting: ${errorMessage(error)}` });
      return false;
    }
  };

  const saveAppSettings = async (next: SkinSettings) => {
    const disabling = next.wifeMode?.enabled === false && (data.settings.wifeMode?.enabled === true || Boolean(wifeMode));
    if (await persistSettings(next, "Settings saved.") && disabling) {
      const preset = startupPresetForSettings(next);
      startupPreferencesRef.current = { wifeMode: null, wifeModeDisabled: true, usualProfileId: preset ? preset.profileId : next.startupProfileId };
      setSessionStartupPreset(preset ?? null);
      setSessionWifeMode(null);
      resetStartupProfileApply(true, null);
    }
  };

  const saveMachineSettings = async (
    machineSettings: UpdateDe1MachineSettings,
    advancedMachineSettings: De1AdvancedMachineSettings
  ) => {
    try {
      await Promise.all([
        api.updateMachineSettings(machineSettings),
        api.updateAdvancedMachineSettings(advancedMachineSettings)
      ]);
      await data.refresh();
      setStatus({ type: "success", message: "Machine settings saved." });
    } catch (error) {
      setStatus({ type: "error", message: `Could not save machine settings: ${errorMessage(error)}` });
    }
  };

  const resetMachineSettings = async () => {
    try {
      await api.resetMachineSettings();
      await data.refresh();
      setStatus({ type: "success", message: "Machine settings reset." });
    } catch (error) {
      setStatus({ type: "error", message: `Could not reset machine settings: ${errorMessage(error)}` });
    }
  };

  const setStartupProfile = async (profileId?: string) => {
    if (await persistSettings({ ...data.settings, startupPreset: undefined, startupProfileId: profileId }, "Startup profile saved.")) {
      setSessionStartupPreset(null);
    }
  };

  const updateProfileWorkflow = async (profileId: string, workflow: ProfileWorkflowSettings) => {
    await persistSettings({
      ...data.settings,
      profileWorkflows: { ...data.settings.profileWorkflows, [profileId]: workflow }
    });
  };

  const saveProfileFlowCalibration = async (profileId: string, value?: number) => {
    const workflow = { ...profileWorkflowFor(data.settings, profileId), flowMultiplier: value };
    const save = () => data.persistSettings({
      ...data.settings,
      flowCalibrationUsed: true,
      profileWorkflows: { ...data.settings.profileWorkflows, [profileId]: workflow }
    });
    if (profileId === workflowSelectedProfileId && data.machineCalibration?.flowMultiplier !== undefined) {
      await flowCalibration.select(true, value, save);
    } else {
      await save();
    }
  };

  const requireIdleCalibrationMachine = async () => {
    const state = await api.getMachineState();
    if (state.connected === false || !isIdleMode(state.state?.state) || drinkWorkflowBusyRef.current) {
      throw new Error("Wait until the machine is connected and idle.");
    }
  };

  const rememberFlowTest = (test: FlowTestSession | null) => {
    try {
      if (test) sessionStorage.setItem(FLOW_TEST_SESSION_KEY, JSON.stringify(test));
      else sessionStorage.removeItem(FLOW_TEST_SESSION_KEY);
    } catch { /* The current skin still keeps the test session in memory. */ }
    setLoadedFlowTest(test);
  };

  const requireFlowTestMachine = async () => {
    if (!loadedFlowTest) throw new Error("Load and run a test profile first.");
    if ((await api.getFirmwareMachineInfo()).serialNumber !== loadedFlowTest.serialNumber) {
      throw new Error("Reconnect the machine used for this test.");
    }
    return loadedFlowTest;
  };

  const loadFlowTest = async (test: FlowTest) => {
    await requireIdleCalibrationMachine();
    const { serialNumber } = await api.getFirmwareMachineInfo();
    if (!serialNumber) throw new Error("Connect a machine with a readable serial number.");
    const workflow = await api.getWorkflow();
    const continuing = loadedFlowTest && loadedFlowTest.serialNumber === serialNumber && workflow.profile?.title === flowTestProfile(loadedFlowTest.test).title;
    const previous = continuing ? loadedFlowTest.previous : workflow;
    if (!previous.profile) throw new Error("Select a brew profile before loading a test.");
    const previousProfileId = continuing ? loadedFlowTest.previousProfileId : selectedProfileIdFromWorkflow(workflow, data.profiles);
    const profile = flowTestProfile(test);
    const { baseline } = await flowCalibration.read();
    const pendingTest = { test, multiplier: baseline, startedAt: Date.now(), previous, previousProfileId, serialNumber };
    rememberFlowTest(pendingTest);
    let updated: Workflow;
    try {
      updated = await flowCalibration.select(flowCalibrationUsed, undefined, () => api.updateWorkflow({
        profile, context: { targetYield: 0, targetWaterVolume: 0, extras: { workflowSkin: { selectedProfileId: "" } } }
      }));
      if (updated.profile?.title !== profile.title) throw new Error("Decaid did not confirm the test profile.");
    } catch (error) {
      const actual = await api.getWorkflow().catch(() => null);
      if (actual && actual.profile?.title !== profile.title) rememberFlowTest(continuing ? loadedFlowTest : null);
      throw error;
    }
    manualProfileSelectionRef.current = { version: manualProfileSelectionRef.current.version + 1, profileId: null };
    startupProfileApplyRef.current = { ...startupProfileApplyRef.current, pending: false, complete: true };
    setStartupProfileHoldId(null);
    data.setWorkflow(updated);
  };

  const restoreFlowTest = async (updatedOverride?: { profileId: string; value: number }) => {
    if (!loadedFlowTest) return;
    await requireIdleCalibrationMachine();
    await requireFlowTestMachine();
    const workflow = await api.getWorkflow();
    if (workflow.profile?.title === flowTestProfile(loadedFlowTest.test).title && loadedFlowTest.previous.profile) {
      const { previous, previousProfileId } = loadedFlowTest;
      const override = updatedOverride && updatedOverride.profileId === previousProfileId ? updatedOverride.value
        : previousProfileId ? data.settings.profileWorkflows[previousProfileId]?.flowMultiplier : undefined;
      const restored = await flowCalibration.select(flowCalibrationUsed, override, () => api.updateWorkflow({
        profile: previous.profile,
        context: { targetYield: previous.profile?.target_weight ?? 0, targetWaterVolume: null, ...previous.context,
          extras: { workflowSkin: { selectedProfileId: previousProfileId ?? "" }, ...previous.context?.extras } }
      }));
      data.setWorkflow(restored);
    }
    rememberFlowTest(null);
  };

  const readFlowTest = async () => {
    const session = await requireFlowTestMachine();
    const title = flowTestProfile(session.test).title;
    const shot = [await api.getLatestShot().catch(() => null), ...data.shots].find((item) =>
      item && item.workflow?.profile?.title === title && Date.parse(item.timestamp) >= session.startedAt);
    if (!shot) throw new Error("Run the loaded test and wait for Decaid to save it.");
    const complete = await api.getShot(shot.id);
    const result = recordedFlowComparison(complete.measurements ?? []);
    if (!result) throw new Error("No steady interval with both machine and scale readings. Enter rates from the same timed interval or repeat the test.");
    return result;
  };

  const applyFlowTestCorrection = async (value: number, profileId?: string) => {
    await requireIdleCalibrationMachine();
    await requireFlowTestMachine();
    if (profileId) await saveProfileFlowCalibration(profileId, value);
    else await flowCalibration.saveDefault(value);
    await restoreFlowTest(profileId ? { profileId, value } : undefined);
  };

  const saveDrinkWorkflow = async (workflow: DrinkWorkflow) => {
    const errors = validateDrinkWorkflow(workflow, new Set(data.profiles.map((profile) => profile.id)));
    if (errors.length > 0) throw new Error(errors[0].message);
    const exists = data.settings.drinkWorkflows.some((item) => item.id === workflow.id);
    const drinkWorkflows = exists
      ? data.settings.drinkWorkflows.map((item) => (item.id === workflow.id ? workflow : item))
      : [...data.settings.drinkWorkflows, workflow];
    try {
      await data.persistSettings({ ...data.settings, drinkWorkflows });
      setStatus({ type: "success", message: `${workflow.name} saved.` });
    } catch (error) {
      setStatus({ type: "error", message: `Could not save Work Flow: ${errorMessage(error)}` });
      throw error;
    }
  };

  const deleteDrinkWorkflow = async (workflowId: string) => {
    const workflow = data.settings.drinkWorkflows.find((item) => item.id === workflowId);
    try {
      await data.persistSettings({
        ...data.settings,
        drinkWorkflows: data.settings.drinkWorkflows.filter((item) => item.id !== workflowId),
        presetSlots: data.settings.presetSlots.map((slot) => {
          if (slot.drinkWorkflowId !== workflowId) return slot;
          const { drinkWorkflowId: _drinkWorkflowId, ...rest } = slot;
          return rest;
        })
      });
      setSelectedPresetWorkflowId((current) => (current === workflowId ? undefined : current));
      setStatus({ type: "success", message: `${workflow?.name ?? "Work Flow"} deleted.` });
    } catch (error) {
      setStatus({ type: "error", message: `Could not delete Work Flow: ${errorMessage(error)}` });
      throw error;
    }
  };

  const startDrinkWorkflow = async (workflow: DrinkWorkflow) => {
    if (drinkWorkflowBusyRef.current) return;
    await Promise.all([brewProfileWriteRef.current, bagWorkflowWriteRef.current?.catch(() => undefined)]);
    if (drinkWorkflowBusyRef.current) return;
    const errors = validateDrinkWorkflow(workflow, new Set(data.profiles.map((profile) => profile.id)));
    if (errors.length > 0) {
      setStatus({ type: "error", message: errors[0].message });
      return;
    }
    if (!machineConnected) {
      setStatus({ type: "error", message: "Connect the machine before starting a Work Flow." });
      return;
    }
    if (waterLow) {
      setStatus({ type: "error", message: "Refill the water tank before starting a Work Flow." });
      return;
    }
    if (!isIdleMode(currentMachineMode)) {
      setStatus({ type: "error", message: "Wait for the machine to become idle before starting a Work Flow." });
      return;
    }

    const token = drinkWorkflowRunTokenRef.current + 1;
    drinkWorkflowRunTokenRef.current = token;
    drinkWorkflowBusyRef.current = true;
    brewCaptureRef.current = null;
    setStatus(null);
    setPage("live");
    setDrinkWorkflowRun({ workflow, currentStepIndex: 0, phase: "preparing", message: `Preparing ${workflow.name}.` });
    skinLog("drink_workflow_started", { workflowId: workflow.id, name: workflow.name, steps: workflow.steps.map((step) => step.type) });

    const nativeScaleBlock = new Error("Decaid blocks brewing without a scale. Connect it and start again.");
    try {
      const execution = executeDrinkWorkflow({
        api,
        workflow,
        profiles: data.profiles,
        savedWorkflows: data.settings.drinkWorkflows,
        profileWorkflows: data.settings.profileWorkflows,
        applyBrewProfile: (profile, next) => flowCalibration.select(flowCalibrationUsed,
          data.settings.profileWorkflows[profile.id]?.flowMultiplier, () => api.updateWorkflow(next)),
        onBrewTareFailed: async (brewWorkflow) => {
          if (scaleAvailableRef.current) return false;
          if ((await api.getSettings().catch(() => null))?.blockOnNoScale) {
            throw nativeScaleBlock;
          }
          if (drinkWorkflowRunTokenRef.current !== token) return false;
          if (!showScaleDisconnectionAlertsRef.current || !workflowNeedsScale(brewWorkflow)) return true;
          return new Promise<boolean>((resolve) => {
            confirmScalelessStart.current = resolve;
            setScaleStartPrompt(true);
          });
        },
        isCanceled: () => drinkWorkflowRunTokenRef.current !== token,
        onState: (next) => {
          if (drinkWorkflowRunTokenRef.current === token) setDrinkWorkflowRun(next);
        },
        onBrewProfileSelected: (profileId) => {
          manualProfileSelectionRef.current = { version: manualProfileSelectionRef.current.version + 1, profileId };
          startupProfileApplyRef.current = { ...startupProfileApplyRef.current, pending: false, complete: true };
          setStartupProfileHoldId(null);
        },
        onWorkflowUpdated: data.setWorkflow,
        getScaleSnapshot: liveTelemetry.getLatestScaleSnapshot
      });
      drinkWorkflowExecutionRef.current = execution;
      const result = await execution;
      if (drinkWorkflowRunTokenRef.current === token) {
        const completedAt = new Date().toISOString();
        let reviewTarget: ShotRecord | null = null;
        let detailSaveFailures = 0;
        for (const runShot of result.brewShots) {
          const fullShot = await api.getShot(runShot.id).catch(() => runShot);
          const taggedShot = attachDrinkWorkflowToShot(fullShot, workflow, data.profiles, completedAt);
          try {
            const updatedShot = await api.updateShot(taggedShot.id, { workflow: taggedShot.workflow });
            reviewTarget = mergeReviewShot(taggedShot, updatedShot) ?? taggedShot;
          } catch (error) {
            detailSaveFailures += 1;
            reviewTarget = taggedShot;
            skinLog("drink_workflow_shot_details_save_failed", { workflowId: workflow.id, shotId: taggedShot.id, error: errorMessage(error) });
          }
        }

        skinLog("drink_workflow_completed", { workflowId: workflow.id, brewShotIds: result.brewShots.map((shot) => shot.id), detailSaveFailures });
        if (reviewTarget) {
          const target = !wifeMode ? workflowBagTarget(workflow, data.profiles) : undefined;
          lastPresetBagShotRef.current = { shotId: reviewTarget.id, target };
          if (target && reviewTarget.workflow?.context?.beanBatchId) {
            void rememberPresetBag(target, reviewTarget.workflow.context.beanBatchId);
          }
          setCompletedReviewShot(reviewTarget);
          setLastCompletedProfileId(selectedProfileIdFromWorkflow(reviewTarget.workflow, data.profiles));
          if (r2DeviceConnected) {
            autoReadR2ShotIdRef.current = reviewTarget.id;
            setAutoReadR2ShotId(reviewTarget.id);
          }
          setPage("review");
        } else {
          setPage((current) => current === "live" ? page : current);
        }
        setStatus(
          detailSaveFailures > 0
            ? { type: "error", message: `${workflow.name} finished. Save the review to retry saving its Work Flow details.` }
            : { type: "success", message: `${workflow.name} complete.` }
        );
      }
    } catch (error) {
      if (error instanceof DrinkWorkflowCanceledError || drinkWorkflowRunTokenRef.current !== token) return;
      const message = errorMessage(error);
      setDrinkWorkflowRun((current) => ({ ...current, workflow, currentStepIndex: Math.max(0, current.currentStepIndex), phase: "error", message }));
      if (showScaleDisconnectionAlertsRef.current || error !== nativeScaleBlock) setStatus({ type: "error", message });
      setPage("workflows");
      skinLog("drink_workflow_failed", { workflowId: workflow.id, error: message });
      await api.requestMachineState("idle").catch(() => undefined);
    } finally {
      if (drinkWorkflowRunTokenRef.current === token) {
        drinkWorkflowExecutionRef.current = null;
        drinkWorkflowBusyRef.current = false;
        setScalelessAccepted(false);
      }
      await data.refresh().catch(() => undefined);
    }
  };

  const cancelDrinkWorkflow = async () => {
    const workflow = drinkWorkflowRun.workflow;
    if (!workflow || !drinkWorkflowBusyRef.current) return;
    const execution = drinkWorkflowExecutionRef.current;
    drinkWorkflowRunTokenRef.current += 1;
    confirmScalelessStart.current?.(false);
    confirmScalelessStart.current = null;
    setScaleStartPrompt(false);
    setScalelessAccepted(false);
    setDrinkWorkflowRun((current) => ({ ...current, phase: "canceled", message: `${workflow.name} canceled.` }));
    setPage("workflows");
    skinLog("drink_workflow_canceled", { workflowId: workflow.id, currentStepIndex: drinkWorkflowRun.currentStepIndex });
    try {
      await api.requestMachineState("idle");
      setStatus({ type: "success", message: `${workflow.name} canceled.` });
    } catch (error) {
      setStatus({ type: "error", message: `Work Flow canceled, but the machine did not confirm idle: ${errorMessage(error)}` });
    } finally {
      await execution?.catch(() => undefined);
      drinkWorkflowExecutionRef.current = null;
      drinkWorkflowBusyRef.current = false;
    }
    await data.refresh().catch(() => undefined);
  };

  const stopScalelessShot = async () => {
    if (stoppingScalelessShot) return;
    setStoppingScalelessShot(true);
    try {
      if (drinkWorkflowBusyRef.current) await cancelDrinkWorkflow();
      else await api.requestMachineState("idle");
    } catch (error) {
      setStatus({ type: "error", message: `Could not stop the shot: ${errorMessage(error)}` });
    } finally {
      setStoppingScalelessShot(false);
    }
  };

  const setProfileShown = async (profileId: string, shown: boolean) => {
    const shownProfileIds = shown
      ? Array.from(new Set([...data.settings.shownProfileIds, profileId]))
      : data.settings.shownProfileIds.filter((id) => id !== profileId);
    await persistSettings({ ...data.settings, shownProfileIds }, "Profile visibility saved.");
  };

  const refreshR2Sensor = async (options: { forceConfiguredConnect?: boolean } = {}) => {
    setR2RefreshBusy(true);
    skinLog("r2_manual_scan_started", { configuredDeviceId: data.settings.r2SensorId });
    try {
      await enqueueDeviceConnection(async () => {
        await wakeMachineIfNeeded(api, data.machineState, () => !machineSleepRequestedRef.current);
        const discovery = await discoverAvailableDevices(api, {
          fallbackDevices: data.devices ?? [],
          predicate: (device) => isR2Device(device) || isConfiguredR2Device(device, data.settings.r2SensorId),
          attempts: MANUAL_DEVICE_DISCOVERY_ATTEMPTS,
          onRetry: () => skinLog("r2_manual_scan_retry", { configuredDeviceId: data.settings.r2SensorId })
        });
        const r2Devices = discovery.devices
          .filter(
            (device) =>
              isAvailableDevice(device) &&
              (isR2Device(device) || isConfiguredR2Device(device, data.settings.r2SensorId))
          )
          .sort((left, right) => {
            const leftConfigured = isConfiguredR2Device(left, data.settings.r2SensorId) ? 1 : 0;
            const rightConfigured = isConfiguredR2Device(right, data.settings.r2SensorId) ? 1 : 0;
            return rightConfigured - leftConfigured;
          });

        if (r2Devices.length === 0) {
          await data.refreshConnectivity();
          if (discovery.firstError) throw discovery.firstError;
          skinLog("r2_manual_scan_not_found", { configuredDeviceId: data.settings.r2SensorId });
          return;
        }

        let firstConnectError: unknown = null;
        for (const device of r2Devices) {
          const sensorAlreadyUsable =
            data.sensors.some((sensor) => sensor.id === device.id) ||
            Boolean(findDifluidR2Sensor(data.sensors));
          if (!isConnectedDevice(device) || (options.forceConfiguredConnect === true && !sensorAlreadyUsable)) {
            try {
              await api.connectDevice(device.id);
            } catch (error) {
              firstConnectError ??= error;
              skinLog("r2_manual_connect_failed", { deviceId: device.id, error: errorMessage(error) });
              continue;
            }
          }

          for (const delay of DEVICE_CONNECTION_VERIFY_DELAYS_MS) {
            if (delay > 0) await waitForNativeUpdate(delay);
            const [verifiedDevices, sensors] = await Promise.all([
              api.listDevices().catch(() => [] as DeviceInfo[]),
              api.listSensors().catch(() => [] as SensorListItem[])
            ]);
            const connectedDevice = verifiedDevices.some(
              (item) => item.id === device.id && isAvailableDevice(item) && isConnectedDevice(item)
            );
            const connectedSensor = sensors.find((sensor) => sensor.id === device.id) ?? findDifluidR2Sensor(sensors);
            if (!connectedSensor) {
              if (connectedDevice) skinLog("r2_device_connected_sensor_pending", { deviceId: device.id });
              continue;
            }

            const sensorId = connectedSensor.id;
            await data.persistSettings({ ...data.settings, r2SensorId: sensorId });
            await data.refreshConnectivity();
            skinLog("r2_manual_connect_confirmed", { deviceId: sensorId, forced: options.forceConfiguredConnect === true });
            return;
          }
        }

        await data.refreshConnectivity();
        if (firstConnectError) {
          throw firstConnectError;
        }
        skinLog("r2_manual_connect_unconfirmed", { configuredDeviceId: data.settings.r2SensorId });
      });
    } catch (error) {
      skinLog("r2_manual_scan_failed", { error: errorMessage(error) });
    } finally {
      setR2RefreshBusy(false);
    }
  };

  const createProfile = async (profile: Profile, parentId?: string) => {
    const saved = await api.createProfile({ profile, parentId });
    if (!saved?.id || !saved.profile) throw new Error("Decaid did not confirm the profile was created.");
    if (saved.id === parentId || saved.profile.title?.trim() !== profile.title) {
      throw new Error("Decaid found a profile with the same brew settings. Change a step or target to save a separate profile.");
    }
    data.cacheProfile(saved);
    if (!data.settings.shownProfileIds.includes(saved.id)) {
      try {
        await data.persistSettings({ ...data.settings, shownProfileIds: [...data.settings.shownProfileIds, saved.id] });
      } catch {
        setStatus({ type: "error", message: "Profile saved. Enable it in the preset picker from Profiles." });
        return;
      }
    }
    setStatus({ type: "success", message: "Profile saved." });
  };

  const saveProfile = async (profileId: string, profile: Profile) => {
    let saved: ProfileRecord;
    try {
      saved = await api.updateProfile(profileId, { profile });
    } catch (error) {
      if (error instanceof ReaPrimeApiError && error.status === 400 && error.message.includes("Cannot modify default profile content")) {
        await createProfile(profile, profileId);
        return;
      }
      throw error;
    }
    if (!saved?.id || !saved.profile) throw new Error("Decaid did not confirm the profile was saved.");
    data.cacheProfile(saved, profileId);
    if (saved.id !== profileId) {
      try {
        await data.persistSettings(replaceProfileIdInSettings(data.settings, profileId, saved.id));
      } catch {
        setStatus({ type: "error", message: "Profile saved. Decaid could not update its WorkFlow preset and startup assignments." });
        return;
      }
    }
    setStatus({ type: "success", message: "Profile saved." });
  };

  const assignPresetProfile = async (profile: ProfileRecord) => {
    if (editingSlotIndex === null) return;
    const slot = presetSlots[editingSlotIndex];
    if (!slot) return;

    try {
      await data.persistSettings({
        ...data.settings,
        presetSlots: presetSlots.map((item, index) => {
          if (index === editingSlotIndex) {
            return { label: item.label, profileId: profile.id };
          }
          if (item.profileId !== profile.id) return item;
          const { profileId: _profileId, ...rest } = item;
          return rest;
        })
      });
      setStatus({ type: "success", message: `Preset ${slot.label} set to ${profile.profile.title ?? profile.id}.` });
      setEditingSlotIndex(null);
    } catch (error) {
      setStatus({ type: "error", message: `Could not save preset: ${errorMessage(error)}` });
    }
  };

  const assignPresetDrinkWorkflow = async (drinkWorkflow: DrinkWorkflow) => {
    if (editingSlotIndex === null) return;
    const slot = presetSlots[editingSlotIndex];
    if (!slot) return;

    try {
      await data.persistSettings({
        ...data.settings,
        presetSlots: presetSlots.map((item, index) => {
          if (index === editingSlotIndex) {
            return { label: item.label, drinkWorkflowId: drinkWorkflow.id };
          }
          if (item.drinkWorkflowId !== drinkWorkflow.id) return item;
          const { drinkWorkflowId: _drinkWorkflowId, ...rest } = item;
          return rest;
        })
      });
      setSelectedPresetWorkflowId(drinkWorkflow.id);
      setSelectedComboId(undefined);
      setStatus({ type: "success", message: `Preset ${slot.label} set to ${drinkWorkflow.name}.` });
      setEditingSlotIndex(null);
    } catch (error) {
      setStatus({ type: "error", message: `Could not save preset: ${errorMessage(error)}` });
    }
  };

  const saveCombo = async (combo: Combo) => {
    const combos = data.settings.combos;
    await data.persistSettings({
      ...data.settings,
      combos: combos.some(({ id }) => id === combo.id) ? combos.map((item) => item.id === combo.id ? combo : item) : [...combos, combo]
    });
  };

  const deleteCombo = async (id: string) => {
    try {
      await data.persistSettings({
        ...data.settings,
        combos: data.settings.combos.filter((item) => item.id !== id),
        presetSlots: data.settings.presetSlots.map((slot) => slot.comboId === id ? { label: slot.label } : slot)
      });
      setSelectedComboId((current) => current === id ? undefined : current);
      return true;
    } catch (error) {
      setStatus({ type: "error", message: `Could not delete Combo: ${errorMessage(error)}` });
      return false;
    }
  };

  const assignPresetCombo = async (combo: Combo) => {
    if (editingSlotIndex === null) return;
    const slot = presetSlots[editingSlotIndex];
    if (!slot) return;
    try {
      await data.persistSettings({
        ...data.settings,
        presetSlots: presetSlots.map((item, index) => index === editingSlotIndex ? { label: item.label, comboId: combo.id } : item)
      });
      setEditingSlotIndex(null);
      setStatus({ type: "success", message: `Preset ${slot.label} set to ${combo.name}.` });
    } catch (error) {
      setStatus({ type: "error", message: `Could not save preset: ${errorMessage(error)}` });
    }
  };

  const saveStartupPreset = async (preset?: StartupPreset) => {
    if (startupPresetSavePending.current) return;
    startupPresetSavePending.current = true;
    setStartupPresetSaving(true);
    setStartupPresetError("");
    try {
      await data.persistSettings({ ...data.settings, startupPreset: preset });
      setChoosingStartupPresetIndex(undefined);
      setStatus({ type: "success", message: preset ? `${presetSlots[preset.slotIndex].label} will be selected at startup.` : "Startup preset removed." });
    } catch (error) {
      const message = `Could not save startup preset: ${errorMessage(error)}`;
      setStartupPresetError(message);
      setStatus({ type: "error", message });
    } finally {
      startupPresetSavePending.current = false;
      setStartupPresetSaving(false);
    }
  };

  const chooseStartupComboPairing = (index: number, combo: Combo, entry: ComboEntry) => {
    if (presetSlots[index]?.comboId !== combo.id || !comboEntryDetails(entry, data.bags, data.profiles).available) return;
    void saveStartupPreset({ slotIndex: index, comboId: combo.id, bagId: entry.bagId, profileId: entry.profileId });
  };

  const toggleStartupPreset = (index: number) => {
    if (startupPresetSavePending.current) return;
    if (savedStartupPreset?.slotIndex === index) {
      void saveStartupPreset();
      return;
    }
    const slot = presetSlots[index];
    if (!slot || index >= data.settings.presetSlotCount) return;
    if (slot.comboId) {
      const combo = data.settings.combos.find(({ id }) => id === slot.comboId);
      if (!combo) return;
      setStartupPresetError("");
      if (combo.entries.length === 1 && comboEntryDetails(combo.entries[0], data.bags, data.profiles).available) {
        chooseStartupComboPairing(index, combo, combo.entries[0]);
      } else {
        setChoosingStartupPresetIndex(index);
      }
    } else if (slot.drinkWorkflowId) {
      void saveStartupPreset({ slotIndex: index, drinkWorkflowId: slot.drinkWorkflowId });
    } else if (slot.profileId) {
      void saveStartupPreset({ slotIndex: index, profileId: slot.profileId });
    }
  };

  const applyProfileForBrew = async (profile: ProfileRecord, options: {
    bag?: Bag; currentWorkflow?: Workflow; profileWorkflows?: SkinSettings["profileWorkflows"]; recallBag?: boolean;
  } = {}) => {
    if (drinkWorkflowBusyRef.current) throw new Error("Wait for the Work Flow to finish before changing profiles.");
    workflowPresetSelectionRef.current += 1;
    const startupIncomplete = !startupProfileApplyRef.current.complete;
    let bag = options.bag;
    const useDefaultBag = !bag && !startupProfileApplyRef.current.manualBagSelected;
    setSelectedPresetWorkflowId(undefined);
    manualProfileSelectionRef.current = { version: manualProfileSelectionRef.current.version + 1, profileId: profile.id, bag };
    setStartupProfileHoldId(null);
    startupProfileApplyRef.current = { ...startupProfileApplyRef.current, pending: false, complete: true };
    setStatus((current) => flowCalibrationUsed ? { type: "success", message: "Applying profile and flow calibration…" }
      : current?.message.startsWith("Could not apply startup profile:") ? null : current);
    const selectionVersion = manualProfileSelectionRef.current.version;
    setLastUseAt(Date.now());
    try {
      let baseWorkflow = ((wifeMode || wifeModeDisabled) ? await settleWifeModeWorkflow() : undefined) ?? options.currentWorkflow;
      if (options.recallBag && !wifeMode && !bag) {
        baseWorkflow = await bagWorkflowWriteRef.current?.catch(() => undefined) ?? baseWorkflow;
        bag = await resolvePresetBag(profileBagTarget(profile), (baseWorkflow ?? data.workflow).context?.beanBatchId).catch(() => undefined);
        if (manualProfileSelectionRef.current.version !== selectionVersion) return false;
        manualProfileSelectionRef.current.bag = bag;
      }
      if (startupIncomplete && !wifeMode) {
        baseWorkflow = baseWorkflow ?? await api.getWorkflow();
        const coffeeContext = await startupCoffeeContext(api, baseWorkflow, null, defaultGrinderId, useDefaultBag && !bag);
        if (manualProfileSelectionRef.current.version !== selectionVersion) return false;
        manualProfileSelectionRef.current.coffeeContext = coffeeContext;
        baseWorkflow = { ...baseWorkflow, context: { ...baseWorkflow.context, ...coffeeContext } };
      }
      if (manualProfileSelectionRef.current.version !== selectionVersion) return false;
      await applyProfile(profile, {
        optimistic: !bag,
        baseWorkflow,
        bag,
        profileWorkflows: options.profileWorkflows,
        commitIf: () => startupMountedRef.current && manualProfileSelectionRef.current.version === selectionVersion,
        onDiscardedUpdate: reapplyManualProfileSelection
      });
      if (flowCalibrationUsed && manualProfileSelectionRef.current.version === selectionVersion) {
        setStatus({ type: "success", message: "Profile and flow calibration ready." });
      }
    } catch (error) {
      if (manualProfileSelectionRef.current.version === selectionVersion) {
        manualProfileSelectionRef.current.profileId = null;
        if (flowCalibrationUsed) void data.refresh();
        throw error;
      }
      return false;
    }
    if (manualProfileSelectionRef.current.version !== selectionVersion) return false;
    setLastUseAt(Date.now());
    return true;
  };

  const selectBrewProfile = (profile: ProfileRecord) => {
    if (comboApplyPending.current) return;
    setSelectedComboId(undefined);
    const pending = applyProfileForBrew(profile, { recallBag: true }).then(() => undefined, (error) => {
      setStatus({ type: "error", message: `Could not load profile: ${errorMessage(error)}` });
    }).finally(() => {
      if (brewProfileWriteRef.current === pending) brewProfileWriteRef.current = null;
    });
    brewProfileWriteRef.current = pending;
  };

  const applyBrewBag = async (bagId: string, currentWorkflow?: Workflow, bags = data.bags, rememberFor?: PresetBagTarget) => {
    const bag = bags.find((item) => item.id === bagId);
    if (bagId && !bag) throw new Error("This bag is no longer available.");
    const startupAttempt = startupProfileApplyRef.current;
    const startupIncomplete = !startupAttempt.complete;
    startupAttempt.manualBagSelected = true;
    const pending = (async () => {
      const workflow = ((wifeMode || wifeModeDisabled) ? await settleWifeModeWorkflow() : undefined)
        ?? await startupWorkflowWriteRef.current?.catch(() => undefined) ?? currentWorkflow ?? await api.getWorkflow();
      const coffeeContext = startupIncomplete && !wifeMode && defaultGrinderId
        ? await startupCoffeeContext(api, workflow, null, defaultGrinderId, false) : {};
      return api.updateWorkflow(workflowWithBrewBag({ context: { ...workflow.context, ...coffeeContext } }, bag));
    })();
    bagWorkflowWriteRef.current = pending;
    try {
      const updated = await pending;
      if (bagId && updated.context?.beanBatchId !== bagId) throw new Error("Decaid did not confirm the coffee bag.");
      await rememberPresetBag(rememberFor, bagId);
      data.setWorkflow(updated);
      if (manualProfileSelectionRef.current.profileId) manualProfileSelectionRef.current.bag = bag;
      await data.refresh({ afterWrite: Boolean(currentWorkflow) });
    } catch (error) {
      if (bagWorkflowWriteRef.current === pending) startupAttempt.manualBagSelected = false;
      throw error;
    } finally {
      if (bagWorkflowWriteRef.current === pending) bagWorkflowWriteRef.current = null;
    }
  };

  const applyCombo = async (combo: Combo, entry: ComboEntry, selection = { bags: data.bags, profiles: data.profiles, profileWorkflows: data.settings.profileWorkflows }) => {
    if (comboApplyPending.current) return false;
    setComboError("");
    comboApplyPending.current = true;
    workflowPresetSelectionRef.current += 1;
    setApplyingCombo(true);
    try {
      const { available, bag, profile } = comboEntryDetails(entry, selection.bags, selection.profiles);
      if (!available) throw new Error("The bag or profile in this pairing is no longer available.");
      await Promise.all([brewProfileWriteRef.current, bagWorkflowWriteRef.current?.catch(() => undefined)]);
      const workflow = await api.getWorkflow();
      const mode = currentMachineModeRef.current;
      if (drinkWorkflowBusyRef.current || isBrewingMode(mode) || isSteamingMode(mode) || compactMachineMode(mode) === "hotwater") {
        throw new Error("Wait for the current machine activity to finish.");
      }
      if (profile) {
        if (!await applyProfileForBrew(profile, { bag, currentWorkflow: workflow, profileWorkflows: selection.profileWorkflows })) return false;
      } else if (bag) {
        await applyBrewBag(bag.id, workflow, selection.bags);
      }
      setSelectedPresetWorkflowId(undefined);
      setSelectedComboId(combo.id);
      setChoosingComboId(undefined);
      setStatus({ type: "success", message: `${combo.name} applied.` });
      setLastUseAt(Date.now());
      return true;
    } catch (error) {
      const message = `Could not apply Combo: ${errorMessage(error)}`;
      setComboError(message);
      setStatus({ type: "error", message });
      return false;
    } finally {
      comboApplyPending.current = false;
      setApplyingCombo(false);
    }
  };

  const chooseCombo = (combo: Combo) => {
    if (combo.entries.length === 1) {
      void applyCombo(combo, combo.entries[0]);
    } else {
      setComboError("");
      setChoosingComboId(combo.id);
    }
  };

  const selectDrinkWorkflow = (workflow: DrinkWorkflow) => {
    const choice = ++workflowPresetSelectionRef.current;
    startupProfileApplyRef.current.manualPresetSelected = true;
    setSelectedPresetWorkflowId(workflow.id);
    setSelectedComboId(undefined);
    setStatus({ type: "success", message: `${workflow.name} selected.` });
    const target = workflowBagTarget(workflow, data.profiles);
    if (!target || wifeMode) return Promise.resolve();
    const previous = brewProfileWriteRef.current;
    const pending = (async () => {
      await previous;
      const actual = await startupWorkflowWriteRef.current?.catch(() => undefined) ?? await api.getWorkflow();
      const bag = await resolvePresetBag(target, actual.context?.beanBatchId);
      if (choice !== workflowPresetSelectionRef.current || !bag || bag.id === actual.context?.beanBatchId) return;
      await applyBrewBag(bag.id, actual, [bag]);
    })().catch((error) => {
      if (choice === workflowPresetSelectionRef.current) setStatus({ type: "error", message: `Could not recall the Work Flow bag: ${errorMessage(error)}` });
    }).finally(() => {
      if (brewProfileWriteRef.current === pending) brewProfileWriteRef.current = null;
    });
    brewProfileWriteRef.current = pending;
    return pending;
  };

  useTabletPlans(companionApiOnTablet, data.loaded && isCompanionTablet, async ({ choice }) => {
    const canPrepare = () => !drinkWorkflowBusyRef.current && !comboApplyPending.current &&
      !brewProfileWriteRef.current && !bagWorkflowWriteRef.current && !startupWorkflowWriteRef.current &&
      !machineSleepRequestedRef.current && !brewCaptureRef.current && !softwareUpdates.firmwareBusy &&
      isIdleMode(currentMachineModeRef.current);
    if (!canPrepare() || waterLow) return;
    const machine = await api.getMachineState(3000).catch(() => null);
    if (!machine || machine.connected === false || !isIdleMode(machine.state?.state) ||
      waterRefillRequired(machine, null) || !canPrepare()) return;

    const [settings, profiles, bagLibrary] = await Promise.all([
      loadSkinSettings(companionApiOnTablet),
      companionApiOnTablet.listProfiles(),
      choice.kind === "combo" || (choice.kind === "profile" && choice.bagId) ? readBags(companionApiOnTablet) : null
    ]);
    if (!canPrepare()) return;
    const bags = bagLibrary?.bags ?? data.bags;
    const options = plannerOptions(settings, profiles);

    let name: string;
    if (choice.kind === "workflow") {
      const workflow = options.workflows.find((item) => item.id === choice.workflowId);
      if (!workflow) throw new Error("That Work Flow is no longer available in Planner.");
      const errors = validateDrinkWorkflow(workflow, new Set(profiles.map((profile) => profile.id)));
      if (errors.length) throw new Error(errors[0].message);
      await selectDrinkWorkflow(workflow);
      name = workflow.name;
    } else if (choice.kind === "combo") {
      const combo = options.combos.find((item) => item.id === choice.comboId);
      const pairing = combo?.entries.find((item) => item.id === choice.entryId);
      if (!combo || !pairing) throw new Error("That Combo pairing is no longer available in Planner.");
      if (!await applyCombo(combo, pairing, { bags, profiles, profileWorkflows: settings.profileWorkflows })) throw new Error("WorkFlow could not prepare this Combo on the tablet.");
      name = combo.name;
    } else {
      const profile = options.profiles.find((item) => item.id === choice.profileId);
      const bag = choice.bagId ? bags.find((item) => item.id === choice.bagId) : undefined;
      if (!profile || (choice.bagId && !bag)) throw new Error("The selected profile or bag is no longer available in Planner.");
      const current = await api.getWorkflow();
      if (!canPrepare()) return;
      const pending = applyProfileForBrew(profile, { bag, currentWorkflow: current, profileWorkflows: settings.profileWorkflows });
      const tracked = pending.then(() => undefined, () => undefined);
      brewProfileWriteRef.current = tracked;
      try {
        if (!await pending) throw new Error("A newer profile selection replaced this plan.");
      } finally {
        if (brewProfileWriteRef.current === tracked) brewProfileWriteRef.current = null;
      }
      setSelectedComboId(undefined);
      name = profile.profile.title?.trim() || "Profile";
    }
    const message = `${name} is ready on the tablet.`;
    setPage("brew");
    setLastUseAt(Date.now());
    setStatus({ type: "success", message });
    void data.refresh({ afterWrite: true });
    return message;
  });

  const requestScaleConnection = useCallback(async (
    options: { discoveryAttempts?: number; onDiscoveryRetry?: (attempt: number) => void; forceDiscovery?: boolean } = {}
  ): Promise<ScaleConnectionResult> => {
    const generation = sleepGenerationRef.current;
    if (scaleConnectionRequestRef.current?.generation === generation) return scaleConnectionRequestRef.current.promise;
    const isCurrent = () => startupMountedRef.current && generation === sleepGenerationRef.current &&
      !machineSleepRequestedRef.current && document.visibilityState !== "hidden" &&
      !drinkWorkflowBusyRef.current && (!currentMachineModeRef.current || isIdleMode(currentMachineModeRef.current));
    const request = enqueueDeviceConnection(async () => {
      const scaleReady = (devices: DeviceInfo[]) =>
        liveTelemetry.scaleVerificationActive ? scaleLiveConnectedRef.current : hasConnectedScale(devices);
      if (!isCurrent()) throw new Error("Scale connection is paused while the machine is busy or sleeping.");
      const version = data.appInfo?.version ?? (await api.getAppInfo().catch(() => null))?.version;
      if (!usesNativeScaleRecovery(version)) await wakeMachineIfNeeded(api, data.machineState, () => !machineSleepRequestedRef.current);
      const initialDevices = (await api.listDevices().catch(() => data.devices ?? [])).filter(isAvailableDevice);
      if (scaleReady(initialDevices)) {
        await data.refreshConnectivity();
        return { connected: true, requested: false, found: true, firstError: null };
      }

      if (usesNativeScaleRecovery(version)) {
        if (!isCurrent()) throw new Error("Scale connection paused.");
        skinLog("scale_native_recovery_started", { appVersion: version, preferredScaleId: nativePreferredScaleId ?? null });
        await scanForManagedScale(version);
        let devices = initialDevices;
        // quick=true acknowledges the request before BLE discovery/connection.
        // Observe the primary stream while the host owns selection, transport
        // choice, scan teardown and reconnect. Never issue a competing PUT.
        const deadline = Date.now() + 30_000;
        for (let attempt = 0; attempt <= 60 && Date.now() <= deadline && isCurrent(); attempt += 1) {
          if (attempt > 0) await waitForNativeUpdate(500);
          if (!isCurrent()) break;
          if (scaleReady(devices)) {
            skinLog("scale_native_primary_confirmed", { appVersion: version });
            void data.refreshConnectivity();
            return { connected: true, requested: true, found: true, firstError: null };
          }
          devices = await api.listDevices().catch(() => devices);
        }
        void data.refreshConnectivity();
        return { connected: isCurrent() && scaleReady(devices), requested: true,
          found: Boolean(nativePreferredScaleId) || devices.some(isScaleDeviceCandidate), firstError: null, pending: isCurrent(), canceled: !isCurrent() };
      }

      if (!isCurrent()) throw new Error("Scale connection paused.");
      let requested = false;
      let firstError: unknown = null;
      let refreshedDevices = initialDevices;
      const managedRecovery = appVersionAtLeast(data.appInfo?.version, MANAGED_SCALE_RECOVERY_MIN_VERSION);
      if (managedRecovery && !options.forceDiscovery) {
        try {
          const scannedDevices = await api.scanDevices({ connect: true, quick: false });
          const listedDevices = await api.listDevices().catch(() => scannedDevices);
          refreshedDevices = uniqueDevices([...listedDevices, ...scannedDevices]).filter(isAvailableDevice);
          requested = true;
          if (scaleReady(refreshedDevices)) {
            await data.refreshConnectivity();
            skinLog("scale_managed_connect_confirmed", { appVersion: data.appInfo?.version ?? null });
            return { connected: true, requested, found: true, firstError };
          }
        } catch (error) {
          firstError = error;
          skinLog("scale_managed_connect_failed", { appVersion: data.appInfo?.version ?? null, error: errorMessage(error) });
        }
      }

      let scaleDevices = refreshedDevices.filter((device) => isScaleDeviceCandidate(device) && !isR2Device(device));
      if (options.forceDiscovery || !managedRecovery || scaleDevices.length === 0) {
        const discovery = await discoverAvailableDevices(api, {
          fallbackDevices: refreshedDevices,
          predicate: (device) => isScaleDeviceCandidate(device) && !isR2Device(device),
          attempts: options.discoveryAttempts,
          onRetry: options.onDiscoveryRetry
        });
        firstError ??= discovery.firstError;
        refreshedDevices = uniqueDevices([...refreshedDevices, ...discovery.devices]).filter(isAvailableDevice);
        scaleDevices = refreshedDevices.filter((device) => isScaleDeviceCandidate(device) && !isR2Device(device));
      }

      if (scaleReady(refreshedDevices)) {
        await data.refreshConnectivity();
        return { connected: true, requested, found: true, firstError };
      }

      for (const device of scaleDevices.filter((item) => !isConnectedDevice(item) || !scaleLiveConnectedRef.current)) {
        if (!isCurrent()) break;
        try {
          await api.connectDevice(device.id);
          requested = true;
        } catch (error) {
          firstError ??= error;
          skinLog("scale_manual_connect_failed", { deviceId: device.id, error: errorMessage(error) });
          continue;
        }

        for (const delay of DEVICE_CONNECTION_VERIFY_DELAYS_MS) {
          if (delay > 0) await waitForNativeUpdate(delay);
          refreshedDevices = (await api.listDevices().catch(() => refreshedDevices)).filter(isAvailableDevice);
          if (!scaleReady(refreshedDevices)) continue;

          await data.refreshConnectivity();
          skinLog("scale_manual_connect_confirmed", { deviceId: device.id });
          return { connected: true, requested, found: true, firstError };
        }
      }

      await data.refreshConnectivity();
      return {
        connected: scaleReady(refreshedDevices),
        requested,
        found: scaleDevices.length > 0,
        firstError
      };
    });
    scaleConnectionRequestRef.current = { generation, promise: request };
    try {
      return await request;
    } finally {
      if (scaleConnectionRequestRef.current?.promise === request) scaleConnectionRequestRef.current = null;
    }
  }, [api, data.appInfo?.version, data.devices, data.machineState, data.refreshConnectivity, enqueueDeviceConnection, liveTelemetry.scaleVerificationActive, nativePreferredScaleId, scanForManagedScale]);

  useEffect(() => {
    if (!data.loaded || !machineConnected || !currentMachineMode) return;
    const wasSleeping = wasSleepingRef.current;
    wasSleepingRef.current = machineSleeping;
    if (machineSleeping && wasSleeping !== true && !machineSleepRequestedRef.current && !wakeMachinePendingRef.current) {
      // Retire the old recovery when native sleep begins. A first boot from
      // sleep keeps the initial connection policy. Delayed sleep telemetry
      // during an explicit wake belongs to that wake, not a new sleep cycle.
      sleepGenerationRef.current += 1;
    }
    // Confirmed sleep/wake transitions are handled by the shared state monitor.
    // This early guard only retires recovery as sleeping telemetry arrives.
  }, [currentMachineMode, data.loaded, machineConnected, machineSleeping]);

  useEffect(() => {
    if (!data.loaded || sleepOverlayOpen || machineSleeping || !isIdleMode(currentMachineMode)) return;
    const timer = window.setInterval(() => setScaleRecoveryTick((tick) => tick + 1), 5000);
    return () => window.clearInterval(timer);
  }, [currentMachineMode, data.loaded, machineSleeping, page]);

  useEffect(() => {
    if (!data.loaded || sleepOverlayOpen || machineSleeping) return;
    if (document.visibilityState === "hidden" || machineSleepRequestedRef.current || drinkWorkflowBusyRef.current) return;
    if (!isIdleMode(currentMachineMode)) return;
    const disconnectedScales = disconnectedScaleDevices(nativeDevices);
    const knownScales = nativeDevices.filter((device) => isScaleDeviceCandidate(device) && !isR2Device(device));
    const missingFreshScale =
      liveTelemetry.scaleVerificationActive &&
      !liveTelemetry.scaleConnected &&
      (knownScales.length > 0 || Boolean(nativePreferredScaleId));
    const preferredScaleMissing = Boolean(nativePreferredScaleId) && !hasConnectedScale(nativeDevices);
    if ((liveTelemetry.scaleVerificationActive && liveTelemetry.scaleConnected) ||
      (!missingFreshScale && !preferredScaleMissing && (disconnectedScales.length === 0 || hasConnectedScale(nativeDevices)))) {
      scaleReconnectRef.current.signature = null;
      return;
    }

    const signature = deviceIdSignature(disconnectedScales.length > 0 ? disconnectedScales : knownScales) || nativePreferredScaleId || "";
    const now = Date.now();
    const reconnectState = scaleReconnectRef.current;
    if (reconnectState.pending) return;
    if (reconnectState.signature === signature && now - reconnectState.lastAttemptAt < SCALE_RECONNECT_COOLDOWN_MS) return;

    reconnectState.signature = signature;
    reconnectState.lastAttemptAt = now;
    reconnectState.pending = true;
    void requestScaleConnection({ discoveryAttempts: 1, forceDiscovery: true })
      .catch(() => undefined)
      .finally(() => {
        scaleReconnectRef.current.pending = false;
      });
  }, [currentMachineMode, data.loaded, liveTelemetry.scaleConnected, liveTelemetry.scaleVerificationActive, machineSleeping, nativeDevices, nativePreferredScaleId, page, requestScaleConnection, scaleRecoveryTick]);

  const saveBag = async (bag: Bag) => {
    const saved = await createBag(api, bag);
    await data.refresh({ afterWrite: true });
    return saved;
  };

  const updateBag = async (bag: Bag) => {
    const existing = data.bags.find(({ id }) => id === bag.id);
    if (!existing) throw new Error("This bag is no longer available.");
    await updateStoredBag(api, bag, existing, data.batches.find(({ id }) => id === bag.id));
    await data.refresh({ afterWrite: true });
  };

  const archiveBag = async (bag: Bag) => {
    await api.updateBatch(bag.id, { archived: true });
    await data.refresh();
  };

  const loadBagBrews = useCallback(async (bagId: string, offset: number) => {
    const limit = 50;
    const page = await api.listShots({ beanBatchId: bagId, limit, offset, order: "desc" });
    const items = Array.isArray(page) ? page : page.items;
    return {
      items: items.filter((shot) => shot.workflow?.context?.beanBatchId === bagId),
      nextOffset: items.length > 0 && (Array.isArray(page) ? items.length >= limit : offset + items.length < page.total)
        ? offset + items.length : null
    };
  }, [api]);

  const loadBagPhotos = useCallback(async () => {
    const [beans, batches] = await Promise.all([api.listBeans(true), api.listAllBatches(true)]);
    const byId = new Map(beans.map((bean) => [bean.id, bean]));
    return batches.flatMap((batch) => {
      const bean = byId.get(batch.beanId);
      if (!bean) return [];
      const bag = buildBag(bean, batch);
      return bag.photo ? [bag] : [];
    });
  }, [api]);

  const loadBagGrinds = useCallback(async (bagId: string): Promise<GrindEntry[]> => {
    const stored = await api.getKv<GrindEntry[]>(SKIN_NAMESPACE, `bag-grinds-${bagId}`);
    return Array.isArray(stored) ? stored.filter((item) => item && typeof item.id === "string"
      && typeof item.timestamp === "string" && typeof item.setting === "string") : [];
  }, [api]);

  const addBagGrind = async (bagId: string, entry: GrindEntry) => {
    const key = `bag-grinds-${bagId}`;
    const append = async () => {
      const existing = await loadBagGrinds(bagId);
      const next = [entry, ...existing.filter(({ id }) => id !== entry.id)];
      await api.putKv(SKIN_NAMESPACE, key, next);
      return next;
    };
    return navigator.locks ? await navigator.locks.request(key, append) : append();
  };

  const createGrinder = async (payload: CreateGrinderPayload) => {
    await api.createGrinder(payload);
    await data.refresh();
  };

  const updateGrinder = async (id: string, payload: Partial<CreateGrinderPayload>) => {
    await api.updateGrinder(id, payload);
    await data.refresh();
  };

  const archiveGrinder = async (grinder: Grinder) => {
    await api.updateGrinder(grinder.id, { archived: true });
    await data.refresh();
  };

  const setDefaultGrinder = async (grinderId: string) => {
    const saved = await persistSettings({ ...data.settings, defaultGrinderId: grinderId, lastGrinderId: grinderId }, "Default grinder saved.");
    const grinder = data.grinders.find((entry) => entry.id === grinderId && !entry.archived);
    if (!saved || !grinder || wifeMode || !isIdleMode(currentMachineModeRef.current) || drinkWorkflowBusyRef.current) return;
    try {
      await Promise.all([startupWorkflowWriteRef.current?.catch(() => undefined), brewProfileWriteRef.current, bagWorkflowWriteRef.current?.catch(() => undefined)]);
      if (!isIdleMode(currentMachineModeRef.current) || drinkWorkflowBusyRef.current) return;
      const updated = await api.updateWorkflow({ context: { grinderId: grinder.id, grinderModel: grinder.model } });
      if (updated.context?.grinderId !== grinder.id) throw new Error("Decaid did not confirm the grinder.");
      data.setWorkflow(updated);
    } catch (error) {
      setStatus({ type: "error", message: `Could not select default grinder: ${errorMessage(error)}` });
    }
  };

  const saveReview = async (shotId: string, annotations: ShotAnnotations) => {
    try {
      const currentShot =
        (completedReviewShot?.id === shotId ? completedReviewShot : undefined) ??
        (reviewShot?.id === shotId ? reviewShot : undefined) ??
        data.shots.find((shot) => shot.id === shotId);
      const workflow = currentShot && drinkWorkflowDetailsFromShot(currentShot) ? currentShot.workflow : undefined;
      const updatedShot = await api.updateShot(shotId, { annotations, ...(workflow ? { workflow } : {}) });
      if (completedReviewShot?.id === shotId) setCompletedReviewShot((current) => mergeReviewShot(current, updatedShot));
      await data.refresh();
      setStatus({ type: "success", message: workflow ? "Work Flow review saved." : "Review saved." });
    } catch (error) {
      setStatus({ type: "error", message: `Could not save review: ${errorMessage(error)}` });
    }
  };

  const saveReviewShotBag = async (shotId: string, bagId: string) => {
    try {
      const bag = data.bags.find((item) => item.id === bagId);
      const currentShot =
        (completedReviewShot?.id === shotId ? completedReviewShot : undefined) ??
        (reviewShot?.id === shotId ? reviewShot : undefined) ??
        data.shots.find((item) => item.id === shotId);
      const context = { ...(currentShot?.workflow.context ?? {}) };

      if (bagId) {
        context.beanBatchId = bagId;
        context.coffeeName = bag?.bean;
        context.coffeeRoaster = bag?.roaster;
      } else {
        delete context.beanBatchId;
        delete context.coffeeName;
        delete context.coffeeRoaster;
      }

      const workflow: Workflow = {
        ...(currentShot?.workflow ?? {}),
        context
      };
      const updatedShot = await api.updateShot(shotId, { workflow });
      if (lastPresetBagShotRef.current?.shotId === shotId) {
        await rememberPresetBag(lastPresetBagShotRef.current.target, bagId);
      }
      setCompletedReviewShot((current) => (current?.id === shotId ? { ...current, workflow: updatedShot.workflow ?? workflow } : current));
      await data.refresh();
    } catch (error) {
      setStatus({ type: "error", message: `Could not save review bag: ${errorMessage(error)}` });
      throw error;
    }
  };

  const openHistoryShotReview = async (shot: ShotRecord) => {
    setStatus(null);
    autoReadR2ShotIdRef.current = null;
    setAutoReadR2ShotId(null);

    let reviewShot = shot;

    if ((shot.measurements?.length ?? 0) === 0) {
      try {
        reviewShot = await api.getShot(shot.id);
      } catch (error) {
        setStatus({ type: "error", message: `Could not load shot: ${errorMessage(error)}` });
      }
    }

    setCompletedReviewShot(reviewShot);
    setLastCompletedProfileId(selectedProfileIdFromWorkflow(reviewShot.workflow, data.profiles));
    setPage("review");
  };

  const uploadReviewToVisualizer = async () => {
    if (!reviewShot) return;
    try {
      await uploadShotToVisualizer({ baseUrl: apiBaseUrl() }, await api.getShot(reviewShot.id));
      setStatus({ type: "success", message: "Shot uploaded to Visualizer." });
    } catch (error) {
      setStatus({ type: "error", message: `Could not upload to Visualizer: ${errorMessage(error)}` });
    }
  };

  const startSteam = async () => {
    try {
      await api.requestMachineState("steam");
      setStatus({ type: "success", message: "Steam started." });
      return true;
    } catch (error) {
      setStatus({ type: "error", message: `Could not start steam: ${errorMessage(error)}` });
      return false;
    }
  };

  const stopSteam = async () => {
    try {
      await api.requestMachineState("idle");
      setStatus({ type: "success", message: "Steam stopped." });
    } catch (error) {
      setStatus({ type: "error", message: `Could not stop steam: ${errorMessage(error)}` });
    }
  };

  const changeSteamFlow = async (flow: number) => {
    const request = ++steamFlowRequestRef.current;
    const isLatest = () => request === steamFlowRequestRef.current;
    setPendingSteamFlow(flow);
    try {
      // The machine setting applies at once, even while steaming. The workflow
      // keeps the choice, because Decaid applies it again after a reconnect.
      await api.updateMachineSettings({ steamFlow: flow });
      if (!isLatest()) return;
      const updated = await api.updateWorkflow({ steamSettings: { flow } });
      if (isLatest()) data.setWorkflow(updated);
    } catch (error) {
      if (isLatest()) setStatus({ type: "error", message: `Could not change steam power: ${errorMessage(error)}` });
    } finally {
      if (isLatest()) setPendingSteamFlow(undefined);
    }
  };

  const toggleSteam = async () => {
    if (steamActive || steamCountdown.armed) {
      steamCountdown.disarm();
      await stopSteam();
      return;
    }
    steamCountdown.arm();
    if (!(await startSteam())) steamCountdown.disarm();
  };

  const reconnectR2ForMeasurement = async (sensorId: string): Promise<string> => {
    return enqueueDeviceConnection(async () => {
      if (machineSleepRequestedRef.current) throw new Error("R2 recovery paused while the machine is sleeping.");
      const scannedDevices = await api.scanDevices({ connect: false, quick: false }).catch(() => [] as DeviceInfo[]);
      const listedDevices = await api.listDevices().catch(() => data.devices ?? []);
      const r2Devices = uniqueDevices([...scannedDevices, ...listedDevices]).filter(
        (device) => isR2Device(device) || isConfiguredR2Device(device, sensorId) || isConfiguredR2Device(device, data.settings.r2SensorId)
      );
      const reconnectIds = new Set([sensorId, ...r2Devices.map((device) => device.id)]);
      for (const deviceId of reconnectIds) {
        if (machineSleepRequestedRef.current) throw new Error("R2 recovery paused while the machine is sleeping.");
        await api.connectDevice(deviceId).catch(() => undefined);
      }

      await waitForNativeUpdate(750);
      const sensor = await findR2SensorWithRetry(api, data.sensors);
      const nextSensorId = sensor?.id ?? sensorId;
      if (sensor?.id && data.settings.r2SensorId !== sensor.id) {
        await Promise.resolve(data.persistSettings({ ...data.settings, r2SensorId: sensor.id })).catch(() => undefined);
      }
      await data.refresh();
      return nextSensorId;
    });
  };

  const readR2 = async () => {
    let sensorId = r2Sensor?.id ?? connectedR2Device?.id;
    if (!connectedR2Device || !sensorId) {
      skinLog("r2_measurement_skipped", { reason: "not_connected", configuredSensorId: data.settings.r2SensorId });
      return null;
    }

    try {
      let result;
      try {
        result = await executeR2Measurement(api, sensorId);
      } catch (error) {
        if (!r2MeasurementNeedsReconnect(errorMessage(error))) throw error;
        sensorId = await reconnectR2ForMeasurement(sensorId);
        result = await executeR2Measurement(api, sensorId);
      }

      if (result.status === "error") {
        if (r2MeasurementNeedsReconnect(result.message ?? "")) {
          sensorId = await reconnectR2ForMeasurement(sensorId);
          result = await executeR2Measurement(api, sensorId);
        }
      }

      if (result.status === "error") {
        skinLog("r2_measurement_failed", { sensorId, error: result.message ?? "Measurement command failed." });
        return null;
      }

      const tds = extractR2Tds(result.result);
      if (tds === null) {
        skinLog("r2_measurement_failed", { sensorId, error: "R2 did not return a TDS reading." });
        return null;
      }
      if (data.settings.r2SensorId !== sensorId) {
        await Promise.resolve(data.persistSettings({ ...data.settings, r2SensorId: sensorId })).catch(() => undefined);
      }
      return tds;
    } catch (error) {
      skinLog("r2_measurement_failed", { sensorId, error: errorMessage(error) });
      return null;
    }
  };

  const applyScreensaverDisplay = useCallback(async (isCurrent: () => boolean) => {
    const brightness = screensaverBrightnessValue(data.settings.screensaverBrightness);
    if (!isCurrent()) return;
    await api.releaseWakeLock().catch((error) => {
      skinLog("screensaver_wakelock_release_failed", { error: errorMessage(error) });
    });

    let lastError: unknown = null;
    for (const delay of DISPLAY_BRIGHTNESS_VERIFY_DELAYS_MS) {
      if (delay > 0) await waitForNativeUpdate(delay);
      if (!isCurrent()) return;
      try {
        const display = await api.setDisplayBrightness(brightness);
        const requestedBrightness = display.requestedBrightness ?? display.brightness;
        skinLog("screensaver_brightness_applied", {
          configuredBrightness: brightness,
          requestedBrightness,
          appliedBrightness: display.brightness,
          supported: display.platformSupported?.brightness
        });
        if (requestedBrightness === brightness || display.platformSupported?.brightness === false) return;
      } catch (error) {
        lastError = error;
      }
    }

    skinLog("screensaver_brightness_unconfirmed", {
      configuredBrightness: brightness,
      error: lastError ? errorMessage(lastError) : undefined
    });
  }, [api, data.settings.screensaverBrightness]);

  const sleepMachine = useCallback(async (confirmedSleepState?: MachineState) => {
    if (softwareUpdates.firmwareBusy) return;
    if (sleepCommandRef.current) return;
    const generation = ++sleepGenerationRef.current;
    const isCurrent = () => startupMountedRef.current && sleepGenerationRef.current === generation;
    machineSleepRequestedRef.current = true;
    sleepConfirmedRef.current = false;
    wakeMachinePendingRef.current = false;
    setSleepPending(true);
    setSleepStatus("pending");
    setSleepOverlayOpen(true);
    setBrowsingWhileAsleep(false);
    browsingWhileAsleepRef.current = false;
    if (confirmedSleepState) {
      // Apple Home already put the machine to sleep. Mirror that confirmed
      // state in the skin without issuing a second machine command.
      sleepConfirmedRef.current = true;
      setFastMachineState(confirmedSleepState);
      setSleepStatus("confirmed");
      setSleepPending(false);
      sleepDisplayRef.current = applyScreensaverDisplay(isCurrent);
      return;
    }
    // Send the machine command before optional display APIs; dimming must not
    // delay or prevent the heater sleep request.
    const command = api.sleepMachine();
    sleepCommandRef.current = command;
    let confirmed = false;
    try {
      await command;
      for (const delay of [0, 250, 750, 1500, 2500]) {
        if (delay) await waitForNativeUpdate(delay);
        if (!isCurrent()) return;
        const state = await api.getMachineState(3000).catch(() => null);
        if (!isCurrent()) return;
        if (state) setFastMachineState(state);
        if (state?.connected !== false && isSleepingMachine(state)) {
          confirmed = true;
          break;
        }
      }
      if (isCurrent()) setSleepStatus(confirmed ? "confirmed" : "failed");
    } catch (error) {
      skinLog("machine_sleep_request_failed", { error: errorMessage(error) });
      // A lost HTTP response can still mean the command reached the machine.
      const state = await api.getMachineState(3000).catch(() => null);
      if (isCurrent()) {
        if (state) setFastMachineState(state);
        confirmed = Boolean(state && state.connected !== false && isSleepingMachine(state));
        setSleepStatus(confirmed ? "confirmed" : "failed");
      }
    } finally {
      if (sleepCommandRef.current === command) sleepCommandRef.current = null;
      if (isCurrent()) {
        sleepConfirmedRef.current = confirmed;
        setSleepPending(false);
        sleepDisplayRef.current = applyScreensaverDisplay(isCurrent);
      }
    }
  }, [api, applyScreensaverDisplay, softwareUpdates.firmwareBusy]);

  useEffect(() => {
    sleepMachineRef.current = sleepMachine;
  }, [sleepMachine]);

  const wakeScreen = useCallback(async (confirmedAwakeState?: MachineState) => {
    const generation = ++sleepGenerationRef.current;
    const isCurrent = () => startupMountedRef.current && sleepGenerationRef.current === generation;
    setSleepPending(false);
    machineSleepRequestedRef.current = false;
    sleepConfirmedRef.current = false;
    const pendingSleep = sleepCommandRef.current;
    const now = Date.now();
    wakeMachinePendingRef.current = true;
    startupPreferencesRef.current.wifeMode = savedWifeMode;
    startupPreferencesRef.current.wifeModeDisabled = data.settings.wifeMode?.enabled === false;
    startupPreferencesRef.current.usualProfileId = savedStartupPreset ? savedStartupPreset.profileId : data.settings.startupProfileId;
    setSessionStartupPreset(savedStartupPreset ?? null);
    setSessionWifeMode(savedWifeMode);
    resetStartupProfileApply(true, savedWifeMode);
    autoSleepPendingRef.current = false;
    lastUseAtRef.current = now;
    lastUseStateAtRef.current = now;
    setLastUseAt(now);
    // Waking from the app underneath keeps the page the user is on.
    if (!browsingWhileAsleepRef.current) setPage(savedWifeMode?.openingScreen ?? "brew");
    setSleepOverlayOpen(false);
    setBrowsingWhileAsleep(false);
    browsingWhileAsleepRef.current = false;
    setStatus(null);
    // An earlier sleep command must settle before sending wake.
    await pendingSleep?.catch(() => undefined);
    if (!isCurrent()) return;
    // Display restoration runs independently of the machine/profile boot path.
    void (async () => {
      await sleepDisplayRef.current;
      if (!isCurrent()) return;
      await api.setDisplayBrightness(savedWifeMode?.awakeBrightness ?? 100).catch(() => undefined);
      if (isCurrent() && data.settings.keepScreenAwake !== false) {
        await api.requestWakeLock().catch(() => undefined);
      }
    })();
    try {
      // Home Assistant already woke the machine. Restore the skin without
      // sending another idle command that could interrupt a newer operation.
      const state = confirmedAwakeState ?? await wakeMachineIfNeeded(api, data.machineState, isCurrent);
      if (!isCurrent()) return;
      if (state) setFastMachineState(state);
    } finally {
      if (isCurrent()) {
        wakeMachinePendingRef.current = false;
        setStartupApplyTick((tick) => tick + 1);
      }
    }
    if (isCurrent()) {
      const recoverDevices = startupConnectRef.current;
      // A skin loaded while the machine slept has not run initial discovery.
      // Claim that first scan here so the startup effect cannot duplicate it.
      startupConnectRef.current = true;
      await runStartupRecovery({ recoverDevices });
    }
  }, [api, data.machineState, data.settings.keepScreenAwake, data.settings.wifeMode?.enabled, data.settings.startupProfileId,
    resetStartupProfileApply, runStartupRecovery, savedWifeMode, savedStartupPreset]);

  const browseWhileAsleep = useCallback(() => {
    browsingWhileAsleepRef.current = true;
    setBrowsingWhileAsleep(true);
    machineSleepRequestedRef.current = false;
    setSleepOverlayOpen(false);
    const now = Date.now();
    lastUseAtRef.current = now;
    setLastUseAt(now);
    const generation = sleepGenerationRef.current;
    const previousDisplay = sleepDisplayRef.current;
    const isCurrent = () => startupMountedRef.current && browsingWhileAsleepRef.current && generation === sleepGenerationRef.current;
    sleepDisplayRef.current = (async () => {
      await previousDisplay;
      if (!isCurrent()) return;
      await api.setDisplayBrightness(savedWifeMode?.awakeBrightness ?? 100).catch(() => undefined);
      if (isCurrent() && data.settings.keepScreenAwake !== false) await api.requestWakeLock().catch(() => undefined);
    })();
  }, [api, data.settings.keepScreenAwake, savedWifeMode]);

  const returnToSleepOverlay = useCallback(() => {
    if (!browsingWhileAsleepRef.current) return;
    browsingWhileAsleepRef.current = false;
    setBrowsingWhileAsleep(false);
    machineSleepRequestedRef.current = true;
    setSleepOverlayOpen(true);
    const generation = sleepGenerationRef.current;
    const previousDisplay = sleepDisplayRef.current;
    sleepDisplayRef.current = (async () => {
      await previousDisplay;
      await applyScreensaverDisplay(() => startupMountedRef.current && machineSleepRequestedRef.current &&
        generation === sleepGenerationRef.current);
    })();
  }, [applyScreensaverDisplay]);

  useEffect(() => {
    if (!browsingWhileAsleep) return;
    let timer: number;
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(returnToSleepOverlay, BROWSE_WHILE_ASLEEP_IDLE_MS);
    };
    restart();
    const activity = ["pointerdown", "touchstart", "keydown", "wheel"] as const;
    for (const event of activity) window.addEventListener(event, restart, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const event of activity) window.removeEventListener(event, restart, true);
    };
  }, [browsingWhileAsleep, returnToSleepOverlay]);

  useEffect(() => {
    if (!data.loaded || sleepPending) return;
    const screenSleeping = sleepOverlayOpen;
    const generation = sleepGenerationRef.current;
    let cancelled = false;
    let checking = false;
    const isCurrent = () => !cancelled && startupMountedRef.current &&
      !wakeMachinePendingRef.current && machineSleepRequestedRef.current === screenSleeping &&
      sleepGenerationRef.current === generation;
    const check = async () => {
      if (checking || !isCurrent()) return;
      checking = true;
      try {
        const state = await api.getMachineState(3000).catch(() => null);
        if (!isCurrent()) return;
        const sleeping = Boolean(state && state.connected !== false && isSleepingMachine(state));
        // A failed or disconnected read does not prove the machine woke.
        if (!sleeping && state && state.connected !== false && state.state?.state &&
            (browsingWhileAsleepRef.current || (screenSleeping && sleepConfirmedRef.current))) {
          void wakeScreen(state).catch((error) => {
            skinLog("external_wake_recovery_failed", { error: errorMessage(error) });
          });
          return;
        }
        if (!screenSleeping) {
          if (sleeping && state && !browsingWhileAsleepRef.current) void sleepMachine(state).catch((error) => {
            skinLog("external_sleep_recovery_failed", { error: errorMessage(error) });
          });
          return;
        }
        if (sleeping) sleepConfirmedRef.current = true;
        if (state) setFastMachineState(state);
        setSleepStatus(sleeping ? "confirmed" : "failed");
      } finally {
        checking = false;
      }
    };
    const requestCheck = () => { void check(); };
    const handleVisibilityChange = () => { if (document.visibilityState !== "hidden") requestCheck(); };
    // Check promptly on live mode changes or WebView resume. Polling also
    // detects Apple Home sleep and Home Assistant wake without telemetry.
    requestCheck();
    const timer = window.setInterval(requestCheck, 5000);
    window.addEventListener("focus", requestCheck);
    window.addEventListener("pageshow", requestCheck);
    window.addEventListener("online", requestCheck);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", requestCheck);
      window.removeEventListener("pageshow", requestCheck);
      window.removeEventListener("online", requestCheck);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [api, data.loaded, sleepOverlayOpen, sleepPending, liveMachineState?.state, sleepMachine, wakeScreen]);

  useEffect(() => {
    if (!data.loaded || sleepOverlayOpen || !machineConnected || softwareUpdates.firmwareBusy) return;
    if (isBrewingMode(currentMachineMode) || isSleepingMode(currentMachineMode)) return;

    const autoSleepMinutes = data.settings.autoSleepMinutes;
    if (!autoSleepMinutes) return;

    const idleLimitMs = autoSleepMinutes * 60_000;
    const checkIdle = () => {
      if (autoSleepPendingRef.current) return;
      if (Date.now() - lastUseAtRef.current >= idleLimitMs) {
        const sleep = sleepMachineRef.current;
        if (!sleep) return;
        autoSleepPendingRef.current = true;
        void sleep().finally(() => {
          autoSleepPendingRef.current = false;
        });
      }
    };

    checkIdle();
    const timer = window.setInterval(checkIdle, autoSleepCheckIntervalMs(idleLimitMs));
    return () => window.clearInterval(timer);
  }, [currentMachineMode, data.loaded, data.settings.autoSleepMinutes, machineConnected, page, softwareUpdates.firmwareBusy]);

  const forceScaleConnection = async () => {
    skinLog("scale_manual_scan_started");
    try {
      const result = await requestScaleConnection({
        discoveryAttempts: MANUAL_DEVICE_DISCOVERY_ATTEMPTS,
        onDiscoveryRetry: () => skinLog("scale_manual_scan_retry"),
        forceDiscovery: true
      });
      if (result.canceled) return;
      if (result.connected) {
        skinLog("scale_connection_succeeded");
        return;
      }

      if (result.pending) {
        skinLog("scale_connection_pending");
        return;
      }

      if (!result.found) {
        if (result.firstError) throw result.firstError;
        skinLog("scale_manual_scan_not_found");
        return;
      }

      if (result.firstError) throw result.firstError;
      skinLog("scale_connection_unconfirmed", { requested: result.requested });
    } catch (error) {
      skinLog("scale_connection_failed", { error: errorMessage(error) });
    }
  };

  const tareScaleWithFollowUp = async () => {
    const nextTareAt = Date.now() + SCALE_SECOND_TARE_DELAY_MS;
    await api.tareScale();
    await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, nextTareAt - Date.now())));
    if (!startupMountedRef.current || !manualScaleRetareAllowedRef.current ||
        drinkWorkflowBusyRef.current || machineSleepRequestedRef.current) return;
    await api.tareScale().catch((error) => {
      skinLog("scale_second_tare_failed", { error: errorMessage(error) });
    });
  };

  const tareScaleFromIndicator = async () => {
    setExpandedStatusId(null);
    skinLog("scale_tare_started");
    try {
      await tareScaleWithFollowUp();
      await data.refreshConnectivity();
      skinLog("scale_tare_succeeded");
    } catch (error) {
      skinLog("scale_tare_from_indicator_failed", { error: errorMessage(error) });
      if (error instanceof ReaPrimeApiError && error.status === 400 && error.message.includes("block_tare_during_shot")) {
        skinLog("scale_tare_blocked", { reason: "block_tare_during_shot" });
        return;
      }
      try {
        const result = await requestScaleConnection({
          discoveryAttempts: MANUAL_DEVICE_DISCOVERY_ATTEMPTS,
          onDiscoveryRetry: () => skinLog("scale_manual_scan_retry"),
          forceDiscovery: true
        });
        if (result.canceled) return;
        if (result.connected) {
          await tareScaleWithFollowUp();
          await data.refreshConnectivity();
          skinLog("scale_tare_succeeded", { recovered: true });
          return;
        }
        if (result.pending) {
          skinLog("scale_connection_pending", { action: "tare" });
          return;
        }
        if (result.requested || result.found) {
          skinLog("scale_connection_unconfirmed", {
            action: "tare", requested: result.requested,
            error: result.firstError ? errorMessage(result.firstError) : undefined
          });
          return;
        }
      } catch (connectError) {
        skinLog("scale_tare_recovery_failed", { error: errorMessage(connectError) });
        return;
      }
      skinLog("scale_tare_recovery_not_found", { error: errorMessage(error) });
    }
  };

  const toggleStatusPopover = (nextStatus: TopStatusIndicator) => {
    if (nextStatus.id === "scale") {
      setExpandedStatusId(null);
      if (nextStatus.connected) {
        void tareScaleFromIndicator();
      } else {
        void forceScaleConnection();
      }
      return;
    }
    if (nextStatus.id === "r2") {
      setExpandedStatusId(null);
      if (!r2RefreshBusy) void refreshR2Sensor({ forceConfiguredConnect: true });
      return;
    }
    setExpandedStatusId((current) => (current === nextStatus.id ? null : nextStatus.id));
  };

  const editingSlot = editingSlotIndex === null ? undefined : presetSlots[editingSlotIndex];
  const choosingCombo = data.settings.combos.find(({ id }) => id === choosingComboId);
  const choosingStartupCombo = choosingStartupPresetIndex === undefined ? undefined
    : data.settings.combos.find(({ id }) => id === presetSlots[choosingStartupPresetIndex]?.comboId);

  const toggleMenuCollapsed = async () => {
    await persistSettings({ ...data.settings, menuCollapsed: !data.settings.menuCollapsed });
  };

  const toggleFullscreen = async () => {
    try {
      if (currentFullscreenElement()) {
        await exitAppFullscreen();
      } else {
        await requestAppFullscreen();
      }
      setFullscreen(Boolean(currentFullscreenElement()));
    } catch (error) {
      setStatus({ type: "error", message: `Could not toggle fullscreen: ${errorMessage(error)}` });
    }
  };

  useEffect(() => {
    if (page === "live" || sleepOverlayOpen) setMoreOpen(false);
  }, [page]);

  useLayoutEffect(() => {
    if (!moreOpen) return;
    const trigger = moreTriggerRef.current;
    const panel = morePanelRef.current;
    if (!trigger || !panel) return;

    const placePanel = () => {
      const bounds = trigger.getBoundingClientRect();
      const narrow = window.innerWidth <= 760;
      const centerX = bounds.left + bounds.width / 2;
      const margin = 12;
      const panelWidth = panel.offsetWidth;
      const panelHeight = panel.offsetHeight;
      const toolbarBottom = panel.closest("main")?.querySelector(".top-status-bar")?.getBoundingClientRect().bottom ?? 0;
      const proposedLeft = narrow ? centerX - panelWidth / 2 : bounds.right + 18;
      const proposedTop = narrow ? bounds.top - panelHeight - 10 : bounds.top - 6;
      const left = Math.max(margin, Math.min(window.innerWidth - panelWidth - margin, proposedLeft));
      const top = Math.max(toolbarBottom + 8, Math.min(window.innerHeight - panelHeight - margin, proposedTop));
      const origin = narrow ? `${centerX - left}px 100%` : `0 ${bounds.top + bounds.height / 2 - top}px`;
      panel.style.setProperty("--menu-left", `${left}px`);
      panel.style.setProperty("--menu-top", `${top}px`);
      panel.style.setProperty("--menu-origin", origin);
    };
    placePanel();
    window.addEventListener("resize", placePanel);
    return () => window.removeEventListener("resize", placePanel);
  }, [moreOpen, moreMenuIds.length]);

  const grindMemoryEnabled = data.settings.rememberGrindPerBagProfile === true;
  const grindBagId = displayWorkflow.context?.beanBatchId;
  const grindProfileKey = profileKeyForWorkflow(displayWorkflow, data.profiles);
  const grindHistoryRef = useRef({ shots: data.shots, profiles: data.profiles });
  grindHistoryRef.current = { shots: data.shots, profiles: data.profiles };
  const grindEditRevisionRef = useRef(0);
  useEffect(() => {
    if (!grindMemoryEnabled || !data.shotsLoaded) return;
    let cancelled = false;
    const editRevision = grindEditRevisionRef.current;
    const isCurrent = () => !cancelled && editRevision === grindEditRevisionRef.current;
    const restoreGrind = async () => {
      // Wait for optimistic profile selection and bag changes to reach Decaid.
      await Promise.all([brewProfileWriteRef.current, bagWorkflowWriteRef.current, startupWorkflowWriteRef.current]);
      if (!isCurrent()) return;
      const workflow = await api.getWorkflow();
      const { shots, profiles } = grindHistoryRef.current;
      if (!isCurrent() || workflow.context?.beanBatchId !== grindBagId ||
        profileKeyForWorkflow(workflow, profiles) !== grindProfileKey) return;
      const remembered = lastGrindForBagAndProfile(shots, grindBagId, grindProfileKey) ?? "";
      if ((workflow.context?.grinderSetting ?? "") === remembered) return;
      const updated = await api.updateWorkflow({ context: { grinderSetting: remembered } });
      if (isCurrent()) data.setWorkflow(updated);
    };
    void restoreGrind().catch((error) => {
      if (isCurrent()) setStatus({ type: "error", message: `Could not set grind: ${errorMessage(error)}` });
    });
    return () => { cancelled = true; };
  }, [api, data.setWorkflow, data.shotsLoaded, grindMemoryEnabled, grindBagId, grindProfileKey]);
  const changeGrind = async (grinderSetting: string) => {
    grindEditRevisionRef.current += 1;
    const updated = await api.updateWorkflow({ context: { grinderSetting } });
    data.setWorkflow(updated);
  };

  if (sleepOverlayOpen) {
    return (
      <ScreensaverPage
        title={data.settings.skinTitle}
        brightness={screensaverBrightnessValue(data.settings.screensaverBrightness)}
        sleepStatus={sleepStatus}
        onRetrySleep={() => void sleepMachine()}
        onBrowse={() => void browseWhileAsleep()}
        onWake={() => void wakeScreen()}
      />
    );
  }

  const openLatestReview = () => {
    if (!reviewPending && latestShot && reviewShot?.id !== latestShot.id) void openHistoryShotReview(latestShot);
    else setPage("review");
  };
  const currentShotSamples = showLivePage && !preparingBrew && (holdingCompletedBrewOnLivePage || isBrewingMode(currentMachineMode)) ? liveTelemetry.measurements : [];
  const firstLiveSample = currentShotSamples[0];
  const liveSample = currentShotSamples[currentShotSamples.length - 1];
  const shotStarted = firstLiveSample ? machineTimestampMs(firstLiveSample) : null;
  const scaleReadAt = liveSample ? scaleTimestampMs(liveSample) : null;
  const hasCurrentScaleReading = Boolean(liveSample?.scale) && (scaleReadAt === null || shotStarted === null || scaleReadAt >= shotStarted);
  const currentShotWeight = hasCurrentScaleReading ? liveSample?.scale?.weight : undefined;
  const liveStationShot = showLivePage && !preparingBrew && (brewingCoffee || holdingCompletedBrewOnLivePage) ? {
    state: brewingCoffee ? "brewing" as const : "finishing" as const,
    elapsed: shotWindowDurationSeconds(currentShotSamples),
    measurements: currentShotSamples,
    target: positiveNumber(data.workflow.context?.targetYield ?? activeProfile?.profile.target_weight ?? data.workflow.profile?.target_weight) ?? null,
    weight: (scaleConnectedForShot || holdingCompletedBrewOnLivePage) && typeof currentShotWeight === "number" && Number.isFinite(currentShotWeight)
      ? Math.max(0, currentShotWeight) : null,
    pouring: brewingCoffee && ((currentMachineSubstate ?? liveSample?.machine?.state?.substate)?.toLowerCase() === "pouring" ||
      (scaleConnectedForShot && hasCurrentScaleReading && (liveSample?.scale?.weightFlow ?? 0) > 0.15))
  } : undefined;
  const liveBag = liveStationShot || preparingBrew ? data.bags.find((bag) => bag.id === data.workflow.context?.beanBatchId) : undefined;
  const primaryPage = page === "live" ? "brew" : page === "history" ? "review" : page;
  const navigateFromMenu = (item: MainMenuItemId) => {
    setMoreOpen(false);
    if (item === "settings") setSettingsUpdateNavigation(0);
    if (item === "review") openLatestReview();
    else setPage(item === "brew" && showLivePage ? "live" : item);
  };
  const openSkinUpdates = () => {
    setMoreOpen(false);
    setSettingsUpdateNavigation((value) => value + 1);
    setPage("settings");
    if (softwareUpdates.skinAvailable && !skinUpdateBlocked) void softwareUpdates.installSkin();
  };
  const notifications = <div className="status-toasts">
    {status && <NotificationPopup tone={status.type === "error" ? "error" : undefined} onDismiss={() => setStatus(null)}>
      {status.message}
    </NotificationPopup>}
    {data.error && <NotificationPopup key={data.error} tone="error" timeoutSeconds={notificationDurationSeconds}>{data.error}</NotificationPopup>}
    {page === "brew" && !data.loaded && <NotificationPopup>
      <strong>Loading presets…</strong><span>Connecting to your saved workflow.</span>
    </NotificationPopup>}
    {softwareUpdates.firmwareBusy && page !== "settings" && <NotificationPopup actions={
      <button type="button" className="ghost-button compact-button" onClick={() => setPage("settings")}>View update</button>
    }>Machine firmware update in progress. Keep the machine and tablet powered on.</NotificationPopup>}
    {(page === "brew" || page === "review") && loadedFlowTest && data.workflow.profile?.title === flowTestProfile(loadedFlowTest.test).title && (
      <NotificationPopup actions={
        <button type="button" className="ghost-button compact-button" disabled={!isIdleMode(currentMachineMode)}
          onClick={() => void restoreFlowTest().catch((error) => setStatus({ type: "error", message: errorMessage(error) }))}>
          Restore previous profile
        </button>
      }>Flow calibration test loaded</NotificationPopup>
    )}
    {showScaleDisconnectionAlerts && (scaleStartPrompt || showScalelessShotPrompt) && <NotificationPopup tone="error" actions={<>
      <button type="button" className="primary-button compact-button" disabled={stoppingScalelessShot}
        onClick={continueWithoutScale}>Continue without scale</button>
      <button type="button" className="ghost-button compact-button" disabled={stoppingScalelessShot}
        onClick={() => void (scaleStartPrompt ? cancelDrinkWorkflow() : stopScalelessShot())}>
        {scaleStartPrompt ? "Cancel Work Flow" : stoppingScalelessShot ? "Stopping shot…" : "Stop shot"}
      </button>
    </>}>
      <strong>{liveTelemetry.shotLifecycle?.scaleLost ? "Scale connection lost" : "Scale is not connected"}</strong>
      <span>{scaleStartPrompt ? "This profile uses the scale. Start without weight-based stops?"
        : "The shot is running. Continue without weight-based stops?"}</span>
    </NotificationPopup>}
    {showScaleDisconnectionAlerts && (page === "brew" || page === "live") && showScaleAbort && (
      <NotificationPopup key={blockedScaleKey} tone="error" timeoutSeconds={notificationDurationSeconds}
        onDismiss={() => setDismissedScaleAbort(blockedScaleKey)} actions={
          <button type="button" className="ghost-button compact-button" onClick={() => void forceScaleConnection()}>Connect scale</button>
        }>
        <strong>Decaid blocked this shot without a scale</strong><span>Connect the scale and start again.</span>
      </NotificationPopup>
    )}
    {showScaleDisconnectionAlerts && page === "brew" && data.loaded && !brewingCoffee && !scaleAvailable && !showScaleAbort && !scaleStartPrompt && selectedWorkflowNeedsScale && (
      <NotificationPopup timeoutSeconds={notificationDurationSeconds} actions={
        <button type="button" className="ghost-button compact-button" onClick={() => void forceScaleConnection()}>Connect scale</button>
      }>
        <strong>Scale is not connected</strong><span>This profile uses the scale for weight-based stops.</span>
      </NotificationPopup>
    )}
  </div>;

  const navIconSize = 20;
  const theme = activeSkinTheme(data.settings);
  const backgroundColor = skinBackgroundColor(data.settings);
  const shellStyle = {
    "--skin-bg": theme.background,
    "--skin-background-glow": `${backgroundColor}55`,
    "--skin-background-wash": `${backgroundColor}26`,
    "--skin-surface": theme.surface,
    "--skin-panel": theme.panel,
    "--skin-border": theme.border,
    "--skin-text": theme.text,
    "--skin-muted": theme.muted,
    "--skin-accent": theme.accent,
    "--skin-accent-alt": theme.accentAlt,
    ...(data.settings.notificationColor ? {
      "--notification-bg": data.settings.notificationColor,
      "--notification-text": notificationTextColor(data.settings.notificationColor)
    } : {}),
    fontSize: `${data.settings.skinFontScale}%`
  } as CSSProperties;

  const steamFlow = pendingSteamFlow ?? data.workflow.steamSettings?.flow;
  // The sidebar collapses while a shot pulls when that setting is on. This does not change the saved preference.
  const menuCollapsed = data.settings.menuCollapsed || (data.settings.autoCollapseMenuWhenPulling === true && brewingCoffee);
  return (
    <main className={menuCollapsed ? "app-shell apple-skin menu-collapsed" : "app-shell apple-skin"} style={shellStyle}>
      {!editingSlot && notifications}
      <SteamPopup visible={page !== "steam" && steamActive} appearance={data.settings.brewHome}
        flowing={steamFlowing} timing={steamTiming} timers={steamTimers} countdown={steamCountdown}
        steamFlow={steamFlow} onSteamFlow={(flow) => void changeSteamFlow(flow)}
        onOpenSteam={() => navigateFromMenu("steam")} />
      {waterLow && waterRefillVisible && !waterRefillAcknowledged && !waterRefillAlertSuppressed && (
        <WaterRefillOverlay detail={waterLowDetail} onConfirm={confirmWaterRefill} />
      )}
      <TopStatusBar
        indicators={topStatusIndicators}
        expandedStatusId={expandedStatusId}
        machineSummary={topMachineSummary}
        onStatusPress={toggleStatusPopover}
      >
        {page === "brew" && savedWifeMode && <button type="button" className="ghost-button compact-button wife-mode-shortcut"
          title={savedWifeMode.buttonLabel ?? DEFAULT_WIFE_MODE_LABEL} disabled={wifeModeApplyBlocked || applyingWifeMode}
          aria-busy={applyingWifeMode} onClick={applySavedWifeMode}>
          {savedWifeMode.buttonLabel ?? DEFAULT_WIFE_MODE_LABEL}
        </button>}
        {browsingWhileAsleep ? (
          <button
            type="button"
            className="sleep-button"
            aria-label="Wake machine"
            title="Wake machine"
            onClick={() => void wakeScreen()}
          >
            <Power size={17} />
            <span>Wake</span>
          </button>
        ) : (
          <button
            type="button"
            className="sleep-button"
            aria-label="Sleep machine"
            title={machineConnected ? "Sleep machine" : "Machine is not connected"}
            disabled={!machineConnected || sleepPending || drinkWorkflowBusyRef.current || softwareUpdates.firmwareBusy}
            onClick={() => void sleepMachine()}
          >
            <Moon size={17} />
            <span>{sleepPending ? "Sleeping" : "Sleep"}</span>
          </button>
        )}
        <button
          type="button"
          className="sleep-button fullscreen-button"
          aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          title={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={() => void toggleFullscreen()}
        >
          {fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
      </TopStatusBar>
      <nav className="side-nav" aria-label="Workflow navigation">
        <button
          type="button"
          className="menu-brand"
          aria-label="WorkFlow menu"
          aria-expanded={!menuCollapsed}
          title={menuCollapsed ? "Expand menu" : "Collapse menu"}
          onClick={() => void toggleMenuCollapsed()}
        >
          <span className="menu-brand-mark" aria-hidden="true"><Coffee size={15} /></span>
          <span className="menu-brand-full">WorkFlow</span>
          <span className="menu-brand-short">WF</span>
        </button>
        {primaryMenuIds.map((itemId) => {
          const { icon: Icon, label } = navById[itemId];
          return <button type="button" key={itemId} aria-current={primaryPage === itemId ? "page" : undefined}
            aria-label={label} className={primaryPage === itemId ? "nav-button active" : "nav-button"}
            onClick={() => navigateFromMenu(itemId)}>
            <Icon size={navIconSize} aria-hidden="true" /><span>{label}</span>
          </button>;
        })}
        {moreMenuIds.length > 0 && <button type="button" className={moreMenuIds.some((item) => item === primaryPage) ? "nav-button active" : "nav-button"}
          aria-label="More" aria-expanded={moreOpen} aria-controls="workflow-more" ref={moreTriggerRef}
          onKeyDown={(event) => { if (event.key === "Escape") setMoreOpen(false); }}
          onClick={() => setMoreOpen((open) => !open)}>
          <Ellipsis size={navIconSize} aria-hidden="true" /><span>More</span>
        </button>}
        {(!menuCollapsed || softwareUpdates.skinAvailable || softwareUpdates.skinInstalledVersion) && (
          <button type="button" className={`menu-version-footer ${softwareUpdates.skinAvailable || softwareUpdates.skinInstalledVersion ? "update-available" : "latest"}`}
            aria-label={softwareUpdates.skinAvailable ? `Skin version, update available to v${softwareUpdates.skinLatest?.version}` : "Skin version"} title={softwareUpdates.skinAvailable ? `Update available: v${softwareUpdates.skinLatest?.version}` : "WorkFlow updates and release notes"}
            onClick={openSkinUpdates}>
            <span>{versionLabel(menuSkinVersion)}{softwareUpdates.skinAvailable && <span className="skin-update-dot" aria-hidden="true" />}</span>
            {softwareUpdates.skinBusy ? <strong>Updating…</strong> : softwareUpdates.skinInstalledVersion ? <strong>Reload to finish</strong> :
              softwareUpdates.skinAvailable ? <strong>Update v{softwareUpdates.skinLatest?.version}</strong> : null}
          </button>
        )}
      </nav>
      {moreMenuIds.length > 0 && <div className="workflow-more-overlay" data-open={moreOpen} aria-hidden={!moreOpen} onClick={(event) => {
        if (event.target === event.currentTarget) {
          setMoreOpen(false);
          moreTriggerRef.current?.focus();
        }
      }} onKeyDown={(event) => {
        if (event.key === "Escape") {
          setMoreOpen(false);
          moreTriggerRef.current?.focus();
        }
      }}>
        <section id="workflow-more" className="workflow-more-panel" aria-label="More destinations" ref={morePanelRef}>
          <h2>More</h2>
          {moreMenuIds.map((itemId) => {
            const { icon: Icon, label } = navById[itemId];
            return <button type="button" key={itemId} className={primaryPage === itemId ? "nav-button active" : "nav-button"}
              aria-current={primaryPage === itemId ? "page" : undefined} tabIndex={moreOpen ? undefined : -1} onClick={() => navigateFromMenu(itemId)}>
              <Icon size={20} aria-hidden="true" /><span>{label}</span>
            </button>;
          })}
        </section>
      </div>}
      <section className={`page-surface${page === "brew" || page === "live" ? " brew-home-surface" : ""}`}>
        {page !== "bags" && page !== "community" && <h1 className="visually-hidden">{navById[primaryPage].label}</h1>}
        {(page === "review" || page === "history") && <div className="shots-switch" role="group" aria-label="Shots view">
          <button type="button" className="ghost-button compact-button" aria-pressed={page === "review"} onClick={openLatestReview}>Latest</button>
          <button type="button" className="ghost-button compact-button" aria-pressed={page === "history"} onClick={() => setPage("history")}>History</button>
        </div>}
        {page === "brew" && data.loaded && (
          <BrewPage
            workflow={displayWorkflow}
            profiles={data.profiles}
            bags={data.bags}
            shots={data.shots}
            settings={data.settings}
            grindSetting={grindMemoryEnabled ? {
              value: displayWorkflow.context?.grinderSetting ?? "",
              onChange: (grind) => void changeGrind(grind).catch((error) => setStatus({ type: "error", message: `Could not set grind: ${errorMessage(error)}` }))
            } : undefined}
            steamFlowing={steamFlowing}
            gaugeModel={brewGaugeModel}
            drinkWorkflows={data.settings.drinkWorkflows}
            selectedDrinkWorkflowId={selectedPresetWorkflowId}
            selectedComboId={activeComboId}
            onToggleStartupPreset={toggleStartupPreset}
            startupPresetSaving={startupPresetSaving}
            applyingCombo={applyingCombo}
            drinkWorkflowBusy={drinkWorkflowBusy}
            onSelectCombo={chooseCombo}
            onApplyProfile={selectBrewProfile}
            onSelectDrinkWorkflow={selectDrinkWorkflow}
            onActivateDrinkWorkflow={(workflow) => {
              void startDrinkWorkflow(workflow);
            }}
            onEditSlot={(index) => {
              setStatus(null);
              const slot = presetSlots[index];
              setPresetEditorMode(slot?.comboId ? "combo" : slot?.drinkWorkflowId ? "workflow" : "profile");
              setEditingSlotIndex(index);
            }}
            bagHistory={{ loadBrews: loadBagBrews, loadGrinds: loadBagGrinds, addGrind: addBagGrind, loadShot: loadShotRecord }}
            loadShot={loadShotRecord}
            onOpenShot={(shot) => void openHistoryShotReview(shot)}
            onHomeEditorError={(message) => setStatus((current) => message ? { type: "error", message, source: "home-editor" }
              : current?.source === "home-editor" ? null : current)}
            onSaveHome={async (brewHome) => {
              try { await data.persistSettings({ ...data.settings, brewHome }); }
              catch (error) {
                setStatus({ type: "error", message: `Could not save home: ${errorMessage(error)}` });
                throw error;
              }
            }}
            onUpdateRecipe={async ({ dose, yield: targetYield, temperature: enteredTemperature }) => {
              const temperature = enteredTemperature === undefined ? undefined : Math.round(enteredTemperature * 10) / 10;
              setStatus(null);
              try {
                if (!dose || dose <= 0 || !Number.isFinite(dose) || !targetYield || targetYield <= 0 || !Number.isFinite(targetYield)) throw new Error("Enter a positive dose and yield before saving.");
                const pendingProfile = brewProfileWriteRef.current;
                await pendingProfile;
                const workflow = ((wifeMode || wifeModeDisabled) ? await settleWifeModeWorkflow() : undefined)
                  ?? (pendingProfile ? await api.getWorkflow() : displayWorkflow);
                const profileId = selectedProfileIdFromWorkflow(workflow, data.profiles);
                if (!profileId) throw new Error("Select a profile before saving its recipe.");
                const profile = data.profiles.find(({ id }) => id === profileId)?.profile;
                const previousRecipe = data.settings.profileWorkflows[profileId]?.brewRecipe;
                const temperatureChanged = profile !== undefined && temperature !== brewTemperature(workflow.profile);
                if (temperatureChanged && (temperature === undefined || temperature < 20 || temperature > 105)) throw new Error("Enter a temperature from 20 to 105 °C before saving.");
                const temperatureOffset = temperatureChanged ? temperatureOffsetFor(profile, temperature!) : previousRecipe?.temperatureOffset;
                const updated = await api.updateWorkflow({
                  ...(temperatureChanged ? { profile: profileWithTemperatureOffset(profile, temperatureOffset) } : {}),
                  context: { ...workflow.context, targetDoseWeight: dose, targetYield }
                });
                if (temperatureChanged && brewTemperature(updated.profile) !== temperature) throw new Error("The app has not confirmed the new temperature. Try saving again.");
                if (updated.context?.targetDoseWeight !== dose || updated.context?.targetYield !== targetYield) throw new Error("The app has not confirmed the new dose and yield. Try saving again.");
                data.setWorkflow({ ...workflow, ...updated });
                await data.persistSettings({
                  ...data.settings,
                  profileWorkflows: {
                    ...data.settings.profileWorkflows,
                    [profileId]: { ...profileWorkflowFor(data.settings, profileId), brewRecipe: { dose, yield: targetYield, ...(temperatureOffset ? { temperatureOffset } : {}) } }
                  }
                });
                setStatus({ type: "success", message: "Recipe saved for this profile." });
              } catch (error) {
                setStatus({ type: "error", message: `Could not save recipe: ${errorMessage(error)}` });
                throw error;
              }
            }}
            onSelectBag={applyingCombo ? undefined : async (bagId) => {
              if (comboApplyPending.current) return;
              try {
                const selection = ++workflowPresetSelectionRef.current;
                await brewProfileWriteRef.current;
                if (selection !== workflowPresetSelectionRef.current) return;
                const target = currentPresetBagTargetRef.current;
                await applyBrewBag(bagId, undefined, data.bags, target);
              } catch (error) {
                setStatus({ type: "error", message: `Could not change bag: ${errorMessage(error)}` });
              }
            }}
          />
        )}
        {page === "workflows" && (
          <WorkflowsPage
            workflows={data.settings.drinkWorkflows}
            profiles={data.profiles}
            run={drinkWorkflowRun}
            onSave={saveDrinkWorkflow}
            onDelete={deleteDrinkWorkflow}
            onStart={startDrinkWorkflow}
            onCancel={cancelDrinkWorkflow}
          />
        )}
        {page === "combos" && data.loaded && <CombosPage combos={data.settings.combos} bags={data.bags}
          profiles={data.profiles} onSave={saveCombo} onDelete={deleteCombo} />}
        {showLivePage && <LivePage
          workflow={data.workflow}
          activeProfile={activeProfile}
          latestShot={liveStationShot || preparingBrew ? null : reviewShot ?? latestShot}
          liveMeasurements={preparingBrew ? [] : liveStationShot?.measurements ?? liveTelemetry.measurements}
          scaleSnapshot={liveTelemetry.scaleSnapshot}
          preparation={preparingBrew ? {
            groupTemperature: topLiveMachine?.groupTemperature,
            targetTemperature: topLiveMachine?.targetGroupTemperature,
            scaleConnected: scaleAvailable,
            message: preparingWorkflowBrew ? drinkWorkflowRun.message : undefined
          } : undefined}
          drinkWorkflowRun={workflowLiveVisible ? drinkWorkflowRun : undefined}
          drinkWorkflowProfiles={data.profiles}
          onCancelDrinkWorkflow={cancelDrinkWorkflow}
          brewGauges={brewingCoffee && !preparingBrew ? data.settings.brewHome : undefined}
          gaugeModel={brewGaugeModel}
          station={<BrewStation appearance={data.settings.brewHome} shot={liveStationShot} preparing={preparingBrew} bag={liveBag} steamFlowing={steamFlowing}
            profileTitle={activeProfile?.profile.title ?? data.workflow.profile?.title} />}
        />}
        {page === "review" &&
          (reviewShot ? (
            <ReviewPage
              key={reviewShot.id}
              shot={reviewShot}
              pending={reviewPending}
              previousShots={data.shots}
              onSaveAnnotations={saveReview}
              onSaveShotBag={saveReviewShotBag}
              onUploadVisualizer={uploadReviewToVisualizer}
              r2Sensor={r2Sensor}
              r2Available={r2Available}
              onReadR2={readR2}
              autoReadR2={autoReadR2ShotId === reviewShot.id}
              autoReadR2DelaySeconds={data.settings.r2MeasureDelaySeconds}
              grinders={data.grinders ?? []}
              defaultGrinderId={data.settings.defaultGrinderId ?? data.settings.lastGrinderId}
              bags={data.bags}
              bagSort={data.settings.bagSort}
              requiredBagFields={data.settings.requiredBagFields}
              onCreateBag={saveBag}
              onLoadShot={reviewPending ? undefined : (shotId) => api.getShot(shotId)}
              onRecommendShot={recommendHistoryShot}
            />
          ) : (
            <div className="panel wide">
              <h2>Shot Review</h2>
              <p className="muted">Pull a shot to unlock post-shot review.</p>
            </div>
          ))}
        {page === "steam" && (
          <SteamPage
            profileTitle={activeProfile?.profile.title ?? data.workflow.profile?.title ?? "Milk profile"}
            timers={steamTimers}
            onReview={() => setPage("review")}
            countdown={steamCountdown}
            onToggleSteam={() => void toggleSteam()}
            onUpdateTimers={(steamTimers) => {
              if (steamProfileId) void updateProfileWorkflow(steamProfileId, { ...activeProfileWorkflow, steamTimers });
              else void persistSettings({ ...data.settings, defaultSteamTimers: steamTimers });
            }}
            steamActive={steamActive}
            steamFlowing={steamFlowing}
            steamFlow={steamFlow}
            onSteamFlow={(flow) => void changeSteamFlow(flow)}
            station={<BrewStation appearance={data.settings.brewHome} label="Steam station" steamFlowing={steamFlowing} steamTiming={steamTiming} />}
            steamHistory={data.steams ?? []}
          />
        )}
        {page === "bags" && (
          <BagsPage
            bags={data.bags}
            bagSort={data.settings.bagSort}
            requiredBagFields={data.settings.requiredBagFields}
            onSaveBag={saveBag}
            onUpdateBag={updateBag}
            onArchiveBag={archiveBag}
            loadBrews={loadBagBrews}
            loadGrinds={loadBagGrinds}
            addGrind={addBagGrind}
            openShot={(shot) => void openHistoryShotReview(shot)}
            loadSavedPhotos={loadBagPhotos}
            shots={data.shots}
          />
        )}
        {page === "grinders" && (
          <GrindersPage
            grinders={data.grinders ?? []}
            defaultGrinderId={data.settings.defaultGrinderId ?? data.settings.lastGrinderId}
            onSetDefaultGrinder={setDefaultGrinder}
            onCreateGrinder={createGrinder}
            onUpdateGrinder={updateGrinder}
            onArchiveGrinder={archiveGrinder}
          />
        )}
        {page === "profiles" && (
          <ProfilesPage
            profiles={data.profiles}
            settings={data.settings}
            onToggleReview={toggleReview}
            onSetStartupProfile={setStartupProfile}
            onSetProfileShown={setProfileShown}
            onUpdateProfileWorkflow={updateProfileWorkflow}
            onSaveFlowCalibration={saveProfileFlowCalibration}
            onSaveProfile={saveProfile}
            onCreateProfile={createProfile}
            onLoadProfileVersions={(profileId) => api.getProfileLineage(profileId)}
            grinderDose={{
              api,
              devices: data.devices ?? [],
              supported: Boolean(data.plugins?.some((plugin) => plugin.id === "atom65.reaplugin" && plugin.loaded !== false && plugin.api?.some((endpoint) => endpoint.id === "profile-settings")))
            }}
          />
        )}
        {page === "history" && <HistoryPage shots={data.shots} bags={data.bags} onOpenShot={(shot) => void openHistoryShotReview(shot)} onRecommendShot={recommendHistoryShot} />}
        {page === "community" && (
          <CommunityPage
            recommendations={communityRecommendations}
            loading={communityLoading}
            error={communityError}
            bags={data.bags}
            profiles={data.profiles}
            grinders={data.grinders ?? []}
            shots={data.shots}
            downloaded={downloadedCommunityProfiles}
            uploaded={uploadedCommunityProfiles}
            userRatings={communityUserRatings}
            submittedBy={publicNameFromDecentAccount(decentAccount) ?? communityDisplayName}
            submittedByLocked={Boolean(publicNameFromDecentAccount(decentAccount))}
            manualDisplayName={communityDisplayName}
            onManualDisplayNameChange={setCommunityDisplayName}
            onRefresh={refreshCommunity}
            onLoadDetails={loadCommunityRecommendationDetails}
            onDownload={downloadCommunityProfile}
            onRateRecommendation={rateCommunityRecommendation}
            onUpload={uploadCommunityProfile}
            onEditUpload={editCommunityUpload}
            onDeleteUpload={deleteCommunityUpload}
            initialDraft={communityInitialDraft}
            onInitialDraftApplied={clearCommunityInitialDraft}
          />
        )}
        {page === "settings" && (
          <SettingsPage
            key={settingsUpdateNavigation}
            usageReporting={usageReporting}
            tabletAddress={data.appInfo?.localIp}
            updatesPanel={<UpdatesPanel updates={softwareUpdates} skinBlocked={skinUpdateBlocked} />}
            listPlugins={listInstalledPlugins}
            initialSection={settingsUpdateNavigation || softwareUpdates.firmwareBusy || softwareUpdates.skinBusy ? "updates" : "machine"}
            settings={data.settings}
            profiles={data.profiles}
            bags={data.bags}
            grinders={data.grinders}
            r2Sensor={r2Sensor}
            displayState={data.displayState}
            machineSettings={data.machineSettings}
            advancedMachineSettings={data.advancedMachineSettings}
            flowCalibrationPanel={<FlowCalibrationSettings profiles={data.profiles}
              overrides={Object.fromEntries(Object.entries(data.settings.profileWorkflows).map(([id, workflow]) => [id, workflow.flowMultiplier]))}
              loadedTest={loadedFlowTest} read={() => flowCalibration.read()} saveDefault={(value) => flowCalibration.saveDefault(value)}
              saveProfile={saveProfileFlowCalibration} loadTest={loadFlowTest} restoreTest={restoreFlowTest} readTest={readFlowTest}
              applyCorrection={applyFlowTestCorrection} />}
            r2RefreshBusy={r2RefreshBusy}
            onRefreshR2={refreshR2Sensor}
            onSaveMachineSettings={saveMachineSettings}
            onResetMachineSettings={resetMachineSettings}
            onUpdateSettings={(next) => void saveAppSettings(next)}
          />
        )}
        {editingSlot && (
          <div className="preset-editor" role="dialog" aria-modal="true" aria-labelledby="preset-editor-title">
            {notifications}
            <div className="preset-editor-panel">
              <div className="form-header">
                <div>
                  <span className="eyebrow">Preset Slot</span>
                  <h2 id="preset-editor-title">Edit {editingSlot.label} preset</h2>
                </div>
                <button type="button" className="ghost-button" onClick={() => setEditingSlotIndex(null)}>
                  Cancel
                </button>
              </div>
              <div className="preset-source-tabs" role="tablist" aria-label="Preset type">
                <button
                  type="button"
                  role="tab"
                  aria-selected={presetEditorMode === "profile"}
                  className={presetEditorMode === "profile" ? "active" : ""}
                  onClick={() => setPresetEditorMode("profile")}
                >
                  Profile
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={presetEditorMode === "workflow"}
                  className={presetEditorMode === "workflow" ? "active" : ""}
                  onClick={() => setPresetEditorMode("workflow")}
                >
                  Work Flow
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={presetEditorMode === "combo"}
                  className={presetEditorMode === "combo" ? "active" : ""}
                  onClick={() => setPresetEditorMode("combo")}
                >
                  Combo
                </button>
              </div>
              {presetEditorMode === "profile" && (
                <div className="profile-picker" aria-label={`Choose a profile for ${editingSlot.label}`}>
                  {shownProfiles.length === 0 && <p className="muted">No profiles are shown. Enable profiles from the Profiles page.</p>}
                  {shownProfiles.length > 0 && presetPickerProfiles.length === 0 && (
                    <p className="muted">All shown profiles are already assigned to other presets.</p>
                  )}
                  {presetPickerProfiles.map((profile) => (
                    <button
                      key={profile.id}
                      type="button"
                      className="list-row"
                      aria-label={`Use ${profile.profile.title ?? profile.id}`}
                      onClick={() => {
                        void assignPresetProfile(profile);
                      }}
                    >
                      <strong>{profile.profile.title ?? profile.id}</strong>
                      <span>{profile.id === editingSlot.profileId ? "Current profile" : "Use this profile"}</span>
                    </button>
                  ))}
                </div>
              )}
              {presetEditorMode === "workflow" && (
                <div className="profile-picker" aria-label={`Choose a Work Flow for ${editingSlot.label}`}>
                  {data.settings.drinkWorkflows.length === 0 && <p className="muted">No saved Work Flows.</p>}
                  {data.settings.drinkWorkflows.length > 0 && presetPickerDrinkWorkflows.length === 0 && (
                    <p className="muted">All saved Work Flows are already assigned to other presets.</p>
                  )}
                  {presetPickerDrinkWorkflows.map((workflow) => (
                    <button
                      key={workflow.id}
                      type="button"
                      className="list-row"
                      aria-label={`Use Work Flow ${workflow.name}`}
                      onClick={() => {
                        void assignPresetDrinkWorkflow(workflow);
                      }}
                    >
                      <strong>{workflow.name}</strong>
                      <span>{workflow.id === editingSlot.drinkWorkflowId ? "Current Work Flow" : workflow.steps.map((step) => drinkWorkflowStepLabel(step)).join(" / ")}</span>
                    </button>
                  ))}
                </div>
              )}
              {presetEditorMode === "combo" && (
                <div className="profile-picker" aria-label={`Choose a Combo for ${editingSlot.label}`}>
                  {data.settings.combos.map((combo) => (
                    <button key={combo.id} type="button" className="list-row" aria-label={`Use Combo ${combo.name}`}
                      onClick={() => void assignPresetCombo(combo)}>
                      <strong>{combo.name}</strong>
                      <span>{combo.id === editingSlot.comboId ? "Current Combo" :
                        `${combo.entries.length} ${combo.entries.length === 1 ? "pairing" : "pairings"}`}</span>
                    </button>
                  ))}
                  {!data.settings.combos.length && <p className="muted">Create a Combo from the main menu first.</p>}
                </div>
              )}
            </div>
          </div>
        )}
        {choosingCombo && <ComboChoiceDialog combo={choosingCombo} bags={data.bags} profiles={data.profiles}
          busy={applyingCombo} error={comboError} onChoose={(entry) => void applyCombo(choosingCombo, entry)}
          onClose={() => setChoosingComboId(undefined)} />}
        {choosingStartupCombo && choosingStartupPresetIndex !== undefined && <ComboChoiceDialog combo={choosingStartupCombo}
          title={`Startup pairing for ${choosingStartupCombo.name}`} bags={data.bags} profiles={data.profiles}
          busy={startupPresetSaving} error={startupPresetError}
          onChoose={(entry) => chooseStartupComboPairing(choosingStartupPresetIndex, choosingStartupCombo, entry)}
          onClose={() => setChoosingStartupPresetIndex(undefined)} />}
      </section>
    </main>
  );
}
