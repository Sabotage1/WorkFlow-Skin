import { expect, test, type Page } from "@playwright/test";
import type { ShotRecord } from "../src/api/types";
import type { BagAppearance } from "../src/lib/bags";
import type { SkinSettings, SteamTimers } from "../src/state/skinSettings";

async function mockStation(page: Page, { targetYield = 36, scale = true, workFlow = false, scaleAlerts, blockOnNoScale = false, bag, machineModel, shots = [],
  steamTimers, steamStartPhase = "idle" }: {
  targetYield?: number | null; scale?: boolean; workFlow?: boolean; scaleAlerts?: boolean; blockOnNoScale?: boolean;
  bag?: BagAppearance; machineModel?: string; shots?: ShotRecord[];
  steamTimers?: SteamTimers; steamStartPhase?: string;
} = {}) {
  const profile = { title: "Morning espresso", target_weight: targetYield };
  const workflow = { profile, steamSettings: { targetTemperature: 160, duration: 120, flow: 1 }, context: { targetDoseWeight: 18, targetYield, beanBatchId: bag ? "bag-1" : undefined } };
  let settings: Partial<SkinSettings> = { showScaleDisconnectionAlerts: scaleAlerts,
    ...(steamTimers ? { profileWorkflows: { p1: { milkBased: true, steamTimers } } } : {}) };
  let mode = "idle";
  let phase = "idle";
  let polledPhase: string | undefined;
  let weight = 0;
  let weightFlow = 0;
  let elapsed = 0;
  let profileFrame: number | undefined;
  let pressureOverride: number | undefined;
  let blocked = false;
  let blockedDecisions = 0;
  const stateCommands: string[] = [];
  const steamFlows: string[] = [];
  let steamFlow = 1;
  const startedAt = Date.now();
  const timestamp = () => new Date(startedAt + elapsed * 1000).toISOString();
  await page.routeWebSocket("**/ws/v1/**", (socket) => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (socket.url().endsWith("/machine/snapshot")) {
      const send = () => socket.send(JSON.stringify({
        timestamp: timestamp(), state: { state: mode, substate: phase }, groupTemperature: 93,
        pressure: pressureOverride ?? (phase === "pouring" ? 8 : mode === "espresso" ? 4 : 0), flow: phase === "pouring" ? 2 : 0, profileFrame
      }));
      send();
      timer = setInterval(send, 100);
    } else if (scale && socket.url().endsWith("/scale/snapshot")) {
      const send = () => socket.send(JSON.stringify({ timestamp: timestamp(), weight, weightFlow, timerValue: elapsed * 1000 }));
      send();
      timer = setInterval(send, 100);
    } else if (socket.url().endsWith("/machine/shotState")) {
      timer = setInterval(() => {
        if (!blocked) return;
        blocked = false;
        socket.send(JSON.stringify({
          event: "decision", state: "idle", shotId: "blocked-shot", scaleConnected: false,
          decision: { kind: "abort", reason: "noScale" }
        }));
        blockedDecisions++;
      }, 100);
    }
    socket.onClose(() => { if (timer) clearInterval(timer); });
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let body: unknown = {};
    if (/\/api\/v1\/(store|kv)\/workflow-skin\/settings$/.test(path)) {
      if (request.method() !== "GET") settings = request.postDataJSON();
      body = { ...settings, presetSlots: settings.presetSlots ?? [workFlow ? { label: "Morning", drinkWorkflowId: "wf1" } : { label: "Morning", profileId: "p1" }],
        ...(workFlow ? { drinkWorkflows: [{ id: "wf1", name: "No-scale test", steps: [{ type: "brew", id: "brew1", profileId: "p1" }] }] } : {}),
        shownProfileIds: ["p1"], autoSleepMinutes: 0 };
    } else if (path === "/api/v1/workflow") {
      const flow = request.method() === "PUT" ? request.postDataJSON().steamSettings?.flow : undefined;
      if (flow !== undefined) { workflow.steamSettings.flow = flow; steamFlows.push(`workflow ${flow}`); }
      body = workflow;
    } else if (path === "/api/v1/machine/settings") {
      if (request.method() === "POST") { steamFlow = request.postDataJSON().steamFlow; steamFlows.push(`machine ${steamFlow}`); }
      body = { steamFlow };
    }
    else if (path === "/api/v1/profiles") body = [{ id: "p1", profile }];
    else if (path === "/api/v1/machine/info") body = { model: machineModel };
    else if (path === "/api/v1/machine/state") body = {
      connected: true, scaleConnected: scale, state: { state: mode, substate: polledPhase ?? phase },
      waterLevels: { currentLevel: 54, refillLevel: 13 }
    };
    else if (path === "/api/v1/shots") body = { items: shots, total: shots.length };
    else if (path === "/api/v1/shots/latest") body = shots[0] ?? null;
    else if (path.startsWith("/api/v1/store/")) body = null;
    else if (path === "/api/v1/display") body = { brightness: 100 };
    else if (path === "/api/v1/settings") body = { gatewayMode: "tracking", blockOnNoScale };
    else if (path === "/api/v1/info") body = { version: "0.9.1" };
    else if (path === "/api/v1/scale/tare" && !scale) {
      await route.fulfill({ status: 503, json: { error: "No connected scale" } });
      return;
    } else if (request.method() === "PUT" && path.startsWith("/api/v1/machine/state/")) {
      mode = path.split("/").pop()!;
      phase = mode === "espresso" ? "pouring" : mode === "steam" ? steamStartPhase : "idle";
      stateCommands.push(mode);
    }
    else if (path === "/api/v1/devices") body = [{ id: "de1", type: "machine", state: "connected" }];
    else if (path === "/api/v1/beans") body = bag ? [{ id: "bean-1", name: "Halo", roaster: "Pilot", country: "Ethiopia", processing: "Washed" }] : [];
    else if (path === "/api/v1/beans/bean-1/batches") body = bag ? [
      { id: "bag-unselected", beanId: "bean-1", extras: { workflowSkin: { name: "Older Halo bag" } } },
      { id: "bag-1", beanId: "bean-1", roastDate: "2026-04-01", extras: { workflowSkin: { name: "Current Halo bag", ...bag } } }
    ] : [];
    else if (["grinders", "steams", "sensors", "plugins", "devices/scan"].some((key) => path === `/api/v1/${key}`)) body = [];
    await route.fulfill({ status: 200, json: body });
  });
  return {
    get home() { return settings.brewHome; },
    get menuLayout() { return settings.menuLayout; },
    get backgroundColor() { return settings.skinBackgroundColor; },
    get scaleAlerts() { return settings.showScaleDisconnectionAlerts; },
    get blockedDecisions() { return blockedDecisions; },
    stateCommands,
    steamFlows,
    blockShot() { blocked = true; },
    setMode(nextMode: string, nextPhase: string, restPhase?: string) {
      mode = nextMode;
      phase = nextPhase;
      polledPhase = restPhase;
    },
    measure(nextPhase: string, nextElapsed: number, nextWeight: number, frame?: number, pressure?: number) {
      profileFrame = frame;
      pressureOverride = pressure;
      mode = "espresso";
      phase = nextPhase;
      elapsed = nextElapsed;
      weight = nextWeight;
      weightFlow = phase === "pouring" ? 2 : 0;
    }
  };
}

test("shows brew preparation until extraction and starts the graph at real preinfusion", async ({ page }, testInfo) => {
  const api = await mockStation(page);
  await page.goto("/");
  const station = page.getByRole("region", { name: "Shot station" });
  await expect(station).toBeVisible();
  const panel = page.getByRole("region", { name: "Brew preparation" });
  const graph = page.getByRole("img", { name: "Shot pressure graph" });
  api.measure("preparingForShot", 0, 0);
  await expect(panel.getByRole("heading", { name: "Preparing to brew" })).toBeVisible();
  await expect(station.locator(".de1-tablet-graph")).toHaveAttribute("data-display", "preparing");
  await expect(station.locator(".de1-stream")).not.toHaveAttribute("data-pouring");
  await expect(graph).toHaveCount(0);
  api.measure("preparingForShot", 8, 0);
  await expect(panel).toContainText("93.0 °C");
  await expect(panel.getByText("Connected", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("brew-preparing.png") });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(panel.locator(".brew-heat-core")).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  api.measure("preinfusion", 9, 0);
  await expect(graph).toBeVisible();
  await expect(panel).toHaveCount(0);
  await expect(station.locator(".de1-tablet-graph")).toHaveAttribute("data-display", "graph");
  api.measure("pouring", 22, 18);
  await expect(graph.getByText("13s", { exact: true })).toBeVisible();
  await expect(station.locator(".de1-stream")).toHaveAttribute("data-pouring", "true");
  await expect(station).toContainText("13 s");
  await page.screenshot({ path: testInfo.outputPath("brew-after-preparation.png") });
});

test("shares loaded shot duration between the Last shot widget and bag history", async ({ page }) => {
  const shot: ShotRecord = { id: "shot-pr18", timestamp: "2026-12-27T09:00:00Z",
    workflow: { profile: { title: "Morning espresso" }, context: { beanBatchId: "bag-1", targetDoseWeight: 20, grinderSetting: "44" } },
    annotations: { actualDoseWeight: 20, actualYield: 37.6 } };
  await mockStation(page, { shots: [shot], bag: { icon: "leaf" } });
  let detailRequests = 0;
  await page.route("**/api/v1/shots/shot-pr18", async (route) => {
    detailRequests++;
    await route.fulfill({ json: { ...shot, measurements: [
      { machine: { timestamp: shot.timestamp, state: { state: "espresso", substate: "preinfusion" } } },
      { machine: { timestamp: "2026-12-27T09:00:42.200Z", state: { state: "espresso", substate: "pouring" } } }
    ] } });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  await page.getByLabel("Last shot", { exact: true }).check();
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(page.getByText("20 g → 37.6 g (42.2 s) · grind 44", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Bag history" }).click();
  await expect(page.getByText("Grind 44 · 20 g → 37.6 g (42.2 s)", { exact: true })).toBeVisible();
  expect(detailRequests).toBe(1);
});

test("keeps Brew compact and remembers widgets and the DE1 appearance", async ({ page }, testInfo) => {
  const api = await mockStation(page);
  await page.goto("/");
  const station = page.getByRole("region", { name: "Shot station" });
  await expect(station).toHaveAttribute("data-finish", "black");
  await expect(station).toHaveAttribute("data-chassis", "black");
  const nav = page.getByRole("navigation", { name: "Workflow navigation" });
  await expect(nav.locator(".nav-button")).toHaveText(["Brew", "Steam", "Shots", "Combos", "More"]);
  await expect(page.getByRole("heading", { name: "Last shot" })).toHaveCount(0);
  await expect(page.getByLabel("Edit recipe")).toContainText("18 g in → 36 g out");
  await page.screenshot({ path: testInfo.outputPath("brew-home.png") });
  await page.getByRole("button", { name: "Customize home" }).click();
  await page.getByLabel("Machine finish").selectOption("clear");
  await expect(station).toHaveAttribute("data-finish", "clear");
  await expect(station).toHaveAttribute("data-chassis", "black");
  await page.getByLabel("Machine finish").selectOption("white");
  await expect(station).toHaveAttribute("data-chassis", "white");
  const portafilter = page.getByRole("combobox", { name: "Portafilter handle", exact: true });
  const group = page.getByRole("combobox", { name: "Group-head handle", exact: true });
  await expect(portafilter).toHaveValue("natural");
  await expect(group).toHaveValue("natural");
  await expect(portafilter.getByRole("option", { name: "Black resin" })).toHaveCount(0);
  await expect(station.locator(".de1-photo")).toHaveAttribute("src", "/de1xl-white.webp");
  await station.screenshot({ path: testInfo.outputPath("de1-white.png") });
  await page.getByLabel("Machine finish").selectOption("custom");
  await page.getByLabel("Case color").fill("#287fab");
  await page.getByRole("combobox", { name: "Portafilter handle", exact: true }).selectOption("oak");
  await page.getByRole("combobox", { name: "Group-head handle", exact: true }).selectOption("olive");
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  await page.getByLabel("Last shot", { exact: true }).check();
  await page.getByRole("button", { name: "Save home" }).click();
  await expect.poll(() => api.home).toMatchObject({
    widgets: ["last-shot"], finish: "custom", caseColor: "#287fab", portafilter: "oak", groupHandle: "olive"
  });
  await page.reload();
  await expect(station).toHaveAttribute("data-finish", "custom");
  await expect(station.locator(".de1-portafilter")).toHaveAttribute("data-material", "oak");
  await expect(station.locator(".de1-group-handle")).toHaveAttribute("data-material", "olive");
  await expect(page.getByRole("heading", { name: "Last shot", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recommended profiles" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("brew-custom.png") });
  await page.setViewportSize({ width: 390, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  await page.getByLabel("Last shot", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Customize home" }).click();
  const model = page.getByLabel("Machine model");
  const panels = page.getByLabel("Bengle panels");
  const photo = station.locator(".de1-photo");
  await expect(panels).toHaveCount(0);
  await model.selectOption("bengle");
  await expect(panels.getByRole("option")).toHaveText(["Oak wood", "Silver wings", "Gold wings"]);
  await expect(panels).toHaveValue("oak");
  await expect(photo).toHaveAttribute("src", "/bengle-oak-wing.webp");
  await panels.selectOption("silver");
  await expect(photo).toHaveAttribute("src", "/bengle-silver-wing.webp");
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await panels.selectOption("gold");
  await expect(photo).toHaveAttribute("src", "/bengle-gold-wing.webp");
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(page.getByRole("heading", { name: "Last shot", exact: true })).toHaveCount(0);
  await expect.poll(() => api.home).toMatchObject({ model: "bengle", benglePanel: "gold" });
  await page.reload();
  await expect(station.getByRole("heading", { name: "Decent Bengle" })).toBeVisible();
  await expect(photo).toHaveAttribute("src", "/bengle-gold-wing.webp");
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Customize home" }).click();
  await model.selectOption("de1");
  await expect(panels).toHaveCount(0);
  await expect(station).toHaveAttribute("data-finish", "custom");
  await expect(station.locator(".de1-portafilter")).toHaveAttribute("data-material", "oak");
  await model.selectOption("bengle");
  await expect(panels).toHaveValue("gold");
  await panels.selectOption("silver");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(photo).toHaveAttribute("src", "/bengle-gold-wing.webp");
});

test("keeps the current bag and its guidance beneath the machine on a short tablet", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await mockStation(page, { bag: { icon: "leaf" }, shots: [{
    id: "one-shot", timestamp: "2026-11-27T08:50:00Z",
    workflow: { context: { beanBatchId: "bag-1", grinderSetting: "3.4", targetDoseWeight: 18 } },
    annotations: { actualYield: 36 }
  }] });
  await page.goto("/");
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  await page.getByRole("checkbox", { name: "Bag guidance", exact: true }).check();
  await page.getByRole("button", { name: "Save home" }).click();

  const station = page.getByRole("region", { name: "Shot station" });
  const bag = page.getByRole("region", { name: "Current bag", exact: true });
  const guidance = bag.getByRole("heading", { name: "Bag guidance", exact: true });
  await expect(bag.getByRole("button", { name: "Current bag: Current Halo bag" })).toBeVisible();
  await expect(bag.locator(".bag-artwork svg.lucide-leaf")).toBeInViewport({ ratio: 1 });
  await expect(guidance).toBeInViewport({ ratio: 1 });
  await expect(bag.getByText("Suggested grind 3.4")).toBeInViewport({ ratio: 1 });
  await expect(bag.getByText("Based on 1 previous shot")).toBeInViewport({ ratio: 1 });
  const stationBounds = (await station.boundingBox())!;
  const bagBounds = (await bag.boundingBox())!;
  expect(bagBounds.x).toBeCloseTo(stationBounds.x, 0);
  expect(bagBounds.y).toBeGreaterThanOrEqual(stationBounds.y + stationBounds.height);
});

test("shows chosen Brew cards full width above the columns", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1006, height: 600 });
  const api = await mockStation(page, { bag: { icon: "leaf" } });
  await page.goto("/");
  const bag = page.getByRole("region", { name: "Current bag", exact: true });
  const recipe = page.getByRole("form", { name: "Recipe" });
  const main = page.locator(".brew-main-area");
  const arrange = page.getByRole("button", { name: "Arrange widgets" });
  await expect(bag.getByText("Roaster", { exact: true })).toHaveCount(0);

  await arrange.click();
  for (const name of ["Show Current bag full width", "Show Recipe full width"]) {
    const toggle = page.getByRole("button", { name });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  }
  await page.screenshot({ path: testInfo.outputPath("arrange-full-width.png"), fullPage: true });
  await page.getByRole("button", { name: "Save home" }).click();
  await expect.poll(() => api.home?.fullWidthCards).toEqual(["current-bag", "recipe"]);
  await page.reload();

  await expect(bag.getByText("Pilot", { exact: true })).toBeVisible();
  await expect(bag.getByText("Current Halo bag", { exact: true })).toBeVisible();
  const save = recipe.getByRole("button", { name: "Save recipe" });
  await expect(recipe.getByLabel("Dose")).toHaveValue("18");
  await expect(recipe.getByLabel("Ratio")).toHaveValue("2");
  await expect(recipe.getByLabel("Yield")).toHaveValue("36");
  await expect(save).toHaveCount(0);
  await expect(main.locator('[data-main-card="current-bag"], [data-main-card="recipe"]')).toHaveCount(0);
  const mainBounds = (await main.boundingBox())!;
  const bagBounds = (await bag.boundingBox())!;
  const recipeBounds = (await page.getByRole("region", { name: "Next shot" }).boundingBox())!;
  expect(bagBounds.width).toBeCloseTo(mainBounds.width, 0);
  expect(recipeBounds.width).toBeCloseTo(mainBounds.width, 0);
  expect(recipeBounds.y).toBeGreaterThanOrEqual(bagBounds.y + bagBounds.height);
  expect(mainBounds.y).toBeGreaterThanOrEqual(recipeBounds.y + recipeBounds.height);
  await page.screenshot({ path: testInfo.outputPath("full-width.png") });
  await recipe.getByLabel("Dose").fill("20");
  await expect(recipe.getByLabel("Yield")).toHaveValue("40");
  await expect(save).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("full-width-recipe-changed.png") });
  await recipe.getByLabel("Dose").fill("18");
  await expect(save).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 680 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await arrange.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Show Current bag full width" }).click();
  await page.getByRole("button", { name: "Remove Recipe", exact: true }).click();
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(main.getByRole("region", { name: "Current bag" })).toBeVisible();
  await expect(recipe).toHaveCount(0);
  await expect.poll(() => api.home?.fullWidthCards).toBeUndefined();
});

test("shows presets and the machine full width", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1006, height: 900 });
  await mockStation(page, { bag: { icon: "leaf" } });
  await page.goto("/");
  await page.getByRole("button", { name: "Arrange widgets" }).click();
  for (const card of ["Presets", "Machine"]) await page.getByRole("button", { name: `Show ${card} full width` }).click();
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(page.locator(".brew-full-width").getByRole("region", { name: "Shot station" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Customize home" })).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("full-width-presets-machine.png"), fullPage: true });
});

test("arranges main Brew cards by touch and saves added or removed cards", async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const api = await mockStation(page, { bag: { icon: "leaf" } });
  await page.goto("/");
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  await page.getByRole("checkbox", { name: "Bag guidance", exact: true }).check();
  await page.getByRole("button", { name: "Save home" }).click();
  const arrange = page.getByRole("button", { name: "Arrange widgets" });
  await arrange.click();
  const editor = page.getByRole("group", { name: "Arrange widgets" });
  await expect(editor.getByRole("button", { name: "Main area" })).toHaveAttribute("aria-pressed", "true");
  const board = editor.locator(".brew-main-area");
  const recipe = board.locator('[data-main-card="recipe"]');
  const right = board.locator('[data-side="right"]');
  const rightBag = right.locator('[data-main-card="current-bag"]');
  await expect(rightBag.getByText("Bag guidance", { exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Remove Bag guidance" }).click();
  await expect(rightBag.getByText("Bag guidance", { exact: true })).toHaveCount(0);
  const touch = await context.newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const moveRecipe = editor.getByRole("button", { name: "Move Recipe", exact: true });
  await moveRecipe.scrollIntoViewIfNeeded();
  const source = (await moveRecipe.boundingBox())!;
  const destination = (await rightBag.boundingBox())!;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: source.x + 20, y: source.y + 20 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: destination.x + 70, y: destination.y + 8 }] });
  await expect(recipe).toHaveAttribute("data-dragging", "true");
  await expect(board.locator(".brew-main-drop")).toBeVisible();
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(right.locator('[data-main-card="recipe"]')).toBeAttached();

  const add = editor.getByRole("combobox", { name: "Add to main area" });
  await add.selectOption("last-shot");
  await add.selectOption("bag-guide");
  await expect(board.locator('[data-main-card="last-shot"]')).toBeVisible();
  await expect(board.locator('[data-main-card="bag-guide"]')).toHaveCount(1);
  await expect(rightBag.getByText("Bag guidance", { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 1130 });
  await page.screenshot({ path: testInfo.outputPath("arrange-main-brew.png") });
  await editor.getByRole("button", { name: "Remove Machine", exact: true }).click();
  await editor.getByRole("button", { name: "Save home" }).click();
  await expect.poll(() => api.home?.mainLayout).toEqual({
    left: ["presets", "last-shot", "bag-guide"], right: ["recipe", "current-bag"]
  });
  await expect(page.getByRole("region", { name: "Shot station" })).toHaveCount(0);
  await expect(arrange).toBeFocused();

  await page.reload();
  const main = page.locator(".brew-main-area");
  await expect(main.locator('[data-side="right"] h2')).toHaveCount(0);
  await expect(main.locator('[data-side="right"]').getByLabel("Edit recipe")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Last shot" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Home widgets", exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 680 });
  await expect(main.getByRole("region", { name: "Current bag" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await arrange.click();
  await add.selectOption("machine");
  await editor.getByRole("button", { name: "Remove Last shot", exact: true }).click();
  await editor.getByRole("button", { name: "Save home" }).click();
  await expect(page.getByRole("region", { name: "Shot station" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Last shot" })).toHaveCount(0);
  await expect.poll(() => api.home?.widgets).toEqual(["bag-guide"]);
});

test("moves and resizes widgets by touch, enforces size limits, and restores the layout", async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const api = await mockStation(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  for (const name of ["Last shot", "Shot activity", "Coffee bag", "Bag guidance"]) {
    await page.getByRole("checkbox", { name, exact: true }).check();
  }
  await page.getByRole("button", { name: "Save home" }).click();
  await page.getByRole("button", { name: "Arrange widgets" }).click();

  const editor = page.getByRole("group", { name: "Arrange widgets" });
  await editor.getByRole("button", { name: "Home widgets", exact: true }).click();
  const lastShot = editor.locator('[data-widget="last-shot"]');
  const moveHandle = editor.getByRole("button", { name: "Move Last shot", exact: true });
  const resizeHandle = editor.getByRole("button", { name: "Resize Last shot", exact: true });
  await editor.getByRole("checkbox", { name: "Keep Bag guidance under Current bag" }).uncheck();
  await expect(editor.getByRole("button", { name: "Move Bag guidance", exact: true })).toBeAttached();
  await editor.getByRole("checkbox", { name: "Keep Bag guidance under Current bag" }).check();

  const touch = await context.newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const drag = async (handle: typeof moveHandle, dx: number, dy: number) => {
    await handle.scrollIntoViewIfNeeded();
    const bounds = (await handle.boundingBox())!;
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: center.x + dx, y: center.y + dy }] });
    await expect(lastShot).toHaveAttribute("data-dragging", "true");
    await expect(editor.locator(".brew-widget-drop")).toBeVisible();
  };
  const gap = 8;
  const step = (await lastShot.boundingBox())!.width + gap;
  await drag(moveHandle, step, 0);
  await expect.poll(async () => (await lastShot.boundingBox())!.x).toBeGreaterThan(500);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(lastShot).toHaveCSS("grid-column", "2 / span 1");
  await expect(editor.locator('[data-widget="shot-activity"]')).toHaveCSS("grid-column", "1 / span 1");

  await drag(resizeHandle, step * 0.6, 0);
  await expect(lastShot).toHaveCSS("grid-column", "2 / span 2");
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await resizeHandle.press("ArrowUp");
  await expect(lastShot).toHaveAttribute("data-height", "3");
  await resizeHandle.press("ArrowDown");
  await expect(lastShot).toHaveAttribute("data-height", "4");

  await editor.getByRole("button", { name: "Pinned while brewing", exact: true }).click();
  const resizePressure = editor.getByRole("button", { name: "Resize Pressure", exact: true });
  await resizePressure.press("ArrowRight");
  await expect(editor.locator('[data-widget="pressure"]')).toHaveCSS("grid-column", "1 / span 2");
  await editor.getByRole("button", { name: "Save home" }).click();
  await expect.poll(() => api.home?.widgetLayouts).toMatchObject({
    home: { 3: { "last-shot": { column: 1, row: 0, width: 2, height: 4 } } },
    live: { 3: { pressure: { column: 0, row: 0, width: 2, height: 1 } } }
  });
  await page.reload();
  const homeGrid = page.getByRole("region", { name: "Home widgets", exact: true });
  await expect(homeGrid.locator('[data-widget="last-shot"]')).toHaveCSS("grid-column", "2 / span 2");
  await page.setViewportSize({ width: 390, height: 680 });
  await expect(homeGrid.locator('[data-widget="last-shot"]')).toHaveCSS("grid-column", "1 / span 1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1280, height: 900 });
  api.measure("pouring", 8, 12);
  const pinned = page.getByRole("region", { name: "Pinned brew widgets" });
  await expect(pinned.locator('[data-widget="pressure"]')).toHaveCSS("grid-column", "1 / span 2");
  await expect(pinned.getByRole("img", { name: /Pressure: 8.0 bar/ })).toBeVisible();
});

test("adds home widgets and pins live gauges with saved custom zones", async ({ page }, testInfo) => {
  const api = await mockStation(page);
  await page.goto("/");
  const openWidgets = () => page.getByRole("button", { name: "Widgets", exact: true }).click();
  await openWidgets();
  const picker = page.getByRole("group", { name: "Home widgets", exact: true });
  await expect(picker.getByRole("checkbox")).toHaveCount(6);
  await picker.getByRole("checkbox", { name: "Coffee bag" }).check();
  await picker.getByRole("checkbox", { name: "Shot activity" }).check();
  await picker.getByRole("checkbox", { name: "Extraction" }).check();
  const pinned = page.getByRole("group", { name: "Pinned while brewing" });
  await pinned.getByLabel("Mix temp", { exact: true }).check();
  await pinned.getByText("Pressure range & zones").click();
  const editor = pinned.locator("details[open]");
  await editor.getByLabel("Min", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(page.getByRole("alert")).toHaveText(/Check the pressure range and zones/);
  await editor.getByLabel("Max", { exact: true }).fill("16");
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(page.getByRole("alert")).toHaveText(/between 0 and 12 bar/);
  await editor.getByLabel("Max", { exact: true }).fill("12");
  await editor.getByRole("group", { name: "Zone 1" }).getByLabel("From").fill("2");
  await editor.getByRole("group", { name: "Zone 2" }).getByLabel("Color").fill("#ba77ee");
  await editor.getByRole("button", { name: "Remove zone 3" }).click();
  await editor.getByRole("button", { name: "Add zone" }).click();
  const added = editor.getByRole("group", { name: "Zone 3" });
  await added.getByLabel("From").fill("9");
  await added.getByLabel("To").fill("12");
  await page.getByRole("button", { name: "Save home" }).click();
  await expect.poll(() => api.home?.gaugeRanges.pressure).toMatchObject({
    min: 2, max: 12, zones: [{ from: 2, to: 6 }, { from: 6, to: 9, color: "#ba77ee" }, { from: 9, to: 12 }]
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Shot activity" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coffee bag" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Extraction" })).toBeVisible();
  const row = page.getByRole("region", { name: "Pinned brew widgets" });
  await expect(row).toHaveCount(0);
  api.measure("preinfusion", 0, 0, 0);
  await expect(row.getByRole("img", { name: /Pressure: 4.0 bar.*Stage max 4.0 bar/ })).toBeVisible();
  api.measure("pouring", 13, 18, 1);
  await expect(row.getByRole("img", { name: /Pressure: 8.0 bar.*Stage max 8.0 bar/ })).toBeVisible();
  api.measure("pouring", 14, 20, 1, 6);
  await expect(row.getByRole("img", { name: /Pressure: 6.0 bar.*Stage max 8.0 bar/ })).toBeVisible();
  api.measure("pouring", 16, 24, 2, 7);
  await expect(row.getByRole("img", { name: /Pressure: 7.0 bar.*Stage max 7.0 bar/ })).toBeVisible();
  api.measure("pouring", 17, 26, 2);
  const pressure = row.getByRole("img", { name: "Pressure: 8.0 bar. Range 2 to 12 bar. Stage max 8.0 bar" });
  await expect(pressure).toHaveAttribute("data-zone-color", "#ba77ee");
  await expect(row.getByRole("img", { name: /Flow: 2.0 mL/ })).toBeVisible();
  await expect(row.getByRole("img", { name: /Group temp: 93.0/ })).toBeVisible();
  await expect(row.getByRole("img", { name: /Mix temp: Waiting/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("brew-widgets.png") });

  await page.setViewportSize({ width: 390, height: 500 });
  await page.getByText("Shot details", { exact: true }).click();
  const surface = page.locator(".page-surface");
  await surface.evaluate((element) => { element.scrollTop = 180; });
  await expect.poll(() => surface.evaluate((element) => element.scrollTop)).toBeGreaterThan(150);
  const pinnedY = (await row.boundingBox())!.y;
  expect(pinnedY - (await surface.boundingBox())!.y).toBeLessThan(14);
  await surface.evaluate((element) => { element.scrollTop = 270; });
  await expect.poll(() => surface.evaluate((element) => element.scrollTop)).toBeGreaterThan(220);
  await expect.poll(async () => (await row.boundingBox())!.y).toBeCloseTo(pinnedY, 0);
  await expect(row).toBeInViewport({ ratio: 0.99 });
});

test("previews every widget and applies the connected machine's espresso limits", async ({ page }) => {
  const api = await mockStation(page, { machineModel: "Bengle" });
  await page.goto("/");
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  const home = page.getByRole("group", { name: "Home widgets", exact: true });
  for (const label of ["Bag guidance", "Recommended profiles", "Last shot", "Coffee bag", "Shot activity", "Extraction"]) {
    await home.getByRole("button", { name: `Preview ${label}`, exact: true }).click();
    const preview = home.getByRole("group", { name: `${label} preview` });
    await expect(preview.getByRole("heading", { name: label })).toBeVisible();
    await expect(preview.getByText("Example data")).toBeVisible();
    await expect(home.getByRole("checkbox", { name: label, exact: true })).not.toBeChecked();
  }
  const pinned = page.getByRole("group", { name: "Pinned while brewing" });
  for (const label of ["Pressure", "Flow", "Group temp", "Mix temp"]) {
    await pinned.getByRole("button", { name: `Preview ${label}`, exact: true }).click();
    await expect(pinned.getByRole("group", { name: `${label} preview` }).getByRole("img", { name: new RegExp(label) })).toBeVisible();
  }
  await pinned.getByRole("button", { name: "Preview Flow", exact: true }).click();
  const flow = pinned.getByRole("group", { name: "Flow preview" });
  await expect(flow.getByRole("img")).toHaveAttribute("aria-label", "Flow: 2.5 mL/s. Range 0 to 20 mL/s");
  await flow.getByRole("slider", { name: "Sample reading" }).fill("9");
  await expect(flow.getByRole("img")).toHaveAttribute("aria-label", "Flow: 9.0 mL/s. Range 0 to 20 mL/s");
  await pinned.getByText("Group temp range & zones").click();
  const group = pinned.locator("details[open]");
  const max = group.getByLabel("Max", { exact: true });
  await expect(max).toHaveAttribute("max", "100");
  await expect(group.getByLabel("Min", { exact: true })).toHaveAttribute("min", "80");
  await max.fill("105");
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(page.getByRole("alert")).toContainText("between 80 and 100 °C");
  expect(api.home).toBeUndefined();
  await max.fill("100");
  await group.getByRole("group", { name: "Zone 3" }).getByLabel("To").fill("105");
  await page.getByRole("button", { name: "Save home" }).click();
  await expect(page.getByRole("alert")).toContainText("between 80 and 100 °C");
  await group.getByRole("group", { name: "Zone 3" }).getByLabel("To").fill("100");
  await page.getByRole("button", { name: "Save home" }).click();
  await expect.poll(() => api.home?.gaugeRanges.groupTemperature?.max).toBe(100);
  api.measure("pouring", 10, 12);
  await expect(page.getByRole("region", { name: "Pinned brew widgets" }).getByRole("img", { name: /Flow:.*Range 0 to 20/ })).toBeVisible();
});

test("remembers the bag details chosen for the live machine", async ({ page }) => {
  const api = await mockStation(page, { bag: { icon: "leaf" } });
  await page.goto("/");
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  const fields = page.getByRole("group", { name: "Bag details above the live machine" });
  await fields.getByRole("checkbox", { name: "Photo or icon" }).uncheck();
  await fields.getByRole("checkbox", { name: "Bag name" }).uncheck();
  await fields.getByRole("checkbox", { name: "Roaster" }).check();
  await fields.getByRole("checkbox", { name: "Origin" }).check();
  await fields.getByRole("checkbox", { name: "Roast date" }).check();
  await page.getByRole("button", { name: "Save home" }).click();
  await expect.poll(() => api.home?.liveBagFields).toEqual(["roaster", "origin", "roastDate"]);
  await page.reload();
  api.measure("pouring", 10, 12);
  const station = page.getByRole("region", { name: "Shot station" });
  await expect(station.getByText("Pilot", { exact: true })).toBeVisible();
  await expect(station.getByText("Ethiopia", { exact: true })).toBeVisible();
  await expect(station.getByText("Roast date", { exact: true })).toBeVisible();
  await expect(station.getByText("Current Halo bag")).toHaveCount(0);
  await expect(station.getByText("Washed")).toHaveCount(0);
  await expect(station.locator(".bag-artwork")).toHaveCount(0);
});

test("brings each home settings panel into view and returns focus when closed", async ({ page }, testInfo) => {
  await mockStation(page);
  await page.setViewportSize({ width: testInfo.project.name === "tablet" ? 1024 : 390, height: 480 });
  await page.goto("/");
  const surface = page.locator(".page-surface");
  for (const [button, title] of [["Customize home", "Customize home"], ["Widgets", "Widget settings"]]) {
    if (button === "Widgets") await page.emulateMedia({ reducedMotion: "reduce" });
    const trigger = page.getByRole("button", { name: button, exact: true });
    await trigger.click();
    const heading = page.getByRole("heading", { name: title, exact: true });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => surface.evaluate((element) => element.scrollTop)).toBeGreaterThan(20);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(heading).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toBeInViewport({ ratio: 0.99 });
  }
});

test("edits menu placement and order, then restores the layout on reload", async ({ page }) => {
  const api = await mockStation(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Workflow navigation" });
  await nav.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Skin settings" }).click();
  await page.getByText("Menu layout", { exact: true }).click();

  await page.getByLabel("Profiles placement").selectOption("main");
  await page.getByLabel("Steam placement").selectOption("hidden");
  await page.getByRole("button", { name: "Move Profiles up" }).click();
  await page.getByRole("button", { name: "Move Profiles up" }).click();
  await page.getByRole("button", { name: "Move Profiles up" }).click();
  await page.getByRole("button", { name: "Move Settings up" }).click();
  await expect(page.getByLabel("Settings placement").getByRole("option", { name: "Hidden" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect.poll(() => api.menuLayout).toEqual({
    main: ["profiles", "brew", "review", "combos"],
    more: ["workflows", "bags", "grinders", "settings", "community"]
  });

  await page.reload();
  await expect(nav.getByRole("button", { name: "Profiles" })).toBeVisible();
  await expect(nav.locator(".nav-button")).toHaveText(["Profiles", "Brew", "Shots", "Combos", "More"]);
  await nav.getByRole("button", { name: "More" }).click();
  const more = page.getByRole("region", { name: "More destinations" });
  await expect(more.getByRole("button")).toHaveText(["Work Flows", "Bags", "Grinders", "Settings", "Community"]);
  await expect(page.getByRole("button", { name: "Steam", exact: true })).toHaveCount(0);
});

test("sets the Brew preset count with a slider and replaces a generated title", async ({ page }, testInfo) => {
  await mockStation(page);
  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Skin settings" }).click();
  const count = page.getByRole("slider", { name: "Preset cards on main page" });
  await expect(count).toHaveValue("4");
  if (testInfo.project.name === "tablet") {
    const touch = await page.context().newCDPSession(page);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await count.evaluate((input) => input.scrollIntoView({ block: "center" }));
    await count.click({ trial: true });
    const bounds = (await count.boundingBox())!;
    const y = bounds.y + bounds.height / 2;
    const startX = bounds.x + 11 + (bounds.width - 22) * 3 / 7;
    const endX = bounds.x + bounds.width - 11;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: startX, y }] });
    for (let i = 1; i <= 5; i += 1) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startX + (endX - startX) * i / 5, y }] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  } else {
    await count.press("End");
  }
  await expect(count).toHaveValue("8");
  const title = page.getByRole("textbox", { name: "Preset 5 title" });
  await expect(title).toHaveValue("Preset 5");
  await title.clear();
  await expect(title).toHaveValue("");
  await title.pressSequentially("Weekend espresso");
  await expect(title).toHaveValue("Weekend espresso");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();

  await page.reload();
  const presets = page.getByRole("region", { name: "Presets" });
  await expect(presets.locator(".preset-button")).toHaveCount(8);
  await expect(presets.getByText("Weekend espresso", { exact: true })).toBeVisible();
});

test("keeps the gradient when changing or resetting the background color", async ({ page }) => {
  const api = await mockStation(page);
  await page.goto("/");
  const shell = page.locator(".app-shell");
  await expect(shell).toHaveCSS("--skin-background-glow", "#4b91f055");
  await expect(shell).toHaveCSS("background-image", /radial-gradient.*linear-gradient/);

  const openSkinSettings = async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Skin settings" }).click();
  };
  await openSkinSettings();
  const color = page.getByLabel("Background color", { exact: true });
  await expect(color).toHaveValue("#4b91f0");
  await color.fill("#bc54a1");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect.poll(() => api.backgroundColor).toBe("#bc54a1");

  await page.reload();
  await expect(shell).toHaveCSS("--skin-background-glow", "#bc54a155");
  await expect(shell).toHaveCSS("background-image", /radial-gradient.*linear-gradient/);
  await openSkinSettings();
  await expect(color).toHaveValue("#bc54a1");
  await page.getByRole("button", { name: "Reset background color", exact: true }).click();
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect.poll(() => api.backgroundColor).toBeUndefined();
  await expect(shell).toHaveCSS("--skin-background-glow", "#4b91f055");
});

for (const [model, finish, benglePanel] of [
  ["de1", "black"], ["de1", "white"], ["bengle", "black", "oak"],
  ["bengle", "black", "silver"], ["bengle", "black", "gold"]
] as const) {
  test(`${model} ${benglePanel ?? finish} pours during extraction, fills the cup from scale weight, and respects reduced motion`, async ({ page }, testInfo) => {
    const api = await mockStation(page);
    await page.goto("/");
    const station = page.getByRole("region", { name: "Shot station" });
    await expect(station.getByRole("heading", { name: "Decent DE1" })).toBeVisible();
    if (model === "bengle" || finish === "white") {
      await page.getByRole("button", { name: "Customize home" }).click();
      await page.getByLabel("Machine model").selectOption(model);
      if (finish === "white") await page.getByLabel("Machine finish").selectOption(finish);
      if (benglePanel) await page.getByLabel("Bengle panels").selectOption(benglePanel);
      await page.getByRole("button", { name: "Save home" }).click();
      await expect.poll(() => api.home).toMatchObject({ model, finish });
    }
    const scene = station.locator(".de1-scene");
    const tablet = station.locator(".de1-tablet-graph");
    await expect(tablet).toHaveAttribute("data-display", "home");
    await expect(tablet.locator(".de1-tablet-home")).toContainText("Presets");
    await expect(tablet.locator("image")).toHaveAttribute("href", (await station.locator(".de1-photo").getAttribute("src"))!);
    await expect(tablet.locator("[data-series]")).toHaveCount(0);
    const idleWidth = (await scene.boundingBox())!.width;
    api.measure("preinfusion", 0, 0);
    await expect(station.getByRole("heading", { name: "No bag selected" })).toBeVisible();
    await expect(tablet).toHaveAttribute("data-display", "graph");
    await expect(tablet.locator(".de1-tablet-home")).toHaveCount(0);
    const graph = page.getByRole("img", { name: "Shot pressure graph" });
    await expect(graph).toBeInViewport();
    await expect(graph.locator(".shot-graph-series.pressure")).toBeAttached();
    const stationBounds = (await station.boundingBox())!;
    const graphBounds = (await graph.boundingBox())!;
    expect(graphBounds.x).toBeGreaterThanOrEqual(stationBounds.x + stationBounds.width);
    expect(graphBounds.y).toBeLessThan(stationBounds.y + stationBounds.height);
    expect((await scene.boundingBox())!.width).toBeLessThan(idleWidth);
    await expect(station.locator(".de1-stream")).not.toHaveAttribute("data-pouring");
    api.measure("pouring", 13, 18);
    await expect(station).toHaveAttribute("data-model", model);
    if (benglePanel) await expect(station).toHaveAttribute("data-bengle-panel", benglePanel);
    const progress = station.getByRole("progressbar", { name: "Shot yield progress" });
    await expect(progress).toHaveAttribute("aria-valuenow", "50");
    await expect.poll(() => station.locator(".de1-coffee").evaluate((element) => {
      const position = new DOMMatrixReadOnly(getComputedStyle(element).transform).m42;
      return position / element.getBoundingClientRect().height;
    })).toBeCloseTo(0.5, 1);
    await expect(station.locator(".de1-stream")).toHaveAttribute("data-pouring", "true");
    await expect(station.locator(".de1-stream")).toHaveCSS("animation-name", "de1-pour");
    const tabletPressure = station.locator('.de1-tablet-graph [data-series="pressure"]');
    await expect(tabletPressure).toHaveAttribute("points", /13\.0,106\.0.+231\.0,66\.0/);
    await expect(station.locator('.de1-tablet-graph [data-series="flow"]')).toBeAttached();
    await expect(station.locator('.de1-tablet-graph [data-series="groupTemperature"]')).toBeAttached();
    await expect(station).toContainText("18 / 36 g");
    await expect(station).toContainText("13 s");
    await expect(graph.getByText("13s", { exact: true })).toBeVisible();
    await expect(graph.locator(".shot-graph-series.flow")).toBeVisible();
    await expect(page.getByRole("button", { name: "Brew", exact: true })).toHaveAttribute("aria-current", "page");
    await page.screenshot({ path: testInfo.outputPath("brew-pouring.png") });

    await page.emulateMedia({ reducedMotion: "reduce" });
    api.measure("pouring", 21, 27);
    await expect(progress).toHaveAttribute("aria-valuenow", "75");
    await expect(station.locator(".de1-coffee")).toHaveAttribute("style", /translateY\(25%\)/);
    await expect(station.locator(".de1-stream")).toHaveCSS("animation-name", "none");
    await expect(graph.getByText("21s", { exact: true })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 640 });
    await graph.scrollIntoViewIfNeeded();
    await expect(graph).toBeInViewport({ ratio: 0.99 });
    const narrowStation = (await station.boundingBox())!;
    expect((await graph.boundingBox())!.y).toBeGreaterThanOrEqual(narrowStation.y + narrowStation.height);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: testInfo.outputPath("brew-pouring-narrow.png") });

    await page.getByText("Shot details", { exact: true }).click();
    await expect(page.getByRole("heading", { name: "Live Details" })).toBeVisible();
    await expect(graph).toBeVisible();
  });
}

for (const withPhoto of [true, false]) {
  test(`shows the selected bag and its ${withPhoto ? "photo" : "icon"} in the live station`, async ({ page }) => {
    const photo = withPhoto ? await page.evaluate(() => document.createElement("canvas").toDataURL("image/jpeg")) : undefined;
    const api = await mockStation(page, { bag: { icon: "leaf", photo } });
    await page.goto("/");
    const station = page.getByRole("region", { name: "Shot station" });
    await expect(station.getByRole("heading", { name: "Decent DE1" })).toBeVisible();
    api.measure("pouring", 10, 12);

    await expect(station.getByRole("heading", { name: "Current Halo bag" })).toBeVisible();
    await expect(station.getByText("Morning espresso", { exact: true })).toBeVisible();
    await expect(station.getByText("Older Halo bag")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Live graph" })).toBeVisible();
    if (photo) {
      const image = station.locator(".bag-artwork img");
      await expect(image).toHaveAttribute("src", photo);
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    } else {
      await expect(station.locator(".bag-artwork svg.lucide-leaf")).toBeVisible();
    }
  });
}

test("fills the Bengle cup from measured weight with no target yield", async ({ page }) => {
  const api = await mockStation(page, { targetYield: null });
  await page.goto("/");
  await page.getByRole("button", { name: "Customize home" }).click();
  await page.getByLabel("Machine model").selectOption("bengle");
  await page.getByRole("button", { name: "Save home" }).click();
  const station = page.getByRole("region", { name: "Shot station" });
  const liquid = station.locator(".de1-coffee");
  api.measure("preinfusion", 0, 0);
  await expect(liquid).toHaveAttribute("style", /translateY\(100%\)/);
  api.measure("pouring", 8, 8);
  await expect(liquid).toHaveAttribute("style", /translateY\(80%\)/);
  api.measure("pouring", 16, 24);
  await expect(liquid).toHaveAttribute("style", /translateY\(40%\)/);
  await expect(station).toContainText("24 g");
  await expect(station).toContainText("No target yield set");
  await expect(station.getByRole("progressbar", { name: "Shot yield progress" })).toHaveCount(0);
});

test("animates the Bengle cup without a scale and labels the estimate", async ({ page }) => {
  const api = await mockStation(page, { scale: false });
  await page.goto("/");
  await page.getByRole("button", { name: "Customize home" }).click();
  await page.getByLabel("Machine model").selectOption("bengle");
  await page.getByRole("button", { name: "Save home" }).click();
  const station = page.getByRole("region", { name: "Shot station" });
  const liquid = station.locator(".de1-coffee");
  api.measure("preinfusion", 0, 0);
  await expect(station.getByRole("heading", { name: "No bag selected" })).toBeVisible();
  await expect(liquid).toHaveAttribute("style", /translateY\(100%\)/);
  api.measure("pouring", 5, 0);
  await expect(station.locator(".de1-stream")).toHaveAttribute("data-pouring", "true");
  await expect(page.getByRole("img", { name: "Shot pressure graph" }).getByText("5s", { exact: true })).toBeVisible();
  api.measure("pouring", 6, 0);
  await expect(liquid).toHaveAttribute("style", /translateY\(95%\)/);
  api.measure("pouring", 7, 0);
  await expect(liquid).toHaveAttribute("style", /translateY\(90%\)/);
  await expect(station).toContainText("Cup fill estimated from flow");
  await expect(station).toContainText("— / 36 g");
  await expect(station.getByRole("progressbar", { name: "Shot yield progress" })).toHaveCount(0);
});

test("warns before a weight-based brew and lets the user continue an active shot", async ({ page }) => {
  const api = await mockStation(page, { scale: false });
  await page.goto("/");
  const notifications = page.locator(".status-toasts");
  await expect(notifications.getByText("This profile uses the scale for weight-based stops.")).toBeVisible();
  await expect(page.locator(".page-surface").getByText("Scale is not connected")).toHaveCount(0);
  api.measure("pouring", 6, 0);
  await expect(notifications.getByText("The shot is running. Continue without weight-based stops?")).toBeVisible();
  await page.getByRole("button", { name: "Continue without scale" }).click();
  await expect(page.getByRole("button", { name: "Continue without scale" })).toHaveCount(0);
  await expect(page.locator(".de1-stream")).toHaveAttribute("data-pouring", "true");
  expect(api.stateCommands).toEqual([]);
});

test("respects a native no-scale block and can stop an allowed shot", async ({ page }) => {
  const api = await mockStation(page, { scale: false });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Connect scale", exact: true })).toBeVisible();
  api.blockShot();
  await expect(page.getByText("Decaid blocked this shot without a scale")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue without scale" })).toHaveCount(0);
  await page.locator(".status-toast").filter({ hasText: "Decaid blocked this shot without a scale" })
    .getByRole("button", { name: "Dismiss notification" }).click();
  api.measure("pouring", 8, 0);
  await page.getByRole("button", { name: "Stop shot", exact: true }).click();
  await expect.poll(() => api.stateCommands).toEqual(["idle"]);
});

test("waits for consent before starting a Work Flow brew with no scale", async ({ page }) => {
  const api = await mockStation(page, { scale: false, workFlow: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Morning No-scale test" }).click();
  await page.getByRole("button", { name: "Activate Work Flow" }).click();
  await expect(page.getByText("This profile uses the scale. Start without weight-based stops?")).toBeVisible();
  expect(api.stateCommands).toEqual([]);
  await page.getByRole("button", { name: "Continue without scale" }).click();
  await expect.poll(() => api.stateCommands).toEqual(["espresso"]);
  await expect(page.getByRole("button", { name: "Continue without scale" })).toHaveCount(0);
});

test("shows save notifications at the bottom until dismissed or 20 seconds pass", async ({ page }, testInfo) => {
  await page.clock.install();
  await mockStation(page, { targetYield: null });
  await page.goto("/");
  const toast = page.locator(".status-toast");
  const save = async (enabled: boolean) => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Skin settings" }).click();
    await page.getByRole("checkbox", { name: "Show scale disconnection alerts" }).setChecked(enabled);
    await page.getByRole("button", { name: "Save settings", exact: true }).click();
    await expect(toast.getByRole("status")).toHaveText("Settings saved.");
    await page.getByRole("button", { name: "Brew", exact: true }).click();
    await expect(toast).toBeVisible();
  };
  await save(false);
  await expect(page.locator(".status-toasts")).toHaveCSS("position", "fixed");
  await expect(page.locator(".page-surface").getByText("Settings saved.", { exact: true })).toHaveCount(0);
  const bounds = (await toast.boundingBox())!;
  expect(page.viewportSize()!.height - bounds.y - bounds.height).toBeCloseTo(16, 0);
  await page.screenshot({ path: testInfo.outputPath("brew-status-toast.png") });

  await page.clock.fastForward(19_000);
  await expect(toast).toBeVisible();
  await page.clock.fastForward(1_000);
  await expect(toast).toHaveCount(0);

  await save(true);
  await toast.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(toast).toHaveCount(0);
});

test("persists the selected popup duration and color and uses both for saved messages", async ({ page }) => {
  await page.clock.install();
  await mockStation(page, { targetYield: null });
  const openSkinSettings = async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Skin settings" }).click();
  };
  await page.goto("/");
  await openSkinSettings();
  const seconds = page.getByLabel("Popup duration (seconds)", { exact: true });
  const color = page.getByLabel("Popup color", { exact: true });
  await expect(seconds).toHaveValue("20");
  await seconds.fill("5");
  await color.fill("#f5e2a6");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  const toast = page.locator(".status-toast").filter({ hasText: "Settings saved." });
  await expect(toast).toHaveCSS("background-color", "rgb(245, 226, 166)");
  await expect(toast.getByRole("status")).toHaveCSS("color", "rgb(0, 0, 0)");
  await page.clock.fastForward(4_000);
  await expect(toast).toBeVisible();
  await page.clock.fastForward(1_000);
  await expect(toast).toHaveCount(0);
  await page.reload();
  await openSkinSettings();
  await expect(seconds).toHaveValue("5");
  await expect(color).toHaveValue("#f5e2a6");
});

test("can turn off scale disconnection alerts and keeps the setting after reload", async ({ page }) => {
  const api = await mockStation(page, { scale: false });
  await page.goto("/");
  await expect(page.getByText("This profile uses the scale for weight-based stops.")).toBeVisible();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Skin settings" }).click();
  const option = page.getByRole("checkbox", { name: "Show scale disconnection alerts" });
  await expect(option).toBeChecked();
  await option.uncheck();
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect.poll(() => api.scaleAlerts).toBe(false);
  await page.reload();
  await expect(page.getByRole("region", { name: "Shot station" })).toBeVisible();
  const alerts = page.locator(".status-toast").filter({ hasText: /Scale is not connected|Scale connection lost|blocked this shot without a scale/ });
  await expect(alerts).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Scale", exact: true })).toBeVisible();
  api.blockShot();
  await expect.poll(() => api.blockedDecisions).toBeGreaterThan(0);
  await expect(alerts).toHaveCount(0);

  api.measure("pouring", 8, 0);
  await expect(page.getByRole("heading", { name: "Live graph" })).toBeVisible();
  await expect(alerts).toHaveCount(0);
  expect(api.stateCommands).toEqual([]);
});

for (const blockOnNoScale of [false, true]) {
  test(`uses Decaid’s scale rule with WorkFlow alerts off (native block: ${blockOnNoScale})`, async ({ page }) => {
    const api = await mockStation(page, { scale: false, workFlow: true, scaleAlerts: false, blockOnNoScale });
    await page.goto("/");
    await page.getByRole("button", { name: "Morning No-scale test" }).click();
    await page.getByRole("button", { name: "Activate Work Flow" }).click();
    if (blockOnNoScale) {
      await expect(page.getByRole("region", { name: "Work Flow run" })).toContainText("Decaid blocks brewing without a scale.");
      expect(api.stateCommands).not.toContain("espresso");
      await expect(page.getByRole("alert").filter({ hasText: "without a scale" })).toHaveCount(0);
    } else {
      await expect.poll(() => api.stateCommands).toEqual(["espresso"]);
      await expect(page.getByRole("heading", { name: "Live graph" })).toBeVisible();
    }
    await expect(page.locator(".status-toast").filter({ hasText: /Scale is not connected|Scale connection lost|blocked this shot without a scale/ })).toHaveCount(0);
  });
}

const steamAppearances = [
  { model: "de1", finish: "black", x: 0.472, y: 0.547, angle: 6 },
  { model: "de1", finish: "clear", x: 0.470, y: 0.549, angle: 6 },
  { model: "de1", finish: "white", x: 0.475, y: 0.550, angle: 6 },
  { model: "bengle", finish: "oak", x: 0.857, y: 0.698, angle: -7 },
  { model: "bengle", finish: "silver", x: 0.857, y: 0.698, angle: -7 },
  { model: "bengle", finish: "gold", x: 0.848, y: 0.698, angle: -7 }
] as const;

test("changes steam power while steaming and keeps it", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1006, height: 600 });
  const api = await mockStation(page, { steamStartPhase: "pouring" });
  await page.goto("/");
  api.setMode("steam", "pouring");
  const popup = page.getByRole("complementary", { name: "Floating steam panel" });
  const power = popup.getByRole("group", { name: "Steam power" });
  await expect(power.getByRole("button", { name: "Steamy, power 2" })).toHaveAttribute("aria-pressed", "true");
  await power.getByRole("button", { name: "Steamongous, power 5" }).click();
  await expect(power.getByRole("button", { name: "Steamongous, power 5" })).toHaveAttribute("aria-pressed", "true");
  await expect(power.getByText("Steamongous", { exact: true })).toBeVisible();
  await expect.poll(() => api.steamFlows).toEqual(["machine 2.5", "workflow 2.5"]);
  const bounds = (await popup.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(await popup.evaluate((panel) => panel.scrollHeight - panel.clientHeight)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: testInfo.outputPath("steam-power-popup.png") });
  await popup.getByRole("button", { name: "Open Steam" }).click();
  const pagePower = page.locator(".steam-panel").getByRole("group", { name: "Steam power" });
  await expect(pagePower.getByRole("button", { name: "Steamongous, power 5" })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: testInfo.outputPath("steam-power-page.png") });
  await page.reload();
  await expect(power.getByRole("button", { name: "Steamongous, power 5" })).toHaveAttribute("aria-pressed", "true");
});

test("shows a draggable Steam popup with shared presets and waits for actual steam flow", async ({ page }, testInfo) => {
  const api = await mockStation(page, { steamTimers: { cortado: 18, medium: 32, large: 44 }, steamStartPhase: "heating" });
  await page.goto("/");
  await page.getByRole("button", { name: "Customize home" }).click();
  await page.getByLabel("Machine model").selectOption("bengle");
  await page.getByLabel("Bengle panels").selectOption("silver");
  await page.getByRole("button", { name: "Save home" }).click();

  const popup = page.getByRole("complementary", { name: "Floating steam panel" });
  const brewClock = popup.getByRole("timer", { name: "Steam elapsed time" });
  const countdown = page.getByRole("timer", { name: "Preset countdown" });
  await expect(popup).toHaveCount(0);
  api.setMode("steam", "preparingForShot");
  await expect(brewClock).toHaveText("0:00");
  await expect(popup.locator(".steam-spray")).toHaveCount(0);
  const presets = popup.getByRole("group", { name: "Steam timer presets" });
  await expect(presets.getByRole("button")).toHaveCount(3);
  await expect(presets.getByRole("button", { name: "Cortado 18s" })).toBeVisible();
  await expect(presets.getByRole("button", { name: "Medium jug 32s" })).toBeVisible();
  await expect(presets.getByRole("button", { name: "Large jug 44s" })).toBeVisible();

  const grip = popup.getByRole("button", { name: "Move steam panel" });
  const before = (await popup.boundingBox())!;
  const handle = (await grip.boundingBox())!;
  const x = Math.round(handle.x + handle.width / 2);
  const y = Math.round(handle.y + handle.height / 2);
  const touch = testInfo.project.name === "tablet" ? await page.context().newCDPSession(page) : undefined;
  if (touch) {
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - 130, y: y - 80 }] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 130, y - 80, { steps: 8 });
  }
  await expect.poll(async () => (await popup.boundingBox())!.x).toBeLessThan(before.x - 110);
  if (touch) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  } else await page.mouse.up();
  const moved = (await popup.boundingBox())!;
  expect(moved.y).toBeGreaterThanOrEqual(8);
  expect(moved.x).toBeGreaterThanOrEqual(8);

  await presets.getByRole("button", { name: "Cortado 18s" }).click();
  await expect(countdown).toHaveText("0:18");
  api.setMode("steam", "pouring");
  await expect(popup.locator(".steam-spray")).toBeVisible();
  await expect(brewClock).not.toHaveText("0:00");

  api.setMode("steam", "pausedSteam");
  await expect(popup.locator(".steam-spray")).toHaveCount(0);
  const pausedAt = await brewClock.textContent();
  const countdownAtPause = await countdown.textContent();
  await popup.getByRole("button", { name: "Open Steam" }).click();
  await expect(popup).toHaveCount(0);
  const steamStation = page.getByRole("region", { name: "Steam station" });
  const steamClock = steamStation.getByRole("timer", { name: "Steam elapsed time" });
  await expect(steamStation).toHaveAttribute("data-bengle-panel", "silver");
  await expect(steamClock).toHaveText(pausedAt!);
  await expect(countdown).toHaveText(countdownAtPause!);
  await page.waitForTimeout(1100);
  await expect(steamClock).toHaveText(pausedAt!);

  api.setMode("steam", "pouring");
  await expect(steamStation.locator(".steam-spray")).toBeVisible();
  await expect(steamClock).not.toHaveText(pausedAt!);
  await expect(steamClock).toBeInViewport();
  await expect(steamStation.locator(".steam-spray")).toBeInViewport();
  await page.locator(".steam-workspace").screenshot({ path: testInfo.outputPath("steam-workspace.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Brew", exact: true }).click();
  await expect(popup).toBeVisible();
  expect((await popup.boundingBox())!.x).toBeCloseTo(moved.x, 0);
  await popup.screenshot({ path: testInfo.outputPath("steam-popup.png"), animations: "disabled" });
  api.setMode("idle", "idle");
  await expect(popup).toHaveCount(0);
  await page.getByRole("button", { name: "Steam", exact: true }).click();
  await expect(steamClock).toHaveCount(0);

  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect.poll(() => api.stateCommands).toEqual(["steam"]);
  await expect(steamClock).toHaveText("0:00");
  await expect(page.getByText("Waiting for steam flow")).toBeVisible();
  await page.waitForTimeout(1100);
  await expect(countdown).toHaveText("0:18");
  await expect(steamClock).toHaveText("0:00");
  await expect(steamStation.locator(".steam-spray")).toHaveCount(0);
  api.setMode("steam", "pouring");
  await expect(steamStation.locator(".steam-spray")).toBeVisible();
  await expect(countdown).not.toHaveText("0:18");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(() => api.stateCommands).toEqual(["steam", "idle"]);
  await expect(steamClock).toHaveCount(0);
});

for (const { model, finish, x, y, angle } of steamAppearances) {
  test(`shows steam only while flowing at the ${model} ${finish} wand`, async ({ page }, testInfo) => {
    const api = await mockStation(page);
    await page.goto("/");
    const station = page.getByRole("region", { name: "Shot station" });
    await expect(station).toBeVisible();
    if (finish !== "black") {
      await page.getByRole("button", { name: "Customize home" }).click();
      if (model === "bengle") await page.getByLabel("Machine model").selectOption(model);
      await page.getByLabel(model === "bengle" ? "Bengle panels" : "Machine finish").selectOption(finish);
      await page.getByRole("button", { name: "Save home" }).click();
    }
    await expect(station).toHaveAttribute("data-model", model);
    await expect(station).toHaveAttribute(model === "bengle" ? "data-bengle-panel" : "data-finish", finish);
    const status = page.getByLabel("Machine current status");
    const vapor = station.locator(".steam-spray");
    const jets = vapor.locator("span");
    const wispAnimations = () => jets.first().evaluate((el) =>
      ["::before", "::after"].map((pseudo) => getComputedStyle(el, pseudo).animationName)
    );
    await expect(vapor).toHaveCount(0);

    api.setMode("steam", "preparingForShot");
    await expect(status).toContainText("Heating");
    await expect(vapor).toHaveCount(0);

    // The live phase can advance before the next REST status poll.
    api.setMode("steam", "pouring", "preparingForShot");
    await expect(vapor).toBeVisible();
    const scene = (await station.locator(".de1-scene").boundingBox())!;
    const nozzle = (await vapor.boundingBox())!;
    expect((nozzle.x + nozzle.width / 2 - scene.x) / scene.width).toBeCloseTo(x, 3);
    expect((nozzle.y - scene.y) / scene.height).toBeCloseTo(y, 3);
    expect(nozzle.width / scene.width).toBeCloseTo(0.04, 3);
    await expect(jets).toHaveCount(3);
    const angles = await jets.evaluateAll((elements) => elements.map((el) => {
      const matrix = new DOMMatrix(getComputedStyle(el).transform);
      return Math.round(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI);
    }));
    expect(angles).toEqual([angle + 15, angle, angle - 15]);
    expect(await wispAnimations()).toEqual(["steam-wisp", "steam-wisp"]);
    await station.screenshot({ path: testInfo.outputPath("steam-at-wand.png") });

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(wispAnimations).toEqual(["none", "none"]);
    await expect(jets).toHaveCount(3);

    api.setMode("steam", "pausedSteam", "pouring");
    await expect(status).toContainText("Paused Steam");
    await expect(vapor).toHaveCount(0);

    api.setMode("steam", "puffing");
    await expect(vapor).toBeVisible();
    api.setMode("steam", "pouringDone");
    await expect(vapor).toHaveCount(0);
    api.setMode("steam", "idle");
    await expect(vapor).toBeVisible();
    api.setMode("idle", "idle");
    await expect(status).toContainText("Idle");
    await expect(vapor).toHaveCount(0);
  });
}
