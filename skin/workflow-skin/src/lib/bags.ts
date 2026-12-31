import type { Bean, BeanBatch, JsonMap, ShotRecord } from "../api/types";

export const BAG_ICONS = ["bean", "cup", "leaf", "flower", "mountain"] as const;
export type BagIcon = (typeof BAG_ICONS)[number];
export type BagAppearance = { icon?: BagIcon; photo?: string };
export const MAX_BAG_PHOTO_LENGTH = 180_000;

export type GrindEntry = { id: string; timestamp: string; setting: string; grinder?: string; dose?: number };

export interface Bag extends BagAppearance {
  id: string;
  beanId: string;
  createdAt?: string;
  name?: string;
  roaster?: string;
  bean?: string;
  country?: string;
  region?: string;
  process?: string;
  roastDate?: string;
  roastLevel?: string;
  notes?: string;
}

export interface BagFilters {
  name?: string;
  roaster?: string;
  bean?: string;
  country?: string;
  region?: string;
  process?: string;
  roastLevel?: string;
}

const filterKeys = ["name", "roaster", "bean", "country", "region", "process", "roastLevel"] as const;

export function buildBag(bean: Bean, batch: BeanBatch): Bag {
  const workflowSkin = bagMetadata(batch.extras?.workflowSkin);
  const icon = BAG_ICONS.find((option) => option === workflowSkin.icon);
  const photo = typeof workflowSkin.photo === "string" && workflowSkin.photo.length <= MAX_BAG_PHOTO_LENGTH &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(workflowSkin.photo) ? workflowSkin.photo : undefined;
  return {
    id: batch.id,
    beanId: bean.id,
    ...(batch.createdAt ? { createdAt: batch.createdAt } : {}),
    name: typeof workflowSkin.name === "string" ? workflowSkin.name : undefined,
    ...(icon ? { icon } : {}),
    ...(photo ? { photo } : {}),
    roaster: bean.roaster,
    bean: bean.name,
    country: bean.country,
    region: bean.region,
    process: bean.processing,
    roastDate: batch.roastDate,
    roastLevel: batch.roastLevel,
    notes: batch.notes ?? bean.notes
  };
}

function bagMetadata(value: unknown): JsonMap {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonMap : {};
}

export function bagBatchExtras(bag: Bag, current?: JsonMap): JsonMap {
  const { name: _name, icon: _icon, photo: _photo, ...otherFields } = bagMetadata(current?.workflowSkin);
  const name = bag.name?.trim();
  return {
    ...current,
    workflowSkin: {
      ...otherFields,
      ...(!current ? { createdFromBagForm: true } : {}),
      ...(name ? { name } : {}),
      ...(bag.icon ? { icon: bag.icon } : {}),
      ...(bag.photo ? { photo: bag.photo } : {})
    }
  };
}

/** Use creation time independently of the user’s library display order. */
export function latestCoffeeBag(bags: Bag[], currentBagId?: string): Bag | undefined {
  const dated = bags.filter((bag) => Number.isFinite(Date.parse(bag.createdAt ?? "")));
  if (dated.length) return dated.reduce((latest, bag) =>
    Date.parse(bag.createdAt!) > Date.parse(latest.createdAt!) ? bag : latest);
  // Older records may have no creation timestamp. Prefer the newest roast,
  // then the current available bag when there is no date to distinguish them.
  const roasted = bags.filter((bag) => Number.isFinite(Date.parse(bag.roastDate ?? "")));
  if (roasted.length) return roasted.reduce((latest, bag) =>
    Date.parse(bag.roastDate!) > Date.parse(latest.roastDate!) ? bag : latest);
  return bags.find((bag) => bag.id === currentBagId) ?? bags[0];
}

export function bagTitle(bag: Bag): string {
  return bag.name?.trim() || [bag.roaster, bag.bean].filter(Boolean).join(" ") || "Unnamed bag";
}

export const BAG_SORT_OPTIONS = {
  "roaster-asc": { label: "Roaster (A–Z)", field: "roaster", direction: 1 },
  "roaster-desc": { label: "Roaster (Z–A)", field: "roaster", direction: -1 },
  "name-asc": { label: "Bag name (A–Z)", field: "name", direction: 1 },
  "name-desc": { label: "Bag name (Z–A)", field: "name", direction: -1 },
  "bean-asc": { label: "Bean name (A–Z)", field: "bean", direction: 1 },
  "bean-desc": { label: "Bean name (Z–A)", field: "bean", direction: -1 },
  "roast-date-desc": { label: "Roast date (newest first)", field: "roastDate", direction: -1 },
  "roast-date-asc": { label: "Roast date (oldest first)", field: "roastDate", direction: 1 }
} as const;

export type BagSort = keyof typeof BAG_SORT_OPTIONS;
export const DEFAULT_BAG_SORT: BagSort = "roaster-asc";
const bagNameCollator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export function normalizeBagSort(value: unknown): BagSort {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(BAG_SORT_OPTIONS, value)
    ? value as BagSort : DEFAULT_BAG_SORT;
}

function bagSortValue(bag: Bag, field: (typeof BAG_SORT_OPTIONS)[BagSort]["field"]): string {
  if (field === "name") return bagTitle(bag);
  const value = bag[field]?.trim() ?? "";
  if (field !== "roastDate") return value;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) ? date : "";
}

export function compareBags(a: Bag, b: Bag, sort: BagSort = DEFAULT_BAG_SORT): number {
  const { field, direction } = BAG_SORT_OPTIONS[sort];
  const valueA = bagSortValue(a, field);
  const valueB = bagSortValue(b, field);
  if (Boolean(valueA) !== Boolean(valueB)) return valueA ? -1 : 1;
  return direction * bagNameCollator.compare(valueA, valueB) || bagNameCollator.compare(bagTitle(a), bagTitle(b));
}

export function bagRoastDate(value?: string): string | undefined {
  if (!value) return;
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isFinite(date.getTime())) return date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function photoName(value?: string): string {
  return (value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function bagPhotoMatches(draft: Pick<Bag, "roaster" | "name" | "bean">, bags: Bag[], shots: ShotRecord[]) {
  const roaster = photoName(draft.roaster);
  const name = photoName(draft.name);
  const bean = photoName(draft.bean);
  const use = new Map<string, { count: number; last: string }>();
  for (const shot of shots) {
    const id = shot.workflow?.context?.beanBatchId;
    if (!id) continue;
    const history = use.get(id);
    use.set(id, { count: (history?.count ?? 0) + 1, last: history && history.last > shot.timestamp ? history.last : shot.timestamp });
  }
  const comparisons = bags.flatMap((bag) => {
    if (!bag.photo) return [];
    const savedRoaster = photoName(bag.roaster);
    const savedName = photoName(bagTitle(bag));
    const savedBean = photoName(bag.bean);
    const exactRoaster = Boolean(roaster && roaster === savedRoaster);
    const exactBean = Boolean(bean && bean === savedBean);
    const exact = exactRoaster && exactBean;
    const score = (exact ? 20 : 0) + (exactBean ? 6 : bean.length >= 2 && savedBean.includes(bean) ? 2 : 0)
      + (exactRoaster ? 4 : roaster.length >= 2 && savedRoaster.includes(roaster) ? 1 : 0)
      + (name && name === savedName ? 5 : name.length >= 2 && savedName.includes(name) ? 2 : 0);
    return [{ bag, photo: bag.photo, score, exact, history: use.get(bag.id) }];
  }).sort((a, b) => b.score - a.score || (b.history?.count ?? 0) - (a.history?.count ?? 0)
    || (b.history?.last ?? b.bag.roastDate ?? "").localeCompare(a.history?.last ?? a.bag.roastDate ?? ""));

  const seen = new Set<string>();
  return comparisons.filter(({ photo }) => {
    if (seen.has(photo)) return false;
    seen.add(photo);
    return true;
  });
}

export const BAG_FIELD_LABELS = {
  roaster: "Roaster",
  name: "Bag Name",
  bean: "Bean",
  country: "Country",
  region: "Region",
  process: "Process",
  roastDate: "Roast Date",
  roastLevel: "Roast Level",
  notes: "Notes",
  photo: "Bag Photo"
} as const;

export type RequiredBagField = keyof typeof BAG_FIELD_LABELS;
export const BAG_FIELDS = Object.keys(BAG_FIELD_LABELS) as RequiredBagField[];
export const DEFAULT_REQUIRED_BAG_FIELDS: readonly RequiredBagField[] = ["roaster", "bean", "country", "process"];

export function missingBagFields(bag: Bag, fields: readonly RequiredBagField[] = DEFAULT_REQUIRED_BAG_FIELDS): RequiredBagField[] {
  return fields.filter((field) => !bag[field]?.trim());
}

function normalizeFilter(filter: string | undefined): string | undefined {
  const normalized = filter?.trim();
  return normalized ? normalized : undefined;
}

function hasActiveFilters(filters: BagFilters): boolean {
  return filterKeys.some((key) => Boolean(normalizeFilter(filters[key])));
}

function matches(value: string | undefined, filter: string | undefined): boolean {
  const normalizedFilter = normalizeFilter(filter);
  if (!normalizedFilter) return true;
  return (value ?? "").toLowerCase().includes(normalizedFilter.toLowerCase());
}

export function filterBags(bags: Bag[], filters: BagFilters): Bag[] {
  return bags.filter((bag) =>
    matches(bag.name, filters.name) &&
    matches(bag.roaster, filters.roaster) &&
    matches(bag.bean, filters.bean) &&
    matches(bag.country, filters.country) &&
    matches(bag.region, filters.region) &&
    matches(bag.process, filters.process) &&
    matches(bag.roastLevel, filters.roastLevel)
  );
}

export function filterShotsByBagFields(shots: ShotRecord[], bags: Bag[], filters: BagFilters): ShotRecord[] {
  if (!hasActiveFilters(filters)) return shots;
  const matchingBatchIds = new Set(filterBags(bags, filters).map((bag) => bag.id));
  return shots.filter((shot) => {
    const batchId = shot.workflow.context?.beanBatchId;
    return batchId ? matchingBatchIds.has(batchId) : false;
  });
}
