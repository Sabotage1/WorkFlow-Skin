export const STEAM_POWER_LEVELS = [
  { level: 1, label: "Steam", flow: 0.5 },
  { level: 2, label: "Steamy", flow: 1 },
  { level: 3, label: "Steamier", flow: 1.5 },
  { level: 4, label: "Steamiest", flow: 2 },
  { level: 5, label: "Steamongous", flow: 2.5 }
] as const;

export type SteamPowerLevel = (typeof STEAM_POWER_LEVELS)[number];

/** The level closest to a steam flow in ml/s. Flows set elsewhere can fall between levels. */
export function steamPowerForFlow(flow: number | null | undefined): SteamPowerLevel | undefined {
  if (typeof flow !== "number" || !Number.isFinite(flow) || flow <= 0) return undefined;
  return STEAM_POWER_LEVELS.reduce((closest, level) =>
    Math.abs(level.flow - flow) < Math.abs(closest.flow - flow) ? level : closest);
}
