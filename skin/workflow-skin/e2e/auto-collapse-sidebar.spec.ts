import { expect, test } from "@playwright/test";

test("collapses the sidebar while a shot pulls and expands it when the shot ends", async ({ page }) => {
  let mode = "idle";
  const profile = { title: "Morning espresso" };
  await page.routeWebSocket("**/ws/v1/**", (socket) => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (socket.url().endsWith("/machine/snapshot")) {
      const send = () => socket.send(JSON.stringify({ timestamp: "2026-09-07T10:00:00Z", state: { state: mode, substate: mode === "espresso" ? "pouring" : "idle" }, groupTemperature: 93, pressure: 8, flow: 2 }));
      send();
      timer = setInterval(send, 100);
    } else if (socket.url().endsWith("/scale/snapshot")) socket.send(JSON.stringify({ status: "disconnected" }));
    socket.onClose(() => { if (timer) clearInterval(timer); });
  });
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let body: unknown = {};
    if (path === "/api/v1/machine/state") body = { connected: true, state: { state: mode, substate: "idle" } };
    else if (path === "/api/v1/profiles") body = [{ id: "p1", profile }];
    else if (path === "/api/v1/workflow") body = { profile, context: { targetDoseWeight: 18, targetYield: 36 } };
    else if (path === "/api/v1/info") body = { version: "0.8.5" };
    else if (path === "/api/v1/settings") body = { gatewayMode: "tracking" };
    else if (path.startsWith("/api/v1/display")) body = { brightness: 100 };
    else if (path === "/api/v1/store/workflow-skin/settings") body = { autoSleepMinutes: 0, autoCollapseMenuWhenPulling: true, presetSlots: [], shownProfileIds: ["p1"] };
    else if (path.startsWith("/api/v1/store/")) body = null;
    else if (path === "/api/v1/devices") body = [{ id: "de1", type: "machine", state: "connected", available: true }];
    else if (["/api/v1/beans", "/api/v1/grinders", "/api/v1/steams", "/api/v1/sensors", "/api/v1/plugins", "/api/v1/devices/scan"].includes(path)) body = [];
    else if (path === "/api/v1/shots") body = { items: [], total: 0 };
    else if (path === "/api/v1/shots/latest") body = null;
    await route.fulfill({ status: 200, json: body });
  });

  await page.goto("/");
  const shell = page.locator("main.app-shell");
  await expect(shell).toBeVisible();
  await expect(shell).not.toHaveClass(/menu-collapsed/);

  mode = "espresso";
  await expect(shell).toHaveClass(/menu-collapsed/, { timeout: 10000 });

  mode = "idle";
  await expect(shell).not.toHaveClass(/menu-collapsed/, { timeout: 10000 });
});
