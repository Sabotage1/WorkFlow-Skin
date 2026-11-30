import type { ProfileRecord } from "../api/types";
import { bagTitle, type Bag } from "./bags";
import { createDrinkWorkflowId } from "./drinkWorkflows";

export interface ComboEntry {
  id: string;
  bagId?: string;
  profileId?: string;
}

export interface Combo {
  id: string;
  name: string;
  entries: ComboEntry[];
}

export function newComboEntry(): ComboEntry {
  return { id: createDrinkWorkflowId("pair") };
}

export function newCombo(): Combo {
  return { id: createDrinkWorkflowId("combo"), name: "", entries: [newComboEntry()] };
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeCombos(value: unknown): Combo[] {
  if (!Array.isArray(value)) return [];
  const combos = new Map<string, Combo>();
  for (const item of value) {
    const source = record(item);
    const id = cleanString(source?.id);
    const name = cleanString(source?.name);
    if (!id || !name || !Array.isArray(source?.entries) || combos.has(id)) continue;
    const entries = new Map<string, ComboEntry>();
    for (const choice of source.entries) {
      const entry = record(choice);
      const entryId = cleanString(entry?.id);
      const bagId = cleanString(entry?.bagId);
      const profileId = cleanString(entry?.profileId);
      if (!entryId || (!bagId && !profileId) || entries.has(entryId)) continue;
      entries.set(entryId, { id: entryId, ...(bagId ? { bagId } : {}), ...(profileId ? { profileId } : {}) });
    }
    if (entries.size) combos.set(id, { id, name, entries: Array.from(entries.values()) });
  }
  return Array.from(combos.values());
}

export function comboEntryDetails(entry: ComboEntry, bags: Bag[], profiles: ProfileRecord[]) {
  const bag = entry.bagId ? bags.find(({ id }) => id === entry.bagId) : undefined;
  const profile = entry.profileId ? profiles.find(({ id }) => id === entry.profileId) : undefined;
  return {
    bag,
    profile,
    available: Boolean((bag || profile) && (!entry.bagId || bag) && (!entry.profileId || profile)),
    bagLabel: bag ? bagTitle(bag) : entry.bagId ? "Bag unavailable" : "Keep current bag",
    profileLabel: profile ? profile.profile.title?.trim() || profile.id : entry.profileId ? "Profile unavailable" : "Keep current profile"
  };
}

export function comboEntriesByBag<T extends { bagId?: string }>(entries: T[], bags: Bag[]) {
  const order = new Map(bags.map(({ id }, index) => [id, index]));
  return [...entries].sort((a, b) => (order.get(a.bagId ?? "") ?? bags.length) - (order.get(b.bagId ?? "") ?? bags.length));
}
