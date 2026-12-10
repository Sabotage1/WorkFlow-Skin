export const USAGE_REPORTING_URL = "https://workflow-skin-usage.roy-1ae.workers.dev/api/active-installs";
export const USAGE_REPORTING_SETTINGS_KEY = "anonymous-usage";

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createUsageReportingSeed(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export function normalizeUsageReportingSeed(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

export async function monthlyUsageToken(seed: string, month: string): Promise<string> {
  const input = new TextEncoder().encode(`workflow-skin-usage:${month}:${seed}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  return hex(new Uint8Array(digest));
}
