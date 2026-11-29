export type WidgetColumns = 1 | 2 | 3 | 4;
export type WidgetPlacement = { column: number; row: number; width: number; height: number };
export type WidgetLayout<Id extends string> = Partial<Record<Id, WidgetPlacement>>;
export type WidgetLayouts<Id extends string> = Partial<Record<WidgetColumns, WidgetLayout<Id>>>;
export type WidgetSize = { minHeight: number; maxHeight: number };

export const MAX_WIDGET_ROW = 48;
export const WIDGET_COLUMNS = [1, 2, 3, 4] as const;
export const GAUGE_WIDGET_SIZE: WidgetSize = { minHeight: 1, maxHeight: 2 };

export const HOME_WIDGET_SIZES = {
  "bag-guide": { minHeight: 3, maxHeight: 6 },
  "profiles": { minHeight: 4, maxHeight: 7 },
  "last-shot": { minHeight: 3, maxHeight: 6 },
  "coffee-bag": { minHeight: 3, maxHeight: 6 },
  "shot-activity": { minHeight: 2, maxHeight: 5 },
  "extraction": { minHeight: 3, maxHeight: 6 }
} satisfies Record<string, WidgetSize>;

export function clampWidgetPlacement(placement: WidgetPlacement, columns: WidgetColumns, size: WidgetSize): WidgetPlacement {
  const width = Math.max(1, Math.min(columns, placement.width));
  return {
    column: Math.max(0, Math.min(columns - width, placement.column)),
    row: Math.max(0, Math.min(MAX_WIDGET_ROW, placement.row)),
    width,
    height: Math.max(size.minHeight, Math.min(size.maxHeight, placement.height))
  };
}

export function normalizeWidgetLayouts<Id extends string>(
  value: unknown, ids: readonly Id[], sizeFor: (id: Id) => WidgetSize
): WidgetLayouts<Id> | undefined {
  if (!value || typeof value !== "object") return;
  const layouts: WidgetLayouts<Id> = {};
  for (const columns of WIDGET_COLUMNS) {
    const source = (value as WidgetLayouts<Id>)[columns];
    if (!source || typeof source !== "object") continue;
    const layout: WidgetLayout<Id> = {};
    for (const id of ids) {
      const placement = source[id];
      if (!placement || ![placement.column, placement.row, placement.width, placement.height].every(Number.isSafeInteger)) continue;
      layout[id] = clampWidgetPlacement(placement, columns, sizeFor(id));
    }
    if (Object.keys(layout).length) layouts[columns] = layout;
  }
  if (Object.keys(layouts).length) return layouts;
}

export function widgetOrder(a?: WidgetPlacement, b?: WidgetPlacement) {
  return (a?.row ?? Infinity) - (b?.row ?? Infinity) || (a?.column ?? Infinity) - (b?.column ?? Infinity) || 0;
}

function overlaps(a: WidgetPlacement, b: WidgetPlacement) {
  return a.column < b.column + b.width && b.column < a.column + a.width
    && a.row < b.row + b.height && b.row < a.row + a.height;
}

function firstFit(size: Pick<WidgetPlacement, "width" | "height">, occupied: WidgetPlacement[], columns: WidgetColumns) {
  for (let row = 0; ; row++) {
    for (let column = 0; column <= columns - size.width; column++) {
      const candidate = { ...size, column, row };
      if (!occupied.some((placement) => overlaps(candidate, placement))) return candidate;
    }
  }
}

export function arrangeWidgets<Id extends string>(ids: readonly Id[], layouts: WidgetLayouts<Id> | undefined,
  columns: WidgetColumns, sizeFor: (id: Id) => WidgetSize) {
  const exact = layouts?.[columns];
  const nearestColumns = WIDGET_COLUMNS.filter((count) => layouts?.[count])
    .sort((a, b) => Math.abs(a - columns) - Math.abs(b - columns))[0];
  const preferred = exact ?? layouts?.[nearestColumns];
  const ordered = [...ids].sort((a, b) => widgetOrder(preferred?.[a], preferred?.[b]));
  const grid: WidgetLayout<Id> = {};
  const occupied: WidgetPlacement[] = [];
  // Reserve saved positions before finding room for new or displaced widgets.
  if (exact) for (const id of ordered) {
    const placement = exact[id];
    if (!placement || occupied.some((tile) => overlaps(placement, tile))) continue;
    grid[id] = placement;
    occupied.push(placement);
  }
  for (const id of ordered) {
    if (grid[id]) continue;
    const size = sizeFor(id);
    const placement = firstFit({
      width: Math.min(columns, preferred?.[id]?.width ?? 1),
      height: preferred?.[id]?.height ?? size.minHeight
    }, occupied, columns);
    grid[id] = placement;
    occupied.push(placement);
  }
  return grid;
}

export function placeWidget<Id extends string>(ids: readonly Id[], grid: WidgetLayout<Id>, id: Id,
  target: WidgetPlacement, columns: WidgetColumns) {
  const next: WidgetLayout<Id> = { ...grid };
  next[id] = target;
  const occupants = [target];
  const displaced = ids.filter((widget) => {
    if (widget === id || !grid[widget]) return false;
    const placement = grid[widget]!;
    if (overlaps(placement, target)) return true;
    occupants.push(placement);
    return false;
  });
  for (const widget of displaced) {
    const replacement = firstFit(grid[widget]!, occupants, columns);
    next[widget] = replacement;
    occupants.push(replacement);
  }
  return next;
}
