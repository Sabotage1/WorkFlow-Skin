import { expect, test } from "@playwright/test";

test("browses the app underneath the sleep overlay without waking the machine", async ({ page }) => {
  let mode = "sleeping";
  let wakeRequests = 0;
  const profile = { title: "Morning espresso" };
  const workflow = { profile, context: { targetDoseWeight: 18, targetYield: 36 } };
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
    else if (path === "/api/v1/machine/state/sleeping") mode = "sleeping";
    else if (path === "/api/v1/machine/state") body = { connected: true, state: { state: mode, substate: "idle" } };
    else if (path === "/api/v1/profiles") body = [{ id: "p1", profile }];
    else if (path === "/api/v1/workflow") body = workflow;
    else if (path === "/api/v1/info") body = { version: "0.8.5" };
    else if (path === "/api/v1/settings") body = { gatewayMode: "tracking" };
    else if (path.startsWith("/api/v1/display")) body = { brightness: 100 };
    else if (path === "/api/v1/store/workflow-skin/settings") body = { autoSleepMinutes: 0, presetSlots: [], shownProfileIds: ["p1"] };
    else if (path.startsWith("/api/v1/store/")) body = null;
    else if (path === "/api/v1/devices") body = [{ id: "de1", type: "machine", state: "connected", available: true }];
    else if (["/api/v1/beans", "/api/v1/grinders", "/api/v1/steams", "/api/v1/sensors", "/api/v1/plugins", "/api/v1/devices/scan"].includes(path)) body = [];
    else if (path === "/api/v1/shots") body = { items: [], total: 0 };
    else if (path === "/api/v1/shots/latest") body = null;
    await route.fulfill({ status: 200, json: body });
  });

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open app without waking machine" })).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Open app without waking machine" }).click();

  await expect(page.getByRole("heading", { name: "Brew", exact: true })).toBeVisible();
  // Polling runs every 5 s; the overlay must stay closed and the machine must stay asleep.
  await page.waitForTimeout(6000);
  await expect(page.getByRole("heading", { name: "Brew", exact: true })).toBeVisible();
  await expect(page.getByLabel("Screensaver mode")).toHaveCount(0);
  expect(wakeRequests).toBe(0);
  expect(mode).toBe("sleeping");

  // Waking from inside the app keeps the page and does not bring the overlay back.
  await page.getByRole("button", { name: "Wake machine" }).click();
  await expect.poll(() => mode).toBe("idle");
  expect(wakeRequests).toBe(1);
  await expect(page.getByRole("heading", { name: "Brew", exact: true })).toBeVisible();
  await page.waitForTimeout(6000);
  await expect(page.getByLabel("Screensaver mode")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sleep machine" })).toBeEnabled();
});
