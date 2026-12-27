import { grindSizeFromShot, shotContext } from "../lib/shotStats";
import type { ShotRecord } from "../api/types";
import { bagRoastDate, bagTitle, type Bag } from "../lib/bags";
import { HOME_WIDGETS, type HomeWidget } from "../lib/brewHome";
import type { Recommendation } from "../lib/recommendations";
import { BagArtwork } from "./BagArtwork";

export type BrewHomeWidgetData = {
  guidance: { grind?: string; dose: number | null; yield: number | null; count: number } | null;
  recommendations: Recommendation[];
  selectedBag?: Bag;
  latestShot?: ShotRecord;
  latestStats: { finalYield: number | null; durationSeconds: number | null } | null;
  weeklyShots: number;
  latestExtraction?: ShotRecord;
};

const exampleShot: ShotRecord = {
  id: "example-shot",
  timestamp: "2026-04-12T09:00:00Z",
  workflow: { profile: { title: "Morning espresso" } },
  annotations: { drinkEy: 20.5, drinkTds: 10.2 }
};
const example: BrewHomeWidgetData = {
  guidance: { grind: "3.2", dose: 18, yield: 36, count: 4 },
  recommendations: [{ profile: { id: "example-profile", profile: { title: "Gentle and sweet" } }, score: 1, reasons: ["Worked well with similar beans"] }],
  selectedBag: { id: "example-bag", beanId: "example-bean", name: "Peony", country: "Ethiopia", process: "Washed", roastLevel: "Light", roastDate: "2026-04-01", icon: "flower" },
  latestShot: exampleShot,
  latestStats: { finalYield: 36, durationSeconds: 29 },
  weeklyShots: 7,
  latestExtraction: exampleShot
};

function formatRecipeValue(value: number | null): string {
  if (value === null) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function BrewHomeWidget({ widget, data = example, selectedProfileId, onApplyProfile, onOpenShot, docked = false }: {
  widget: HomeWidget;
  data?: BrewHomeWidgetData;
  selectedProfileId?: string;
  onApplyProfile?: (profile: Recommendation["profile"]) => void;
  onOpenShot?: (shot: ShotRecord) => void;
  docked?: boolean;
}) {
  const { guidance, recommendations, latestShot, latestStats, selectedBag, weeklyShots, latestExtraction } = data;
  const roastDate = widget === "coffee-bag" ? bagRoastDate(selectedBag?.roastDate) : undefined;
  return <section className={docked ? "brew-widget brew-widget-docked" : "panel brew-widget"}>
    <h2>{HOME_WIDGETS[widget]}</h2>
    {widget === "bag-guide" && (guidance ? <div className="bag-guidance">
      {guidance.grind && <span>Suggested grind {guidance.grind}</span>}
      <span>{formatRecipeValue(guidance.dose)} g in → {formatRecipeValue(guidance.yield)} g out</span>
      <small>Based on {guidance.count} previous {guidance.count === 1 ? "shot" : "shots"}</small>
    </div> : <p className="muted">{selectedBag ? "No shots with this bag yet." : "Select a bag to see guidance."}</p>)}
    {widget === "profiles" && (recommendations.length ? recommendations.slice(0, 4).map((item) => (
      <button key={item.profile.id} type="button" disabled={!onApplyProfile}
        className={selectedProfileId === item.profile.id ? "recommendation-row selected" : "recommendation-row"}
        aria-current={selectedProfileId === item.profile.id || undefined} onClick={() => onApplyProfile?.(item.profile)}>
        <strong>{item.profile.profile.title ?? item.profile.id}</strong><span>{item.reasons.join(" · ")}</span>
      </button>
    )) : <p className="muted">No recommendations for this bag yet.</p>)}
    {widget === "last-shot" && (latestShot ? <div className="brew-widget-last-shot">
      <strong>{latestShot.workflow?.profile?.title ?? "Espresso"}</strong>
      <span>{formatRecipeValue(latestShot.annotations?.actualDoseWeight ?? shotContext(latestShot)?.targetDoseWeight ?? null)} g → {formatRecipeValue(latestStats?.finalYield ?? null)} g{latestStats?.durationSeconds != null ? ` (${latestStats.durationSeconds.toFixed(1)} s)` : ""} · grind {grindSizeFromShot(latestShot) ?? "—"}</span>
      <button type="button" disabled={!onOpenShot} className="ghost-button compact-button" onClick={() => onOpenShot?.(latestShot)}>Review last shot</button>
    </div> : <p className="muted">Your last shot will appear here.</p>)}
    {widget === "coffee-bag" && (selectedBag ? <div className="brew-widget-last-shot">
      <div className="bag-artwork-row"><BagArtwork bag={selectedBag} /><strong>{bagTitle(selectedBag)}</strong></div>
      <span>{[selectedBag.country, selectedBag.process, selectedBag.roastLevel].filter(Boolean).join(" · ")}</span>
      {roastDate && <small className="muted">Roasted {roastDate}</small>}
    </div> : <p className="muted">Select a coffee bag to see its details.</p>)}
    {widget === "shot-activity" && <div className="brew-widget-last-shot">
      <strong>{weeklyShots >= 100 ? "100+" : weeklyShots} {weeklyShots === 1 ? "shot" : "shots"}</strong>
      <small className="muted">Past 7 days</small>
    </div>}
    {widget === "extraction" && (latestExtraction ? <div className="brew-widget-last-shot">
      {Number.isFinite(latestExtraction.annotations?.drinkEy) && <strong>{latestExtraction.annotations?.drinkEy}% extraction yield</strong>}
      {Number.isFinite(latestExtraction.annotations?.drinkTds) && <span>{latestExtraction.annotations?.drinkTds}% TDS</span>}
      <button type="button" disabled={!onOpenShot} className="ghost-button compact-button" onClick={() => onOpenShot?.(latestExtraction)}>Review measurement</button>
    </div> : <p className="muted">Measure a shot to see TDS and extraction yield here.</p>)}
  </section>;
}
