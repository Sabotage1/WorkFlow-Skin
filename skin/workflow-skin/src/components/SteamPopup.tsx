import { ArrowUpRight, Grip } from "lucide-react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { BrewHomeSettings } from "../lib/brewHome";
import { formatSteamTime, steamTimerPresets } from "../lib/steamTimers";
import type { SteamTimers } from "../state/skinSettings";
import type { SteamCountdown } from "../state/useSteamCountdown";
import type { SteamTiming } from "../state/useSteamTiming";
import { BrewStation } from "./BrewStation";
import { SteamPowerButtons } from "./SteamPowerButtons";
import { SteamPresetButtons } from "./SteamPresetButtons";

type Position = { x: number; y: number };
const edge = 8;

function clampPosition({ x, y }: Position, { width, height }: DOMRect): Position {
  return {
    x: Math.max(edge, Math.min(x, window.innerWidth - width - edge)),
    y: Math.max(edge, Math.min(y, window.innerHeight - height - edge))
  };
}

export function SteamPopup({ visible, appearance, flowing, timing, timers, countdown, steamFlow, onSteamFlow, onOpenSteam }: {
  visible: boolean;
  appearance: BrewHomeSettings;
  flowing: boolean;
  timing?: SteamTiming;
  timers: SteamTimers;
  countdown: SteamCountdown;
  steamFlow?: number;
  onSteamFlow: (flow: number) => void;
  onOpenSteam: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; offsetX: number; offsetY: number } | null>(null);
  const [position, setPosition] = useState<Position>();

  useLayoutEffect(() => {
    if (!visible || !panel.current) return;
    const keepInView = () => {
      const bounds = panel.current?.getBoundingClientRect();
      if (bounds) setPosition((current) => current && clampPosition(current, bounds));
    };
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(keepInView) : undefined;
    observer?.observe(panel.current);
    keepInView();
    window.addEventListener("resize", keepInView);
    return () => {
      drag.current = null;
      observer?.disconnect();
      window.removeEventListener("resize", keepInView);
    };
  }, [visible]);

  const startDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const bounds = panel.current?.getBoundingClientRect();
    if (!bounds || event.button !== 0 || !event.isPrimary) return;
    drag.current = { id: event.pointerId, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    const bounds = panel.current?.getBoundingClientRect();
    if (!active || !bounds || active.id !== event.pointerId) return;
    setPosition(clampPosition({ x: event.clientX - active.offsetX, y: event.clientY - active.offsetY }, bounds));
  };
  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id === event.pointerId) drag.current = null;
  };
  const moveByKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const bounds = panel.current?.getBoundingClientRect();
    const offsets: Record<string, Position> = {
      ArrowLeft: { x: -24, y: 0 }, ArrowRight: { x: 24, y: 0 },
      ArrowUp: { x: 0, y: -24 }, ArrowDown: { x: 0, y: 24 }
    };
    const offset = offsets[event.key];
    if (!bounds || !offset) return;
    event.preventDefault();
    setPosition(clampPosition({ x: bounds.left + offset.x, y: bounds.top + offset.y }, bounds));
  };

  if (!visible) return null;
  return <aside ref={panel} className="steam-popup" aria-label="Floating steam panel"
    style={position && { left: position.x, top: position.y, right: "auto", bottom: "auto" }}>
    <div className="steam-popup-header">
      <button className="ghost-button steam-popup-handle" type="button" aria-label="Move steam panel"
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
        onPointerCancel={endDrag} onLostPointerCapture={endDrag} onKeyDown={moveByKey}>
        <Grip size={18} aria-hidden="true" />
      </button>
      <button className="ghost-button compact-button" type="button" onClick={onOpenSteam}>
        Open Steam <ArrowUpRight size={14} aria-hidden="true" />
      </button>
    </div>
    <BrewStation appearance={appearance} label="Steam preview" steamFlowing={flowing} steamTiming={timing} />
    {countdown.armed && <div className="steam-popup-countdown">
      <span>Preset countdown</span>
      <strong role="timer" aria-label="Preset countdown">{formatSteamTime(countdown.remaining)}</strong>
    </div>}
    <SteamPresetButtons presets={steamTimerPresets(timers)} selectedKey={countdown.armed ? countdown.presetKey : undefined}
      onSelect={(key) => countdown.select(key, true)} />
    <SteamPowerButtons flow={steamFlow} onSelect={onSteamFlow} />
  </aside>;
}
