import { expect, test, type Page } from "@playwright/test";
import type { ShotRecord, Workflow } from "../src/api/types";
import type { SkinSettings } from "../src/state/skinSettings";

async function mockCalibration(page: Page) {
  const profileA = { id: "a", profile: { title: "Custom espresso", target_weight: 36 } };
  const profileB = { id: "b", profile: { title: "Regular espresso", target_weight: 36 } };
  let workflow: Workflow = { profile: profileB.profile, context: { targetDoseWeight: 18, targetYield: 36 } };
  let settings: Partial<SkinSettings> = {
    presetSlots: [{ label: "Custom", profileId: "a" }, { label: "Regular", profileId: "b" }],
    shownProfileIds: ["a", "b"], autoSleepMinutes: 0
  };
  let multiplier = 1.5;
  let shot: ShotRecord | null = null;
  let journal: unknown = null;
  let rejectProfile = false;
  let pluginEnabled = false;
  const writes: string[] = [];
  await page.routeWebSocket("**/ws/v1/**", (socket) => {
    if (socket.url().endsWith("/machine/snapshot")) socket.send(JSON.stringify({
      timestamp: new Date().toISOString(), state: { state: "idle", substate: "idle" }, groupTemperature: 80
    }));
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname;
    let status = 200;
    let body: unknown = {};
    switch (path) {
      case "/api/v1/store/workflow-skin/settings":
        if (method === "POST") settings = request.postDataJSON();
        body = settings;
        break;
      case "/api/v1/store/workflow-skin/flow-calibration-mock-1":
        if (method === "POST") journal = request.postDataJSON();
        body = journal;
        break;
      case "/api/v1/machine/calibration":
        if (method === "POST") {
          multiplier = request.postDataJSON().flowMultiplier;
          writes.push(`calibration ${multiplier}`);
        }
        body = { flowMultiplier: multiplier };
        break;
      case "/api/v1/machine/info": body = { serialNumber: "mock-1", model: "DE1Pro" }; break;
      case "/api/v1/machine/state": body = { connected: true, state: { state: "idle", substate: "idle" } }; break;
      case "/api/v1/profiles": body = [profileA, profileB]; break;
      case "/api/v1/workflow":
        if (method === "PUT") {
          const patch = request.postDataJSON() as Workflow;
          if (rejectProfile) {
            rejectProfile = false;
            status = 400;
            body = { error: "Profile failed to load" };
            break;
          }
          writes.push(`profile ${patch.profile?.title}`);
          workflow = { ...workflow, ...patch, context: { ...workflow.context, ...patch.context } };
        }
        body = workflow;
        break;
      case "/api/v1/info": body = { version: "0.9.3" }; break;
      case "/api/v1/settings": body = { gatewayMode: "tracking" }; break;
      case "/api/v1/display": body = { brightness: 100 }; break;
      case "/api/v1/plugins": body = pluginEnabled ? [{ id: "auto-flow-cal.reaplugin", loaded: true }] : []; break;
      case "/api/v1/devices": body = [{ id: "machine", type: "machine", state: "connected" }]; break;
      case "/api/v1/shots": body = { items: [], total: 0 }; break;
      case "/api/v1/shots/latest":
      case "/api/v1/shots/flow-test": body = shot; break;
      default:
        if (["/beans", "/grinders", "/sensors", "/steams"].some((endpoint) => path.endsWith(endpoint))) body = [];
    }
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  return {
    get settings() { return settings; },
    get workflow() { return workflow; },
    get multiplier() { return multiplier; },
    writes,
    rejectNextProfile: () => { rejectProfile = true; },
    enablePlugin: () => { pluginEnabled = true; },
    recordTest: () => {
      const start = Date.now() + 1000;
      shot = {
        id: "flow-test", timestamp: new Date(start).toISOString(), workflow,
        measurements: Array.from({ length: 11 }, (_, second) => {
          const timestamp = new Date(start + second * 1000).toISOString();
          return { machine: { timestamp, flow: 7.5, pressure: 1 }, scale: { timestamp, weight: 6 * second } };
        })
      };
    }
  };
}

async function openCalibration(page: Page) {
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByText("Flow calibration", { exact: true }).click();
  await expect(page.getByLabel("Flow estimation multiplier", { exact: true })).toBeVisible();
}

test("applies the override before loading a preset and restores the machine multiplier on inheritance", async ({ page }) => {
  const api = await mockCalibration(page);
  await page.goto("/");
  await openCalibration(page);
  await expect(page.getByLabel("Flow estimation multiplier")).toHaveValue("1.5");
  await page.getByLabel("Configure a profile").selectOption("a");
  await page.getByLabel("Calibration source").selectOption("custom");
  await page.getByLabel("Profile multiplier", { exact: true }).fill("1.2");
  await page.getByRole("button", { name: "Save profile calibration" }).click();
  await expect.poll(() => api.settings.profileWorkflows?.a?.flowMultiplier).toBe(1.2);
  expect(api.multiplier).toBe(1.5);
  await page.getByRole("button", { name: "Brew", exact: true }).click();
  await page.getByRole("button", { name: "Custom Custom espresso" }).click();
  await expect(page.getByText("Profile and flow calibration ready.")).toBeVisible();
  expect(api.writes).toEqual(["calibration 1.2", "profile Custom espresso"]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Custom Custom espresso" })).toHaveAttribute("aria-current", "true");
  api.rejectNextProfile();
  await page.getByRole("button", { name: "Regular Regular espresso" }).click();
  await expect(page.getByRole("alert")).toContainText("Could not load profile");
  expect(api.multiplier).toBe(1.2);
  await page.getByRole("button", { name: "Regular Regular espresso" }).click();
  await expect(page.getByRole("button", { name: "Regular Regular espresso" })).toHaveAttribute("aria-current", "true");
  expect(api.writes.slice(-2)).toEqual(["calibration 1.5", "profile Regular espresso"]);
  expect(api.multiplier).toBe(1.5);
});

test("loads the requested timed tests and applies a measured correction to the machine default", async ({ page }) => {
  const api = await mockCalibration(page);
  await page.goto("/");
  await openCalibration(page);
  await page.getByRole("button", { name: "Calibration wizard" }).click();
  const testProfile = page.getByRole("combobox", { name: "Test profile" });
  await expect(testProfile.getByRole("option")).toHaveText(["2 mL/s for 30 seconds", "8 mL/s for 10 seconds", "5 mL/s for 12 seconds"]);
  await testProfile.selectOption("1");
  await page.getByRole("button", { name: "Load test profile" }).click();
  await expect.poll(() => api.workflow.profile?.steps?.[0]).toMatchObject({ pump: "flow", flow: 8, seconds: 10 });
  expect(api.workflow.context?.targetYield).toBe(0);
  expect(api.workflow.context?.targetWaterVolume).toBe(0);
  api.recordTest();
  await page.getByRole("button", { name: "Use recorded test readings" }).click();
  await expect(page.getByLabel("Measured water flow (mL/s)")).toHaveValue("6.000");
  await expect(page.getByLabel("Machine reported flow (mL/s)")).toHaveValue("7.500");
  await expect(page.getByText("1.200×", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 700 });
  expect(await page.locator(".page-surface").evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Apply correction" }).click();
  await expect(page.getByText(/Flow correction saved/)).toBeVisible();
  expect(api.multiplier).toBe(1.2);
  expect(api.workflow.profile?.title).toBe("Regular espresso");
  expect(api.workflow.context?.targetYield).toBe(36);
  expect(api.workflow.context?.targetWaterVolume).toBeNull();
});

test("shows when the native Auto Flow Calibration plugin owns the multiplier", async ({ page }) => {
  const api = await mockCalibration(page);
  api.enablePlugin();
  await page.goto("/");
  await openCalibration(page);
  await expect(page.getByText(/Auto Flow Calibration is managing this machine/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save machine calibration" })).toBeDisabled();
  expect(api.writes).toEqual([]);
});
