import { expect, test, type Page } from "@playwright/test";

async function mockSleepGateway(page: Page, { initialMode = "sleeping", wifeMode = false } = {}) {
  let mode = initialMode;
  let wakeRequests = 0;
  let sleepRequests = 0;
  const brightnessRequests: number[] = [];
  let stateConnected = true;
  let disconnectedReads = 0;
  let connectedReads = 0;
  const profile = { title: "Morning espresso" };
  let workflow = { profile, context: { targetDoseWeight: 18, targetYield: 36 } };
  await page.routeWebSocket("**/ws/v1/**", (socket) => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (socket.url().endsWith("/machine/snapshot")) {
      const send = () => socket.send(JSON.stringify({ timestamp: "2026-09-07T10:00:00Z", state: { state: mode, substate: "idle" }, groupTemperature: 25, pressure: 0, flow: 0 }));
      send();
      timer = setInterval(send, 100);
    } else if (socket.url().endsWith("/scale/snapshot")) socket.send(JSON.stringify({ status: "disconnected" }));
    socket.onClose(() => { if (timer) clearInterval(timer); });
  });
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let body: unknown = {};
    if (path === "/api/v1/machine/state/idle") { wakeRequests++; mode = "idle"; }
    else if (path === "/api/v1/machine/state/sleeping") { sleepRequests++; mode = "sleeping"; }
    else if (path === "/api/v1/machine/state") {
      if (stateConnected) connectedReads++;
      else disconnectedReads++;
      body = { connected: stateConnected, state: { state: mode, substate: "idle" } };
    }
    else if (path === "/api/v1/profiles") body = [{ id: "p1", profile }];
    else if (path === "/api/v1/workflow") {
      if (req.method() === "PUT") {
        const patch = req.postDataJSON();
        workflow = { ...workflow, ...patch, context: { ...workflow.context, ...patch.context } };
      }
      body = workflow;
    }
    else if (path === "/api/v1/info") body = { version: "0.8.5" };
    else if (path === "/api/v1/settings") body = { gatewayMode: "tracking" };
    else if (path === "/api/v1/display/brightness" && req.method() === "PUT") {
      const { brightness } = req.postDataJSON();
      brightnessRequests.push(brightness);
      body = { brightness };
    }
    else if (path.startsWith("/api/v1/display")) body = { brightness: 100 };
    else if (path === "/api/v1/store/workflow-skin/settings") body = {
      autoSleepMinutes: 0, presetSlots: [], shownProfileIds: ["p1"],
      ...(wifeMode ? { wifeMode: { enabled: true, dose: 19, yield: 42 } } : {})
    };
    else if (path.startsWith("/api/v1/store/")) body = null;
    else if (path === "/api/v1/devices") body = [{ id: "de1", type: "machine", state: "connected", available: true }];
    else if (["/api/v1/beans", "/api/v1/grinders", "/api/v1/steams", "/api/v1/sensors", "/api/v1/plugins", "/api/v1/devices/scan"].includes(path)) body = [];
    else if (path === "/api/v1/shots") body = { items: [], total: 0 };
    else if (path === "/api/v1/shots/latest") body = null;
    await route.fulfill({ status: 200, json: body });
  });
  return {
    get mode() { return mode; },
    get wakeRequests() { return wakeRequests; },
    get sleepRequests() { return sleepRequests; },
    brightnessRequests,
    get connectedReads() { return connectedReads; },
    get disconnectedReads() { return disconnectedReads; },
    get recipe() { return workflow.context; },
    setMode(next: string) { mode = next; },
    setConnected(connected: boolean) { stateConnected = connected; },
    setRecipe(dose: number, targetYield: number) {
      workflow = { ...workflow, context: { ...workflow.context, targetDoseWeight: dose, targetYield } };
    }
  };
}

test("browses while asleep through a transient machine disconnect and wakes only on request", async ({ page }) => {
  const gateway = await mockSleepGateway(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open app without waking machine" })).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Open app without waking machine" }).click();

  await expect(page.getByRole("heading", { name: "Brew", exact: true })).toBeVisible();
  const wake = page.getByRole("button", { name: "Wake machine", exact: true });
  await expect(wake).toBeVisible();

  gateway.setConnected(false);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => gateway.disconnectedReads, { timeout: 10000 }).toBeGreaterThanOrEqual(2);
  await expect(wake).toBeVisible();

  const previousReads = gateway.connectedReads;
  gateway.setConnected(true);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => gateway.connectedReads, { timeout: 10000 }).toBeGreaterThan(previousReads);
  await expect(page.getByRole("heading", { name: "Brew", exact: true })).toBeVisible();
  await expect(page.getByLabel("Screensaver mode")).toHaveCount(0);
  expect(gateway.wakeRequests).toBe(0);
  expect(gateway.mode).toBe("sleeping");

  await wake.click();
  await expect.poll(() => gateway.mode).toBe("idle");
  expect(gateway.wakeRequests).toBe(1);
  await expect(page.getByRole("heading", { name: "Brew", exact: true })).toBeVisible();
  await expect(page.getByLabel("Screensaver mode")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sleep machine" })).toBeEnabled();
});

test("returns to the dim screensaver after one minute without interaction while browsing asleep", async ({ page }) => {
  const gateway = await mockSleepGateway(page);
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Open app without waking machine" }).click();
  const wake = page.getByRole("button", { name: "Wake machine", exact: true });
  await expect(wake).toBeVisible();
  await expect.poll(() => gateway.brightnessRequests.at(-1)).toBe(100);

  await page.clock.fastForward(59_000);
  await page.getByRole("heading", { name: "Brew", exact: true }).dispatchEvent("touchstart");
  await page.clock.fastForward(59_000);
  await expect(wake).toBeVisible();

  await page.clock.fastForward(1_000);
  await expect(page.getByLabel("Screensaver mode")).toBeVisible();
  await expect(page.getByText("Machine sleeping", { exact: true })).toBeVisible();
  await expect.poll(() => gateway.brightnessRequests.at(-1)).toBe(8);
  expect(gateway.mode).toBe("sleeping");
  expect(gateway.wakeRequests).toBe(0);
  expect(gateway.sleepRequests).toBe(0);
});

test("runs wake recovery after an external wake while keeping the page being browsed", async ({ page }) => {
  const gateway = await mockSleepGateway(page, { initialMode: "idle", wifeMode: true });
  await page.goto("/");
  await expect.poll(() => gateway.recipe).toMatchObject({ targetDoseWeight: 19, targetYield: 42 });
  gateway.setRecipe(18, 36);
  gateway.setMode("sleeping");
  await page.getByRole("button", { name: "Open app without waking machine" }).click();
  await expect(page.getByRole("button", { name: "Wake machine", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Wifey", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Steam", exact: true }).click();
  const steam = page.getByRole("heading", { name: "Steam", level: 1 });
  await expect(steam).toBeVisible();

  gateway.setMode("idle");
  await expect.poll(() => gateway.recipe).toMatchObject({ targetDoseWeight: 19, targetYield: 42 });
  await expect(steam).toBeVisible();
  await expect(page.getByRole("button", { name: "Sleep machine" })).toBeEnabled();
  await page.getByRole("button", { name: "Brew", exact: true }).click();
  await expect(page.getByRole("button", { name: "Wifey", exact: true })).toBeEnabled();
  expect(gateway.wakeRequests).toBe(0);
});
