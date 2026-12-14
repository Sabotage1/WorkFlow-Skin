import { test, expect, devices, type BrowserContext } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import type { Bean, BeanBatch, ProfileRecord, ShotRecord, Workflow } from "../src/api/types";
import type { CommunityRecommendation } from "../src/community/types";
import { defaultSkinSettings } from "../src/state/skinSettings";

const host = "http://127.0.0.1:8080";
const assetPath = "/api/v1/webui/skin-assets/workflow-skin/";
const companionUrl = host + assetPath + "companion.html";
const contentType: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png"
};

test("installed companion syncs both screens, reconnects, scans bags and prepares shot plans", async ({ browser }, testInfo) => {
  test.setTimeout(110000);
  const dist = await mkdtemp(join(tmpdir(), "workflow-companion-test-"));
  const { build } = await import("vite");
  await build({ logLevel: "error", build: { outDir: dist, emptyOutDir: true } });
  const phone = await browser.newContext(devices[browser.browserType().name() === "webkit" ? "iPhone 13" : "Pixel 7"]);
  const tablet = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  phone.setDefaultTimeout(8500);
  tablet.setDefaultTimeout(8500);
  try {
    const originalProfile: ProfileRecord = {
      id: "profile-morning",
      profile: { title: "Morning pressure", beverage_type: "espresso", steps: [{ name: "Pour", pump: "pressure", pressure: 8, seconds: 26, temperature: 93 }] }
    };
    const uncheckedProfile: ProfileRecord = { id: "profile-unchecked", profile: { title: "Unchecked profile" } };
    const hiddenProfile: ProfileRecord = { id: "profile-hidden", profile: { title: "Hidden profile" }, visibility: "hidden" };
    const profiles = [originalProfile, uncheckedProfile, hiddenProfile];
    const beans: Bean[] = [{ id: "review-bean", roaster: "Review Coffee", name: "Colombia" }];
    const batches: BeanBatch[] = [{ id: "review-batch", beanId: "review-bean" }];
    const shots: ShotRecord[] = [{
      id: "saved-shot",
      timestamp: "2026-12-10T08:00:00Z",
      workflow: { profile: originalProfile.profile },
      annotations: { actualYield: 37, drinkTds: 9.5 },
      measurements: [{ machine: { pressure: 8, flow: 2, timestamp: "2026-12-10T08:00:00Z" } }]
    }];
    const previousShot: ShotRecord = {
      id: "previous-shot", timestamp: "2026-12-09T08:00:00Z",
      workflow: { profile: { title: "Previous shot" }, context: { beanBatchId: "review-batch" } }
    };
    const recommendation: CommunityRecommendation = {
      id: "community-bloom",
      createdAt: "2026-12-10T08:00:00Z", updatedAt: "2026-12-10T08:00:00Z", submittedBy: "Maya",
      bag: { id: "community-bag", beanId: "community-bean", roaster: "Hill Coffee", bean: "Kenya",
        region: "Nyeri", process: "Washed", roastLevel: "Light", notes: "Blackcurrant and citrus." },
      profile: { originalId: "bloom", originalTitle: "Community bloom", installedTitle: "Community bloom", fileName: "bloom.json" },
      grinder: { id: "community-grinder", model: "Example grinder", burrType: "flat", burrs: "MP", settingType: "numeric" },
      brew: { grindSetting: "5", beansWeight: 18, drinkWeight: 39, secondsMin: 28, secondsMax: 32, notes: "Keep the first phase short." },
      rating: 4, communityRatingAverage: 4.2, communityRatingCount: 3, visualizerUrl: "https://visualizer.coffee/shots/example"
    };
    const communityOrigin = "https://work-flow-community.example";
    const communityRequests: string[] = [];
    const communityRanks: Array<{ ownerKey: string; rating: number }> = [];
    let shotRecorded = false;
    const reviewWrites: string[] = [];
    let bagWrites = 0;
    const reviewSensor = { id: "review-r2", info: {
      vendor: "DiFluid", name: "DiFluid R2", data: [{ key: "tds", type: "number" }], commands: [{ id: "measure" }]
    } };
    const hasShotLifecycle = browser.browserType().name() === "chromium";
    const settings = {
      ...defaultSkinSettings, autoSleepMinutes: 0, requiredBagFields: ["roaster", "bean"] as const,
      communityApiBaseUrl: communityOrigin,
      shownProfileIds: [originalProfile.id, hiddenProfile.id],
      combos: [{ id: "combo", name: "Morning Combo", entries: [
        { id: "plain", profileId: originalProfile.id },
        { id: "new-bag", profileId: originalProfile.id, bagId: "batch-1" },
        { id: "unchecked", profileId: uncheckedProfile.id }
      ] }, { id: "hidden-combo", name: "Hidden Combo", entries: [{ id: "hidden", profileId: uncheckedProfile.id }] }],
      drinkWorkflows: [{ id: "workflow", name: "After breakfast", steps: [
        { id: "brew", type: "brew", profileId: originalProfile.id }
      ] }, { id: "hidden-workflow", name: "Hidden Work Flow", steps: [
        { id: "hidden-brew", type: "brew", profileId: uncheckedProfile.id, profileTitle: uncheckedProfile.profile.title }
      ] }]
    };
    const store = new Map<string, unknown>([["settings", settings], ["community-owner-key", "test-tablet-community-owner"]]);
    const scanStore = new Map<string, unknown>();
    const localScanPayloads: string[] = [];
    let geminiCalls = 0;
    const geminiFindsCrop = browser.browserType().name() === "chromium";
    const geminiKey = "AIzaMockWorkFlowTabletKeyForTests";
    const controlRequests: string[] = [];
    const workflowWrites: Workflow[] = [];
    const foreignPhoneRequests: string[] = [];
    let workflow: Workflow = { profile: originalProfile.profile, context: { targetDoseWeight: 18, targetYield: 36 } };
    let machineState = "idle";
    let phoneOnline = true;
    let phoneBrewing = false;
    let phoneShotFinished = false;
    let phoneMachineSleeping = true;
    let phoneMachineConnected = true;
    let phoneMachineTemperature = 54.2;
    let phoneMachineSubstate = "idle";
    let phoneLiveConnections = 0;
    let busyPlanChecks = 0;
    let dropLiveOnPhone: (() => void) | undefined;

    async function mockDecaid(context: BrowserContext, isPhone: boolean) {
      await context.routeWebSocket("**/ws/v1/**", (socket) => {
        const path = new URL(socket.url()).pathname;
        const sendSnapshot = () => socket.send(JSON.stringify({
          timestamp: new Date().toISOString(), state: { state: isPhone ? (phoneBrewing ? "espresso" : "idle") : machineState, substate: "pouring" },
          pressure: 8.2, flow: 2.6, groupTemperature: 93
        }));
        if (isPhone && !phoneOnline) {
          void socket.close();
          return;
        }
        let interval: ReturnType<typeof setInterval> | undefined;
        if (path.endsWith("/machine/snapshot")) {
          if (isPhone) {
            phoneLiveConnections += 1;
            dropLiveOnPhone = () => { void socket.close(); };
          }
          sendSnapshot();
          interval = setInterval(sendSnapshot, 175);
        } else if (path.endsWith("/machine/shotState") && isPhone && hasShotLifecycle) {
          const sendLifecycle = () => socket.send(JSON.stringify({
            state: phoneShotFinished ? "finished" : phoneBrewing ? "pouring" : "idle",
            shotId: phoneBrewing || phoneShotFinished ? "saved-shot" : null
          }));
          sendLifecycle();
          interval = setInterval(sendLifecycle, 120);
        } else if (path.endsWith("/scale/snapshot")) {
          socket.send(JSON.stringify({ status: "connected" }));
          socket.send(JSON.stringify({ weight: 21.1, timestamp: new Date().toISOString() }));
        } else if (path.endsWith("/waterLevels")) {
          socket.send(JSON.stringify({ currentLevel: 40, refillLevel: 15 }));
        }
        socket.onClose(() => { clearInterval(interval); });
      });

      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.protocol === "blob:" || url.protocol === "data:") return route.continue();
        if (url.origin === communityOrigin) {
          const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
          if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
          const index = { version: 1, updatedAt: recommendation.updatedAt, items: [recommendation] };
          if (url.pathname === "/api/recommendations/community-bloom/rating") {
            expect(request.method()).toBe("POST");
            const rank = request.postDataJSON() as { ownerKey: string; rating: number };
            communityRanks.push(rank);
            recommendation.communityRatingAverage = (4.2 * 3 + rank.rating) / 4;
            recommendation.communityRatingCount = 4;
            return route.fulfill({ headers, json: { recommendation, rating: rank.rating, index } });
          }
          expect(request.method()).toBe("GET");
          communityRequests.push(url.pathname);
          if (url.pathname === "/api/recommendations") {
            return route.fulfill({ headers, json: index });
          }
          expect(url.pathname).toBe("/api/download/community-bloom");
          return route.fulfill({ headers, json: {
            recommendation,
            profileJson: { ...originalProfile.profile, target_weight: 39 },
            evidence: { id: "community-shot", timestamp: "2026-12-09T08:00:00Z", enjoyment: 8, tds: 10.2, ey: 21.4,
              notes: "A sweet finish.",
              measurements: [
                { machine: { pressure: 3, flow: 1, timestamp: "2026-12-09T08:00:00Z" } },
                { machine: { pressure: 8, flow: 2, timestamp: "2026-12-09T08:00:02Z" } }
              ] }
          } });
        }
        if (url.hostname === "generativelanguage.googleapis.com" && !isPhone) {
          const headers = {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "content-type, x-goog-api-key",
            "access-control-allow-methods": "POST, OPTIONS"
          };
          if (request.method() === "OPTIONS") {
            await route.fulfill({ status: 204, headers });
            return;
          }
          expect(request.headers()["x-goog-api-key"]).toBe(geminiKey);
          const parts = request.postDataJSON().contents[0].parts as { inlineData?: { mimeType: string } }[];
          expect(parts.filter((part) => part.inlineData)).toHaveLength(1);
          expect(parts.find((part) => part.inlineData)?.inlineData?.mimeType).toBe("image/jpeg");
          geminiCalls += 1;
          await route.fulfill({ headers, json: { candidates: [{ content: { parts: [{ text: JSON.stringify({
            fields: { roaster: "Phone Camera Roasters", bean: "Test coffee", country: "Kenya", process: "Washed" },
            ...(geminiFindsCrop ? { frontLabelBox: [100, 100, 900, 900] } : {})
          }) }] } }] } });
          return;
        }
        if (url.origin !== host) {
          if (isPhone) foreignPhoneRequests.push(url.origin);
          await route.abort();
          return;
        }
        const path = url.pathname;
        const method = request.method();
        if (method === "GET" && (path === "/" || path.startsWith("/assets/") || path.startsWith(assetPath))) {
          const file = path === "/" ? "index.html" : path.startsWith(assetPath) ? path.slice(assetPath.length) : path.slice(1);
          const body = await readFile(join(dist, file)).catch(() => undefined);
          await route.fulfill({ status: body ? 200 : 404, body, contentType: contentType[extname(file)] });
          return;
        }
        if (isPhone && !phoneOnline) {
          await route.abort();
          return;
        }
        if (method !== "GET" && path.startsWith("/api/v1/machine/")) controlRequests.push(path);

        const input = request.postData() ? request.postDataJSON() : {};
        let response: unknown;
        if (path === "/api/v1/info") response = { version: "0.9.1", localIp: "192.168.1.55" };
        else if (path === "/api/v1/webui/skins/default") response = { id: "workflow-skin" };
        else if (path === "/api/v1/machine/state") {
          response = isPhone ? {
            connected: phoneMachineConnected,
            state: { state: phoneMachineSleeping ? "sleeping" : phoneBrewing ? "espresso" : "idle", substate: phoneMachineSubstate },
            groupTemperature: phoneMachineTemperature,
            targetGroupTemperature: 94
          } : { connected: true, state: { state: machineState } };
        } else if (isPhone && method === "PUT" && ["/api/v1/machine/state/idle", "/api/v1/machine/state/sleeping"].includes(path)) {
          phoneMachineSleeping = path.endsWith("/sleeping");
          response = {};
        }
        else if (path === "/api/v1/settings") response = {};
        else if (path === "/api/v1/workflow") {
          if (method === "PUT") {
            workflow = { ...workflow, ...input, context: { ...workflow.context, ...input.context } };
            workflowWrites.push(workflow);
          }
          response = workflow;
        } else if (path.startsWith("/api/v1/store/workflow-scan-")) {
          const [namespace, key] = path.slice("/api/v1/store/".length).split("/");
          if (!key) response = [...scanStore.keys()].filter((name) => name.startsWith(namespace + "/")).map((name) => name.split("/")[1]);
          else {
            const storageKey = namespace + "/" + key;
            if (method === "POST") {
              scanStore.set(storageKey, input);
              if (key.startsWith("request-") || key.startsWith("result-")) localScanPayloads.push(JSON.stringify(input));
              response = {};
            } else if (method === "DELETE") {
              scanStore.delete(storageKey);
              response = {};
            } else response = scanStore.get(storageKey) ?? null;
          }
        } else if (path.startsWith("/api/v1/store/workflow-skin/")) {
          const key = path.split("/").pop()!;
          if (method === "POST") store.set(key, input);
          if (!isPhone && method === "GET" && key === "companion-shot-plan" && machineState === "espresso") busyPlanChecks += 1;
          response = store.get(key) ?? null;
        } else if (path === "/api/v1/profiles") {
          if (method === "POST") {
            response = { id: `profile-${profiles.length + 1}`, profile: input.profile, metadata: input.metadata };
            profiles.push(response as ProfileRecord);
          } else response = profiles;
        } else if (path.startsWith("/api/v1/profiles/") && method === "PUT") {
          const id = path.split("/").pop();
          const profile = profiles.find((record) => record.id === id)!;
          profile.profile = input.profile;
          response = profile;
        } else if (path === "/api/v1/beans") {
          if (method === "POST") {
            response = { ...input, id: `bean-${beans.length}` };
            beans.push(response as Bean);
          } else response = beans;
        } else if (/^\/api\/v1\/beans\/[^/]+\/batches$/.test(path)) {
          const beanId = path.split("/")[4];
          if (method === "POST") {
            response = { ...input, id: `batch-${batches.length}`, beanId };
            batches.push(response as BeanBatch);
          } else response = batches.filter((batch) => batch.beanId === beanId);
        } else if (path === "/api/v1/bean-batches") response = batches;
        else if (path.startsWith("/api/v1/bean-batches/")) {
          const batch = batches.find(({ id }) => path.endsWith(`/${id}`))!;
          if (method === "PUT") Object.assign(batch, input);
          response = batch;
        } else if (path === "/api/v1/shots") {
          const bagId = url.searchParams.get("beanBatchId");
          const items = bagId ? [...shots, previousShot].filter((shot) => shot.workflow.context?.beanBatchId === bagId) : shots;
          response = { items, total: items.length, limit: 25, offset: 0 };
        }
        else if (path === "/api/v1/shots/latest") response = shotRecorded ? shots[0] : previousShot;
        else if (path === "/api/v1/shots/previous-shot") response = previousShot;
        else if (path === "/api/v1/shots/saved-shot") {
          if (!shotRecorded) {
            await route.fulfill({ status: 404, json: { error: "Shot is not saved yet" } });
            return;
          }
          if (method === "PUT") {
            reviewWrites.push(path);
            shots[0].annotations = { ...shots[0].annotations, ...input.annotations };
            if (input.workflow?.context) {
              bagWrites += 1;
              shots[0].workflow.context = { ...shots[0].workflow.context, ...input.workflow.context };
            }
          }
          response = shots[0];
        } else if (path === "/api/v1/display") response = { brightness: 100 };
        else if (path === "/api/v1/grinders") response = [{ id: "review-grinder", model: "Review Grinder" }];
        else if (path === "/api/v1/devices") response = isPhone ? [{ id: reviewSensor.id, name: "DiFluid R2", state: "connected", type: "sensor" }] : [];
        else if (path === "/api/v1/sensors") response = isPhone ? [reviewSensor] : [];
        else if (path === "/api/v1/sensors/review-r2/execute" && method === "POST") response = { status: "ok", result: { tds: 10.1 } };
        else if (["/api/v1/plugins", "/api/v1/steams"].includes(path)) response = [];
        else response = {};
        await route.fulfill({ json: response });
      });
    }

    await mockDecaid(phone, true);
    await mockDecaid(tablet, false);
    const viewer = await phone.newPage();
    const station = await tablet.newPage();
    await station.goto(host);
    await station.getByRole("button", { name: "More", exact: true }).click();
    await station.getByRole("button", { name: "Settings", exact: true }).click();
    await station.getByRole("tab", { name: "Companion", exact: true }).click();
    await expect(station.getByRole("img", { name: /QR code/ })).toBeVisible();
    await expect(station.getByRole("link", { name: /companion.html/ })).toHaveAttribute("href", companionUrl.replace("127.0.0.1", "192.168.1.55"));
    await expect(station.getByText(/Bookmark the page/)).toBeVisible();
    await expect(station.getByText("Add a Gemini API key under Skin settings to read bag labels.")).toBeVisible();
    await expect(station.getByRole("img", { name: /QR code/ })).toHaveCount(1);

    await viewer.goto(companionUrl);
    const phoneMenu = viewer.getByRole("navigation", { name: "Companion views" });
    await expect(phoneMenu.getByRole("button").first()).toHaveText("Planner");
    await expect(phoneMenu.getByRole("button", { name: "Planner", exact: true })).toHaveAttribute("aria-current", "page");
    const header = viewer.getByRole("banner");
    const machine = header.getByRole("group", { name: "Machine status" });
    const connection = header.getByRole("button", { name: "Tablet connection" });
    const wake = header.getByRole("button", { name: "Wake machine" });
    const sleep = header.getByRole("button", { name: "Put machine to sleep" });
    await expect(machine).toContainText("Sleeping");
    await expect(wake.locator("svg")).toHaveClass(/lucide-sunrise/);
    await expect(wake).toHaveCSS("width", "44px");
    await expect(machine).toContainText("54.2 °C");
    await expect(connection.locator("svg")).toHaveClass(/lucide-wifi/);
    await expect(header.getByText("Connected to tablet")).toHaveCount(0);
    await connection.click();
    await expect(header.getByText("Connected to tablet")).toBeVisible();
    await connection.click();
    await expect(header.getByText("Connected to tablet")).toHaveCount(0);
    await viewer.setViewportSize({ width: 320, height: 650 });
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(header).toHaveCSS("position", "sticky");
    expect(controlRequests).toHaveLength(0);
    await wake.click();
    await expect(machine).toContainText("Idle");
    await expect(wake).toHaveCount(0);
    await expect(sleep).toBeEnabled();
    await expect(sleep).toHaveCSS("width", "44px");
    await expect(sleep).toHaveText("zzz");
    expect(controlRequests).toEqual(["/api/v1/machine/state/idle"]);
    await sleep.click();
    await expect(machine).toContainText("Sleeping");
    await expect(wake).toBeEnabled();
    await wake.click();
    await expect(machine).toContainText("Idle");
    await expect(sleep).toBeEnabled();
    const expectedPowerRequests = [
      "/api/v1/machine/state/idle",
      "/api/v1/machine/state/sleeping",
      "/api/v1/machine/state/idle"
    ];
    expect(controlRequests).toEqual(expectedPowerRequests);
    phoneMachineConnected = false;
    await expect(machine).toContainText("Unavailable");
    await expect(connection.locator("svg")).toHaveClass(/lucide-wifi/);
    phoneMachineConnected = true;
    phoneMachineSubstate = "PreparingForShot";
    const temperature = machine.getByLabel("Machine temperature");
    await expect(machine).toContainText("Heating");
    await expect(temperature).toHaveText("54.2→94.0 °C");
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    phoneMachineSubstate = "idle";
    phoneMachineTemperature = 91.3;
    await expect(machine).toContainText("Idle");
    await expect(temperature).toHaveText("91.3 °C");
    const profilePicker = viewer.getByRole("combobox", { name: "Profile", exact: true });
    await expect(profilePicker.getByRole("option", { name: "Morning pressure" })).toHaveCount(1);
    await expect(profilePicker.getByRole("option", { name: "Unchecked profile" })).toHaveCount(0);
    await expect(profilePicker.getByRole("option", { name: "Hidden profile" })).toHaveCount(0);
    await profilePicker.selectOption(originalProfile.id);
    store.set("settings", { ...settings, shownProfileIds: [hiddenProfile.id] });
    await expect(profilePicker.getByRole("option", { name: "Morning pressure" })).toHaveCount(0, { timeout: 8500 });
    await expect(viewer.getByRole("button", { name: "Send to tablet" })).toBeDisabled();
    store.set("settings", settings);
    phoneBrewing = true;
    shots[0].timestamp = new Date().toISOString();
    await phoneMenu.getByRole("button", { name: "Live", exact: true }).click();
    await expect(viewer.getByRole("heading", { name: "Live shot" })).toBeVisible();
    await expect(machine).toContainText("Brew");
    await expect(sleep).toBeDisabled();
    await expect(viewer.getByText("8.2 bar")).toBeVisible();
    await expect(viewer.getByText("21.1 g")).toBeVisible();
    const liveGraph = viewer.getByRole("img", { name: "Shot pressure graph" });
    await expect(liveGraph).toBeVisible();
    const readings = [
      ["8.2 bar", "pressure"], ["2.6 mL/s", "flow"], ["93.0 °C", "groupTemperature"], ["21.1 g", "yield"]
    ];
    const telemetry = viewer.getByRole("region", { name: "Shot telemetry" });
    await expect(telemetry.getByText("36.0 g", { exact: true })).toBeVisible();
    await expect(telemetry.getByText("Stop by weight", { exact: true })).toBeVisible();
    for (const [value, series] of readings) {
      const path = liveGraph.locator(`path.${series}`);
      await expect(path).toBeAttached();
      await expect(telemetry.getByText(value, { exact: true })).toHaveCSS("color", await path.evaluate((line) => getComputedStyle(line).stroke));
    }
    expect(phoneLiveConnections).toBe(1);
    await viewer.evaluate(() => window.dispatchEvent(new Event("focus")));
    expect(phoneLiveConnections).toBe(1);

    phoneOnline = false;
    dropLiveOnPhone?.();
    await expect(connection.locator("svg")).toHaveClass(/lucide-x/, { timeout: 10000 });
    await expect(machine).toContainText("Unavailable");
    await expect(header.getByText("Disconnected from tablet")).toHaveCount(0);
    await connection.click();
    await expect(header.getByText("Disconnected from tablet")).toBeVisible();
    phoneOnline = true;
    await viewer.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(viewer.getByText("8.2 bar")).toBeVisible();
    await expect(header.getByText("Connected to tablet")).toBeVisible();
    expect(phoneLiveConnections).toBeGreaterThan(1);
    expect(viewer.url()).toBe(companionUrl);
    phoneBrewing = false;
    phoneShotFinished = true;
    await expect(phoneMenu.getByRole("button", { name: "Shots", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(viewer.getByText("Loading shot…")).toBeVisible();
    await expect(viewer.getByRole("heading", { name: "Previous shot", exact: true })).toHaveCount(0);
    shots[0].measurements![0].machine!.timestamp = new Date().toISOString();
    shotRecorded = true;
    await expect(machine).toContainText("91.3 °C");
    await expect(viewer.getByRole("img", { name: /Shot pressure graph/ })).toBeVisible();
    expect(reviewWrites).toHaveLength(0);
    await station.getByRole("button", { name: "Shots", exact: true }).click();
    const stationNotes = station.getByLabel("Tasting Notes", { exact: true });
    await expect(stationNotes).toHaveValue("");

    const rating = viewer.getByRole("slider", { name: "Taste rating" });
    await expect(rating).toHaveValue("7");
    await expect(rating).toHaveClass(/green/);
    await rating.fill("1");
    await expect(rating).toHaveClass(/red/);
    await rating.fill("5");
    await expect(rating).toHaveClass(/yellow/);
    await rating.fill("10");
    await expect(rating).toHaveClass(/gold/);
    await rating.fill("9");
    await expect(rating).toHaveClass(/green/);

    await viewer.getByRole("button", { name: "Shot bag: No bag selected" }).click();
    await viewer.getByRole("dialog", { name: "Choose a bag" }).getByRole("button", { name: /Review Coffee Colombia/ }).click();
    await viewer.getByText("Same Bag Comparison", { exact: true }).click();
    await expect(viewer.getByText("Previous same-bag shots: 1")).toBeVisible();

    await viewer.getByText("Measurements and R2", { exact: true }).click();
    await viewer.getByLabel("Dose", { exact: true }).fill("18");
    await viewer.getByLabel("Yield", { exact: true }).fill("36");
    await viewer.getByRole("button", { name: "Read from R2", exact: true }).click();
    await expect(viewer.getByLabel("TDS", { exact: true })).toHaveValue("10.1");
    await expect(viewer.getByText("EY: 20.2%", { exact: true })).toBeVisible();
    await viewer.getByText("Dial In", { exact: true }).click();
    await viewer.getByLabel("Grinder", { exact: true }).selectOption("review-grinder");
    await viewer.getByLabel("Grind size", { exact: true }).fill("4.8");
    await viewer.getByLabel("Tasting Notes", { exact: true }).fill("Honey and pear");
    expect(reviewWrites).toHaveLength(0);
    await viewer.getByRole("button", { name: "Save Review", exact: true }).click();
    await expect(viewer.getByText("Review saved on the tablet.")).toBeVisible();
    expect(reviewWrites).toEqual(["/api/v1/shots/saved-shot"]);
    expect(bagWrites).toBe(1);
    expect(shots[0].workflow.context).toMatchObject({ beanBatchId: "review-batch", coffeeName: "Colombia", coffeeRoaster: "Review Coffee" });
    expect(shots[0].annotations).toMatchObject({
      actualDoseWeight: 18, actualYield: 36, drinkTds: 10.1, drinkEy: 20.2, enjoyment: 9, espressoNotes: "Honey and pear",
      extras: { workflowSkin: { grindSize: "4.8", grinderId: "review-grinder", grinderModel: "Review Grinder" } }
    });
    await expect(stationNotes).toHaveValue("Honey and pear", { timeout: 7500 });
    await stationNotes.fill("Peach finish from the tablet");
    await station.getByRole("button", { name: "Save Review", exact: true }).click();
    await expect(viewer.getByRole("textbox", { name: "Tasting Notes", exact: true })).toHaveValue("Peach finish from the tablet", { timeout: 9000 });
    await phoneMenu.getByRole("button", { name: "Live", exact: true }).click();
    await expect(viewer.getByRole("button", { name: "Review completed shot" })).toBeVisible();
    await expect(phoneMenu.getByRole("button", { name: "Live", exact: true })).toHaveAttribute("aria-current", "page");
    await station.getByRole("button", { name: "More", exact: true }).click();
    await station.getByRole("button", { name: "Bags", exact: true }).click();

    await viewer.getByRole("button", { name: "Bags", exact: true }).click();
    await viewer.getByRole("button", { name: "Add bag" }).click();
    await viewer.getByLabel("Roaster", { exact: true }).fill("Local Coffee");
    await viewer.getByLabel("Bean", { exact: true }).fill("Honey Lot");
    await viewer.getByRole("button", { name: "Save", exact: true }).click();
    await expect(viewer.getByText("Bag saved on the tablet.")).toBeVisible();
    await expect(viewer.getByText("Local Coffee Honey Lot")).toBeVisible();
    const stationBagLibrary = station.getByRole("region", { name: "Bag library" });
    await expect(stationBagLibrary.getByText("Local Coffee Honey Lot", { exact: true })).toBeVisible({ timeout: 7500 });
    await viewer.locator(".companion-bag-row").filter({ hasText: "Local Coffee Honey Lot" }).getByRole("button", { name: "Edit", exact: true }).click();
    await viewer.getByLabel("Notes", { exact: true }).fill("Opened Tuesday");
    await viewer.getByRole("button", { name: "Save", exact: true }).click();
    await expect(viewer.getByText("Bag saved on the tablet.")).toBeVisible();
    expect(batches.find(({ id }) => id === "batch-1")?.notes).toBe("Opened Tuesday");

    await station.getByRole("button", { name: "More", exact: true }).click();
    await station.getByRole("button", { name: "Profiles", exact: true }).click();
    const writesBeforeProfileEdits = workflowWrites.length;
    await viewer.getByRole("button", { name: "Profiles", exact: true }).click();
    const unchecked = viewer.locator(".companion-row").filter({ hasText: "Unchecked profile" });
    await expect(unchecked.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    await expect(unchecked.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
    await viewer.getByRole("button", { name: "New profile" }).click();
    const editor = viewer.getByRole("dialog", { name: "New profile" });
    await editor.getByLabel("Profile title").fill("Phone recipe");
    await editor.getByRole("button", { name: "Create profile" }).click();
    await expect(viewer.getByText("Profile saved on the tablet.")).toBeVisible();
    await expect(station.getByRole("button", { name: "Edit Phone recipe", exact: true })).toBeVisible({ timeout: 7500 });
    const created = viewer.locator(".companion-row").filter({ hasText: "Phone recipe" });
    await created.getByRole("button", { name: "Edit", exact: true }).click();
    const editProfile = viewer.getByRole("dialog", { name: "Edit profile" });
    await editProfile.getByLabel("Profile title").fill("Phone recipe revised");
    await editProfile.getByRole("button", { name: "Save changes" }).click();
    await expect(viewer.getByText("Profile saved on the tablet.")).toBeVisible();
    await expect(viewer.getByText("Phone recipe revised", { exact: true })).toBeVisible();
    await expect(station.getByRole("button", { name: "Edit Phone recipe revised", exact: true })).toBeVisible({ timeout: 7500 });

    await station.getByRole("button", { name: "Edit Phone recipe revised", exact: true }).click();
    const tabletEditor = station.getByRole("dialog", { name: "Edit profile" });
    await tabletEditor.getByLabel("Profile title").fill("Tablet recipe revision");
    await tabletEditor.getByRole("button", { name: "Save changes" }).click();
    await expect(viewer.getByText("Tablet recipe revision", { exact: true })).toBeVisible({ timeout: 9000 });
    expect(store.has("companion-shot-plan")).toBe(false);

    store.set("companion-shot-plan", {
      id: "old-save-plan", choice: { kind: "profile", profileId: "profile-4" }, source: "profile-save"
    });
    await expect.poll(() => store.get("companion-shot-plan-result")).toMatchObject({ id: "old-save-plan", status: "error" });
    expect(workflowWrites).toHaveLength(writesBeforeProfileEdits);
    expect(workflow.profile?.title).toBe("Morning pressure");

    const upload = viewer.getByLabel("Profile file (JSON or TCL)");
    const uploadButton = viewer.getByRole("button", { name: "Upload profile", exact: true });
    await expect(uploadButton).toBeEnabled();
    await viewer.getByText("Import from Google Drive", { exact: true }).click();
    await expect(viewer.getByText("Files → Browse → … → Edit", { exact: true })).toBeVisible();
    expect(await upload.getAttribute("accept")).toBeNull();
    await upload.setInputFiles({ name: "other.txt", mimeType: "text/plain", buffer: Buffer.from("Some text") });
    await expect(viewer.getByRole("alert")).toContainText("Choose a Decaid JSON or TCL profile file.");
    await upload.setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{") });
    await expect(viewer.getByRole("alert")).toContainText("The selected file is not valid JSON.");
    expect(profiles).toHaveLength(4);
    await upload.setInputFiles({
      name: "brew.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...originalProfile.profile, title: "Uploaded JSON", target_weight: 42 }))
    });
    await expect(station.getByRole("button", { name: "Edit Uploaded JSON", exact: true })).toBeVisible({ timeout: 7500 });
    await upload.setInputFiles({
      name: "old-profile.tcl", mimeType: "application/octet-stream",
      buffer: Buffer.from([
        "profile_title {Old TCL profile}",
        "settings_profile_type settings_2c",
        "advanced_shot {{name Preinfusion pump flow flow 3 temperature 92 seconds 8} {name Pour pump pressure pressure 8 temperature 92 seconds 25}}",
        "final_desired_shot_weight_advanced 38",
        "final_desired_shot_volume_advanced 65",
        "final_desired_shot_volume_advanced_count_start 3"
      ].join("\n"))
    });
    const imported = viewer.getByRole("dialog", { name: "Review imported profile" });
    const countStart = imported.getByLabel("Count water volume from");
    await expect(imported.getByRole("alert")).toHaveText("Choose a valid step to start counting water volume.");
    await expect(imported.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    await expect(countStart).toHaveValue("");
    await imported.getByRole("button", { name: "Create profile" }).click();
    await expect(imported.getByRole("alert")).toBeVisible();
    expect(profiles.some(({ profile }) => profile.title === "Old TCL profile")).toBe(false);
    await countStart.selectOption("1");
    await imported.getByRole("button", { name: "Create profile" }).click();
    await expect(station.getByRole("button", { name: "Edit Old TCL profile", exact: true })).toBeVisible({ timeout: 7500 });
    expect(profiles.find(({ profile }) => profile.title === "Old TCL profile")?.profile).toMatchObject({
      target_weight: 38, target_volume: 65, target_volume_count_start: 1,
      steps: [{ name: "Preinfusion", flow: 3 }, { name: "Pour", pressure: 8 }]
    });
    const [chooser] = await Promise.all([viewer.waitForEvent("filechooser"), uploadButton.click()]);
    await chooser.setFiles({
      name: "brew.TCL", mimeType: "application/octet-stream",
      buffer: Buffer.from([
        "profile_title {Uploaded TCL}",
        "settings_profile_type settings_2c",
        "advanced_shot {{name Pour pump flow flow 3.5 temperature 92 seconds 25}}",
        "final_desired_shot_weight_advanced 40"
      ].join("\n"))
    });
    await expect(station.getByRole("button", { name: "Edit Uploaded TCL", exact: true })).toBeVisible({ timeout: 7500 });
    expect(profiles.find(({ profile }) => profile.title === "Uploaded TCL")?.profile).toMatchObject({
      target_weight: 40, steps: [{ pump: "flow", flow: 3.5, temperature: 92, seconds: 25 }]
    });
    expect(workflowWrites).toHaveLength(writesBeforeProfileEdits);
    const uploaded = viewer.locator(".companion-row").filter({ hasText: "Uploaded TCL" });
    await uploaded.getByRole("button", { name: "Send", exact: true }).click();
    await expect(viewer.getByText("Uploaded TCL is ready on the tablet.")).toBeVisible({ timeout: 12500 });
    expect(workflow.profile?.title).toBe("Uploaded TCL");

    await viewer.getByRole("button", { name: "Profiles", exact: true }).click();
    await viewer.getByRole("button", { name: "Community", exact: true }).click();
    const communityCard = viewer.locator(".community-row").filter({ hasText: "Community bloom" });
    await expect(communityCard.getByText(/Hill Coffee - Kenya/)).toBeVisible();
    await expect(communityCard.getByText("Community rank 4.2/5 (3)")).toBeVisible();
    await expect(communityCard.getByLabel("Recommendation rating 4.5 out of 5 stars")).toBeVisible();
    await viewer.getByLabel("Search recommendations").fill("not a match");
    await expect(communityCard).toHaveCount(0);
    await viewer.getByLabel("Search recommendations").fill("Kenya");
    const minimumRating = viewer.getByLabel("Minimum recommendation rating");
    await minimumRating.selectOption("5");
    await expect(communityCard).toHaveCount(0);
    await minimumRating.selectOption("4");
    await expect(communityCard).toBeVisible();
    await communityCard.getByRole("button", { name: "Open Community bloom details" }).click();
    const details = viewer.getByRole("region", { name: "Community recommendations" });
    await expect(details.getByText("By Maya", { exact: true })).toBeVisible();
    await expect(details.getByText("Region Nyeri")).toBeVisible();
    await expect(details.getByText("Roast Light")).toBeVisible();
    await expect(details.getByText(/Example grinder - MP - Flat burrs/)).toBeVisible();
    await expect(details.getByText(/Grind 5 - 18g in - 39g out - 28-32s goal/)).toBeVisible();
    await expect(details.getByText("Uploader score 4/5")).toBeVisible();
    await expect(details.getByText("Shot score 8/10")).toBeVisible();
    await expect(details.getByText("TDS 10.2")).toBeVisible();
    await expect(details.getByText("EY 21.4%")).toBeVisible();
    await expect(details.getByRole("link", { name: "Open Visualizer" })).toHaveAttribute("href", recommendation.visualizerUrl!);
    await details.getByRole("button", { name: "Open shot graph fullscreen" }).click();
    const fullscreen = viewer.getByRole("dialog", { name: "Shot graph fullscreen" });
    await expect(fullscreen.getByRole("img", { name: "Shot pressure graph" })).toBeVisible();
    await fullscreen.getByRole("button", { name: "Close shot graph fullscreen" }).click();
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    await station.getByRole("button", { name: "More", exact: true }).click();
    await station.getByRole("button", { name: "Community", exact: true }).click();
    const tabletRank = station.getByLabel("Your rank for Community bloom");
    const phoneRank = details.getByLabel("Your rank for Community bloom");
    await expect(tabletRank).toBeVisible();
    await phoneRank.selectOption("5");
    await expect(details.getByText("Rank saved.")).toBeVisible();
    await expect(tabletRank).toHaveValue("5");
    await expect(details.getByText("Community rank 4.4/5 (4)")).toBeVisible();
    await tabletRank.selectOption("3");
    await expect(phoneRank).toHaveValue("3", { timeout: 9000 });
    expect(store.get("community-recommendation-ratings")).toEqual({ "community-bloom": 3 });
    expect(communityRanks).toEqual([
      { ownerKey: "test-tablet-community-owner", rating: 5 },
      { ownerKey: "test-tablet-community-owner", rating: 3 }
    ]);

    await details.getByRole("button", { name: "Back", exact: true }).click();
    await minimumRating.selectOption("");
    await communityCard.getByRole("button", { name: "Add to tablet", exact: true }).click();
    await expect(viewer.getByText(/Community bloom .* is saved on the tablet/)).toBeVisible();
    const installed = profiles.find(({ metadata }) => metadata?.communityRecommendationId === recommendation.id);
    expect((store.get("community-downloaded-profiles") as Array<{ localProfileId: string }>)[0].localProfileId).toBe(installed?.id);
    expect(workflow.profile?.title).toBe("Uploaded TCL");
    await communityCard.getByRole("button", { name: "Send", exact: true }).click();
    await expect(viewer.getByText(/Community bloom .* is ready on the tablet/)).toBeVisible({ timeout: 12500 });
    expect(workflow.profile?.title).toBe(installed?.profile.title);
    expect(communityRequests).toEqual(expect.arrayContaining(["/api/recommendations", "/api/download/community-bloom"]));

    await viewer.getByRole("button", { name: "Combo", exact: true }).click();
    const comboPicker = viewer.getByRole("combobox", { name: "Combo", exact: true });
    await expect(comboPicker.getByRole("option", { name: "Hidden Combo" })).toHaveCount(0);
    await comboPicker.selectOption("combo");
    const pairingPicker = viewer.getByRole("combobox", { name: "Pairing", exact: true });
    await expect(pairingPicker.getByRole("option", { name: /Unchecked profile/ })).toHaveCount(0);
    await pairingPicker.selectOption("new-bag");
    machineState = "espresso";
    const writesBeforeCombo = workflowWrites.length;
    await viewer.getByRole("button", { name: "Send to tablet" }).click();
    await expect(viewer.getByText(/Queued on the tablet/)).toBeVisible();
    await expect.poll(() => busyPlanChecks).toBeGreaterThan(0);
    expect(workflowWrites.length).toBe(writesBeforeCombo);
    machineState = "idle";
    await expect(viewer.getByText("Morning Combo is ready on the tablet.")).toBeVisible({ timeout: 12500 });
    expect(workflow.context?.beanBatchId).toBe("batch-1");

    await viewer.getByRole("button", { name: "Work Flow", exact: true }).click();
    const workflowPicker = viewer.getByRole("combobox", { name: "Work Flow", exact: true });
    await expect(workflowPicker.getByRole("option", { name: "Hidden Work Flow" })).toHaveCount(0);
    await workflowPicker.selectOption("workflow");
    await viewer.getByRole("button", { name: "Send to tablet" }).click();
    await expect(viewer.getByText("After breakfast is ready on the tablet.")).toBeVisible({ timeout: 12500 });
    await expect(station.getByText("After breakfast", { exact: true })).toBeVisible();
    expect(controlRequests).toEqual(expectedPowerRequests);

    await viewer.reload();
    await viewer.getByRole("button", { name: "Planner", exact: true }).click();
    await expect(viewer.getByText("After breakfast is ready on the tablet.")).toBeVisible();
    expect(await viewer.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length })))
      .toEqual({ local: 0, session: 0 });
    expect(foreignPhoneRequests).toEqual([]);
    await viewer.screenshot({ path: testInfo.outputPath("companion.png") });

    await test.step("The phone sends an encrypted photo for Gemini on the tablet", async () => {
      const scanPhone = await phone.newPage();
      await scanPhone.goto(companionUrl);
      await scanPhone.getByRole("button", { name: "Bags", exact: true }).click();
      await scanPhone.getByRole("button", { name: "Add bag", exact: true }).click();
      await scanPhone.getByRole("form", { name: "Create a bag" }).getByLabel("Roaster", { exact: true }).fill("Keep this name");
      await scanPhone.getByRole("button", { name: "Scan bag", exact: true }).click();
      const scanner = scanPhone.getByRole("dialog", { name: "Scan bag" });
      await expect(scanner.getByText(/Add a Gemini API key/)).toBeVisible();
      const readLabel = scanner.getByRole("button", { name: "Read label with Gemini" });
      await expect(readLabel).toBeDisabled();
      expect(geminiCalls).toBe(0);
      expect(localScanPayloads).toHaveLength(0);
      await expect(scanner.getByLabel("Camera photo of front label")).toHaveAttribute("capture", "environment");
      const png = await scanPhone.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#eee9da";
        ctx.fillRect(0, 0, 160, 160);
        return canvas.toDataURL("image/png").split(",")[1];
      });
      await scanner.getByLabel("Camera photo of front label").setInputFiles({
        name: "coffee-label.png", mimeType: "image/png", buffer: Buffer.from(png, "base64")
      });
      await expect(scanner.getByRole("img", { name: "front label preview" })).toBeVisible();
      await expect(scanner.getByRole("button", { name: "Use photo only" })).toBeVisible();

      await station.getByRole("button", { name: "More", exact: true }).click();
      await station.getByRole("button", { name: "Settings", exact: true }).click();
      await station.getByRole("tab", { name: "Skin settings", exact: true }).click();
      await station.getByLabel("Gemini API key for bag scanning", { exact: true }).fill(geminiKey);
      await station.getByRole("button", { name: "Save Gemini key", exact: true }).click();

      await expect(readLabel).toBeEnabled();
      expect(scanPhone.url()).toBe(companionUrl);
      await readLabel.click();
      await expect(scanPhone.getByText("Check the scanned details before saving.")).toBeVisible({ timeout: 12000 });
      const draft = scanPhone.getByRole("form", { name: "Create a bag" });
      await expect(draft.getByLabel("Roaster", { exact: true })).toHaveValue("Keep this name");
      await expect(draft.getByLabel("Bean", { exact: true })).toHaveValue("Test coffee");
      await expect(draft.getByLabel("Country", { exact: true })).toHaveValue("Kenya");
      expect(geminiCalls).toBe(1);
      expect(beans).toHaveLength(2);
      expect(localScanPayloads).toHaveLength(2);
      expect(localScanPayloads.join("")).not.toMatch(/Keep this name|Kenya|data:image\/jpeg|AIzaMock/);
      await expect.poll(() => [...scanStore.keys()].filter((key) => !key.endsWith("/tablet"))).toHaveLength(0);
      expect(foreignPhoneRequests).toEqual([]);
      expect(await scanPhone.evaluate(() => localStorage.length)).toBe(0);

      const preview = draft.locator(".bag-artwork-row img");
      await expect(preview).toHaveAttribute("src", /^data:image\/jpeg;base64,/);
      const photo = await preview.getAttribute("src");
      await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(geminiFindsCrop ? 128 : 160);

      await station.getByRole("button", { name: "More", exact: true }).click();
      await station.getByRole("button", { name: "Bags", exact: true }).click();
      await draft.getByRole("button", { name: "Save", exact: true }).click();
      await expect(scanPhone.getByText("Bag saved on the tablet.")).toBeVisible();
      expect(batches.find(({ id }) => id === "batch-2")?.extras?.workflowSkin).toMatchObject({ photo });
      const tabletBag = stationBagLibrary.locator(".bag-library-entry").filter({ hasText: "Keep this name Test coffee" });
      await expect(tabletBag.locator(".bag-artwork img")).toHaveAttribute("src", photo!, { timeout: 7500 });

      await scanPhone.reload();
      await scanPhone.getByRole("button", { name: "Bags", exact: true }).click();
      const phoneBag = scanPhone.locator(".companion-bag-row").filter({ hasText: "Keep this name Test coffee" });
      await expect(phoneBag.locator(".bag-artwork img")).toHaveAttribute("src", photo!);
    });
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewer.viewportSize()!.width);
  } finally {
    await Promise.all([phone.close(), tablet.close()]);
    await rm(dist, { recursive: true, force: true });
  }
});
