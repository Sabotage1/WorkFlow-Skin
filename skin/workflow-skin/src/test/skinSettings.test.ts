import { describe, expect, it, vi } from "vitest";
import { defaultGaugeRange } from "../lib/brewGauges";
import { normalizeBrewHome } from "../lib/brewHome";
import {
  DEFAULT_COMMUNITY_API_BASE_URL,
  DEFAULT_MAIN_MENU_ITEMS,
  DEFAULT_STEAM_TIMERS,
  MAX_STEAM_TIMERS,
  defaultSkinSettings,
  isMilkProfile,
  isProfileShown,
  isReviewEnabled,
  loadSkinSettings,
  mainMenuItemsForSettings,
  normalizeSkinSettings,
  profileWorkflowFor,
  saveSkinSettings,
  startupPresetForSettings,
  replaceProfileIdInSettings,
  visibleMainMenuItems
} from "../state/skinSettings";

describe("skin settings", () => {
  it("retains the startup Combo pairing even when its entry ID changes, and remaps copied profiles", () => {
    const raw = {
      presetSlots: [{ label: "Morning", comboId: "c1" }],
      combos: [{ id: "c1", name: "Morning", entries: [{ id: "new-id", bagId: "b1", profileId: "p1" }] }],
      startupPreset: { slotIndex: 0, comboId: "c1", bagId: "b1", profileId: "p1" }
    };
    const settings = normalizeSkinSettings(raw);
    expect(startupPresetForSettings(settings)).toEqual(raw.startupPreset);
    expect(startupPresetForSettings(replaceProfileIdInSettings(settings, "p1", "p1-copy"))).toMatchObject({ profileId: "p1-copy" });
    expect(normalizeSkinSettings({ ...raw, combos: [{ id: "c1", name: "Morning", entries: [{ id: "other", bagId: "b2", profileId: "p1" }] }] }).startupPreset).toBeUndefined();
    expect(normalizeSkinSettings({ ...raw, presetSlots: [{ label: "Morning", profileId: "p1" }] }).startupPreset).toBeUndefined();
  });


  it("adds Combos to the main menu on upgrade and respects later placement", () => {
    const legacy = normalizeSkinSettings({
      mainMenuItems: ["brew", "review", "settings"],
      menuLayout: { main: ["brew", "review"], more: ["settings"] }
    });
    expect(legacy.menuLayout).toEqual({ main: ["brew", "review", "combos"], more: ["settings"] });
    expect(normalizeSkinSettings({ ...legacy, menuLayout: { main: ["brew", "review"], more: ["settings", "combos"] } }).menuLayout)
      .toEqual({ main: ["brew", "review"], more: ["settings", "combos"] });
    expect(normalizeSkinSettings({ ...legacy, menuLayout: { main: ["brew", "review"], more: ["settings"] } }).menuLayout)
      .toEqual({ main: ["brew", "review"], more: ["settings"] });
  });

  it("keeps main Brew layouts ordered, unique, and limited to available cards", () => {
    const layout = normalizeBrewHome({
      widgets: ["last-shot"],
      mainLayout: { left: ["last-shot", "recipe", "coffee-bag", "unknown"], right: ["recipe", "machine", null] }
    }).mainLayout;
    expect(layout).toEqual({ left: ["last-shot", "recipe"], right: ["machine"] });
    expect(normalizeBrewHome({ mainLayout: { left: [], right: [] } }).mainLayout).toEqual({ left: [], right: [] });
    expect(normalizeBrewHome({ mainLayout: { left: [] } }).mainLayout).toBeUndefined();
  });

  it("keeps known full-width Brew cards in order and omits an empty list", () => {
    expect(normalizeBrewHome({ fullWidthCards: ["recipe", "unknown", "current-bag", "recipe", null] }).fullWidthCards)
      .toEqual(["recipe", "current-bag"]);
    expect(normalizeBrewHome({ fullWidthCards: [] }).fullWidthCards).toBeUndefined();
    expect(normalizeBrewHome({ fullWidthCards: "recipe" }).fullWidthCards).toBeUndefined();
  });

  it("keeps custom gauge zones inside espresso limits and preserves an empty live bag display", () => {
    const legacy = { gaugeRanges: {
      groupTemperature: { min: 75, max: 105, zones: [{ from: 75, to: 89, color: "#72acf2" }, { from: 89, to: 105, color: "#70d5a4" }] },
      flow: { min: 0, max: 20, zones: [{ from: 8, to: 20, color: "#f3a76f" }] }
    }, liveBagFields: [] };

    const stored = normalizeBrewHome(legacy);
    expect(stored.gaugeRanges.groupTemperature).toEqual({
      min: 80, max: 100, zones: [{ from: 80, to: 89, color: "#72acf2" }, { from: 89, to: 100, color: "#70d5a4" }]
    });
    expect(stored.gaugeRanges.flow?.max).toBe(20);
    expect(normalizeBrewHome(stored, "de1").gaugeRanges.flow).toEqual({ min: 0, max: 8, zones: [] });
    expect(stored.liveBagFields).toEqual([]);
    expect(defaultGaugeRange("flow", "bengle").max).toBe(20);
    expect(normalizeBrewHome(undefined).liveBagFields).toEqual(["artwork", "name"]);
  });

  it("round-trips profile recipes and preserves them when editing other workflow settings", async () => {
    const api = { getKv: vi.fn().mockResolvedValue({
      profileWorkflows: {
        p1: { milkBased: true, steamTimers: { small: 20 }, brewRecipe: { dose: 20, yield: 45 } },
        p2: { milkBased: false, steamTimers: {}, brewRecipe: { dose: "18.6", yield: 37.2 } }
      }
    }), putKv: vi.fn() };
    const settings = await loadSkinSettings(api);
    expect(settings.profileWorkflows.p1.brewRecipe).toEqual({ dose: 20, yield: 45 });
    expect(settings.profileWorkflows.p2.brewRecipe).toBeUndefined();
    const edited = profileWorkflowFor(settings, "p1");
    edited.milkBased = false;
    edited.brewRecipe!.dose = 21;
    expect(settings.profileWorkflows.p1.brewRecipe?.dose).toBe(20);
    await saveSkinSettings(api, { ...settings, profileWorkflows: { ...settings.profileWorkflows, p1: edited } });
    expect(api.putKv).toHaveBeenCalledWith("workflow-skin", "settings", expect.objectContaining({
      profileWorkflows: expect.objectContaining({ p1: expect.objectContaining({ brewRecipe: { dose: 21, yield: 45 } }) })
    }));
  });
  it("has post-shot review enabled by default", () => {
    expect(defaultSkinSettings.reviewEnabledByProfile).toEqual({});
    expect(defaultSkinSettings.defaultReviewEnabled).toBe(true);
    expect(defaultSkinSettings.profileWorkflows).toEqual({});
    expect(defaultSkinSettings.drinkWorkflows).toEqual([]);
    expect(defaultSkinSettings.skinTitle).toBe("WorkFlow");
    expect(defaultSkinSettings.startupProfileId).toBeUndefined();
    expect(defaultSkinSettings.r2SensorId).toBeUndefined();
    expect(defaultSkinSettings.shownProfileIds).toEqual([]);
    expect((defaultSkinSettings as { communityApiBaseUrl?: string }).communityApiBaseUrl).toBe("https://workflow-skin-community.sabotage1.workers.dev");
    expect(defaultSkinSettings.autoSleepMinutes).toBe(30);
    expect(defaultSkinSettings.r2MeasureDelaySeconds).toBe(20);
    expect(defaultSkinSettings.presetSlotCount).toBe(4);
    expect(defaultSkinSettings.menuCollapsed).toBe(false);
    expect(defaultSkinSettings.mainMenuItems).toEqual(DEFAULT_MAIN_MENU_ITEMS);
    expect(defaultSkinSettings.mainMenuItems).toContain("community");
    expect(defaultSkinSettings.mainMenuItems[defaultSkinSettings.mainMenuItems.length - 2]).toBe("community");
    expect(defaultSkinSettings.mainMenuItems[defaultSkinSettings.mainMenuItems.length - 1]).toBe("settings");
    expect(defaultSkinSettings.hiddenMainMenuItemIds).toEqual([]);
    expect(defaultSkinSettings.topStatusIndicatorIds).toEqual(["machine", "wifi", "scale", "water", "r2", "state", "temperature"]);
    expect(mainMenuItemsForSettings(defaultSkinSettings).indexOf("profiles")).toBeLessThan(mainMenuItemsForSettings(defaultSkinSettings).indexOf("grinders"));
  });

  it("loads default settings when KV is missing", async () => {
    const api = { getKv: vi.fn().mockResolvedValue(null), putKv: vi.fn() };
    const settings = await loadSkinSettings(api);
    expect(settings).toEqual(defaultSkinSettings);
    expect(settings.presetSlots).not.toBe(defaultSkinSettings.presetSlots);
    expect(settings.presetSlots[0]).not.toBe(defaultSkinSettings.presetSlots[0]);
    expect(settings.reviewEnabledByProfile).not.toBe(defaultSkinSettings.reviewEnabledByProfile);
  });

  it("normalizes stale KV settings", async () => {
    const api = {
      getKv: vi.fn().mockResolvedValue({
        presetSlots: [{ label: "Valid" }, { label: 7 }],
        defaultReviewEnabled: "yes",
        reviewEnabledByProfile: { p1: false, p2: true, stale: "no" },
        skinTitle: "Roy's Decent",
        startupProfileId: "p2",
        r2SensorId: "sensor-r2",
        communityApiBaseUrl: " https://example.com/community ",
        autoSleepMinutes: 999,
        r2MeasureDelaySeconds: 44.7,
        presetSlotCount: 12,
        menuCollapsed: true,
        mainMenuItems: ["settings", "profiles", "missing", "brew", "profiles"],
        hiddenMainMenuItemIds: ["history", "settings", "bad"],
        topStatusIndicatorIds: ["wifi", "pressure", "bad", "wifi"],
        shownProfileIds: ["p1", 42, "p2"],
        profileWorkflows: {
          p2: { milkBased: true, steamTimers: { small: 18, medium: 28, large: 42, cortado: 24, overflow: 99 } },
          bad: { milkBased: "yes", steamTimers: { small: "soon" } }
        },
        lastBeanBatchId: 12,
        lastGrinderId: "g1",
        defaultGrinderId: "g2",
        preferredEyMin: 18.5,
        preferredEyMax: Number.POSITIVE_INFINITY
      }),
      putKv: vi.fn()
    };

    const settings = await loadSkinSettings(api);

    expect(settings.presetSlots).toEqual(defaultSkinSettings.presetSlots);
    expect(settings.presetSlots).not.toBe(defaultSkinSettings.presetSlots);
    expect(settings.defaultReviewEnabled).toBe(true);
    expect(settings.reviewEnabledByProfile).toEqual({ p1: false, p2: true });
    expect(settings.skinTitle).toBe("Roy's Decent");
    expect(settings.startupProfileId).toBe("p2");
    expect(settings.r2SensorId).toBe("sensor-r2");
    expect((settings as { communityApiBaseUrl?: string }).communityApiBaseUrl).toBe("https://example.com/community");
    expect(settings.autoSleepMinutes).toBe(240);
    expect(settings.r2MeasureDelaySeconds).toBe(45);
    expect(settings.presetSlotCount).toBe(8);
    expect(settings.menuCollapsed).toBe(true);
    expect(settings.mainMenuItems.slice(0, 2)).toEqual(["profiles", "brew"]);
    expect(settings.menuLayout.main).toEqual(["brew", "steam", "review", "combos"]);
    expect(settings.menuLayout.more[0]).toBe("profiles");
    expect(settings.mainMenuItems[settings.mainMenuItems.length - 2]).toBe("community");
    expect(settings.mainMenuItems[settings.mainMenuItems.length - 1]).toBe("settings");
    expect(settings.mainMenuItems).toEqual(expect.arrayContaining([...DEFAULT_MAIN_MENU_ITEMS]));
    expect(settings.hiddenMainMenuItemIds).toEqual(["history"]);
    expect(settings.topStatusIndicatorIds).toEqual(["wifi", "pressure"]);
    expect(visibleMainMenuItems(settings)).not.toContain("history");
    expect(visibleMainMenuItems(settings)).toContain("settings");
    expect(settings.shownProfileIds).toEqual(["p1", "p2"]);
    expect(settings.profileWorkflows).toEqual({
      p2: { milkBased: true, steamTimers: { small: 18, medium: 28, large: 42, cortado: 24 } }
    });
    expect(Object.keys(settings.profileWorkflows.p2.steamTimers)).toHaveLength(MAX_STEAM_TIMERS);
    expect(settings.lastBeanBatchId).toBeUndefined();
    expect(settings.lastGrinderId).toBe("g1");
    expect(settings.defaultGrinderId).toBe("g2");
    expect(settings.preferredEyMin).toBe(18.5);
    expect(settings.preferredEyMax).toBeUndefined();
  });

  it("normalizes a blank community API URL to the default Worker", async () => {
    const api = {
      getKv: vi.fn().mockResolvedValue({ communityApiBaseUrl: "   " }),
      putKv: vi.fn()
    };

    const settings = await loadSkinSettings(api);

    expect(settings.communityApiBaseUrl).toBe(DEFAULT_COMMUNITY_API_BASE_URL);
  });

  it("loads corrupt review overrides as an empty record", async () => {
    const api = {
      getKv: vi.fn().mockResolvedValue({ defaultReviewEnabled: false, reviewEnabledByProfile: null }),
      putKv: vi.fn()
    };

    const settings = await loadSkinSettings(api);

    expect(settings.reviewEnabledByProfile).toEqual({});
    expect(isReviewEnabled(settings, "p1")).toBe(false);
  });

  it("saves settings to workflow-skin namespace", async () => {
    const api = { getKv: vi.fn(), putKv: vi.fn().mockResolvedValue(undefined) };
    await saveSkinSettings(api, { ...defaultSkinSettings, presetSlots: [{ label: "Light", profileId: "p1" }], shownProfileIds: ["p1"] });
    expect(api.putKv).toHaveBeenCalledWith(
      "workflow-skin",
      "settings",
      expect.objectContaining({ presetSlots: [{ label: "Light", profileId: "p1" }], shownProfileIds: ["p1"] })
    );
  });

  it("hides all profiles from the skin by default", () => {
    expect(isProfileShown(defaultSkinSettings, "p1")).toBe(false);
    expect(isProfileShown({ ...defaultSkinSettings, shownProfileIds: ["p1"] }, "p1")).toBe(true);
  });

  it("uses the default review setting for unknown profiles", () => {
    expect(isReviewEnabled({ ...defaultSkinSettings, defaultReviewEnabled: true }, "missing")).toBe(true);
    expect(isReviewEnabled({ ...defaultSkinSettings, defaultReviewEnabled: false }, "missing")).toBe(false);
  });

  it("uses false review overrides", () => {
    expect(isReviewEnabled({ ...defaultSkinSettings, reviewEnabledByProfile: { p1: false } }, "p1")).toBe(false);
  });

  it("uses true review overrides", () => {
    expect(isReviewEnabled({ ...defaultSkinSettings, defaultReviewEnabled: false, reviewEnabledByProfile: { p1: true } }, "p1")).toBe(true);
  });

  it("uses the default review setting when profileId is missing", () => {
    expect(isReviewEnabled({ ...defaultSkinSettings, defaultReviewEnabled: false })).toBe(false);
    expect(isReviewEnabled({ ...defaultSkinSettings, defaultReviewEnabled: true })).toBe(true);
  });

  it("returns default steam workflow for profiles without milk settings", () => {
    expect(profileWorkflowFor(defaultSkinSettings, "p1")).toEqual({ milkBased: false, steamTimers: DEFAULT_STEAM_TIMERS });
    expect(isMilkProfile(defaultSkinSettings, "p1")).toBe(false);
  });

  it("returns profile-specific milk workflow settings", () => {
    const settings = {
      ...defaultSkinSettings,
      profileWorkflows: {
        p1: { milkBased: true, steamTimers: { small: 22, medium: 32, large: 46 } }
      }
    };

    expect(profileWorkflowFor(settings, "p1")).toEqual({ milkBased: true, steamTimers: { small: 22, medium: 32, large: 46 } });
    expect(isMilkProfile(settings, "p1")).toBe(true);
  });
});
