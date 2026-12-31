import { normalizeBrewHome, type BrewHomeSettings } from "../lib/brewHome";
import { normalizeDrinkWorkflows, type DrinkWorkflow } from "../lib/drinkWorkflows";
import { flowMultiplier } from "../lib/flowCalibration";
import { BAG_FIELDS, DEFAULT_BAG_SORT, normalizeBagSort, type BagSort, type RequiredBagField } from "../lib/bags";
import { normalizeCombos, type Combo } from "../lib/combos";

export interface PresetSlot {
  label: string;
  profileId?: string;
  drinkWorkflowId?: string;
  comboId?: string;
}

/** The saved target is tied to a slot and, for a Combo, one concrete pairing. */
export interface StartupPreset {
  slotIndex: number;
  profileId?: string;
  drinkWorkflowId?: string;
  comboId?: string;
  bagId?: string;
}

export type SteamTimers = Record<string, number>;

export interface BrewRecipe {
  dose: number;
  yield: number;
  /** Degrees added to every step of the profile, so the profile itself stays unchanged. */
  temperatureOffset?: number;
}

export interface ProfileWorkflowSettings {
  milkBased: boolean;
  steamTimers: SteamTimers;
  brewRecipe?: BrewRecipe;
  flowMultiplier?: number;
}

export type SkinThemeId = "default" | "slate" | "ruby";
export type EditableSkinThemeId = Exclude<SkinThemeId, "default">;
export type TopStatusIndicatorId = "machine" | "wifi" | "scale" | "water" | "r2" | "state" | "temperature" | "pressure" | "flow";

export interface SkinThemePalette {
  name: string;
  background: string;
  surface: string;
  panel: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentAlt: string;
}

export const DEFAULT_MAIN_MENU_ITEMS = ["brew", "workflows", "live", "review", "steam", "bags", "profiles", "combos", "grinders", "history", "community", "settings"] as const;
export type MainMenuItemId = (typeof DEFAULT_MAIN_MENU_ITEMS)[number];
export type NavigationItemId = Exclude<MainMenuItemId, "live" | "history">;
export type MenuLayout = { main: NavigationItemId[]; more: NavigationItemId[] };

function isNavigationItem(item: string): item is NavigationItemId {
  return isMainMenuItemId(item) && item !== "live" && item !== "history";
}

export const NAVIGATION_ITEMS = DEFAULT_MAIN_MENU_ITEMS.filter(isNavigationItem);
const DEFAULT_PRIMARY_MENU = ["brew", "steam", "review", "combos"] as const satisfies readonly NavigationItemId[];

export const MAIN_MENU_ITEM_LABELS: Record<MainMenuItemId, string> = {
  brew: "Brew",
  workflows: "Work Flows",
  live: "Live",
  review: "Shots",
  steam: "Steam",
  bags: "Bags",
  profiles: "Profiles",
  combos: "Combos",
  grinders: "Grinders",
  community: "Community",
  history: "History",
  settings: "Settings"
};

export const DEFAULT_WIFE_MODE_LABEL = "Wifey";
export const MAX_WIFE_MODE_LABEL_LENGTH = 24;

export interface WifeModeSettings {
  enabled: boolean;
  buttonLabel?: string;
  profileId?: string;
  bagId?: string;
  grinderId?: string;
  grindSetting?: string;
  dose?: number;
  yield?: number;
  awakeBrightness?: number;
  openingScreen?: "brew" | "steam";
}

export interface SkinSettings {
  brewHome: BrewHomeSettings;
  presetSlots: PresetSlot[];
  presetSlotCount: number;
  defaultReviewEnabled: boolean;
  reviewEnabledByProfile: Record<string, boolean>;
  skinTitle: string;
  menuCollapsed: boolean;
  /** Collapse the sidebar while a shot is pulling; it expands again when the shot ends. */
  autoCollapseMenuWhenPulling?: boolean;
  /** Open Brew instead of Review when a shot finishes. */
  returnToBrewAfterShot?: boolean;
  mainMenuItems: MainMenuItemId[];
  hiddenMainMenuItemIds: MainMenuItemId[];
  menuLayout: MenuLayout;
  startupProfileId?: string;
  startupPreset?: StartupPreset;
  wifeMode?: WifeModeSettings;
  r2SensorId?: string;
  shownProfileIds: string[];
  profileWorkflows: Record<string, ProfileWorkflowSettings>;
  defaultSteamTimers?: SteamTimers;
  flowCalibrationUsed?: boolean;
  drinkWorkflows: DrinkWorkflow[];
  combos: Combo[];
  lastBeanBatchId?: string;
  lastGrinderId?: string;
  defaultGrinderId?: string;
  preferredEyMin?: number;
  preferredEyMax?: number;
  keepScreenAwake?: boolean;
  screensaverBrightness?: number;
  autoSleepMinutes: number;
  /** Show the grind next to the current bag and reuse each bag and profile's last grind. */
  rememberGrindPerBagProfile?: boolean;
  r2MeasureDelaySeconds: number;
  communityApiBaseUrl: string;
  skinFontScale: number;
  skinBackgroundColor?: string;
  skinThemeId: SkinThemeId;
  customSkinThemes: Record<EditableSkinThemeId, SkinThemePalette>;
  topStatusIndicatorIds: TopStatusIndicatorId[];
  showScaleDisconnectionAlerts: boolean;
  notificationDurationSeconds: number;
  notificationColor?: string;
  bagSort: BagSort;
  requiredBagFields?: RequiredBagField[];
}

export const DEFAULT_NOTIFICATION_DURATION_SECONDS = 20;
export const MAX_NOTIFICATION_DURATION_SECONDS = Math.floor(2_147_483_647 / 1000);
export const DEFAULT_NOTIFICATION_COLOR = "#162328";

export const SKIN_NAMESPACE = "workflow-skin";
export const SETTINGS_KEY = "settings";
export const DEFAULT_COMMUNITY_API_BASE_URL = "https://workflow-skin-community.sabotage1.workers.dev";
export const MIN_PRESET_SLOT_COUNT = 1;
export const MAX_PRESET_SLOT_COUNT = 8;
export const DEFAULT_AUTO_SLEEP_MINUTES = 30;
export const MAX_AUTO_SLEEP_MINUTES = 240;
export const DEFAULT_R2_MEASURE_DELAY_SECONDS = 20;
export const MAX_R2_MEASURE_DELAY_SECONDS = 3600;
export const MAX_STEAM_TIMERS = 4;
export const MIN_SKIN_FONT_SCALE = 85;
export const MAX_SKIN_FONT_SCALE = 125;
export const EDITABLE_SKIN_THEME_IDS = ["slate", "ruby"] as const satisfies readonly EditableSkinThemeId[];
export const DEFAULT_TOP_STATUS_INDICATORS: TopStatusIndicatorId[] = ["machine", "wifi", "scale", "water", "r2", "state", "temperature"];
export const TOP_STATUS_INDICATOR_LABELS: Record<TopStatusIndicatorId, string> = {
  machine: "Machine",
  wifi: "WiFi",
  scale: "Scale",
  water: "Water",
  r2: "R2",
  state: "State",
  temperature: "Temperature",
  pressure: "Pressure",
  flow: "Flow"
};

export const DEFAULT_SKIN_BACKGROUND_COLOR = "#4b91f0";

export const DEFAULT_SKIN_THEMES: Record<SkinThemeId, SkinThemePalette> = {
  default: {
    name: "WorkFlow Dark",
    background: "#181614",
    surface: "#292521",
    panel: "#211e1b",
    border: "#493f37",
    text: "#fff7ed",
    muted: "#c5b9ad",
    accent: "#f0b989",
    accentAlt: "#a4d3bc"
  },
  slate: {
    name: "Slate Citrus",
    background: "#101417",
    surface: "#151d20",
    panel: "#1a2327",
    border: "#34404a",
    text: "#f7f4ee",
    muted: "#aeb7bd",
    accent: "#5fb8d1",
    accentAlt: "#efb75e"
  },
  ruby: {
    name: "Ruby Mint",
    background: "#171315",
    surface: "#201719",
    panel: "#261d20",
    border: "#47343a",
    text: "#f9f3f5",
    muted: "#b8a8ae",
    accent: "#82d9b0",
    accentAlt: "#f09a7a"
  }
};

const DEFAULT_PRESET_SLOTS: PresetSlot[] = [
  { label: "Light" },
  { label: "Sweet" },
  { label: "Turbo" },
  { label: "Classic" }
];

export const DEFAULT_STEAM_TIMERS: SteamTimers = { small: 20, medium: 30, large: 40 };

function clonePresetSlots(slots: PresetSlot[]): PresetSlot[] {
  return slots.map((slot) => ({ ...slot }));
}

function cloneSteamTimers(timers: SteamTimers): SteamTimers {
  return { ...timers };
}

export function createDefaultSkinSettings(): SkinSettings {
  return {
    brewHome: normalizeBrewHome(undefined),
    presetSlots: clonePresetSlots(DEFAULT_PRESET_SLOTS),
    presetSlotCount: DEFAULT_PRESET_SLOTS.length,
    defaultReviewEnabled: true,
    reviewEnabledByProfile: {},
    skinTitle: "WorkFlow",
    menuCollapsed: false,
    autoCollapseMenuWhenPulling: false,
    mainMenuItems: [...DEFAULT_MAIN_MENU_ITEMS],
    hiddenMainMenuItemIds: [],
    menuLayout: defaultMenuLayout([...DEFAULT_MAIN_MENU_ITEMS]),
    keepScreenAwake: true,
    screensaverBrightness: 8,
    autoSleepMinutes: DEFAULT_AUTO_SLEEP_MINUTES,
    rememberGrindPerBagProfile: false,
    r2MeasureDelaySeconds: DEFAULT_R2_MEASURE_DELAY_SECONDS,
    communityApiBaseUrl: DEFAULT_COMMUNITY_API_BASE_URL,
    skinFontScale: 100,
    skinThemeId: "default",
    customSkinThemes: {
      slate: { ...DEFAULT_SKIN_THEMES.slate },
      ruby: { ...DEFAULT_SKIN_THEMES.ruby }
    },
    topStatusIndicatorIds: [...DEFAULT_TOP_STATUS_INDICATORS],
    showScaleDisconnectionAlerts: true,
    notificationDurationSeconds: DEFAULT_NOTIFICATION_DURATION_SECONDS,
    bagSort: DEFAULT_BAG_SORT,
    shownProfileIds: [],
    profileWorkflows: {},
    drinkWorkflows: [],
    combos: []
  };
}

export const defaultSkinSettings: SkinSettings = createDefaultSkinSettings();

export interface KvApi {
  getKv<T>(namespace: string, key: string): Promise<T | null>;
  putKv(namespace: string, key: string, value: unknown): Promise<unknown>;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizePresetSlots(value: unknown): PresetSlot[] {
  if (!Array.isArray(value)) return clonePresetSlots(DEFAULT_PRESET_SLOTS);

  const slots: PresetSlot[] = [];
  for (const slot of value) {
    if (!isPlainRecord(slot) || typeof slot.label !== "string") return clonePresetSlots(DEFAULT_PRESET_SLOTS);
    if (slot.profileId !== undefined && typeof slot.profileId !== "string") return clonePresetSlots(DEFAULT_PRESET_SLOTS);
    if (slot.drinkWorkflowId !== undefined && typeof slot.drinkWorkflowId !== "string") return clonePresetSlots(DEFAULT_PRESET_SLOTS);
    if (typeof slot.comboId === "string" && slot.comboId.trim()) {
      slots.push({ label: slot.label, comboId: slot.comboId.trim() });
    } else if (typeof slot.drinkWorkflowId === "string" && slot.drinkWorkflowId.trim()) {
      slots.push({ label: slot.label, drinkWorkflowId: slot.drinkWorkflowId.trim() });
    } else if (typeof slot.profileId === "string" && slot.profileId.trim()) {
      slots.push({ label: slot.label, profileId: slot.profileId.trim() });
    } else {
      slots.push({ label: slot.label });
    }
  }

  return slots;
}

function normalizeReviewEnabledByProfile(value: unknown): Record<string, boolean> {
  if (!isPlainRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, enabled]) => typeof enabled === "boolean")) as Record<string, boolean>;
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())));
}

function isMainMenuItemId(value: string): value is MainMenuItemId {
  return (DEFAULT_MAIN_MENU_ITEMS as readonly string[]).includes(value);
}

export function mainMenuItemsForSettings(settings: Pick<SkinSettings, "mainMenuItems"> | { mainMenuItems?: unknown }): MainMenuItemId[] {
  if (!Array.isArray(settings.mainMenuItems)) return [...DEFAULT_MAIN_MENU_ITEMS];

  const ordered: MainMenuItemId[] = [];
  for (const item of settings.mainMenuItems) {
    if (typeof item !== "string" || !isMainMenuItemId(item) || ordered.includes(item)) continue;
    ordered.push(item);
  }

  for (const item of DEFAULT_MAIN_MENU_ITEMS) {
    if (!ordered.includes(item)) ordered.push(item);
  }

  const pinned = ordered.filter((item) => item !== "community" && item !== "settings");
  return [...pinned, "community", "settings"];
}

export function hiddenMainMenuItemIdsForSettings(settings: Pick<SkinSettings, "hiddenMainMenuItemIds"> | { hiddenMainMenuItemIds?: unknown }): MainMenuItemId[] {
  const hidden = normalizeStringList(settings.hiddenMainMenuItemIds).filter(
    (item): item is MainMenuItemId => isMainMenuItemId(item) && item !== "settings"
  );
  return Array.from(new Set(hidden));
}

export function visibleMainMenuItems(settings: Pick<SkinSettings, "mainMenuItems" | "hiddenMainMenuItemIds">): MainMenuItemId[] {
  const hidden = new Set(hiddenMainMenuItemIdsForSettings(settings));
  return mainMenuItemsForSettings(settings).filter((item) => item === "settings" || !hidden.has(item));
}

function defaultMenuLayout(visible: MainMenuItemId[]): MenuLayout {
  const main: NavigationItemId[] = DEFAULT_PRIMARY_MENU.filter((item) => visible.includes(item));
  const more = visible.filter(isNavigationItem).filter((item) => !main.includes(item));
  return { main, more };
}

function normalizeMenuLayout(value: unknown, visible: MainMenuItemId[], hasComboItem: boolean): MenuLayout {
  if (!isPlainRecord(value) || !Array.isArray(value.main) || !Array.isArray(value.more)) return defaultMenuLayout(visible);
  const main = normalizeStringList(value.main).filter(isNavigationItem);
  const more = normalizeStringList(value.more).filter(isNavigationItem).filter((item) => !main.includes(item));
  if (!hasComboItem && visible.includes("combos") && !main.includes("combos") && !more.includes("combos")) main.push("combos");
  if (!main.includes("settings") && !more.includes("settings")) more.push("settings");
  return { main, more };
}

function normalizePresetSlotCount(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_PRESET_SLOT_COUNT, Math.max(MIN_PRESET_SLOT_COUNT, Math.round(value)));
}

export function defaultPresetLabel(index: number): string {
  return DEFAULT_PRESET_SLOTS[index]?.label ?? `Preset ${index + 1}`;
}

export function ensurePresetSlots(slots: PresetSlot[], count: number, { normalizeLabels = true } = {}): PresetSlot[] {
  const next = clonePresetSlots(slots);
  while (next.length < count) {
    next.push({ label: defaultPresetLabel(next.length) });
  }
  return normalizeLabels
    ? next.map((slot, index) => ({ ...slot, label: slot.label.trim() || defaultPresetLabel(index) }))
    : next;
}

export function visiblePresetSlots(settings: SkinSettings): PresetSlot[] {
  return ensurePresetSlots(settings.presetSlots, settings.presetSlotCount).slice(0, settings.presetSlotCount);
}

export function startupPresetForSettings(settings: SkinSettings): StartupPreset | undefined {
  const preset = settings.startupPreset;
  if (!preset || !Number.isInteger(preset.slotIndex) || preset.slotIndex < 0 || preset.slotIndex >= settings.presetSlotCount) return;
  const slot = settings.presetSlots[preset.slotIndex];
  if (!slot) return;
  if (preset.comboId) {
    const combo = settings.combos.find(({ id }) => id === preset.comboId);
    if (slot.comboId === preset.comboId && combo?.entries.some((entry) =>
      entry.bagId === preset.bagId && entry.profileId === preset.profileId)) return preset;
    return;
  }
  if (preset.drinkWorkflowId) {
    if (slot.drinkWorkflowId === preset.drinkWorkflowId && settings.drinkWorkflows.some(({ id }) => id === preset.drinkWorkflowId)) return preset;
    return;
  }
  if (preset.profileId && slot.profileId === preset.profileId) return preset;
}

function normalizeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function normalizeRequiredString(value: unknown, fallback: string): string {
  const normalized = normalizeString(value, fallback);
  return normalized || fallback;
}

function normalizeSteamTimer(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) return fallback;
  return Math.round(value);
}

function normalizeSteamTimerKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function normalizeAutoSleepMinutes(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_AUTO_SLEEP_MINUTES;
  return Math.min(MAX_AUTO_SLEEP_MINUTES, Math.max(0, value));
}

function normalizeR2MeasureDelaySeconds(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_R2_MEASURE_DELAY_SECONDS;
  return Math.min(MAX_R2_MEASURE_DELAY_SECONDS, Math.max(0, Math.round(value)));
}

function normalizeSkinFontScale(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 100;
  return Math.min(MAX_SKIN_FONT_SCALE, Math.max(MIN_SKIN_FONT_SCALE, Math.round(value)));
}

function normalizeSkinThemeId(value: unknown): SkinThemeId {
  return value === "slate" || value === "ruby" || value === "default" ? value : "default";
}

function isTopStatusIndicatorId(value: string): value is TopStatusIndicatorId {
  return Object.prototype.hasOwnProperty.call(TOP_STATUS_INDICATOR_LABELS, value);
}

export function topStatusIndicatorIdsForSettings(settings: Pick<SkinSettings, "topStatusIndicatorIds"> | { topStatusIndicatorIds?: unknown }): TopStatusIndicatorId[] {
  if (!Array.isArray(settings.topStatusIndicatorIds)) return [...DEFAULT_TOP_STATUS_INDICATORS];
  const indicators = settings.topStatusIndicatorIds.filter((item): item is TopStatusIndicatorId => typeof item === "string" && isTopStatusIndicatorId(item));
  return Array.from(new Set(indicators));
}

function normalizeColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const clean = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

function normalizeSkinThemePalette(value: unknown, fallback: SkinThemePalette): SkinThemePalette {
  if (!isPlainRecord(value)) return { ...fallback };
  return {
    name: typeof value.name === "string" && value.name.trim() ? value.name.trim() : fallback.name,
    background: normalizeColor(value.background, fallback.background),
    surface: normalizeColor(value.surface, fallback.surface),
    panel: normalizeColor(value.panel, fallback.panel),
    border: normalizeColor(value.border, fallback.border),
    text: normalizeColor(value.text, fallback.text),
    muted: normalizeColor(value.muted, fallback.muted),
    accent: normalizeColor(value.accent, fallback.accent),
    accentAlt: normalizeColor(value.accentAlt, fallback.accentAlt)
  };
}

function normalizeCustomSkinThemes(value: unknown): Record<EditableSkinThemeId, SkinThemePalette> {
  return {
    slate: normalizeSkinThemePalette(isPlainRecord(value) ? value.slate : undefined, DEFAULT_SKIN_THEMES.slate),
    ruby: normalizeSkinThemePalette(isPlainRecord(value) ? value.ruby : undefined, DEFAULT_SKIN_THEMES.ruby)
  };
}

function normalizeSteamTimers(value: unknown): SteamTimers {
  if (!isPlainRecord(value)) return cloneSteamTimers(DEFAULT_STEAM_TIMERS);
  const timers: SteamTimers = {};
  for (const [key, timer] of Object.entries(value)) {
    const cleanKey = normalizeSteamTimerKey(key);
    if (!cleanKey || Object.prototype.hasOwnProperty.call(timers, cleanKey)) continue;
    timers[cleanKey] = normalizeSteamTimer(timer, DEFAULT_STEAM_TIMERS[cleanKey] ?? DEFAULT_STEAM_TIMERS.medium);
    if (Object.keys(timers).length >= MAX_STEAM_TIMERS) break;
  }
  return Object.keys(timers).length > 0 ? timers : cloneSteamTimers(DEFAULT_STEAM_TIMERS);
}

function normalizeProfileWorkflows(value: unknown): Record<string, ProfileWorkflowSettings> {
  if (!isPlainRecord(value)) return {};

  const workflows: Record<string, ProfileWorkflowSettings> = {};
  for (const [profileId, workflow] of Object.entries(value)) {
    if (!isPlainRecord(workflow) || typeof workflow.milkBased !== "boolean") continue;
    const recipe = workflow.brewRecipe;
    const multiplier = flowMultiplier(workflow.flowMultiplier);
    const brewRecipe = isPlainRecord(recipe) && typeof recipe.dose === "number" && Number.isFinite(recipe.dose) && recipe.dose > 0 &&
      typeof recipe.yield === "number" && Number.isFinite(recipe.yield) && recipe.yield > 0
      ? {
        dose: recipe.dose, yield: recipe.yield,
        ...(typeof recipe.temperatureOffset === "number" && Number.isFinite(recipe.temperatureOffset) && recipe.temperatureOffset !== 0
          ? { temperatureOffset: recipe.temperatureOffset } : {})
      } : undefined;
    workflows[profileId] = {
      milkBased: workflow.milkBased,
      steamTimers: normalizeSteamTimers(workflow.steamTimers),
      ...(multiplier === undefined ? {} : { flowMultiplier: multiplier }),
      ...(brewRecipe ? { brewRecipe } : {})
    };
  }

  return workflows;
}

export function normalizeSkinSettings(value: unknown): SkinSettings {
  if (!isPlainRecord(value)) return createDefaultSkinSettings();

  const mainMenuItems = mainMenuItemsForSettings({ mainMenuItems: value.mainMenuItems });
  const hiddenMainMenuItemIds = hiddenMainMenuItemIdsForSettings({ hiddenMainMenuItemIds: value.hiddenMainMenuItemIds });
  const settings: SkinSettings = {
    brewHome: normalizeBrewHome(value.brewHome),
    presetSlots: normalizePresetSlots(value.presetSlots),
    presetSlotCount: normalizePresetSlotCount(value.presetSlotCount, DEFAULT_PRESET_SLOTS.length),
    defaultReviewEnabled: typeof value.defaultReviewEnabled === "boolean" ? value.defaultReviewEnabled : true,
    reviewEnabledByProfile: normalizeReviewEnabledByProfile(value.reviewEnabledByProfile),
    skinTitle: typeof value.skinTitle === "string" && value.skinTitle.trim() ? value.skinTitle.trim() : "WorkFlow",
    menuCollapsed: typeof value.menuCollapsed === "boolean" ? value.menuCollapsed : false,
    autoCollapseMenuWhenPulling: value.autoCollapseMenuWhenPulling === true,
    ...(value.returnToBrewAfterShot === true ? { returnToBrewAfterShot: true } : {}),
    mainMenuItems,
    hiddenMainMenuItemIds,
    menuLayout: normalizeMenuLayout(value.menuLayout, visibleMainMenuItems({ mainMenuItems, hiddenMainMenuItemIds }),
      Array.isArray(value.mainMenuItems) && value.mainMenuItems.includes("combos")),
    keepScreenAwake: typeof value.keepScreenAwake === "boolean" ? value.keepScreenAwake : true,
    screensaverBrightness:
      typeof value.screensaverBrightness === "number" && Number.isFinite(value.screensaverBrightness)
        ? Math.min(100, Math.max(0, Math.round(value.screensaverBrightness)))
        : 8,
    autoSleepMinutes: normalizeAutoSleepMinutes(value.autoSleepMinutes),
    rememberGrindPerBagProfile: value.rememberGrindPerBagProfile === true,
    r2MeasureDelaySeconds: normalizeR2MeasureDelaySeconds(value.r2MeasureDelaySeconds),
    communityApiBaseUrl: normalizeRequiredString(value.communityApiBaseUrl, DEFAULT_COMMUNITY_API_BASE_URL),
    skinFontScale: normalizeSkinFontScale(value.skinFontScale),
    skinThemeId: normalizeSkinThemeId(value.skinThemeId),
    customSkinThemes: normalizeCustomSkinThemes(value.customSkinThemes),
    topStatusIndicatorIds: topStatusIndicatorIdsForSettings({ topStatusIndicatorIds: value.topStatusIndicatorIds }),
    showScaleDisconnectionAlerts: value.showScaleDisconnectionAlerts !== false,
    notificationDurationSeconds: typeof value.notificationDurationSeconds === "number" && Number.isFinite(value.notificationDurationSeconds)
      ? Math.min(MAX_NOTIFICATION_DURATION_SECONDS, Math.max(1, Math.round(value.notificationDurationSeconds)))
      : DEFAULT_NOTIFICATION_DURATION_SECONDS,
    bagSort: normalizeBagSort(value.bagSort),
    shownProfileIds: normalizeStringList(value.shownProfileIds),
    profileWorkflows: normalizeProfileWorkflows(value.profileWorkflows),
    ...(value.flowCalibrationUsed === true ? { flowCalibrationUsed: true } : {}),
    drinkWorkflows: normalizeDrinkWorkflows(value.drinkWorkflows),
    combos: normalizeCombos(value.combos)
  };

  const backgroundColor = normalizeColor(value.skinBackgroundColor, "");
  if (backgroundColor) settings.skinBackgroundColor = backgroundColor;
  const notificationColor = normalizeColor(value.notificationColor, "");
  if (notificationColor) settings.notificationColor = notificationColor;
  const requiredBagFields = value.requiredBagFields;
  if (Array.isArray(requiredBagFields)) settings.requiredBagFields = BAG_FIELDS.filter((field) => requiredBagFields.includes(field));
  if (isPlainRecord(value.defaultSteamTimers)) settings.defaultSteamTimers = normalizeSteamTimers(value.defaultSteamTimers);
  if (typeof value.startupProfileId === "string") settings.startupProfileId = value.startupProfileId;
  if (isPlainRecord(value.startupPreset) && typeof value.startupPreset.slotIndex === "number") {
    const source = value.startupPreset;
    const preset: StartupPreset = { slotIndex: source.slotIndex as number };
    for (const key of ["profileId", "drinkWorkflowId", "comboId", "bagId"] as const) {
      if (typeof source[key] === "string" && source[key].trim()) preset[key] = source[key].trim();
    }
    settings.startupPreset = preset;
    const validPreset = startupPresetForSettings(settings);
    if (!validPreset) delete settings.startupPreset;
  }
  if (isPlainRecord(value.wifeMode)) {
    const mode = value.wifeMode;
    const wifeMode: WifeModeSettings = { enabled: mode.enabled === true };
    const buttonLabel = typeof mode.buttonLabel === "string" ? mode.buttonLabel.trim().slice(0, MAX_WIFE_MODE_LABEL_LENGTH).trim() : "";
    if (buttonLabel) wifeMode.buttonLabel = buttonLabel;
    for (const key of ["profileId", "bagId", "grinderId", "grindSetting"] as const) {
      const entry = mode[key];
      if (typeof entry === "string" && entry.trim()) wifeMode[key] = entry.trim();
    }
    if (typeof mode.dose === "number" && Number.isFinite(mode.dose) && mode.dose > 0) wifeMode.dose = mode.dose;
    if (typeof mode.yield === "number" && Number.isFinite(mode.yield) && mode.yield >= 0) wifeMode.yield = mode.yield;
    if (typeof mode.awakeBrightness === "number" && Number.isFinite(mode.awakeBrightness)) {
      wifeMode.awakeBrightness = Math.max(1, Math.min(100, Math.round(mode.awakeBrightness)));
    }
    if (mode.openingScreen === "brew" || mode.openingScreen === "steam") wifeMode.openingScreen = mode.openingScreen;
    settings.wifeMode = wifeMode;
  }
  if (typeof value.r2SensorId === "string") settings.r2SensorId = value.r2SensorId;
  if (typeof value.lastBeanBatchId === "string") settings.lastBeanBatchId = value.lastBeanBatchId;
  if (typeof value.lastGrinderId === "string") settings.lastGrinderId = value.lastGrinderId;
  if (typeof value.defaultGrinderId === "string") settings.defaultGrinderId = value.defaultGrinderId;
  if (typeof value.preferredEyMin === "number" && Number.isFinite(value.preferredEyMin)) settings.preferredEyMin = value.preferredEyMin;
  if (typeof value.preferredEyMax === "number" && Number.isFinite(value.preferredEyMax)) settings.preferredEyMax = value.preferredEyMax;

  return settings;
}

export async function loadSkinSettings(api: KvApi): Promise<SkinSettings> {
  const saved = await api.getKv<unknown>(SKIN_NAMESPACE, SETTINGS_KEY);
  return normalizeSkinSettings(saved);
}

export async function saveSkinSettings(api: KvApi, settings: SkinSettings): Promise<void> {
  await api.putKv(SKIN_NAMESPACE, SETTINGS_KEY, settings);
}

export function isReviewEnabled(settings: SkinSettings, profileId?: string): boolean {
  const defaultEnabled = typeof settings.defaultReviewEnabled === "boolean" ? settings.defaultReviewEnabled : true;
  if (!profileId) return defaultEnabled;
  return normalizeReviewEnabledByProfile(settings.reviewEnabledByProfile)[profileId] ?? defaultEnabled;
}

export function profileWorkflowFor(settings: SkinSettings, profileId?: string): ProfileWorkflowSettings {
  const workflow = profileId ? settings.profileWorkflows[profileId] : undefined;
  return workflow
    ? { ...workflow, steamTimers: cloneSteamTimers(workflow.steamTimers), ...(workflow.brewRecipe ? { brewRecipe: { ...workflow.brewRecipe } } : {}) }
    : { milkBased: false, steamTimers: cloneSteamTimers(settings.defaultSteamTimers ?? DEFAULT_STEAM_TIMERS) };
}

export function isProfileShown(settings: SkinSettings, profileId?: string): boolean {
  return Boolean(profileId && settings.shownProfileIds.includes(profileId));
}

export function isMilkProfile(settings: SkinSettings, profileId?: string): boolean {
  return profileWorkflowFor(settings, profileId).milkBased;
}

export function skinThemesForSettings(settings: Pick<SkinSettings, "customSkinThemes">): Record<SkinThemeId, SkinThemePalette> {
  return {
    default: DEFAULT_SKIN_THEMES.default,
    slate: settings.customSkinThemes?.slate ?? DEFAULT_SKIN_THEMES.slate,
    ruby: settings.customSkinThemes?.ruby ?? DEFAULT_SKIN_THEMES.ruby
  };
}

export function activeSkinTheme(settings: Pick<SkinSettings, "customSkinThemes" | "skinThemeId">): SkinThemePalette {
  return skinThemesForSettings(settings)[settings.skinThemeId] ?? DEFAULT_SKIN_THEMES.default;
}

export function skinBackgroundColor(settings: Pick<SkinSettings, "customSkinThemes" | "skinThemeId" | "skinBackgroundColor">): string {
  return settings.skinBackgroundColor ??
    (settings.skinThemeId === "default" ? DEFAULT_SKIN_BACKGROUND_COLOR : activeSkinTheme(settings).background);
}

export function replaceProfileIdInSettings(settings: SkinSettings, fromId: string, toId: string): SkinSettings {
  if (fromId === toId) return settings;

  const reviewEnabledByProfile = { ...settings.reviewEnabledByProfile };
  if (Object.prototype.hasOwnProperty.call(reviewEnabledByProfile, fromId)) {
    reviewEnabledByProfile[toId] = reviewEnabledByProfile[fromId];
    delete reviewEnabledByProfile[fromId];
  }

  const profileWorkflows = { ...settings.profileWorkflows };
  if (Object.prototype.hasOwnProperty.call(profileWorkflows, fromId)) {
    profileWorkflows[toId] = profileWorkflows[fromId];
    delete profileWorkflows[fromId];
  }

  return {
    ...settings,
    presetSlots: settings.presetSlots.map((slot) => (slot.profileId === fromId ? { ...slot, profileId: toId } : slot)),
    drinkWorkflows: settings.drinkWorkflows.map((workflow) => ({
      ...workflow,
      steps: workflow.steps.map((step) => step.type === "brew" && step.profileId === fromId ? { ...step, profileId: toId } : step)
    })),
    combos: settings.combos.map((combo) => ({
      ...combo,
      entries: combo.entries.map((entry) => entry.profileId === fromId ? { ...entry, profileId: toId } : entry)
    })),
    startupProfileId: settings.startupProfileId === fromId ? toId : settings.startupProfileId,
    ...(settings.startupPreset?.profileId === fromId ? { startupPreset: { ...settings.startupPreset, profileId: toId } } : {}),
    ...(settings.wifeMode?.profileId === fromId ? { wifeMode: { ...settings.wifeMode, profileId: toId } } : {}),
    shownProfileIds: Array.from(new Set(settings.shownProfileIds.map((id) => (id === fromId ? toId : id)))),
    reviewEnabledByProfile,
    profileWorkflows
  };
}
