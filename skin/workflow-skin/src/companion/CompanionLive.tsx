import { Activity } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import type { Workflow } from "../api/types";
import { ShotGraph, shotSeriesColors } from "../components/ShotGraph";
import { isBrewingMode } from "../lib/machineMode";
import { isActiveShotLifecycle } from "../lib/shotLifecycle";
import { machineTimestampMs, shotWindowDurationSeconds } from "../lib/shotWindow";
import { useLiveTelemetry } from "../state/useLiveTelemetry";
import { liveShotTarget } from "./liveShotTarget";
import { companionRefreshMs } from "./sharedLibrary";

export function formatMetric(value: number | null | undefined, unit: string, digits = 1) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(digits)} ${unit}` : "—";
}

export function CompanionLive({ api, active, sleeping, onReview }: {
  api: ReaPrimeApi; active: boolean; sleeping: boolean; onReview: (id?: string, observedShotAt?: number) => void;
}) {
  const webSocketOrigin = window.location.origin.replace(/^http/, "ws");
  const live = useLiveTelemetry(webSocketOrigin, { keepHealthyOnResume: true, streamScale: true });
  const machineBrewing = live.machineStreamConnected && isBrewingMode(live.machineMode?.state);
  const lifecycleActive = isActiveShotLifecycle(live.shotLifecycle);
  const running = machineBrewing || lifecycleActive;
  const activeShotId = lifecycleActive ? live.shotLifecycle?.shotId ?? undefined : undefined;
  const abortedShotId = live.shotLifecycle?.decisionKind === "abort" ? live.shotLifecycle.shotId : undefined;
  const snapshot = live.machineSnapshot;
  const finishedId = live.latestFinishedShotLifecycle?.shotId ?? undefined;
  const firstSample = live.measurements[0];
  const observedAt = firstSample ? machineTimestampMs(firstSample) ?? undefined : undefined;
  const [workflow, setWorkflow] = useState<Workflow>();
  const watchedShot = useRef<{ id?: string; observedAt?: number; previousFinishedId?: string } | null>(null);

  useEffect(() => {
    if (!active) return;
    let listening = true;
    let reading = false;
    async function refreshTarget() {
      if (reading || document.visibilityState === "hidden") return;
      reading = true;
      try {
        const current = await api.getWorkflow();
        if (listening) setWorkflow(current);
      } catch {
        // Keep the current target until Decaid reconnects.
      } finally {
        reading = false;
      }
    }
    void refreshTarget();
    const interval = window.setInterval(refreshTarget, companionRefreshMs);
    document.addEventListener("visibilitychange", refreshTarget);
    return () => {
      listening = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshTarget);
    };
  }, [api, active, running]);

  useEffect(() => {
    function forgetWhenHidden() {
      if (document.visibilityState === "hidden") watchedShot.current = null;
    }
    document.addEventListener("visibilitychange", forgetWhenHidden);
    return () => document.removeEventListener("visibilitychange", forgetWhenHidden);
  }, []);

  useEffect(() => {
    if (!active || document.visibilityState === "hidden") {
      watchedShot.current = null;
      return;
    }

    const watching = watchedShot.current;
    if (watching && abortedShotId && watching.id === abortedShotId) {
      watchedShot.current = null;
      return;
    }
    if (watching && finishedId && finishedId !== watching.previousFinishedId && (!watching.id || watching.id === finishedId)) {
      watchedShot.current = null;
      onReview(finishedId);
      return;
    }
    if (running) {
      if (!watching || (activeShotId && watching.id && activeShotId !== watching.id)) {
        watchedShot.current = { id: activeShotId, observedAt: machineBrewing ? observedAt : undefined, previousFinishedId: finishedId };
      } else {
        watching.id ??= activeShotId;
        if (machineBrewing) watching.observedAt ??= observedAt;
      }
      return;
    }

    // Older Decaid builds can report the end through machine telemetry alone.
    if (!watching || !live.machineStreamConnected || !live.machineMode?.state) return;
    watchedShot.current = null;
    if (watching.id || watching.observedAt !== undefined) onReview(watching.id, watching.observedAt);
  }, [active, activeShotId, abortedShotId, finishedId, live.machineMode?.state, live.machineStreamConnected, machineBrewing, observedAt, onReview, running]);
  const hasScale = live.shotLifecycle?.scaleLost !== true &&
    (live.scaleConnected || live.shotLifecycle?.scaleConnected === true);
  const target = liveShotTarget(workflow, hasScale);
  const duration = shotWindowDurationSeconds(live.measurements);
  const status = running ? "Brewing" : sleeping ? "Wake the machine to watch an extraction."
    : live.machineStreamConnected ? "Waiting for the next shot" : "Waiting for machine data…";

  return (
    <>
      <div className="companion-section-heading">
        <div><h2>Live shot</h2><p>{status}</p></div>
      </div>
      <section className="companion-card" aria-label="Shot telemetry">
        <div className="companion-metrics companion-live-metrics">
          <div><span>Pressure</span><strong style={{ color: shotSeriesColors.pressure }}>{formatMetric(snapshot?.pressure, "bar")}</strong></div>
          <div><span>Flow</span><strong style={{ color: shotSeriesColors.flow }}>{formatMetric(snapshot?.flow, "mL/s")}</strong></div>
          <div><span>Temperature</span><strong style={{ color: shotSeriesColors.temperature }}>{formatMetric(snapshot?.groupTemperature ?? snapshot?.mixTemperature, "°C")}</strong></div>
          <div><span>Shot time</span><strong>{formatMetric(duration, "s", 1)}</strong></div>
          <div><span>Yield</span><strong style={{ color: shotSeriesColors.yield }}>{formatMetric(live.scaleConnected ? live.scaleSnapshot?.weight : undefined, "g")}</strong></div>
          <div><span>Target</span><strong>{target ? formatMetric(target.value, target.unit) : "—"}</strong>
            {target && <span>{target.label}</span>}
          </div>
        </div>
        {live.measurements.length ? <ShotGraph live showYield measurements={live.measurements} /> :
          <p className="companion-empty"><Activity aria-hidden="true" /> The graph appears when extraction starts.</p>}
        {!running && (finishedId || live.measurements.length > 0) &&
          <button type="button" className="primary-button" onClick={() => onReview(finishedId, observedAt)}>Review completed shot</button>}
      </section>
    </>
  );
}
