import { env } from "cloudflare:workers";
import { SELF, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";

const reportUrl = "https://unit.test/api/active-installs";
const month = new Date().toISOString().slice(0, 7);

function report(token: string, reportMonth = month) {
  return SELF.fetch(reportUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ month: reportMonth, token })
  });
}

it("counts distinct current-month tokens and erases them after the alarm", async () => {
  const headers = { authorization: `Bearer ${env.USAGE_REPORT_TOKEN}` };
  const first = "a".repeat(64);
  const second = "b".repeat(64);
  const attempts = await Promise.all([report(first), report(first), report(second)]);
  for (const response of attempts) {
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  }
  const response = await SELF.fetch(reportUrl, { headers });
  expect(response.headers.get("cache-control")).toBe("no-store");
  await expect(response.json()).resolves.toEqual({ month, activeInstalls: 2 });

  const bucket = env.ACTIVE_INSTALLS.getByName(month);
  expect(await runDurableObjectAlarm(bucket)).toBe(true);
  await runInDurableObject(bucket, (_instance, state) => {
    expect(state.storage.sql.exec("SELECT token FROM monthly_tokens").toArray()).toEqual([]);
  });
  const historicalReport = await SELF.fetch(`${reportUrl}?month=${month}`, { headers });
  await expect(historicalReport.json()).resolves.toEqual({ month, activeInstalls: 2 });
});

it("rejects identifying, oversized, and stale payloads and keeps totals private", async () => {
  const token = "c".repeat(64);
  const identifying = await SELF.fetch(reportUrl, {
    method: "POST",
    body: JSON.stringify({ month, token, machine: "DE1" })
  });
  expect(identifying.status).toBe(400);
  expect((await report(token, "2000-01")).status).toBe(400);
  expect((await report("a".repeat(250))).status).toBe(413);
  expect((await SELF.fetch(reportUrl)).status).toBe(401);
  expect((await SELF.fetch(reportUrl, { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
});
