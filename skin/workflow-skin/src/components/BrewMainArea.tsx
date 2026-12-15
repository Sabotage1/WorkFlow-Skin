import { Grip, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { BREW_HOME_COLUMNS, BREW_MAIN_CARDS, type BrewMainCard, type BrewMainLayout, type BrewMainSide } from "../lib/brewHome";

type Destination = { side: BrewMainSide; index: number };
type Preview = { card: BrewMainCard; x: number; y: number; lineX: number; lineY: number; lineWidth: number };
type Drag = {
  card: BrewMainCard;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  left: number;
  right: number;
  topInArea: number;
  bottomInArea: number;
  scrollArea: HTMLElement | null;
  scrollStart: number;
  frame: number;
  target?: Destination;
};

export function BrewMainArea({ layout, renderCard, onChange, onRemove, fullWidthCards = [], onToggleFullWidth }: {
  layout: BrewMainLayout;
  renderCard: (card: BrewMainCard) => ReactNode;
  onChange?: (layout: BrewMainLayout) => void;
  onRemove?: (card: BrewMainCard) => void;
  fullWidthCards?: BrewMainCard[];
  onToggleFullWidth?: (card: BrewMainCard) => void;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const editing = Boolean(onChange);
  const columns = BREW_HOME_COLUMNS.filter((side) => editing || layout[side].length > 0);

  useEffect(() => () => cancelAnimationFrame(dragRef.current?.frame ?? 0), []);

  function moveCard(card: BrewMainCard, target: Destination, restoreFocus = false) {
    if (layout[target.side][target.index] === card) return;
    const next = { left: layout.left.filter((id) => id !== card), right: layout.right.filter((id) => id !== card) };
    next[target.side].splice(target.index, 0, card);
    onChange?.(next);
    setAnnouncement(`${BREW_MAIN_CARDS[card]} moved to position ${target.index + 1} in the ${target.side} column.`);
    if (restoreFocus) requestAnimationFrame(() => {
      areaRef.current?.querySelector<HTMLButtonElement>(`[data-main-card="${card}"] .brew-widget-grip`)?.focus();
    });
  }

  function updateDrag(drag: Drag) {
    const area = areaRef.current;
    if (!area || (!drag.target && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 6)) return;
    const [left, right] = Array.from(area.querySelectorAll<HTMLElement>(".brew-main-column"));
    if (!left || !right) return;
    const leftBounds = left.getBoundingClientRect();
    const rightBounds = right.getBoundingClientRect();
    const side = rightBounds.left > leftBounds.left
      ? (drag.x < (leftBounds.right + rightBounds.left) / 2 ? "left" : "right")
      : (drag.y < (rightBounds.bottom + leftBounds.top) / 2 ? "right" : "left");
    const column = side === "left" ? left : right;
    const bounds = side === "left" ? leftBounds : rightBounds;
    const cards = Array.from(column.children).filter((child) =>
      child instanceof HTMLElement && child.dataset.mainCard && child.dataset.mainCard !== drag.card
    ).map((child) => child.getBoundingClientRect());
    const next = cards.findIndex((card) => drag.y < (card.top + card.bottom) / 2);
    const index = next < 0 ? cards.length : next;
    const lineY = index < cards.length ? cards[index].top - 5 : (cards[cards.length - 1]?.bottom ?? bounds.top) + 5;
    const areaBounds = area.getBoundingClientRect();
    const dy = drag.y - drag.startY + (drag.scrollArea?.scrollTop ?? 0) - drag.scrollStart;
    drag.target = { side, index };
    setPreview({ card: drag.card,
      x: Math.max(areaBounds.left - drag.left, Math.min(areaBounds.right - drag.right, drag.x - drag.startX)),
      y: Math.max(-drag.topInArea, Math.min(areaBounds.height - drag.bottomInArea, dy)),
      lineX: bounds.left - areaBounds.left, lineY: lineY - areaBounds.top, lineWidth: bounds.width });
  }

  function scrollNearEdge() {
    const drag = dragRef.current;
    if (!drag?.scrollArea) return;
    drag.frame = 0;
    const area = drag.scrollArea;
    const { top, bottom } = area.getBoundingClientRect();
    const distance = drag.y < top + 42 ? drag.y - top - 42 : drag.y > bottom - 42 ? drag.y - bottom + 42 : 0;
    if (!distance) return;
    const previous = area.scrollTop;
    area.scrollTop += Math.max(-16, Math.min(16, distance / 3));
    if (area.scrollTop === previous) return;
    updateDrag(drag);
    drag.frame = requestAnimationFrame(scrollNearEdge);
  }

  function start(event: PointerEvent<HTMLButtonElement>, card: BrewMainCard) {
    if (event.button !== 0 || !event.isPrimary || dragRef.current) return;
    const tile = event.currentTarget.closest("[data-main-card]");
    const area = areaRef.current;
    if (!tile || !area) return;
    const { left, right, top, bottom } = tile.getBoundingClientRect();
    const areaTop = area.getBoundingClientRect().top;
    const scrollArea = tile.closest<HTMLElement>(".page-surface");
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { card, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, left, right, topInArea: top - areaTop, bottomInArea: bottom - areaTop,
      scrollArea, scrollStart: scrollArea?.scrollTop ?? 0, frame: 0 };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    updateDrag(drag);
    if (drag.target && !drag.frame) drag.frame = requestAnimationFrame(scrollNearEdge);
  }

  function finish(pointerId: number, event?: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || pointerId !== drag.pointerId) return;
    if (event) move(event);
    dragRef.current = null;
    cancelAnimationFrame(drag.frame);
    setPreview(null);
    if (event && drag.target) moveCard(drag.card, drag.target);
  }

  function keyMove(event: KeyboardEvent<HTMLButtonElement>, card: BrewMainCard, side: BrewMainSide, index: number) {
    if (dragRef.current) {
      if (event.key === "Escape") finish(dragRef.current.pointerId);
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const nextSide = event.key === "ArrowLeft" ? "left" : "right";
      if (side !== nextSide) moveCard(card, { side: nextSide, index: Math.min(index, layout[nextSide].length) }, true);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const next = index + (event.key === "ArrowUp" ? -1 : 1);
      if (next >= 0 && next < layout[side].length) moveCard(card, { side, index: next }, true);
    }
  }

  if (!columns.length) return null;
  return <div className="brew-main-area" ref={areaRef} data-editing={editing || undefined} data-single-column={columns.length < 2 || undefined}>
    {columns.map((side) => <div key={side} className="brew-main-column" data-side={side}>
      {layout[side].map((card, index) => {
        const dragging = preview?.card === card;
        return <div key={card} className="brew-main-card" data-main-card={card} data-dragging={dragging || undefined}
          style={dragging ? { transform: `translate(${preview.x}px, ${preview.y}px)` } : undefined}>
          {editing && <div className="brew-main-card-actions">
            <button type="button" className="brew-widget-grip" aria-label={`Move ${BREW_MAIN_CARDS[card]}`}
              aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown" title="Move with touch or arrow keys"
              onPointerDown={(event) => start(event, card)} onPointerMove={move}
              onPointerUp={(event) => finish(event.pointerId, event)} onPointerCancel={(event) => finish(event.pointerId)}
              onLostPointerCapture={(event) => finish(event.pointerId)} onKeyDown={(event) => keyMove(event, card, side, index)}>
              <Grip size={18} aria-hidden="true" />
            </button>
            <strong>{BREW_MAIN_CARDS[card]}</strong>
            {onToggleFullWidth && <button type="button" className="ghost-button compact-button brew-full-width-toggle"
              aria-label={`Show ${BREW_MAIN_CARDS[card]} full width`} aria-pressed={fullWidthCards.includes(card)}
              onClick={() => onToggleFullWidth(card)}>Full width</button>}
            <button type="button" className="brew-main-remove ghost-button" aria-label={`Remove ${BREW_MAIN_CARDS[card]}`}
              onClick={() => onRemove?.(card)}><X size={16} aria-hidden="true" /></button>
          </div>}
          <div className="brew-main-card-content" inert={editing}>{renderCard(card)}</div>
        </div>;
      })}
      {editing && !layout[side].length && <div className="brew-main-empty muted">Drop cards here</div>}
    </div>)}
    {preview && <div className="brew-main-drop" aria-hidden="true" style={{ left: preview.lineX, top: preview.lineY, width: preview.lineWidth }} />}
    {editing && <span className="visually-hidden" role="status">{announcement}</span>}
  </div>;
}
