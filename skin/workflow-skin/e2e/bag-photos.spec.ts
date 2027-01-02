import { expect, test, type Page } from "@playwright/test";
import type { Bean, BeanBatch, ProfileRecord, ShotRecord, Workflow } from "../src/api/types";
import type { GrindEntry } from "../src/lib/bags";
import type { SkinSettings } from "../src/state/skinSettings";
import { GEMINI_BAG_SCAN_URL } from "../src/api/geminiBagScan";

async function mockBags(page: Page, sourcePhoto?: string, initialSettings: Partial<SkinSettings> = {}) {
  let workflow: Workflow = { profile: { title: "Halo espresso" }, context: { beanBatchId: "bag-origin", coffeeName: "Hálô", coffeeRoaster: "Pilot", targetYield: 0 } };
  let settings: Partial<SkinSettings> = { autoSleepMinutes: 0, ...initialSettings };
  const beans: Bean[] = [
    { id: "bean-origin", roaster: "Pilot", name: "Hálô", country: "Ethiopia", region: "Sidama", processing: "Washed" },
    { id: "bean-archive", roaster: "Other Roaster", name: "Reserve", country: "Kenya", processing: "Washed", archived: true }
  ];
  const batches: BeanBatch[] = [
    { id: "bag-origin", beanId: "bean-origin", roastDate: "2026-11-01", roastLevel: "Light", notes: "White peach",
      extras: { otherApp: { tag: "keep" }, workflowSkin: { name: "Original Halo", photo: sourcePhoto } } },
    { id: "bag-archive", beanId: "bean-archive", archived: true, extras: { workflowSkin: { name: "Archived Reserve", photo: "data:image/jpeg;base64,YQ==" } } }
  ];
  const profiles: ProfileRecord[] = [];
  const grinds: Record<string, GrindEntry[]> = {};
  const presetBags: Record<string, string> = {};
  const historyOffsets: number[] = [];
  const shots: ShotRecord[] = [
    { id: "shot-1", timestamp: "2026-11-18T10:00:00Z", workflow: {
      profile: { title: "Halo espresso" }, context: { beanBatchId: "bag-origin", grinderSetting: "3.2", grinderModel: "Atom", targetDoseWeight: 18 }
    }, annotations: { actualYield: 38 } },
    { id: "shot-other", timestamp: "2026-11-17T10:00:00Z", workflow: {
      profile: { title: "Unrelated brew" }, context: { beanBatchId: "bag-archive", grinderSetting: "9" }
    } },
    { id: "shot-older", timestamp: "2026-11-16T10:00:00Z", workflow: {
      profile: { title: "Older Halo brew" }, context: { beanBatchId: "bag-origin", grinderSetting: "4.0" }
    } }
  ];
  await page.routeWebSocket("**/ws/v1/**", (socket) => {
    if (socket.url().endsWith("/machine/snapshot")) socket.send(JSON.stringify({ state: { state: "idle" } }));
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    let body: unknown = {};
    if (path === "/api/v1/beans") {
      if (method === "POST") {
        body = { id: `bean-${beans.length + 1}`, ...request.postDataJSON() };
        beans.push(body as Bean);
      } else {
        body = beans.filter((bean) => url.searchParams.get("includeArchived") === "true" || !bean.archived);
      }
    } else if (/\/beans\/[^/]+$/.test(path) && method === "PUT") {
      const bean = beans.find(({ id }) => id === path.split("/").pop())!;
      Object.assign(bean, request.postDataJSON());
      body = bean;
    } else if (/\/beans\/[^/]+\/batches$/.test(path)) {
      const beanId = path.split("/")[4];
      if (method === "POST") {
        body = { id: `bag-${batches.length + 1}`, beanId, ...request.postDataJSON() };
        batches.push(body as BeanBatch);
      } else body = batches.filter((batch) => batch.beanId === beanId && !batch.archived);
    } else if (path === "/api/v1/bean-batches") body = batches;
    else if (path.startsWith("/api/v1/bean-batches/") && method === "PUT") {
      const batch = batches.find(({ id }) => id === path.split("/").pop())!;
      Object.assign(batch, request.postDataJSON());
      body = batch;
    } else if (path === "/api/v1/workflow") {
      if (method === "PUT") {
        const patch = request.postDataJSON();
        const context = { ...workflow.context, ...patch.context };
        for (const key of ["beanBatchId", "coffeeName", "coffeeRoaster"]) {
          if (context[key] === null) delete context[key];
        }
        workflow = { ...workflow, ...patch, context };
      }
      body = workflow;
    }
    else if (path === "/api/v1/store/workflow-skin/settings") {
      if (method !== "GET") settings = request.postDataJSON();
      body = { brewHome: { widgets: ["coffee-bag"] }, ...settings };
    }
    else if (path.startsWith("/api/v1/store/workflow-skin/preset-bag-")) {
      if (method === "POST") presetBags[path] = request.postDataJSON();
      body = presetBags[path] ?? null;
    }
    else if (path.startsWith("/api/v1/store/workflow-skin/bag-grinds-")) {
      const key = path.split("/").pop()!;
      if (method === "POST") grinds[key] = request.postDataJSON();
      body = grinds[key] ?? null;
    } else if (path === "/api/v1/shots") {
      if (url.searchParams.get("beanBatchId") === "bag-origin") {
        const offset = Number(url.searchParams.get("offset"));
        historyOffsets.push(offset);
        body = { items: offset === 0 ? shots.slice(0, 2) : shots.slice(2), total: 3, offset, limit: 2 };
      } else body = { items: shots, total: 3, limit: 100, offset: 0 };
    } else if (path === "/api/v1/shots/latest") body = shots[0];
    else if (path.startsWith("/api/v1/shots/")) {
      const shot = shots.find(({ id }) => id === path.split("/").at(-1));
      if (shot && method === "PUT") Object.assign(shot, request.postDataJSON());
      body = shot ?? null;
    }
    else if (path === "/api/v1/machine/state") body = { connected: true, state: { state: "idle" } };
    else if (path === "/api/v1/info") body = { version: "0.9.3" };
    else if (path === "/api/v1/settings") body = { gatewayMode: "tracking" };
    else if (path === "/api/v1/display") body = { brightness: 100 };
    else if (path === "/api/v1/profiles") body = profiles;
    else if (["devices", "grinders", "sensors", "steams", "plugins", "devices/scan"].some((part) => path === `/api/v1/${part}`)) body = [];
    await route.fulfill({ json: body });
  });
  return { beans, batches, profiles, grinds, historyOffsets, shots, get workflow() { return workflow; } };
}

for (const processOnLabel of [false, true]) test(
  `scans both sides, crops the front, and adds a review bag ${processOnLabel ? "without optional lookup" : "with critical lookup"}`,
  async ({ page }) => {
  const api = await mockBags(page);
  api.shots[0].workflow.context = {};
  const key = "AQ.example-auth-key-for-bag-scanning";
  const productUrl = "https://pilot.example/products/ethiopia-halo";
  const requests: Array<{ tools?: unknown; contents: Array<{ parts: Array<{ inlineData?: { data: string } }> }> }> = [];
  await page.route(GEMINI_BAG_SCAN_URL, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*",
        "access-control-allow-headers": "content-type,x-goog-api-key", "access-control-allow-methods": "POST" } });
      return;
    }
    expect(request.headers()["x-goog-api-key"]).toBe(key);
    const body = request.postDataJSON();
    requests.push(body);
    if (body.tools) expect(body.tools).toEqual([{ url_context: {} }]);
    const result = body.tools
      ? { exactMatch: true, sourceUrl: productUrl, fields: { process: "Natural", country: "Kenya" } }
      : { fields: { roaster: "Pilot", name: "Ethiopia Halo", bean: "Halo", country: "Ethiopia", roastDate: "2026-11-18",
          ...(processOnLabel ? { process: "Natural" } : {}) },
          frontLabelBox: [250, 250, 750, 750], printedUrl: productUrl };
    await route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { candidates: [{
      content: { parts: [{ text: JSON.stringify(result) }] },
      ...(body.tools ? { urlContextMetadata: { urlMetadata: [{ retrievedUrl: productUrl,
        urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS" }] } } : {})
    }] } });
  });
  await page.addInitScript(() => {
    const testWindow = window as typeof window & { setBagSide?: () => void; bagTestCameraTrack?: MediaStreamTrack };
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async (constraints: MediaStreamConstraints) => {
      const facingMode = typeof constraints.video === "object" ? constraints.video.facingMode : undefined;
      const rear = typeof facingMode === "object" && !Array.isArray(facingMode) && facingMode.exact === "environment";
      if (constraints.audio !== false || (facingMode !== "user" && !rear)) throw new Error("Unexpected camera request");
      if (testWindow.bagTestCameraTrack?.readyState === "live") throw new Error("Previous camera was not released");
      const canvas = document.createElement("canvas");
      canvas.width = 192;
      canvas.height = 144;
      const context = canvas.getContext("2d")!;
      const stream = canvas.captureStream(20);
      const track = stream.getVideoTracks()[0];
      let torch = false;
      Object.defineProperties(track, {
        getCapabilities: { value: () => ({ torch: rear }) },
        getSettings: { value: () => ({ torch }) },
        applyConstraints: { value: async (options: { advanced?: Array<{ torch?: boolean }> }) => {
          const next = options.advanced?.[0]?.torch;
          if (!rear || typeof next !== "boolean") throw new Error("Unexpected flash constraint");
          torch = next;
        } }
      });
      let back = false;
      testWindow.setBagSide = () => { back = true; };
      testWindow.bagTestCameraTrack = track;
      const timer = window.setInterval(() => {
        if (track.readyState === "ended") return window.clearInterval(timer);
        context.fillStyle = "#00ff00";
        context.fillRect(0, 0, 192, 144);
        context.fillStyle = back ? "#0000ff" : "#ff0000";
        context.fillRect(48, 36, 96, 72);
        context.fillStyle = "#ff00ff";
        context.fillRect(16, 18, 16, 16);
      }, 25);
      return stream;
    } });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Skin settings" }).click();
  const keyInput = page.getByLabel("Gemini API key for bag scanning");
  if (processOnLabel) {
    await page.evaluate((sampleKey) => {
      let pasteAttempts = 0;
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        readText: async () => {
          if (pasteAttempts++ === 0) throw new DOMException("Paste dismissed", "NotAllowedError");
          return `  ${sampleKey}\n`;
        }
      } });
    }, key);
    const pasteKey = page.getByRole("button", { name: "Paste Gemini key" });
    await pasteKey.click();
    await expect(page.getByText("Use the key field’s context menu and choose Paste.")).toBeVisible();
    await pasteKey.click();
    await expect(keyInput).toHaveValue(key);
  } else {
    await keyInput.fill(key);
  }
  await page.getByRole("button", { name: "Save Gemini key" }).click();
  await expect(keyInput).toHaveValue("");
  await expect(page.getByText("Gemini key saved on this device.")).toBeVisible();

  await page.getByRole("button", { name: "Shots", exact: true }).click();
  await page.getByRole("textbox", { name: "Tasting Notes" }).fill("Keep this unsaved review note");
  const newBagButton = page.getByRole("button", { name: "New bag", exact: true });
  const bagControls = newBagButton.locator("..");
  const [buttonBox, controlsBox] = await Promise.all([newBagButton.boundingBox(), bagControls.boundingBox()]);
  expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(controlsBox!.x + controlsBox!.width + 1);
  await newBagButton.click();
  const form = page.getByRole("form", { name: "Create a bag" });
  await form.getByRole("button", { name: "Scan bag", exact: true }).click();
  const scan = page.getByRole("dialog", { name: "Scan bag", exact: true });
  await scan.getByRole("button", { name: "Use front camera" }).click();
  const video = scan.locator("video");
  const mirror = scan.getByRole("button", { name: "Mirror preview" });
  await expect(mirror).toHaveAttribute("aria-pressed", "true");
  await expect(video).toHaveCSS("transform", "matrix(-1, 0, 0, 1, 0, 0)");
  await expect(scan.getByRole("button", { name: "Flash unavailable on this camera" })).toBeDisabled();
  if (!processOnLabel) {
    await mirror.click();
    await expect(video).toHaveCSS("transform", "none");
    await scan.getByRole("button", { name: "Cancel scan" }).click();
    await form.getByRole("button", { name: "Scan bag", exact: true }).click();
    await scan.getByRole("button", { name: "Use front camera" }).click();
    await expect(mirror).toHaveAttribute("aria-pressed", "false");
  }
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth)).toBe(192);
  await scan.getByRole("button", { name: "Capture front" }).click();
  await expect(scan.getByRole("button", { name: "Read both sides" })).toHaveCount(0);
  expect(requests).toHaveLength(0);
  if (processOnLabel) {
    await scan.getByRole("button", { name: "Switch to rear camera" }).click();
    await expect(video).toHaveAttribute("aria-label", "Rear-facing camera preview");
    await expect(mirror).toHaveAttribute("aria-pressed", "false");
    await expect(video).toHaveCSS("transform", "none");
    await expect(scan.getByAltText("Captured front of the bag")).toBeVisible();
    const flash = scan.getByRole("button", { name: "Flash", exact: true });
    await flash.click();
    await expect(flash).toHaveAttribute("aria-pressed", "true");
    await flash.click();
    await expect(flash).toHaveAttribute("aria-pressed", "false");
  }
  await page.evaluate(() => (window as typeof window & { setBagSide: () => void }).setBagSide());
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.drawImage(element, 96, 72, 1, 1, 0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[2];
  })).toBeGreaterThan(200);
  await scan.getByRole("button", { name: "Capture back" }).click();
  await expect.poll(() => page.evaluate(() => (window as typeof window & { bagTestCameraTrack: MediaStreamTrack }).bagTestCameraTrack.readyState))
    .toBe("ended");
  await scan.getByRole("button", { name: "Read both sides" }).click();

  await expect(form.getByLabel("Process", { exact: true })).toHaveValue("Natural");
  await expect(form.getByLabel("Country", { exact: true })).toHaveValue("Ethiopia");
  const roasterSource = form.getByRole("link", { name: "Roaster product page" });
  if (processOnLabel) await expect(roasterSource).toHaveCount(0);
  else await expect(roasterSource).toHaveAttribute("href", productUrl);
  await expect(form.getByLabel("Roast Date", { exact: true })).toHaveValue("2026-11-18");
  const pictures = requests[0].contents[0].parts.flatMap(({ inlineData }) => inlineData ? [inlineData.data] : []);
  expect(pictures).toHaveLength(2);
  expect(pictures[0]).not.toBe(pictures[1]);
  expect(requests).toHaveLength(processOnLabel ? 1 : 2);
  const leftAndRightPixels = await page.evaluate(async (photos) => Promise.all(photos.map(async (photo) => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${photo}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return [context.getImageData(24, 26, 1, 1).data[0], context.getImageData(168, 26, 1, 1).data[0]];
  })), pictures);
  for (const [left, right] of leftAndRightPixels) {
    expect(left).toBeGreaterThan(200);
    expect(right).toBeLessThan(50);
  }

  const cropped = await form.locator(".bag-artwork img").evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return { width: image.naturalWidth, height: image.naturalHeight, corner: [...context.getImageData(6, 6, 1, 1).data] };
  });
  expect(cropped).toMatchObject({ width: 96, height: 72 });
  expect(cropped.corner[0]).toBeGreaterThan(200);
  expect(cropped.corner[1]).toBeLessThan(50);
  expect(cropped.corner[2]).toBeLessThan(50);
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Shot bag: Ethiopia Halo" })).toBeVisible();
  const bag = api.batches.at(-1)!;
  expect(bag.extras?.workflowSkin).toMatchObject({ name: "Ethiopia Halo", photo: expect.stringMatching(/^data:image\/jpeg;base64,/) });
  expect(api.shots[0].workflow.context?.beanBatchId).toBeUndefined();
  await page.getByRole("button", { name: "Save Review", exact: true }).click();
  await expect.poll(() => api.shots[0].workflow.context?.beanBatchId).toBe(bag.id);
  await expect.poll(() => api.shots[0].annotations?.espressoNotes).toBe("Keep this unsaved review note");
});

test("fits the shorter New bag button next to a long selected coffee bag on the review page", async ({ page }, testInfo) => {
  if (testInfo.project.name === "tablet") await page.setViewportSize({ width: 1007, height: 602 });
  const api = await mockBags(page);
  const name = "Peony coffee roasters Colombia anaerobic experimental lot";
  api.batches[0].extras = { workflowSkin: { name } };
  await page.goto("/");
  await page.getByRole("button", { name: "Shots", exact: true }).click();
  const bagPicker = page.getByRole("button", { name: `Shot bag: ${name}` });
  const newBag = page.getByRole("button", { name: "New bag", exact: true });
  await expect(bagPicker).toBeVisible();
  await expect(newBag).toBeVisible();
  const [pickerBox, buttonBox, panelBox] = await Promise.all([
    bagPicker.boundingBox(), newBag.boundingBox(), newBag.locator("xpath=ancestor::section[1]").boundingBox()
  ]);
  expect(buttonBox!.x).toBeGreaterThanOrEqual(pickerBox!.x + pickerBox!.width);
  expect(Math.abs(buttonBox!.y + buttonBox!.height / 2 - pickerBox!.y - pickerBox!.height / 2)).toBeLessThan(2);
  expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width);
  await page.screenshot({ path: testInfo.outputPath("review-new-bag.png") });
});

test("stars a specific Combo pairing and restores it after startup", async ({ page }, testInfo) => {
  if (testInfo.project.name === "tablet") {
    await page.setViewportSize({ width: 1007, height: 602 });
    const touch = await page.context().newCDPSession(page);
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  }
  const api = await mockBags(page, undefined, {
    presetSlotCount: 6,
    presetSlots: [
      { label: "Light", profileId: "p-halo" }, { label: "Sweet", profileId: "p-sweet" },
      { label: "Turbo", profileId: "p-turbo" }, { label: "Morning", comboId: "c1" },
      { label: "Filter3", profileId: "p-filter" }, { label: "Tea", drinkWorkflowId: "tea" }
    ],
    drinkWorkflows: [{ id: "tea", name: "Tea", steps: [{ id: "pour", type: "hotWater", volumeMl: 200, temperatureC: 82 }] }],
    combos: [{ id: "c1", name: "Morning choices", entries: [
      { id: "a", bagId: "bag-origin", profileId: "p-gentle" },
      { id: "b", bagId: "bag-second", profileId: "p-halo" }
    ] }]
  });
  api.profiles.push(
    { id: "p-halo", profile: { title: "Halo espresso" } }, { id: "p-gentle", profile: { title: "Gentle" } },
    { id: "p-sweet", profile: { title: "Peony Flow profile" } }, { id: "p-turbo", profile: { title: "Medium Roast" } },
    { id: "p-filter", profile: { title: "Filter3 Roy profile" } }
  );
  api.batches[0].createdAt = "2026-12-01T08:00:00Z";
  api.beans.push({ id: "bean-second", name: "Ecuador", roaster: "April" });
  api.batches.push({ id: "bag-second", beanId: "bean-second", createdAt: "2026-12-20T08:00:00Z", extras: { workflowSkin: { name: "Second bag" } } });
  const machineCommands: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && new URL(request.url()).pathname.startsWith("/api/v1/machine/state/")) machineCommands.push(request.url());
  });
  await page.goto("/");
  const star = page.getByRole("button", { name: "Star Morning for startup" });
  await expect(page.getByRole("button", { name: "Current bag: Second bag" })).toBeVisible();
  await star.click();
  const pairing = page.getByRole("dialog", { name: "Startup pairing for Morning choices" });
  await pairing.getByRole("button", { name: "Original Halo Gentle", exact: true }).click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Current bag: Second bag" })).toBeVisible();
  await page.reload();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Morning Morning choices" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "Current bag: Original Halo" })).toBeVisible();
  expect(api.workflow).toMatchObject({ profile: { title: "Gentle" }, context: { beanBatchId: "bag-origin" } });
  const card = star.locator("xpath=ancestor::div[contains(@class,'preset-button')][1]");
  const bounds = (await star.boundingBox())!;
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(bounds.height).toBeGreaterThanOrEqual(32);
  const grid = page.getByRole("region", { name: "Presets" }).locator(".preset-grid");
  await expect(grid.locator(".preset-button")).toHaveCount(6);
  const gridBounds = (await grid.boundingBox())!;
  const titleBounds = (await card.locator("button:first-child strong").boundingBox())!;
  await testInfo.attach("preset-grid-size", { body: JSON.stringify(gridBounds), contentType: "application/json" });
  expect(gridBounds.height, "six-preset grid height").toBeLessThanOrEqual(248);
  expect(bounds.y + bounds.height, "star above title").toBeLessThanOrEqual(titleBounds.y + 1);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("starred-preset.png") });
  await page.getByRole("button", { name: "Sweet Peony Flow profile" }).click();
  await expect(page.getByRole("button", { name: "Current bag: Second bag" })).toBeVisible();
  await page.getByRole("button", { name: "Light Halo espresso" }).click();
  await expect(page.getByRole("button", { name: "Current bag: Original Halo" })).toBeVisible();
  await page.getByRole("button", { name: "Current bag: Original Halo" }).click();
  await page.getByRole("dialog", { name: "Choose a bag" }).getByRole("button", { name: /^Second bag/ }).click();
  await expect(page.getByRole("button", { name: "Current bag: Second bag" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Current bag: Original Halo" })).toBeVisible();
  await page.getByRole("button", { name: "Light Halo espresso" }).click();
  await expect(page.getByRole("button", { name: "Current bag: Second bag" })).toBeVisible();
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(page.getByRole("button", { name: "Current bag: Second bag" })).toBeVisible();
  expect(machineCommands).toEqual([]);
});

test("assigns multiple bags to one Combo profile, groups them, and applies a Brew preset", async ({ page }, testInfo) => {
  const photo = await page.evaluate(() => document.createElement("canvas").toDataURL("image/jpeg"));
  const api = await mockBags(page, photo);
  api.beans.push({ id: "bean-second", name: "Ecuador", roaster: "April" });
  api.batches.push({ id: "bag-second", beanId: "bean-second", extras: { workflowSkin: { name: "Second bag", icon: "leaf" } } });
  api.profiles.push({ id: "p-halo", profile: { title: "Halo espresso" } }, { id: "p-gentle", profile: { title: "Gentle" } });
  const writes: Workflow[] = [];
  const machineCommands: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() !== "PUT") return;
    if (path === "/api/v1/workflow") writes.push(request.postDataJSON());
    if (path.startsWith("/api/v1/machine/state/")) machineCommands.push(path);
  });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Workflow navigation" });
  const combos = nav.getByRole("button", { name: "Combos", exact: true });
  const brew = nav.getByRole("button", { name: "Brew", exact: true });
  const presets = page.getByRole("region", { name: "Presets", exact: true });
  await expect(presets.getByRole("button", { name: "Edit presets", exact: true })).toBeVisible();
  await expect(presets.getByRole("button", { name: "Combos", exact: true })).toHaveCount(0);
  await combos.click();
  await page.getByRole("button", { name: "New Combo", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "New Combo" });
  await editor.getByRole("textbox", { name: "Combo name" }).fill("Morning choices");
  const add = editor.getByRole("button", { name: "Add pairing" });
  const fillPair = async (index: number, { bags, profileId }: { bags?: string[]; profileId?: string }) => {
    if (index > 1) await add.click();
    const pair = editor.getByRole("group", { name: `Pairing ${index}` });
    if (bags?.length) {
      await pair.getByRole("button", { name: "Coffee bags: Keep current bag" }).click();
      const bagPicker = editor.getByRole("dialog", { name: "Choose bags" });
      for (const bag of bags) await bagPicker.getByText(bag, { exact: true }).click();
      await bagPicker.getByRole("button", { name: `Use ${bags.length} ${bags.length === 1 ? "bag" : "bags"}`, exact: true }).click();
      const selection = bags.length === 1 ? bags[0] : `${bags.length} bags selected`;
      await expect(pair.getByRole("button", { name: `Coffee bags: ${selection}` })).toBeFocused();
    }
    if (profileId) await pair.getByRole("combobox", { name: "Profile" }).selectOption(profileId);
  };
  await fillPair(1, { bags: ["Original Halo", "Second bag"], profileId: "p-gentle" });
  await fillPair(2, { profileId: "p-halo" });
  await fillPair(3, { bags: ["Original Halo"] });
  await editor.getByRole("button", { name: "Save Combo", exact: true }).click();
  const savedCombo = page.getByRole("region", { name: "Morning choices", exact: true });
  await expect(savedCombo.getByRole("heading", { name: "Morning choices" })).toBeVisible();
  await page.getByRole("button", { name: "By profile", exact: true }).click();
  const gentle = page.getByRole("region", { name: "Gentle", exact: true });
  await expect(gentle.locator(".bag-list-text strong")).toHaveText(["Second bag", "Original Halo"]);
  await expect(gentle.locator(".bag-list-row").filter({ hasText: "Original Halo" }).locator("img")).toHaveAttribute("src", photo);
  await expect(gentle.locator(".bag-list-row").filter({ hasText: "Second bag" }).locator(".bag-artwork svg.lucide-leaf")).toBeVisible();
  await expect(gentle.getByText("Morning choices", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Current profile" }).getByText("Original Halo")).toBeVisible();
  await expect(page.getByRole("region", { name: "Halo espresso" }).getByText("Keep current bag")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("combos-by-profile.png") });
  await brew.click();

  await page.getByRole("button", { name: "Edit Light", exact: true }).click();
  await page.getByRole("tab", { name: "Combo", exact: true }).click();
  await page.getByRole("button", { name: "Use Combo Morning choices" }).click();
  const preset = page.getByRole("button", { name: "Light Morning choices" });
  await expect(preset).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.reload();

  const picker = page.getByRole("dialog", { name: "Morning choices" });
  const choose = async (choice: string) => {
    await preset.click();
    await picker.getByRole("button", { name: choice, exact: true }).click();
    await expect(picker).toHaveCount(0);
  };
  await choose("Second bag Gentle");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ profile: { title: "Gentle" }, context: {
    beanBatchId: "bag-second", coffeeName: "Ecuador", coffeeRoaster: "April"
  } });
  await expect(page.getByRole("button", { name: "Current bag: Second bag" })).toBeVisible();

  await choose("Keep current bag Halo espresso");
  expect(api.workflow).toMatchObject({ profile: { title: "Halo espresso" }, context: { beanBatchId: "bag-second" } });
  await choose("Original Halo Keep current profile");
  expect(api.workflow).toMatchObject({ profile: { title: "Halo espresso" }, context: { beanBatchId: "bag-origin" } });
  await choose("Original Halo Gentle");
  expect(api.workflow).toMatchObject({ profile: { title: "Gentle" }, context: { beanBatchId: "bag-origin" } });

  await combos.click();
  await savedCombo.getByRole("button", { name: "Edit Morning choices" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Combo" });
  for (const index of [3, 2]) await edit.getByRole("button", { name: `Remove pairing ${index}` }).click();
  const bulkSelection = edit.getByRole("button", { name: "Coffee bags: 2 bags selected" });
  const editBagPicker = edit.getByRole("dialog", { name: "Choose bags" });
  const secondBag = editBagPicker.getByRole("button", { name: /^Second bag/ });
  await bulkSelection.click();
  await expect(secondBag).toHaveAttribute("aria-pressed", "true");
  await secondBag.click();
  await page.keyboard.press("Escape");
  await expect(bulkSelection).toBeFocused();
  await bulkSelection.click();
  await expect(secondBag).toHaveAttribute("aria-pressed", "true");
  await secondBag.click();
  await editBagPicker.getByRole("button", { name: "Use 1 bag", exact: true }).click();
  await edit.getByRole("button", { name: "Save Combo", exact: true }).click();
  await expect(edit).toHaveCount(0);
  await brew.click();
  await preset.click();
  await expect.poll(() => writes.length).toBe(5);
  await expect(page.getByText("Morning choices applied.", { exact: true })).toBeVisible();
  await expect(picker).toHaveCount(0);

  await combos.click();
  await savedCombo.getByRole("button", { name: "Delete Morning choices" }).click();
  await savedCombo.getByRole("button", { name: "Delete Combo", exact: true }).click();
  await expect(savedCombo).toHaveCount(0);
  await brew.click();
  await expect(page.getByRole("button", { name: "Edit Light", exact: true })).toBeVisible();
  expect(machineCommands).toEqual([]);
});

test("uses photo and icon rows with the saved sort order across bag menus", async ({ page }) => {
  const api = await mockBags(page);
  const photo = await page.evaluate(() => document.createElement("canvas").toDataURL("image/jpeg"));
  api.beans.push(
    { id: "bean-z", roaster: "zeta", name: "Cerrado" },
    { id: "bean-a", roaster: "  april ", name: "Kivu" },
    { id: "bean-unknown", roaster: "  ", name: "Unknown bean" }
  );
  api.batches.push(
    { id: "bag-z", beanId: "bean-z", roastDate: "2026-11-24T00:00:00.000Z",
      extras: { workflowSkin: { name: "Alpha", photo: "data:image/jpeg;base64,Yg==" } } },
    { id: "bag-a10", beanId: "bean-a", extras: { workflowSkin: { name: "Reserve 10", icon: "leaf" } } },
    { id: "bag-a2", beanId: "bean-a", roastDate: "2026-09-23",
      extras: { workflowSkin: { name: "Reserve 2", photo } } },
    { id: "bag-unknown", beanId: "bean-unknown", extras: { workflowSkin: { name: "A Bag Without a Roaster" } } }
  );
  await page.route("**/api/recommendations", (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/");
  const openMore = async (name: string) => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name, exact: true }).click();
  };

  const expectPicker = async (label: string, ordered: string[]) => {
    await page.getByRole("button", { name: new RegExp(`^${label}:`) }).click();
    const picker = page.getByRole("dialog", { name: label === "Coffee bags" ? "Choose bags" : "Choose a bag", exact: true });
    await expect(picker.locator(".bag-list-text strong")).toHaveText(ordered);
    await expect(picker.getByRole("button", { name: /^Reserve 2\b/ }).locator("img")).toHaveAttribute("src", photo);
    await expect(picker.getByRole("button", { name: /^Reserve 10\b/ }).locator(".bag-artwork svg.lucide-leaf")).toBeVisible();
    await picker.getByRole("button", { name: "Close bag picker" }).click();
    await expect(picker).toHaveCount(0);
  };

  const expectBagOrder = async (ordered: string[], orderedPhotos: string[]) => {
    await expectPicker("Current bag", ordered);
    await page.getByRole("button", { name: "Combos", exact: true }).click();
    await page.getByRole("button", { name: "New Combo", exact: true }).click();
    await expectPicker("Coffee bags", ordered);
    await page.getByRole("dialog", { name: "New Combo" }).getByRole("button", { name: "Close", exact: true }).click();

    await openMore("Bags");
    const library = page.getByRole("region", { name: "Bag library" });
    await expect(library.locator(".bag-list-text strong")).toHaveText(ordered);
    await page.getByRole("button", { name: "Add Bag" }).click();
    await page.getByRole("button", { name: "Browse all photos" }).click();
    await expect(page.getByRole("group", { name: "Saved photos" }).locator(".bag-list-text strong")).toHaveText(orderedPhotos);

    await page.getByRole("button", { name: "Shots", exact: true }).click();
    await expectPicker("Shot bag", ordered);
    await openMore("Settings");
    await page.getByRole("tab", { name: "Wife Mode" }).click();
    await expectPicker("Startup bag", ordered);
    await openMore("Community");
    await page.getByRole("tab", { name: "Recommend Profile" }).click();
    await expectPicker("Saved bag", ordered);
  };

  await expectBagOrder(["Reserve 2", "Reserve 10", "Original Halo", "Alpha", "A Bag Without a Roaster"],
    ["Reserve 2", "Archived Reserve", "Alpha"]);
  await openMore("Settings");
  await page.getByRole("tab", { name: "Bags", exact: true }).click();
  const sort = page.getByRole("combobox", { name: "Sort bag lists" });
  await expect(sort).toHaveValue("roaster-asc");
  await sort.selectOption("roast-date-desc");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();
  await page.reload();
  await expectBagOrder(["Alpha", "Original Halo", "Reserve 2", "A Bag Without a Roaster", "Reserve 10"],
    ["Alpha", "Reserve 2", "Archived Reserve"]);
});

test("brings the bag editor into view every time Edit is pressed", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 480 });
  await mockBags(page);
  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Bags", exact: true }).click();
  const edit = page.getByRole("button", { name: "Edit Original Halo" });
  const editor = page.getByRole("form", { name: "Edit a bag" });
  const field = editor.getByRole("textbox", { name: "Roaster" });

  await edit.click();
  await expect(editor).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(field).toHaveValue("Pilot");

  await edit.scrollIntoViewIfNeeded();
  await expect(field).not.toBeInViewport();
  await edit.click();
  await expect(editor).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
});

test("saves an uploaded photo to an existing bag with incomplete details", async ({ page }) => {
  const api = await mockBags(page);
  delete api.beans[0].processing;
  delete api.batches[0].roastDate;
  const originalBean = structuredClone(api.beans[0]);
  const beanUpdates: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().endsWith("/api/v1/beans/bean-origin")) beanUpdates.push(request.url());
  });
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      if (this.src.startsWith("blob:")) {
        await new Promise<void>((resolve) => {
          window.addEventListener("finish-test-photo-decode", () => resolve(), { once: true });
        });
      }
      await decode.call(this);
    };
  });

  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Bags", exact: true }).click();
  await page.getByRole("button", { name: "Edit Original Halo" }).click();
  const form = page.getByRole("form", { name: "Edit a bag" });
  await expect(form.getByLabel("Process", { exact: true })).toHaveValue("");
  await expect(form.getByLabel("Roast Date", { exact: true })).toHaveValue("");

  const png = await page.evaluate(() => document.createElement("canvas").toDataURL("image/png").split(",")[1]);
  await form.getByLabel("Choose photo", { exact: true }).setInputFiles({
    name: "coffee-bag.png", mimeType: "image/png", buffer: Buffer.from(png, "base64")
  });
  const save = form.getByRole("button", { name: "Save", exact: true });
  await expect(form.getByText("Preparing photo…")).toBeVisible();
  await expect(save).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-test-photo-decode")));
  const preview = form.locator(".bag-photo-editor > .bag-artwork-row img");
  await expect(preview).toBeVisible();
  const photo = await preview.getAttribute("src");
  await save.click();
  await expect(page.getByText("Bag updated", { exact: true })).toBeVisible();

  expect(beanUpdates).toHaveLength(0);
  expect(api.beans[0]).toEqual(originalBean);
  expect(api.batches[0]).toMatchObject({ id: "bag-origin", beanId: "bean-origin", roastLevel: "Light", notes: "White peach",
    extras: { otherApp: { tag: "keep" }, workflowSkin: { name: "Original Halo", photo } } });
  expect(api.batches[0].roastDate).toBeUndefined();
  await expect(page.getByRole("region", { name: "Bag library" }).locator(".bag-artwork img")).toHaveAttribute("src", photo!);
  await page.reload();
  await expect(page.getByRole("region", { name: "Current bag" }).locator(".bag-artwork img")).toHaveAttribute("src", photo!);
});

test("captures a front-camera bag photo, automatically reuses it by match, and keeps bag histories", async ({ page }, testInfo) => {
  const api = await mockBags(page);
  api.batches[0].roastDate = "2026-11-01T00:00:00.000Z";
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async (constraints: MediaStreamConstraints) => {
      if (constraints.audio !== false || typeof constraints.video !== "object" || constraints.video.facingMode !== "user") {
        throw new Error("Expected a front-camera-only request");
      }
      const canvas = document.createElement("canvas");
      canvas.width = 96;
      canvas.height = 96;
      const context = canvas.getContext("2d")!;
      const stream = canvas.captureStream(12);
      const track = stream.getVideoTracks()[0];
      const timer = window.setInterval(() => {
        if (track.readyState === "ended") return window.clearInterval(timer);
        context.fillStyle = "#347ade";
        context.fillRect(0, 0, 96, 96);
      }, 20);
      Object.defineProperty(window, "bagCameraTestTrack", { value: track, configurable: true });
      return stream;
    } });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Brew", exact: true })).toHaveCSS("width", "1px");
  const openBags = async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name: "Bags", exact: true }).click();
  };
  await openBags();
  await expect(page.getByRole("region", { name: "Bag library" }).locator(".bag-artwork svg")).toHaveCount(1);
  await page.getByRole("button", { name: "Edit Original Halo" }).click();
  let form = page.getByRole("form", { name: "Edit a bag" });
  await expect(form.getByLabel("Roast Date", { exact: true })).toHaveValue("2026-11-01");
  await form.getByRole("button", { name: "Take photo" }).click();
  await expect.poll(() => form.locator("video").evaluate((video: HTMLVideoElement) => video.videoWidth)).toBe(96);
  await form.getByRole("button", { name: "Capture photo" }).click();
  await expect(form.locator(".bag-artwork img")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { bagCameraTestTrack: MediaStreamTrack }).bagCameraTestTrack.readyState)).toBe("ended");
  const photo = await form.locator(".bag-artwork img").getAttribute("src");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Bag updated")).toBeVisible();
  expect(api.batches[0].extras).toMatchObject({ otherApp: { tag: "keep" }, workflowSkin: { photo } });
  expect(api.batches[0].roastDate).toBe("2026-11-01T00:00:00.000Z");
  await page.getByRole("button", { name: "Brew", exact: true }).click();
  await expect(page.getByRole("region", { name: "Current bag" }).locator(".bag-artwork img")).toHaveAttribute("src", photo!);
  await expect(page.locator(".brew-widget .bag-artwork img")).toHaveAttribute("src", photo!);
  await openBags();

  await page.getByRole("button", { name: "History for Original Halo" }).click();
  const brews = page.getByRole("region", { name: "Brew history" });
  const grinds = page.getByRole("region", { name: "Grind history" });
  await expect(brews.getByText("Halo espresso", { exact: true })).toBeVisible();
  await expect(brews.getByText("Unrelated brew")).toHaveCount(0);
  await expect(grinds.getByText("3.2", { exact: true })).toBeVisible();
  await brews.getByRole("button", { name: "Load older brews and grind settings" }).click();
  await expect(brews.getByText("Older Halo brew")).toBeVisible();
  await expect(grinds.getByText("4.0", { exact: true })).toBeVisible();
  expect(api.historyOffsets).toContain(2);
  await grinds.getByRole("button", { name: "Log grind" }).click();
  await grinds.getByLabel("Grind setting").fill("5.4");
  await grinds.getByLabel("Grinder", { exact: true }).fill("Atom");
  await grinds.getByLabel("Dose (g)").fill("19.5");
  await grinds.getByRole("button", { name: "Save grind" }).click();
  await expect(grinds.getByText("5.4", { exact: true })).toBeVisible();
  expect(api.grinds["bag-grinds-bag-origin"][0]).toMatchObject({ setting: "5.4", grinder: "Atom", dose: 19.5 });

  if (testInfo.project.name === "tablet") await page.setViewportSize({ width: 390, height: 700 });
  await page.getByRole("button", { name: "Add Bag" }).click();
  form = page.getByRole("form", { name: "Create a bag" });
  const preview = form.locator(".bag-photo-editor > .bag-artwork-row img");
  const matched = form.getByRole("status");
  const suggested = form.getByRole("group", { name: "Matching photos" });
  await expect(suggested).toHaveCount(0);
  const bagName = form.getByLabel("Bag Name", { exact: true });
  await bagName.fill("Archived Res");
  const archivedMatch = suggested.getByRole("button", { name: "Use photo and details from Archived Reserve" });
  await expect(archivedMatch).toBeVisible();
  await expect(bagName).toBeFocused();
  expect((await archivedMatch.locator(".bag-list-text").boundingBox())!.width).toBeGreaterThan(100);
  await expect(preview).toHaveCount(0);
  await form.getByLabel("Bag Name", { exact: true }).clear();
  await form.getByLabel("Bean", { exact: true }).fill("Ha");
  await expect(suggested.getByRole("button", { name: "Use photo and details from Original Halo" })).toBeVisible();
  await expect(preview).toHaveCount(0);
  await form.getByLabel("Bean", { exact: true }).clear();
  await form.getByLabel("Roaster", { exact: true }).fill("PILOT");
  await expect(suggested.getByRole("button", { name: "Use photo and details from Original Halo" })).toBeVisible();
  await expect(suggested.getByRole("button", { name: "Use photo and details from Archived Reserve" })).toHaveCount(0);
  await expect(preview).toHaveCount(0);
  await form.getByLabel("Bean", { exact: true }).fill("Halo");
  await expect(preview).toHaveAttribute("src", photo!);
  await expect(matched).toHaveText("Photo matched from a previous bag");
  await form.getByLabel("Bean", { exact: true }).fill("Other coffee");
  await expect(preview).toHaveCount(0);
  await expect(matched).toBeEmpty();
  await form.getByLabel("Bean", { exact: true }).fill("Halo");
  await form.getByLabel("Bag Name", { exact: true }).fill("Later Halo");
  await form.getByLabel("Country", { exact: true }).fill("Ethiopia");
  await form.getByLabel("Process", { exact: true }).fill("Washed");
  await form.getByLabel("Roast Date", { exact: true }).fill("2026-11-20");
  await expect(suggested.getByRole("button", { name: "Use photo and details from Original Halo" })).toHaveAttribute("aria-pressed", "true");
  await form.getByRole("button", { name: "Browse all photos" }).click();
  const saved = form.getByRole("group", { name: "Saved photos" });
  await expect(saved.getByRole("button", { name: "Use photo from Archived Reserve" })).toBeVisible();
  await form.getByRole("button", { name: "Show matches" }).click();
  await expect(suggested.getByRole("button", { name: "Use photo and details from Original Halo" })).toBeVisible();
  await expect(saved).toHaveCount(0);
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Bag saved", { exact: true })).toBeVisible();
  expect(api.batches[2].extras).toMatchObject({ workflowSkin: { name: "Later Halo", photo } });
  await page.reload();
  await openBags();
  await expect(page.getByRole("region", { name: "Bag library" }).locator(".bag-artwork img")).toHaveCount(2);

  await page.getByRole("button", { name: "Add Bag" }).click();
  await form.getByLabel("Roaster", { exact: true }).fill("Pilot");
  await form.getByLabel("Bean", { exact: true }).fill("Halo");
  await expect(preview).toHaveAttribute("src", photo!);
  await form.getByRole("button", { name: "Use icon instead" }).click();
  await form.getByLabel("Bean", { exact: true }).fill("Other coffee");
  await form.getByLabel("Bean", { exact: true }).fill("Halo");
  await expect(preview).toHaveCount(0);
  await expect(matched).toBeEmpty();
  const match = suggested.getByRole("button", { name: /Use photo and details from (Original|Later) Halo/ });
  await expect(match).toHaveAttribute("aria-pressed", "false");
  await match.click();
  await expect(match).toHaveAttribute("aria-pressed", "true");
  await expect(preview).toHaveAttribute("src", photo!);
});

test("copies bag details from a matched photo and keeps the new roast date", async ({ page }) => {
  const photo = await page.evaluate(() => document.createElement("canvas").toDataURL("image/jpeg"));
  const api = await mockBags(page, photo);
  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Bags", exact: true }).click();
  await page.getByRole("button", { name: "Add Bag" }).click();
  const form = page.getByRole("form", { name: "Create a bag" });
  const field = (name: string) => form.getByLabel(name, { exact: true });
  await expect(form.getByText("Photos match automatically as you enter the roaster, bag name, or bean.")).toBeVisible();
  await field("Roaster").fill("Pil");
  const match = form.getByRole("button", { name: "Use photo and details from Original Halo" });
  await expect(match).toBeVisible();
  await form.getByRole("button", { name: "Browse all photos" }).click();
  await form.getByRole("button", { name: "Use photo from Original Halo", exact: true }).click();
  await expect(field("Roaster")).toHaveValue("Pil");
  await expect(field("Country")).toHaveValue("");

  await form.getByRole("button", { name: "Show matches" }).click();
  await match.click();
  await expect(field("Roast Date")).toHaveValue("");
  for (const [name, value] of [
    ["Bag Name", "Original Halo"], ["Roaster", "Pilot"], ["Bean", "Hálô"], ["Country", "Ethiopia"],
    ["Region", "Sidama"], ["Process", "Washed"], ["Roast Level", "Light"]
  ]) await expect(field(name)).toHaveValue(value);
  await expect(form.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue("White peach");
  await expect(form.getByRole("status")).toHaveText("Bag details copied");
  await expect(form.locator(".bag-photo-editor > .bag-artwork-row img")).toHaveAttribute("src", photo);
  expect(api.batches).toHaveLength(2);

  await field("Roast Date").fill("2026-11-24");
  await match.click();
  await expect(field("Roast Date")).toHaveValue("2026-11-24");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Bag saved", { exact: true })).toBeVisible();
  expect(api.beans[2]).toMatchObject({ id: "bean-3", name: "Hálô", roaster: "Pilot", country: "Ethiopia",
    region: "Sidama", processing: "Washed", notes: "White peach" });
  expect(api.batches[2]).toMatchObject({ id: "bag-3", beanId: "bean-3", roastDate: expect.stringMatching(/^2026-11-24/),
    roastLevel: "Light", notes: "White peach", extras: { workflowSkin: { name: "Original Halo", photo } } });
  expect(api.batches[0].roastDate).toBe("2026-11-01");
});

test("scrolls the Brew bag picker by touch and selects a bag with artwork", async ({ page }, testInfo) => {
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const photo = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#c58662";
    context.fillRect(0, 0, 48, 48);
    context.fillStyle = "#2e2722";
    context.fillRect(9, 14, 30, 20);
    return canvas.toDataURL("image/jpeg");
  });
  const api = await mockBags(page, photo);
  api.batches.push(...Array.from({ length: 14 }, (_, index) => ({
    id: `reserve-${index + 1}`, beanId: "bean-origin",
    extras: { workflowSkin: { name: `Reserve ${index + 1}`, ...(index % 2 ? { icon: "leaf" } : { photo }) } }
  })));
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Current bag: Original Halo" });
  await trigger.click();
  const picker = page.getByRole("dialog", { name: "Choose a bag" });
  const list = picker.getByRole("list", { name: "Coffee bags" });
  const selected = list.getByRole("button", { name: /^Original Halo/ });
  await expect(selected).toBeFocused();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect(selected.locator("img")).toHaveAttribute("src", photo);
  await expect(list.getByRole("button", { name: /^Reserve 2\b/ }).locator(".bag-artwork svg.lucide-leaf")).toBeVisible();
  await picker.screenshot({ path: testInfo.outputPath("brew-bag-picker.png") });

  const last = list.getByRole("button", { name: /^Reserve 14\b/ });
  await expect(last).not.toBeInViewport();
  const box = (await list.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height - 20);
  for (let swipe = 0; swipe < 4; swipe++) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 5; step++) {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x, y: Math.round(y - (box.height - 52) * step / 5) }]
      });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(picker.getByRole("heading", { name: "Choose a bag" })).toBeInViewport();
  await last.click();
  await expect(picker).toHaveCount(0);
  const updated = page.getByRole("button", { name: "Current bag: Reserve 14" });
  await expect(updated).toBeFocused();
  expect(api.workflow.context?.beanBatchId).toBe("reserve-14");
  await updated.click();
  await page.keyboard.press("Escape");
  await expect(updated).toBeFocused();
  await expect(picker).toHaveCount(0);
  await updated.click();
  await picker.getByRole("button", { name: "Clear selection" }).click();
  await expect(page.getByRole("button", { name: "Current bag: No bag selected" })).toBeVisible();
  expect(api.workflow.context).toEqual({ targetYield: 0 });
});

test("opens the current bag's brew and grind history from Brew", async ({ page }) => {
  const api = await mockBags(page);
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/");
  const card = page.getByRole("region", { name: "Current bag" });
  await expect(card.getByRole("button", { name: "Current bag: Original Halo" })).toBeVisible();
  const history = card.getByRole("button", { name: "Bag history", exact: true });
  await expect(history).toHaveAttribute("aria-expanded", "false");
  expect(api.historyOffsets).toEqual([]);

  await history.click();
  await expect(history).toHaveAttribute("aria-expanded", "true");
  const brews = card.getByRole("region", { name: "Brew history" });
  const grinds = card.getByRole("region", { name: "Grind history" });
  await expect(brews.getByText("Halo espresso", { exact: true })).toBeVisible();
  await expect(brews.getByText("Unrelated brew")).toHaveCount(0);
  await expect(grinds.getByText("3.2", { exact: true })).toBeVisible();
  await brews.getByRole("button", { name: "Load older brews and grind settings" }).click();
  await expect(brews.getByText("Older Halo brew")).toBeVisible();
  await expect(grinds.getByText("4.0", { exact: true })).toBeVisible();

  await history.click();
  await expect(history).toHaveAttribute("aria-expanded", "false");
  await expect(brews).toHaveCount(0);
  await expect(grinds).toHaveCount(0);
});

test("saves one required-fields policy for both new and existing bags", async ({ page }) => {
  const api = await mockBags(page);
  delete api.batches[0].notes;
  await page.goto("/");
  const openPage = async (name: string) => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name, exact: true }).click();
  };
  await openPage("Settings");
  await page.getByRole("tab", { name: "Bags", exact: true }).click();
  const fields = page.getByRole("group", { name: "Required bag fields" });
  await expect(fields.getByRole("checkbox", { name: "Roast Date" })).not.toBeChecked();
  await fields.getByRole("checkbox", { name: "Country" }).uncheck();
  await fields.getByRole("checkbox", { name: "Notes" }).check();
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();
  await page.reload();
  await openPage("Bags");

  await page.getByRole("button", { name: "Edit Original Halo" }).click();
  const edit = page.getByRole("form", { name: "Edit a bag" });
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Missing Notes.");
  await edit.getByLabel("Notes", { exact: true }).fill("Jasmine");
  await edit.getByLabel("Country", { exact: true }).clear();
  await edit.getByLabel("Roast Date", { exact: true }).clear();
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Bag updated")).toBeVisible();
  expect(api.batches[0].notes).toBe("Jasmine");
  expect(api.batches[0].roastDate).toBeNull();
  expect(api.beans[0].country).toBeNull();
  await page.reload();
  await openPage("Bags");
  await page.getByRole("button", { name: "Edit Original Halo" }).click();
  await expect(edit.getByLabel("Country", { exact: true })).toHaveValue("");
  await expect(edit.getByLabel("Roast Date", { exact: true })).toHaveValue("");
  await edit.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("button", { name: "Add Bag" }).click();
  const create = page.getByRole("form", { name: "Create a bag" });
  await create.getByLabel("Roaster", { exact: true }).fill("New Roaster");
  await create.getByLabel("Bean", { exact: true }).fill("New Beans");
  await create.getByLabel("Process", { exact: true }).fill("Washed");
  await create.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Missing Notes.");
  await create.getByLabel("Notes", { exact: true }).fill("Pear");
  await create.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Bag saved", { exact: true })).toBeVisible();
  expect(api.batches.at(-1)?.roastDate).toBeUndefined();
});

test("shows and focuses the bag validation error above the form", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 450 });
  await mockBags(page);
  await page.goto("/");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Bags", exact: true }).click();
  await page.getByRole("button", { name: "Add Bag" }).click();
  const form = page.getByRole("form", { name: "Create a bag" });
  await form.getByRole("button", { name: "Save", exact: true }).click();
  const error = page.getByRole("alert").filter({ hasText: "Missing Roaster, Bean, Country, Process." });
  await expect(error).toBeFocused();
  await expect(error).toBeInViewport({ ratio: 0.98 });
  await expect(form).toBeVisible();
  expect((await error.boundingBox())!.y).toBeLessThan((await form.boundingBox())!.y);
});
