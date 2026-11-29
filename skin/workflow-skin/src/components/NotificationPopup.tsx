import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

export function notificationTextColor(color: string): string {
  const channels = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.179 ? "#000000" : "#ffffff";
}

export function NotificationPopup({ children, tone, actions, timeoutSeconds, onDismiss }: {
  children: ReactNode;
  tone?: "error";
  actions?: ReactNode;
  timeoutSeconds?: number;
  onDismiss?: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (dismissed || timeoutSeconds === undefined) return;
    const timer = window.setTimeout(() => setDismissed(true), timeoutSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [dismissed, timeoutSeconds]);
  if (dismissed) return null;
  return <div className={tone === "error" ? "status-message status-toast error" : "status-message status-toast"}>
    <div className="status-toast-content" role={tone === "error" ? "alert" : "status"}>{children}</div>
    {actions && <div className="row-actions">{actions}</div>}
    {(onDismiss || timeoutSeconds !== undefined) &&
      <button type="button" className="status-toast-dismiss" aria-label="Dismiss notification"
        onClick={onDismiss ?? (() => setDismissed(true))}>
        <X size={18} aria-hidden="true" />
      </button>}
  </div>;
}
