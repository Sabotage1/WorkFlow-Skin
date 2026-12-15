import { CompanionSettings } from "../companion/CompanionSettings";
import { useEffect, useState, type ReactNode } from "react";
import type { useUsageReporting } from "../state/useUsageReporting";
import { GeminiBagSettings } from "../components/GeminiBagSettings";
import { BagPicker } from "../components/BagPicker";
import { MenuLayoutEditor } from "../components/MenuLayoutEditor";
import { PluginsPanel } from "../components/PluginsPanel";
import type {
  De1AdvancedMachineSettings,
  De1MachineSettings,
  DisplayState,
  Grinder,
  PluginManifest,
  ProfileRecord,
  SensorListItem,
  UpdateDe1MachineSettings
} from "../api/types";
import { BAG_FIELDS, BAG_FIELD_LABELS, BAG_SORT_OPTIONS, DEFAULT_REQUIRED_BAG_FIELDS, normalizeBagSort, type Bag } from "../lib/bags";
import {
  DEFAULT_COMMUNITY_API_BASE_URL,
  DEFAULT_NOTIFICATION_COLOR,
  DEFAULT_SKIN_THEMES,
  DEFAULT_R2_MEASURE_DELAY_SECONDS,
  EDITABLE_SKIN_THEME_IDS,
  defaultPresetLabel,
  ensurePresetSlots,
  hiddenMainMenuItemIdsForSettings,
  mainMenuItemsForSettings,
  MAX_AUTO_SLEEP_MINUTES,
  MAX_NOTIFICATION_DURATION_SECONDS,
  MAX_PRESET_SLOT_COUNT,
  MAX_R2_MEASURE_DELAY_SECONDS,
  MAX_SKIN_FONT_SCALE,
  MIN_PRESET_SLOT_COUNT,
  MIN_SKIN_FONT_SCALE,
  TOP_STATUS_INDICATOR_LABELS,
  normalizeSkinSettings,
  skinBackgroundColor,
  skinThemesForSettings,
  type EditableSkinThemeId,
  type SkinSettings,
  type SkinThemePalette,
  type TopStatusIndicatorId,
  DEFAULT_WIFE_MODE_LABEL,
  MAX_WIFE_MODE_LABEL_LENGTH,
  type WifeModeSettings,
  topStatusIndicatorIdsForSettings
} from "../state/skinSettings";

type SettingsSection = "companion" | "machine" | "skin" | "bags" | "wife-mode" | "plugins" | "updates";

const themeColorFields: Array<{ key: keyof Omit<SkinThemePalette, "name">; label: string }> = [
  { key: "background", label: "Background" },
  { key: "surface", label: "Surface" },
  { key: "panel", label: "Panel" },
  { key: "border", label: "Border" },
  { key: "text", label: "Text" },
  { key: "muted", label: "Muted" },
  { key: "accent", label: "Accent" },
  { key: "accentAlt", label: "Second accent" }
];

const defaultMachineSettings: Required<De1MachineSettings> = {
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

const defaultAdvancedMachineSettings: Required<De1AdvancedMachineSettings> = {
  heaterPh1Flow: 4,
  heaterPh2Flow: 4,
  heaterIdleTemp: 85,
  heaterPh2Timeout: 10,
  heaterVoltage: 230,
  refillKitSetting: 2
};

function boundedNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeMachineSettingsDraft(settings: De1MachineSettings | null | undefined): Required<De1MachineSettings> {
  return {
    usb: typeof settings?.usb === "boolean" ? settings.usb : defaultMachineSettings.usb,
    fan: boundedNumber(settings?.fan, defaultMachineSettings.fan, 0, 100),
    flushTemp: boundedNumber(settings?.flushTemp, defaultMachineSettings.flushTemp, 0, 110),
    flushFlow: boundedNumber(settings?.flushFlow, defaultMachineSettings.flushFlow, 0, 20),
    flushTimeout: boundedNumber(settings?.flushTimeout, defaultMachineSettings.flushTimeout, 0, 120),
    hotWaterFlow: boundedNumber(settings?.hotWaterFlow, defaultMachineSettings.hotWaterFlow, 0, 20),
    steamFlow: boundedNumber(settings?.steamFlow, defaultMachineSettings.steamFlow, 0, 5),
    tankTemp: boundedNumber(settings?.tankTemp, defaultMachineSettings.tankTemp, 0, 99),
    steamPurgeMode: Math.round(boundedNumber(settings?.steamPurgeMode, defaultMachineSettings.steamPurgeMode, 0, 3))
  };
}

function normalizeAdvancedMachineSettingsDraft(settings: De1AdvancedMachineSettings | null | undefined): Required<De1AdvancedMachineSettings> {
  return {
    heaterPh1Flow: boundedNumber(settings?.heaterPh1Flow, defaultAdvancedMachineSettings.heaterPh1Flow, 0, 20),
    heaterPh2Flow: boundedNumber(settings?.heaterPh2Flow, defaultAdvancedMachineSettings.heaterPh2Flow, 0, 20),
    heaterIdleTemp: boundedNumber(settings?.heaterIdleTemp, defaultAdvancedMachineSettings.heaterIdleTemp, 0, 110),
    heaterPh2Timeout: boundedNumber(settings?.heaterPh2Timeout, defaultAdvancedMachineSettings.heaterPh2Timeout, 0, 120),
    heaterVoltage: boundedNumber(settings?.heaterVoltage, defaultAdvancedMachineSettings.heaterVoltage, 100, 260),
    refillKitSetting:
      settings?.refillKitSetting === 0 || settings?.refillKitSetting === 1
        ? settings.refillKitSetting
        : defaultAdvancedMachineSettings.refillKitSetting
  };
}

function brightnessValue(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 8;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function autoSleepValue(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 30;
  return Math.min(MAX_AUTO_SLEEP_MINUTES, Math.max(0, Math.round(value)));
}

function r2MeasureDelayValue(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_R2_MEASURE_DELAY_SECONDS;
  return Math.min(MAX_R2_MEASURE_DELAY_SECONDS, Math.max(0, Math.round(value)));
}

function skinFontScaleValue(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 100;
  return Math.min(MAX_SKIN_FONT_SCALE, Math.max(MIN_SKIN_FONT_SCALE, Math.round(value)));
}

function numberInputValue(value: number | undefined): string | number {
  return typeof value === "number" && Number.isFinite(value) ? value : "";
}

function numberInputDraft(value: string): number {
  if (!value.trim()) return Number.NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function normalizeDraftSettings(settings: SkinSettings): SkinSettings {
  const presetSlotCount = Math.min(MAX_PRESET_SLOT_COUNT, Math.max(MIN_PRESET_SLOT_COUNT, Math.round(settings.presetSlotCount || 4)));
  const next: SkinSettings = {
    ...settings,
    presetSlotCount,
    presetSlots: ensurePresetSlots(settings.presetSlots, presetSlotCount),
    skinTitle: settings.skinTitle.trim() || "WorkFlow",
    mainMenuItems: mainMenuItemsForSettings(settings),
    hiddenMainMenuItemIds: hiddenMainMenuItemIdsForSettings(settings),
    keepScreenAwake: settings.keepScreenAwake !== false,
    screensaverBrightness: brightnessValue(settings.screensaverBrightness),
    autoSleepMinutes: autoSleepValue(settings.autoSleepMinutes),
    r2MeasureDelaySeconds: r2MeasureDelayValue(settings.r2MeasureDelaySeconds),
    communityApiBaseUrl: settings.communityApiBaseUrl.trim() || DEFAULT_COMMUNITY_API_BASE_URL,
    skinFontScale: skinFontScaleValue(settings.skinFontScale),
    skinThemeId: settings.skinThemeId,
    customSkinThemes: settings.customSkinThemes,
    topStatusIndicatorIds: topStatusIndicatorIdsForSettings(settings)
  };

  if (!next.r2SensorId) delete next.r2SensorId;
  return normalizeSkinSettings(next);
}

export function SettingsPage({
  settings,
  profiles = [],
  bags = [],
  grinders = [],
  r2Sensor,
  onUpdateSettings,
  usageReporting,
  displayState,
  r2RefreshBusy = false,
  onRefreshR2,
  machineSettings,
  advancedMachineSettings,
  flowCalibrationPanel,
  onSaveMachineSettings,
  onResetMachineSettings,
  updatesPanel,
  tabletAddress,
  listPlugins,
  initialSection = "machine"
}: {
  settings: SkinSettings;
  usageReporting?: ReturnType<typeof useUsageReporting>;
  profiles?: ProfileRecord[];
  bags?: Bag[];
  grinders?: Grinder[];
  r2Sensor: SensorListItem | null;
  onUpdateSettings: (settings: SkinSettings) => void;
  displayState?: DisplayState | null;
  machineSettings?: De1MachineSettings | null;
  advancedMachineSettings?: De1AdvancedMachineSettings | null;
  flowCalibrationPanel?: ReactNode;
  r2RefreshBusy?: boolean;
  onRefreshR2?: () => Promise<void> | void;
  onSaveMachineSettings?: (
    machineSettings: UpdateDe1MachineSettings,
    advancedMachineSettings: De1AdvancedMachineSettings
  ) => Promise<void> | void;
  onResetMachineSettings?: () => Promise<void> | void;
  updatesPanel?: ReactNode;
  tabletAddress?: string;
  listPlugins?: () => Promise<PluginManifest[]>;
  initialSection?: SettingsSection;
}) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);
  const [draftSettings, setDraftSettings] = useState(settings);
  const [acknowledgedSettings, setAcknowledgedSettings] = useState(settings);
  const [machineDraft, setMachineDraft] = useState(() => normalizeMachineSettingsDraft(machineSettings));
  const [advancedMachineDraft, setAdvancedMachineDraft] = useState(() => normalizeAdvancedMachineSettingsDraft(advancedMachineSettings));
  const [advancedMachineAcknowledged, setAdvancedMachineAcknowledged] = useState(false);
  const savedSettings = normalizeDraftSettings(acknowledgedSettings);
  const nextSettings = normalizeDraftSettings(draftSettings);
  const settingsChanged = JSON.stringify(nextSettings) !== JSON.stringify(savedSettings);
  const r2Configured = Boolean(draftSettings.r2SensorId);
  const screensaverBrightness = brightnessValue(draftSettings.screensaverBrightness);
  const skinFontScale = skinFontScaleValue(draftSettings.skinFontScale);
  const skinThemes = skinThemesForSettings(draftSettings);
  const wifeMode = draftSettings.wifeMode ?? { enabled: false };
  const requiredBagFields = draftSettings.requiredBagFields ?? DEFAULT_REQUIRED_BAG_FIELDS;
  const { presetSlotCount } = draftSettings;

  useEffect(() => {
    setDraftSettings(settings);
    setAcknowledgedSettings(settings);
  }, [settings]);

  useEffect(() => {
    setMachineDraft(normalizeMachineSettingsDraft(machineSettings));
  }, [machineSettings]);

  useEffect(() => {
    setAdvancedMachineDraft(normalizeAdvancedMachineSettingsDraft(advancedMachineSettings));
  }, [advancedMachineSettings]);

  const updateDraftSettings = (patch: Partial<SkinSettings>) => {
    setDraftSettings((current) => ({ ...current, ...patch }));
  };

  const updateWifeMode = (patch: Partial<WifeModeSettings>) => {
    setDraftSettings((current) => ({ ...current, wifeMode: { enabled: false, ...current.wifeMode, ...patch } }));
  };

  const updateMachineDraft = (patch: Partial<Required<De1MachineSettings>>) => {
    setMachineDraft((current) => ({ ...current, ...patch }));
  };

  const updateAdvancedMachineDraft = (patch: Partial<Required<De1AdvancedMachineSettings>>) => {
    setAdvancedMachineDraft((current) => ({ ...current, ...patch }));
  };

  const updatePresetTitle = (index: number, label: string) => {
    setDraftSettings((current) => {
      const slots = ensurePresetSlots(current.presetSlots, current.presetSlotCount, { normalizeLabels: false });
      slots[index] = { ...slots[index], label };
      return { ...current, presetSlots: slots };
    });
  };

  const updateR2SensorId = (sensorId: string | undefined) => {
    setDraftSettings((current) => {
      if (sensorId) return { ...current, r2SensorId: sensorId };
      const next = { ...current };
      delete next.r2SensorId;
      return next;
    });
  };

  const updateCustomTheme = (themeId: EditableSkinThemeId, patch: Partial<SkinThemePalette>) => {
    setDraftSettings((current) => ({
      ...current,
      customSkinThemes: {
        ...current.customSkinThemes,
        [themeId]: {
          ...(current.customSkinThemes?.[themeId] ?? DEFAULT_SKIN_THEMES[themeId]),
          ...patch
        }
      }
    }));
  };

  const toggleTopStatusIndicator = (indicatorId: TopStatusIndicatorId, shown: boolean) => {
    setDraftSettings((current) => {
      const currentIds = topStatusIndicatorIdsForSettings(current);
      const nextIds = shown ? Array.from(new Set([...currentIds, indicatorId])) : currentIds.filter((id) => id !== indicatorId);
      return { ...current, topStatusIndicatorIds: nextIds };
    });
  };

  const saveSettings = () => {
    setAcknowledgedSettings(nextSettings);
    setDraftSettings(nextSettings);
    onUpdateSettings(nextSettings);
  };

  const saveMachineSettings = () => {
    void onSaveMachineSettings?.(
      normalizeMachineSettingsDraft(machineDraft),
      normalizeAdvancedMachineSettingsDraft(advancedMachineDraft)
    );
  };

  return (
    <div className="panel wide settings-panel">
      <h2>Settings</h2>
      <div className="settings-tabs" role="tablist" aria-label="Settings sections">
        {[
          ["machine", "Machine settings"],
          ["skin", "Skin settings"],
          ["bags", "Bags"],
          ["companion", "Companion"],
          ["wife-mode", "Wife Mode"],
          ["plugins", "Plugins"],
          ["updates", "Updates"]
        ].map(([section, label]) => (
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === section}
            className={activeSection === section ? "settings-tab active" : "settings-tab"}
            key={section}
            onClick={() => setActiveSection(section as SettingsSection)}
          >
            {label}
          </button>
        ))}
      </div>

      {activeSection === "companion" && (
        <section className="settings-section" role="tabpanel" aria-label="Companion">
          <CompanionSettings tabletAddress={tabletAddress} />
        </section>
      )}

      {activeSection === "machine" && (
        <section className="settings-section" role="tabpanel" aria-label="Machine settings">
          <div className="list-row">
            <strong>Native display</strong>
            <span>Brightness {displayState?.brightness ?? displayState?.requestedBrightness ?? "unknown"}%</span>
            <span>{displayState?.wakeLockOverride ? "Wake-lock on" : "Wake-lock off"}</span>
            <label className="inline-toggle">
              <input
                type="checkbox"
                checked={draftSettings.keepScreenAwake !== false}
                onChange={(event) => updateDraftSettings({ keepScreenAwake: event.target.checked })}
              />
              Keep screen awake while the skin is open
            </label>
            <label className="settings-field">
              Auto sleep after last use
              <input
                aria-label="Auto sleep after last use"
                type="number"
                min={0}
                max={MAX_AUTO_SLEEP_MINUTES}
                step={1}
                value={numberInputValue(draftSettings.autoSleepMinutes)}
                onChange={(event) => updateDraftSettings({ autoSleepMinutes: numberInputDraft(event.target.value) })}
              />
            </label>
            <span>Set 0 to disable automatic sleep.</span>
            <label className="settings-field settings-slider-field">
              <span>Screensaver brightness</span>
              <span className="settings-slider-row">
                <input
                  aria-label="Screensaver brightness"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={screensaverBrightness}
                  onChange={(event) => updateDraftSettings({ screensaverBrightness: Number(event.target.value) })}
                />
                <strong className="settings-slider-value">{screensaverBrightness}%</strong>
              </span>
            </label>
          </div>
          <div className="list-row settings-machine-row">
            <strong>Machine outputs</strong>
            {!machineSettings && <span>Machine settings unavailable until the machine is connected.</span>}
            <div className="machine-settings-grid">
              <label className="settings-field">
                Tank preheat target
                <input
                  aria-label="Tank preheat target"
                  type="number"
                  min={0}
                  max={99}
                  step={1}
                  value={numberInputValue(machineDraft.tankTemp)}
                  onChange={(event) => updateMachineDraft({ tankTemp: numberInputDraft(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                Steam flow
                <input
                  aria-label="Steam flow"
                  type="number"
                  min={0}
                  max={5}
                  step={0.1}
                  value={numberInputValue(machineDraft.steamFlow)}
                  onChange={(event) => updateMachineDraft({ steamFlow: numberInputDraft(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                Steam purge mode
                <select
                  aria-label="Steam purge mode"
                  value={String(machineDraft.steamPurgeMode)}
                  onChange={(event) => updateMachineDraft({ steamPurgeMode: Number(event.target.value) })}
                >
                  <option value="0">Off</option>
                  <option value="1">Short purge</option>
                  <option value="2">Long purge</option>
                  <option value="3">Automatic</option>
                </select>
              </label>
              <label className="settings-field">
                Hot water flow
                <input
                  aria-label="Hot water flow"
                  type="number"
                  min={0}
                  max={20}
                  step={0.1}
                  value={numberInputValue(machineDraft.hotWaterFlow)}
                  onChange={(event) => updateMachineDraft({ hotWaterFlow: numberInputDraft(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                Flush temperature
                <input
                  aria-label="Flush temperature"
                  type="number"
                  min={0}
                  max={110}
                  step={1}
                  value={numberInputValue(machineDraft.flushTemp)}
                  onChange={(event) => updateMachineDraft({ flushTemp: numberInputDraft(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                Flush flow
                <input
                  aria-label="Flush flow"
                  type="number"
                  min={0}
                  max={20}
                  step={0.1}
                  value={numberInputValue(machineDraft.flushFlow)}
                  onChange={(event) => updateMachineDraft({ flushFlow: numberInputDraft(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                Flush timeout
                <input
                  aria-label="Flush timeout"
                  type="number"
                  min={0}
                  max={120}
                  step={1}
                  value={numberInputValue(machineDraft.flushTimeout)}
                  onChange={(event) => updateMachineDraft({ flushTimeout: numberInputDraft(event.target.value) })}
                />
              </label>
            </div>
          </div>
          <div className="list-row settings-machine-row">
            <strong>Advanced machine settings</strong>
            <span>Advanced machine settings can change low-level machine behavior. Acknowledge the caution before editing them.</span>
            <label className="inline-toggle">
              <input type="checkbox" checked={advancedMachineAcknowledged} onChange={(event) => setAdvancedMachineAcknowledged(event.target.checked)} />
              I understand these advanced settings can affect machine safety and I should proceed with caution.
            </label>
            {advancedMachineAcknowledged && (
              <div className="machine-settings-grid">
                <label className="settings-field">
                  Fan threshold
                  <input
                    aria-label="Fan threshold"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={numberInputValue(machineDraft.fan)}
                    onChange={(event) => updateMachineDraft({ fan: numberInputDraft(event.target.value) })}
                  />
                </label>
                <label className="settings-field">
                  Heater idle temperature
                  <input
                    aria-label="Heater idle temperature"
                    type="number"
                    min={0}
                    max={110}
                    step={1}
                    value={numberInputValue(advancedMachineDraft.heaterIdleTemp)}
                    onChange={(event) => updateAdvancedMachineDraft({ heaterIdleTemp: numberInputDraft(event.target.value) })}
                  />
                </label>
                <label className="settings-field">
                  Heater phase 1 flow
                  <input
                    aria-label="Heater phase 1 flow"
                    type="number"
                    min={0}
                    max={20}
                    step={0.1}
                    value={numberInputValue(advancedMachineDraft.heaterPh1Flow)}
                    onChange={(event) => updateAdvancedMachineDraft({ heaterPh1Flow: numberInputDraft(event.target.value) })}
                  />
                </label>
                <label className="settings-field">
                  Heater phase 2 flow
                  <input
                    aria-label="Heater phase 2 flow"
                    type="number"
                    min={0}
                    max={20}
                    step={0.1}
                    value={numberInputValue(advancedMachineDraft.heaterPh2Flow)}
                    onChange={(event) => updateAdvancedMachineDraft({ heaterPh2Flow: numberInputDraft(event.target.value) })}
                  />
                </label>
                <label className="settings-field">
                  Heater phase 2 timeout
                  <input
                    aria-label="Heater phase 2 timeout"
                    type="number"
                    min={0}
                    max={120}
                    step={1}
                    value={numberInputValue(advancedMachineDraft.heaterPh2Timeout)}
                    onChange={(event) => updateAdvancedMachineDraft({ heaterPh2Timeout: numberInputDraft(event.target.value) })}
                  />
                </label>
                <label className="settings-field">
                  Mains voltage hint
                  <select
                    aria-label="Mains voltage hint"
                    value={String(advancedMachineDraft.heaterVoltage)}
                    onChange={(event) => updateAdvancedMachineDraft({ heaterVoltage: Number(event.target.value) })}
                  >
                    <option value="110">110 V</option>
                    <option value="120">120 V</option>
                    <option value="220">220 V</option>
                    <option value="230">230 V</option>
                    <option value="240">240 V</option>
                  </select>
                </label>
                <label className="settings-field">
                  Refill kit
                  <select
                    aria-label="Refill kit"
                    value={String(advancedMachineDraft.refillKitSetting)}
                    onChange={(event) => updateAdvancedMachineDraft({ refillKitSetting: Number(event.target.value) })}
                  >
                    <option value="0">Off</option>
                    <option value="1">Always on</option>
                    <option value="2">Automatic</option>
                  </select>
                </label>
                <label className="inline-toggle machine-usb-toggle">
                  <input type="checkbox" checked={machineDraft.usb} onChange={(event) => updateMachineDraft({ usb: event.target.checked })} />
                  USB charger output
                </label>
              </div>
            )}
          </div>
          <div className="profile-workflow-controls">
            <button type="button" className="primary-button" disabled={!onSaveMachineSettings} onClick={saveMachineSettings}>
              Save machine settings
            </button>
            <button type="button" className="ghost-button" disabled={!onResetMachineSettings} onClick={() => void onResetMachineSettings?.()}>
              Reset machine settings
            </button>
          </div>
          {flowCalibrationPanel}
        </section>
      )}

      {activeSection === "skin" && (
        <section className="settings-section" role="tabpanel" aria-label="Skin settings">
          <label className="inline-toggle">
            <input
              type="checkbox"
              checked={draftSettings.rememberGrindPerBagProfile === true}
              onChange={(event) => updateDraftSettings({ rememberGrindPerBagProfile: event.target.checked })}
            />
            Remember grind per bag and profile
          </label>
          <MenuLayoutEditor value={draftSettings.menuLayout} onChange={(menuLayout) => updateDraftSettings({ menuLayout })} />
          <label className="inline-toggle">
            <input
              type="checkbox"
              checked={draftSettings.autoCollapseMenuWhenPulling === true}
              onChange={(event) => updateDraftSettings({ autoCollapseMenuWhenPulling: event.target.checked })}
            />
            Collapse the sidebar while a shot is pulling
          </label>
          <label className="inline-toggle">
            <input
              type="checkbox"
              checked={draftSettings.returnToBrewAfterShot === true}
              onChange={(event) => updateDraftSettings({ returnToBrewAfterShot: event.target.checked })}
            />
            Return to Brew after a shot instead of opening Review
          </label>
          {usageReporting && <div>
            <label className="inline-toggle">
              <input type="checkbox"
                checked={usageReporting.enabled}
                disabled={usageReporting.disabled}
                aria-describedby="usage-reporting-description"
                onChange={(event) => void usageReporting.setEnabled(event.target.checked)}
              />
              Share anonymous usage counts
            </label>
            <small id="usage-reporting-description" className="muted">
              WorkFlow counts this installation once per month using a random code that changes each month. It sends no account,
              machine, or brew data.
            </small>
            {usageReporting.error && <small role="alert">{usageReporting.error}</small>}
          </div>}
          <GeminiBagSettings />
          <div className="list-row settings-update-row">
            <strong>DiFluid R2 status</strong>
            <span>{r2Configured ? `Configured sensor: ${draftSettings.r2SensorId}` : "R2 status is hidden until setup."}</span>
            <label className="settings-field">
              Measure delay
              <input
                aria-label="Measure delay"
                type="number"
                min={0}
                max={MAX_R2_MEASURE_DELAY_SECONDS}
                step={1}
                value={numberInputValue(draftSettings.r2MeasureDelaySeconds)}
                onChange={(event) => updateDraftSettings({ r2MeasureDelaySeconds: numberInputDraft(event.target.value) })}
              />
            </label>
            <span>Delay is in seconds after the shot is done brewing and the skin moves to the Review page.</span>
            <div className="profile-workflow-controls">
              <button type="button" className="ghost-button" disabled={r2RefreshBusy || !onRefreshR2} onClick={() => void onRefreshR2?.()}>
                {r2RefreshBusy ? "Refreshing R2" : "Refresh R2"}
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!r2Sensor || r2RefreshBusy}
                onClick={() => r2Sensor && updateR2SensorId(r2Sensor.id)}
              >
                {r2Sensor ? "Use detected R2" : "No R2 detected"}
              </button>
              {r2Configured && (
                <button type="button" className="ghost-button" onClick={() => updateR2SensorId(undefined)}>
                  Hide R2 status
                </button>
              )}
            </div>
          </div>
          <div className="list-row settings-update-row">
            <strong>Skin controls</strong>
            <label className="inline-toggle">
              <input type="checkbox" checked={draftSettings.showScaleDisconnectionAlerts}
                aria-describedby="scale-disconnection-alerts-help"
                onChange={(event) => updateDraftSettings({ showScaleDisconnectionAlerts: event.target.checked })} />
              Show scale disconnection alerts
            </label>
            <span id="scale-disconnection-alerts-help">Turn off to skip scale warnings and confirmations. Decaid’s scale requirements still apply.</span>
            <div className="notification-settings">
              <label className="settings-field">
                Popup duration (seconds)
                <input type="number" min={1} max={MAX_NOTIFICATION_DURATION_SECONDS} step={1}
                  value={numberInputValue(draftSettings.notificationDurationSeconds)}
                  onChange={(event) => updateDraftSettings({ notificationDurationSeconds: numberInputDraft(event.target.value) })} />
              </label>
              <div className="skin-background-setting">
                <label className="settings-field" htmlFor="notification-color">Popup color</label>
                <div>
                  <input id="notification-color" type="color" value={draftSettings.notificationColor ?? DEFAULT_NOTIFICATION_COLOR}
                    onChange={(event) => updateDraftSettings({ notificationColor: event.target.value })} />
                  <button type="button" className="ghost-button compact-button" disabled={!draftSettings.notificationColor}
                    onClick={() => updateDraftSettings({ notificationColor: undefined })}>Reset popup color</button>
                </div>
              </div>
            </div>
            <label className="settings-field settings-slider-field">
              <span>Font size</span>
              <span className="settings-slider-row">
                <input
                  aria-label="Skin font size"
                  type="range"
                  min={MIN_SKIN_FONT_SCALE}
                  max={MAX_SKIN_FONT_SCALE}
                  step={1}
                  value={skinFontScale}
                  onChange={(event) => updateDraftSettings({ skinFontScale: Number(event.target.value) })}
                />
                <strong className="settings-slider-value">{skinFontScale}%</strong>
              </span>
            </label>
            <div className="skin-background-setting">
              <label className="settings-field" htmlFor="skin-background-color">Background color</label>
              <div>
                <input id="skin-background-color" type="color" value={skinBackgroundColor(draftSettings)}
                  onChange={(event) => updateDraftSettings({ skinBackgroundColor: event.target.value })} />
                <button type="button" className="ghost-button compact-button" disabled={!draftSettings.skinBackgroundColor}
                  onClick={() => updateDraftSettings({ skinBackgroundColor: undefined })}>
                  Reset background color
                </button>
              </div>
            </div>
            <label className="settings-field">
              Theme
              <select
                aria-label="Skin theme"
                value={draftSettings.skinThemeId}
                onChange={(event) => updateDraftSettings({ skinThemeId: event.target.value as SkinSettings["skinThemeId"] })}
              >
                {Object.entries(skinThemes).map(([themeId, theme]) => (
                  <option key={themeId} value={themeId}>
                    {theme.name}
                  </option>
                ))}
              </select>
            </label>
            <div
              className="theme-preview"
              style={{
                background: skinThemes[draftSettings.skinThemeId].surface,
                borderColor: skinThemes[draftSettings.skinThemeId].border,
                color: skinThemes[draftSettings.skinThemeId].text
              }}
            >
              <strong>{skinThemes[draftSettings.skinThemeId].name}</strong>
              <span style={{ color: skinThemes[draftSettings.skinThemeId].muted }}>Live theme preview</span>
              <span className="theme-preview-accent" style={{ background: skinThemes[draftSettings.skinThemeId].accent }} />
            </div>
            <div className="theme-editor-grid">
              {EDITABLE_SKIN_THEME_IDS.map((themeId) => {
                const defaultTheme = DEFAULT_SKIN_THEMES[themeId];
                const theme = draftSettings.customSkinThemes[themeId] ?? defaultTheme;
                return (
                  <fieldset className="theme-editor" key={themeId}>
                    <legend>{defaultTheme.name}</legend>
                    <label className="settings-field">
                      Theme name
                      <input
                        aria-label={`${defaultTheme.name} theme name`}
                        value={theme.name}
                        onChange={(event) => updateCustomTheme(themeId, { name: event.target.value })}
                      />
                    </label>
                    <div className="theme-color-grid">
                      {themeColorFields.map(({ key, label }) => (
                        <label className="settings-field theme-color-field" key={key}>
                          {label}
                          <input
                            aria-label={`${defaultTheme.name} ${label.toLowerCase()} color`}
                            type="color"
                            value={theme[key]}
                            onChange={(event) => updateCustomTheme(themeId, { [key]: event.target.value } as Partial<SkinThemePalette>)}
                          />
                        </label>
                      ))}
                    </div>
                    <div className="profile-workflow-controls">
                      <button type="button" className="ghost-button compact-button" onClick={() => updateCustomTheme(themeId, DEFAULT_SKIN_THEMES[themeId])}>
                        Reset {defaultTheme.name}
                      </button>
                      <button type="button" className="primary-button compact-button" onClick={() => updateDraftSettings({ skinThemeId: themeId })}>
                        Use {theme.name || defaultTheme.name}
                      </button>
                    </div>
                  </fieldset>
                );
              })}
            </div>
          </div>
          <div className="list-row settings-update-row">
            <strong>Top indicators</strong>
            <span>Select which machine and workflow indicators appear in the fixed top bar.</span>
            <div className="indicator-toggle-grid">
              {(Object.keys(TOP_STATUS_INDICATOR_LABELS) as TopStatusIndicatorId[]).map((indicatorId) => (
                <label className="inline-toggle" key={indicatorId}>
                  <input
                    type="checkbox"
                    checked={topStatusIndicatorIdsForSettings(draftSettings).includes(indicatorId)}
                    onChange={(event) => toggleTopStatusIndicator(indicatorId, event.target.checked)}
                  />
                  {TOP_STATUS_INDICATOR_LABELS[indicatorId]}
                </label>
              ))}
            </div>
          </div>
          <div className="list-row settings-update-row">
            <strong>Main page presets</strong>
            <label className="settings-field settings-slider-field">
              <span>Preset cards on main page</span>
              <span className="settings-slider-row">
                <input
                  aria-label="Preset cards on main page"
                  type="range"
                  min={MIN_PRESET_SLOT_COUNT}
                  max={MAX_PRESET_SLOT_COUNT}
                  step={1}
                  value={presetSlotCount}
                  onChange={(event) => updateDraftSettings({ presetSlotCount: event.currentTarget.valueAsNumber })}
                />
                <strong className="settings-slider-value" aria-hidden="true">{presetSlotCount}</strong>
              </span>
            </label>
            <div className="settings-preset-title-grid">
              {ensurePresetSlots(draftSettings.presetSlots, presetSlotCount, { normalizeLabels: false })
                .slice(0, presetSlotCount)
                .map((slot, index) => (
                  <label className="settings-field" key={index}>
                    Preset {index + 1} title
                    <input
                      aria-label={`Preset ${index + 1} title`}
                      value={slot.label}
                      placeholder={defaultPresetLabel(index)}
                      onChange={(event) => updatePresetTitle(index, event.target.value)}
                    />
                  </label>
                ))}
            </div>
          </div>
          <div className="list-row settings-update-row">
            <strong>Community</strong>
            <span>Profile recommendations use the WorkFlow community service.</span>
            <label className="settings-field">
              Community API
              <input
                aria-label="Community API"
                value={draftSettings.communityApiBaseUrl}
                onChange={(event) => updateDraftSettings({ communityApiBaseUrl: event.target.value })}
              />
            </label>
          </div>
        </section>
      )}

      {activeSection === "bags" && <section className="settings-section" role="tabpanel" aria-label="Bags">
        <div className="list-row">
          <label className="settings-field">
            Sort bag lists
            <select value={draftSettings.bagSort} onChange={(event) => updateDraftSettings({ bagSort: normalizeBagSort(event.target.value) })}>
              {Object.entries(BAG_SORT_OPTIONS).map(([sort, { label }]) => <option value={sort} key={sort}>{label}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="list-row bag-required-settings">
          <legend>Required bag fields</legend>
          <span>Use the same requirements when creating or editing a bag.</span>
          <div className="bag-required-options">
            {BAG_FIELDS.map((field) => <label key={field} className="inline-toggle">
              <input type="checkbox" checked={requiredBagFields.includes(field)} onChange={(event) => {
                const checked = event.target.checked;
                updateDraftSettings({ requiredBagFields: BAG_FIELDS.filter((item) => item === field ? checked : requiredBagFields.includes(item)) });
              }} />
              {BAG_FIELD_LABELS[field]}
            </label>)}
          </div>
        </fieldset>
      </section>}

      {activeSection === "wife-mode" && <section className="settings-section" role="tabpanel" aria-label="Wife Mode">
        <div className="list-row settings-machine-row">
          <label className="inline-toggle">
            <input type="checkbox" checked={wifeMode.enabled} onChange={(event) => updateWifeMode({ enabled: event.target.checked })} />
            Enable Wife Mode
          </label>
          <span>Apply these defaults when WorkFlow opens, the machine wakes, or you tap the shortcut on Brew. Turn Wife Mode off to return to the usual profile and recipe.</span>
          <div className="machine-settings-grid">
            <label className="settings-field">Brew button label
              <input value={wifeMode.buttonLabel ?? ""} placeholder={DEFAULT_WIFE_MODE_LABEL} maxLength={MAX_WIFE_MODE_LABEL_LENGTH}
                onChange={(event) => updateWifeMode({ buttonLabel: event.target.value })} />
            </label>
            <label className="settings-field">Startup profile
              <select value={wifeMode.profileId ?? ""} onChange={(event) => updateWifeMode({ profileId: event.target.value || undefined })}>
                <option value="">Use usual startup profile</option>
                {wifeMode.profileId && !profiles.some(({ id }) => id === wifeMode.profileId) &&
                  <option value={wifeMode.profileId}>Saved profile is unavailable</option>}
                {profiles.map(({ id, profile }) => <option value={id} key={id}>{profile.title || id}</option>)}
              </select>
            </label>
            <div className="settings-field">
              <span>Startup bag</span>
              <BagPicker label="Startup bag" emptyLabel="Keep current bag" bags={bags} value={wifeMode.bagId ?? ""}
                onSelect={(id) => updateWifeMode({ bagId: id || undefined })} />
            </div>
            <label className="settings-field">Startup grinder
              <select value={wifeMode.grinderId ?? ""} onChange={(event) => updateWifeMode({ grinderId: event.target.value || undefined })}>
                <option value="">Keep current grinder</option>
                {wifeMode.grinderId && !grinders.some(({ id, archived }) => id === wifeMode.grinderId && !archived) &&
                  <option value={wifeMode.grinderId}>Saved grinder is unavailable</option>}
                {grinders.filter(({ archived }) => !archived).map(({ id, model }) => <option value={id} key={id}>{model}</option>)}
              </select>
            </label>
            <label className="settings-field">Grind setting
              <input value={wifeMode.grindSetting ?? ""} placeholder="Keep current setting" maxLength={80}
                onChange={(event) => updateWifeMode({ grindSetting: event.target.value })} />
            </label>
            <label className="settings-field">Dose (g)
              <input type="number" min="0.1" step="any" inputMode="decimal" placeholder="Use profile recipe" value={numberInputValue(wifeMode.dose)}
                onChange={(event) => updateWifeMode({ dose: numberInputDraft(event.target.value) })} />
            </label>
            <label className="settings-field">Yield (g)
              <input type="number" min="0" step="any" inputMode="decimal" placeholder="Use profile recipe" value={numberInputValue(wifeMode.yield)}
                onChange={(event) => updateWifeMode({ yield: numberInputDraft(event.target.value) })} />
            </label>
            <label className="settings-field">Opening screen
              <select value={wifeMode.openingScreen ?? "brew"} onChange={(event) => updateWifeMode({ openingScreen: event.target.value === "steam" ? "steam" : "brew" })}>
                <option value="brew">Brew</option>
                <option value="steam">Steam</option>
              </select>
            </label>
            <label className="settings-field">Awake brightness (%)
              <input type="number" min="1" max="100" inputMode="numeric" placeholder="Use default brightness" value={numberInputValue(wifeMode.awakeBrightness)}
                onChange={(event) => updateWifeMode({ awakeBrightness: numberInputDraft(event.target.value) })} />
            </label>
          </div>
        </div>
      </section>}

      {activeSection === "updates" && <section className="settings-section" role="tabpanel" aria-label="Updates">{updatesPanel}</section>}

      {activeSection === "plugins" && <section className="settings-section" role="tabpanel" aria-label="Plugins">
        {listPlugins ? <PluginsPanel listPlugins={listPlugins} /> : null}
      </section>}

      {activeSection !== "updates" && activeSection !== "plugins" && <div className="settings-save-actions">
        <button type="button" className="primary-button settings-save-button" disabled={!settingsChanged} onClick={saveSettings}>
          Save settings
        </button>
      </div>}
    </div>
  );
}
