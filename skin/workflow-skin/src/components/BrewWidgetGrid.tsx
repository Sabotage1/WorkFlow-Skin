import { Grip, Maximize2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { arrangeWidgets, clampWidgetPlacement, placeWidget, widgetOrder, MAX_WIDGET_ROW,
  type WidgetColumns, type WidgetLayout, type WidgetLayouts, type WidgetPlacement, type WidgetSize } from "../lib/widgetLayout";

type Handle = "move" | "resize";
type Preview<Id> = { id: Id; handle: Handle; target: WidgetPlacement; offsetX: number; offsetY: number };
type Drag<Id> = {
  pointer: number;
  columns: WidgetColumns;
  startX: number;
  startY: number;
  pointerX: number;
  pointerY: number;
  columnStep: number;
  rowLines: number[];
  scrollArea: HTMLElement | null;
  scrollStart: number;
  frame: number;
  moved: boolean;
  original: WidgetPlacement;
  preview: Preview<Id>;
};

const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const;

function gridPosition({ column, row, width, height }: WidgetPlacement): CSSProperties {
  return { gridColumn: `${column + 1} / span ${width}`, gridRow: `${row + 1} / span ${height}` };
}

function nearestLine(lines: number[], position: number) {
  const next = lines.findIndex((line, index) => index > 0 && position < (lines[index - 1] + line) / 2);
  return next < 0 ? lines.length - 1 : next - 1;
}

export function BrewWidgetGrid<Id extends string>({ ids, layouts, kind, sizeFor, labelFor, render, onChange }: {
  ids: readonly Id[];
  layouts?: WidgetLayouts<Id>;
  kind: "home" | "live";
  sizeFor: (id: Id) => WidgetSize;
  labelFor: (id: Id) => string;
  render: (id: Id) => ReactNode;
  onChange?: (columns: WidgetColumns, layout: WidgetLayout<Id>) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag<Id> | null>(null);
  const [columns, setColumns] = useState<WidgetColumns>(1);
  const [dragPreview, setDragPreview] = useState<(Preview<Id> & { columns: WidgetColumns }) | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const editing = Boolean(onChange);
  const layout = arrangeWidgets(ids, layouts, columns, sizeFor);
  const order = [...ids].sort((a, b) => widgetOrder(layout[a], layout[b]));
  const bottom = Math.max(0, ...order.map((id) => layout[id]!.row + layout[id]!.height));
  const rows = bottom + (editing ? 2 : 0);
  const preview = dragPreview?.columns === columns ? dragPreview : null;

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const update = () => {
      const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0;
      const minWidth = kind === "home" ? 230 : 110;
      const maxColumns = kind === "home" || ids.length < 4 ? 3 : 4;
      const count = Math.floor((grid.clientWidth + gap) / (minWidth + gap));
      setColumns(Math.max(1, Math.min(maxColumns, count)) as WidgetColumns);
    };
    update();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    observer?.observe(grid);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [kind, ids.length]);

  useEffect(() => () => cancelAnimationFrame(dragRef.current?.frame ?? 0), []);

  function commit(id: Id, next: WidgetPlacement, handle: Handle, focus?: HTMLButtonElement) {
    const original = layout[id]!;
    if (original.column === next.column && original.row === next.row && original.width === next.width && original.height === next.height) return;
    onChange?.(columns, placeWidget(ids, layout, id, next, columns));
    setAnnouncement(handle === "move"
      ? `${labelFor(id)} moved to column ${next.column + 1}, row ${next.row + 1}.`
      : `${labelFor(id)} resized to ${next.width} columns by ${next.height} rows.`);
    if (focus) requestAnimationFrame(() => focus.focus({ preventScroll: true }));
  }

  function start(event: PointerEvent<HTMLButtonElement>, id: Id, handle: Handle) {
    const grid = gridRef.current;
    if (!grid || event.button !== 0 || !event.isPrimary || dragRef.current) return;
    const original = layout[id]!;
    const style = getComputedStyle(grid);
    const columnGap = Number.parseFloat(style.columnGap);
    const rowGap = Number.parseFloat(style.rowGap);
    const rowLines = [0];
    for (const track of style.gridTemplateRows.split(" ")) {
      rowLines.push(rowLines[rowLines.length - 1] + Number.parseFloat(track) + rowGap);
    }
    const scrollArea = grid.closest<HTMLElement>(".page-surface");
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointer: event.pointerId, columns, startX: event.clientX, startY: event.clientY,
      pointerX: event.clientX, pointerY: event.clientY, columnStep: (grid.clientWidth + columnGap) / columns,
      rowLines, scrollArea, scrollStart: scrollArea?.scrollTop ?? 0, frame: 0, moved: false, original,
      preview: { id, handle, target: original, offsetX: 0, offsetY: 0 }
    };
  }

  function update(drag: Drag<Id>) {
    const { original, rowLines, preview, columnStep } = drag;
    const dx = drag.pointerX - drag.startX;
    const dy = drag.pointerY - drag.startY + (drag.scrollArea?.scrollTop ?? 0) - drag.scrollStart;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    drag.moved = true;
    const horizontal = Math.round(dx / columnStep);
    const desired = preview.handle === "move"
      ? { ...original, column: original.column + horizontal,
          row: Math.min(rows - original.height, nearestLine(rowLines, rowLines[original.row] + dy)) }
      : { ...original, width: Math.min(columns - original.column, original.width + horizontal),
          height: nearestLine(rowLines, rowLines[original.row + original.height] + dy) - original.row };
    const target = clampWidgetPlacement(desired, columns, sizeFor(preview.id));
    drag.preview = { ...preview, target,
      offsetX: Math.max(-original.column * columnStep, Math.min((columns - original.width - original.column) * columnStep, dx)),
      offsetY: Math.max(-rowLines[original.row], Math.min(rowLines[Math.min(MAX_WIDGET_ROW, rows - original.height)] - rowLines[original.row], dy)) };
    setDragPreview({ ...drag.preview, columns });
  }

  function scrollNearEdge() {
    const drag = dragRef.current;
    if (!drag) return;
    drag.frame = 0;
    const area = drag.scrollArea;
    if (!area || drag.columns !== columns) return;
    const { top, bottom } = area.getBoundingClientRect();
    const distance = drag.pointerY < top + 42 ? drag.pointerY - top - 42
      : drag.pointerY > bottom - 42 ? drag.pointerY - bottom + 42 : 0;
    if (!distance) return;
    const previous = area.scrollTop;
    area.scrollTop += Math.max(-16, Math.min(16, distance / 3));
    if (previous === area.scrollTop) return;
    update(drag);
    drag.frame = requestAnimationFrame(scrollNearEdge);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId || drag.columns !== columns) return;
    drag.pointerX = event.clientX;
    drag.pointerY = event.clientY;
    update(drag);
    if (!drag.frame && drag.moved) drag.frame = requestAnimationFrame(scrollNearEdge);
  }

  function finish(pointer: number, event?: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== pointer) return;
    if (event) move(event);
    cancelAnimationFrame(drag.frame);
    dragRef.current = null;
    setDragPreview(null);
    if (event && drag.columns === columns) {
      const { id, target, handle } = drag.preview;
      commit(id, target, handle, document.activeElement === event.currentTarget ? event.currentTarget : undefined);
    }
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, id: Id, handle: Handle) {
    if (event.key === "Escape" && dragRef.current) {
      finish(dragRef.current.pointer);
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(arrows, event.key) || dragRef.current) return;
    event.preventDefault();
    const [x, y] = arrows[event.key as keyof typeof arrows];
    const original = layout[id]!;
    const desired = handle === "move"
      ? { ...original, column: original.column + x, row: Math.min(rows - original.height, original.row + y) }
      : { ...original, width: Math.min(columns - original.column, original.width + x), height: Math.min(rows - original.row, original.height + y) };
    commit(id, clampWidgetPlacement(desired, columns, sizeFor(id)), handle, event.currentTarget);
  }

  return <div className="brew-widget-grid" ref={gridRef} data-kind={kind} data-editing={editing || undefined}
    style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
    {editing && Array.from({ length: rows * columns }, (_, index) => <div key={index} aria-hidden="true" className="brew-widget-slot"
      style={gridPosition({ column: index % columns, row: Math.floor(index / columns), width: 1, height: 1 })} />)}
    {preview && <div className="brew-widget-drop" aria-hidden="true" style={gridPosition(preview.target)} />}
    {order.map((id) => {
      const active = preview?.id === id ? preview : null;
      const placement = active?.handle === "resize" ? active.target : layout[id]!;
      return <div key={id} className="brew-widget-cell" data-widget={id} data-height={placement.height} data-dragging={Boolean(active) || undefined}
        style={{ ...gridPosition(placement),
          transform: active?.handle === "move" ? `translate(${active.offsetX}px, ${active.offsetY}px)` : undefined }}>
        {editing && <div className="brew-widget-grips">
          {(["move", "resize"] as const).map((handle) => {
            const verb = handle === "move" ? "Move" : "Resize";
            return <button key={handle} type="button" className="brew-widget-grip" data-handle={handle}
              aria-label={`${verb} ${labelFor(id)}`} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
              title={`${verb} with touch or arrow keys`}
              onPointerDown={(event) => start(event, id, handle)} onPointerMove={move}
              onPointerUp={(event) => finish(event.pointerId, event)} onPointerCancel={(event) => finish(event.pointerId)}
              onLostPointerCapture={(event) => finish(event.pointerId)} onKeyDown={(event) => keyboard(event, id, handle)}>
              {handle === "move" ? <Grip size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
            </button>;
          })}
        </div>}
        {render(id)}
      </div>;
    })}
    {editing && <span className="visually-hidden" role="status">{announcement}</span>}
  </div>;
}
