import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const configPath = join(homedir(), ".config", "workflow-skin-usage", "secrets.json");
const token = process.env.USAGE_REPORT_TOKEN ?? JSON.parse(await readFile(configPath, "utf8")).USAGE_REPORT_TOKEN;
if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw new Error("A valid private usage report token is required.");

const url = new URL("https://workflow-skin-usage.roy-1ae.workers.dev/api/active-installs");
if (process.argv[2]) url.searchParams.set("month", process.argv[2]);

const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
if (!response.ok) throw new Error(`Usage report request failed (${response.status}).`);
const { month, activeInstalls } = await response.json();
console.log(`${month} · ${activeInstalls} opted-in active installations`);
