import { BREW_GAUGE_IDS, normalizeBrewGauges, type BrewGauge, type BrewGaugeRanges } from "./brewGauges";
import { GAUGE_WIDGET_SIZE, HOME_WIDGET_SIZES, normalizeWidgetLayouts, type WidgetLayouts } from "./widgetLayout";

export const MACHINE_FINISHES = {
  black: { label: "Black", color: "#323637" },
  white: { label: "White", color: "#eee9e0" },
  blue: { label: "Sky blue", color: "#72aeca" },
  green: { label: "Seafoam green", color: "#83b6a5" },
  pink: { label: "Salmon pink", color: "#db9284" },
  yellow: { label: "Yellow", color: "#e6b84b" },
  clear: { label: "Transparent", color: "#b1c8cd" },
  slate: { label: "Slate grey", color: "#666d75" },
  luckyPink: { label: "Lucky Pink", color: "#ec6193" },
  gold: { label: "Anniversary gold", color: "#cba25d" },
  custom: { label: "Custom", color: "#7b858c" }
} as const;

export const BENGLE_PANELS = {
  oak: { label: "Oak wood", photo: "/bengle-oak-wing.webp" },
  silver: { label: "Silver wings", photo: "/bengle-silver-wing.webp" },
  gold: { label: "Gold wings", photo: "/bengle-gold-wing.webp" }
} as const;

export const HANDLE_FINISHES = {
  resin: { label: "Black resin", color: "#262628" },
  natural: { label: "Light natural wood", color: "#ddb487" },
  oak: { label: "American oak", color: "#b8844e" },
  olive: { label: "Olive wood", color: "#ad7548" },
  walnut: { label: "Walnut", color: "#6e4530" },
  purple: { label: "Purple resin", color: "#754b91" },
  custom: { label: "Custom", color: "#895744" }
} as const;

export const HOME_WIDGETS = {
  "bag-guide": "Bag guidance",
  "profiles": "Recommended profiles",
  "last-shot": "Last shot",
  "coffee-bag": "Coffee bag",
  "shot-activity": "Shot activity",
  "extraction": "Extraction"
} as const;

export const LIVE_BAG_FIELDS = {
  artwork: "Photo or icon",
  name: "Bag name",
  roaster: "Roaster",
  bean: "Bean",
  origin: "Origin",
  process: "Process",
  roastLevel: "Roast level",
  roastDate: "Roast date"
} as const;

export type HomeWidget = keyof typeof HOME_WIDGETS;
export const BREW_MAIN_CARDS = {
  presets: "Presets",
  recipe: "Recipe",
  machine: "Machine",
  "current-bag": "Current bag",
  ...HOME_WIDGETS
} as const;
export const BREW_HOME_COLUMNS = ["left", "right"] as const;
export type BrewMainSide = (typeof BREW_HOME_COLUMNS)[number];
export type BrewMainCard = keyof typeof BREW_MAIN_CARDS;
export type BrewMainLayout = Record<BrewMainSide, BrewMainCard[]>;
export const DEFAULT_BREW_MAIN_LAYOUT: BrewMainLayout = {
  left: ["presets", "recipe"],
  right: ["machine", "current-bag"]
};

export function isHomeWidget(card: BrewMainCard): card is HomeWidget {
  return Object.prototype.hasOwnProperty.call(HOME_WIDGETS, card);
}

function normalizeBrewMainLayout(value: unknown, widgets: HomeWidget[]): BrewMainLayout | undefined {
  if (!value || typeof value !== "object") return;
  const { left, right } = value as Partial<BrewMainLayout>;
  if (!Array.isArray(left) || !Array.isArray(right)) return;
  const seen = new Set<BrewMainCard>();
  const valid = (card: BrewMainCard) => {
    if (typeof card !== "string" || !Object.prototype.hasOwnProperty.call(BREW_MAIN_CARDS, card) ||
        seen.has(card) || (isHomeWidget(card) && !widgets.includes(card))) return false;
    seen.add(card);
    return true;
  };
  return { left: left.filter(valid), right: right.filter(valid) };
}

function normalizeFullWidthCards(value: unknown): BrewMainCard[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((card): card is BrewMainCard =>
    typeof card === "string" && Object.prototype.hasOwnProperty.call(BREW_MAIN_CARDS, card)))];
}

export type LiveBagField = keyof typeof LIVE_BAG_FIELDS;
export type MachineModel = "de1" | "bengle";
export type MachineFinish = keyof typeof MACHINE_FINISHES;
export type BenglePanel = keyof typeof BENGLE_PANELS;
export type HandleFinish = keyof typeof HANDLE_FINISHES;
export type BrewHomeSettings = {
  widgets: HomeWidget[];
  liveWidgets: BrewGauge[];
  gaugeRanges: BrewGaugeRanges;
  bagGuidanceDocked?: boolean;
  mainLayout?: BrewMainLayout;
  /** Main cards shown above the columns, in this order. They keep their place in mainLayout. */
  fullWidthCards?: BrewMainCard[];
  widgetLayouts?: { home?: WidgetLayouts<HomeWidget>; live?: WidgetLayouts<BrewGauge> };
  liveBagFields: LiveBagField[];
  model: MachineModel;
  finish: MachineFinish;
  benglePanel: BenglePanel;
  caseColor: string;
  portafilter: HandleFinish;
  groupHandle: HandleFinish;
  portafilterColor: string;
  groupHandleColor: string;
};

function color(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function usesWhiteChassis(finish: MachineFinish): boolean {
  return finish !== "black" && finish !== "clear";
}

export function isWoodHandle(finish: HandleFinish): boolean {
  return finish === "natural" || finish === "oak" || finish === "olive" || finish === "walnut";
}

function handle(value: unknown, finish: MachineFinish): HandleFinish {
  const option = typeof value === "string" && Object.prototype.hasOwnProperty.call(HANDLE_FINISHES, value)
    ? value as HandleFinish : undefined;
  if (option && (finish !== "white" || isWoodHandle(option))) return option;
  return usesWhiteChassis(finish) ? "natural" : "resin";
}

export function withMachineFinish(home: BrewHomeSettings, finish: MachineFinish): BrewHomeSettings {
  const movingToWhiteBase = usesWhiteChassis(finish) && !usesWhiteChassis(home.finish);
  return {
    ...home,
    finish,
    portafilter: handle(movingToWhiteBase && home.portafilter === "resin" ? undefined : home.portafilter, finish),
    groupHandle: handle(movingToWhiteBase && home.groupHandle === "resin" ? undefined : home.groupHandle, finish)
  };
}

export function normalizeBrewHome(value: unknown, gaugeModel?: MachineModel): BrewHomeSettings {
  const home = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const finish = typeof home.finish === "string" && Object.prototype.hasOwnProperty.call(MACHINE_FINISHES, home.finish)
    ? home.finish as MachineFinish : "black";
  const benglePanel = typeof home.benglePanel === "string" && Object.prototype.hasOwnProperty.call(BENGLE_PANELS, home.benglePanel)
    ? home.benglePanel as BenglePanel : "oak";
  const widgets = Array.isArray(home.widgets)
    ? [...new Set(home.widgets.filter((item): item is HomeWidget => typeof item === "string" && Object.prototype.hasOwnProperty.call(HOME_WIDGETS, item)))]
    : [];
  const liveBagFields: LiveBagField[] = Array.isArray(home.liveBagFields)
    ? [...new Set(home.liveBagFields.filter((field): field is LiveBagField =>
      typeof field === "string" && Object.prototype.hasOwnProperty.call(LIVE_BAG_FIELDS, field)))]
    : ["artwork", "name"];
  const layouts = home.widgetLayouts as BrewHomeSettings["widgetLayouts"];
  const homeLayout = normalizeWidgetLayouts(layouts?.home, Object.keys(HOME_WIDGETS) as HomeWidget[], (id) => HOME_WIDGET_SIZES[id]);
  const liveLayout = normalizeWidgetLayouts(layouts?.live, BREW_GAUGE_IDS, () => GAUGE_WIDGET_SIZE);
  const mainLayout = normalizeBrewMainLayout(home.mainLayout, widgets);
  const fullWidthCards = normalizeFullWidthCards(home.fullWidthCards);
  return { widgets, liveBagFields, ...normalizeBrewGauges(home.liveWidgets, home.gaugeRanges, gaugeModel),
    ...(mainLayout ? { mainLayout } : {}),
    ...(fullWidthCards.length ? { fullWidthCards } : {}),
    ...(home.bagGuidanceDocked === false ? { bagGuidanceDocked: false } : {}),
    ...(homeLayout || liveLayout ? { widgetLayouts: { home: homeLayout, live: liveLayout } } : {}),
    model: home.model === "bengle" ? "bengle" : "de1", finish, benglePanel,
    caseColor: color(home.caseColor, MACHINE_FINISHES.custom.color),
    portafilter: handle(home.portafilter, finish), groupHandle: handle(home.groupHandle, finish),
    portafilterColor: color(home.portafilterColor, HANDLE_FINISHES.custom.color),
    groupHandleColor: color(home.groupHandleColor, HANDLE_FINISHES.custom.color) };
}
