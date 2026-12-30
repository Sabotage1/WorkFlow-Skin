import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { ShotSnapshot } from "../api/types";
import { bagRoastDate, bagTitle, type Bag } from "../lib/bags";
import { estimatedPourVolume, preferredTimestampMs, shotGraphMeasurements } from "../lib/shotWindow";
import { BENGLE_PANELS, HANDLE_FINISHES, LIVE_BAG_FIELDS, MACHINE_FINISHES, usesWhiteChassis, type BenglePanel, type BrewHomeSettings } from "../lib/brewHome";
import { BagArtwork } from "./BagArtwork";
import { formatSteamTime } from "../lib/steamTimers";
import type { SteamTiming } from "../state/useSteamTiming";

export type ShotProgress = {
  state: "brewing" | "finishing";
  elapsed: number | null;
  weight: number | null;
  target: number | null;
  pouring: boolean;
  measurements: ShotSnapshot[];
};

const TABLET_SERIES = [
  { key: "pressure", color: "#67d8a0", low: 0, high: 12 },
  { key: "flow", color: "#83b9fa", low: 0, high: 8 },
  { key: "groupTemperature", color: "#f4aa72", low: 75, high: 100 }
] as const;
const VISUAL_CUP_CAPACITY = 40;

// Screen outlines and graph transforms use pixel coordinates from each cutout.
const BENGLE_TABLETS = {
  oak: { screen: "M363 57 901 69 978 334 441 336Z", plot: "matrix(2.13 .033 .46 1.68 363 61)" },
  silver: { screen: "M382 59 903 70 977 336 453 339Z", plot: "matrix(2.08 .035 .43 1.69 383 63)" },
  gold: { screen: "M343 60 890 70 968 336 426 340Z", plot: "matrix(2.15 .035 .47 1.69 344 64)" }
} satisfies Record<BenglePanel, { screen: string; plot: string }>;

// The DE1 steam wand overlaps the display. Mask its silhouette in the photo's
// coordinate space so the display is still visible inside the bend.
const DE1_BLACK_TABLET = {
  screen: "M418 36 646 60 586 237 364 203Z",
  plot: "matrix(.902 .094 -.332 1.032 418 37)",
  steamWand: "M460 260 C462 244 463 237 466 225 C469 199 489 181.5 505 181.5 C536 181.5 539 231 542 235 L549 267 H534 C529 239 527 221 519 208 C506 188 492 199 485 216 C480 228 478 245 477 260Z"
};

const DE1_WHITE_TABLET = {
  screen: "M404 32 640 56 586 238 352 205Z",
  plot: "matrix(.923 .094 -.325 1.032 403 33)",
  steamWand: "M453 260 C454 241 456 228 459 218 C469.5 186 491 181.8 497 181.8 C528 181.8 533 229 536 231 L546 264 H525 C520 242 516 220 511 211 C506 202 501 198 497 198 C489 198 481 208 477 219 C473 232 473 247 472 260Z"
};

const DE1_CLEAR_TABLET = {
  ...DE1_BLACK_TABLET,
  screen: "M414 35 643 58 583 236 360 203Z",
  plot: "matrix(.902 .094 -.332 1.032 414 36)",
  wandOffset: -4
};

function TabletBrewHome({ photo, machineTitle, tintCase, gradientId }: {
  photo: string;
  machineTitle: string;
  tintCase: boolean;
  gradientId: string;
}) {
  return <g className="de1-tablet-home" fontFamily="system-ui, sans-serif">
    <defs>
      <linearGradient id={gradientId} x2="65%" y2="100%">
        <stop stopColor="var(--skin-background-glow)" />
        <stop offset="1" stopColor="var(--skin-bg)" />
      </linearGradient>
    </defs>
    <rect x="-18" y="-16" width="290" height="195" fill="var(--skin-bg)" />
    <rect x="-18" y="-16" width="290" height="195" fill={`url(#${gradientId})`} />
    <rect x="0" y="0" width="245" height="21" rx="5" fill="var(--skin-surface)" />
    <text x="11" y="14" fill="var(--skin-text)" fontSize="10" fontWeight="700">WorkFlow</text>
    <path d="M196 11h10m5 0h10" stroke="var(--skin-muted)" strokeWidth="2" strokeLinecap="round" />
    <circle cx="229" cy="11" r="2.5" fill="#67d8a0" />

    <rect x="4" y="26" width="24" height="132" rx="6" fill="var(--skin-surface)" />
    <rect x="7" y="32" width="18" height="21" rx="4" fill="var(--skin-accent)" fillOpacity="0.28" />
    <g fill="none" stroke="var(--skin-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 39h7v4a3.5 3.5 0 0 1-7 0Zm7 1h2v2h-2m-8 6h10" stroke="var(--skin-text)" />
      <path d="M12 64h8m-8 4h8m-8 4h5m-3 16 2-3 2 3h3v3h-3l-2 3-2-3h-3v-3Zm-1 21h6m-6 4h6m-6 4h6" />
    </g>

    <g fill="var(--skin-text)" fontSize="8" fontWeight="650">
      <text x="36" y="40">Presets</text>
      <text x="36" y="112">Recipe</text>
    </g>
    <g stroke="var(--skin-border)" strokeWidth="1">
      <rect x="36" y="47" width="35" height="21" rx="4" fill="var(--skin-accent)" fillOpacity="0.28" stroke="var(--skin-accent)" />
      <rect x="75" y="47" width="35" height="21" rx="4" fill="var(--skin-panel)" />
      <rect x="36" y="72" width="35" height="21" rx="4" fill="var(--skin-panel)" />
      <rect x="75" y="72" width="35" height="21" rx="4" fill="var(--skin-panel)" />
      <rect x="36" y="119" width="74" height="8" rx="4" fill="var(--skin-surface)" />
      <path d="M42 56h17m-17 4h13m28-4h16m-16 4h10M42 81h17m-17 4h13m28-4h16m-16 4h10" stroke="var(--skin-muted)" strokeOpacity="0.8" strokeLinecap="round" />
    </g>
    <rect x="120" y="27" width="118" height="131" rx="9" fill="var(--skin-surface)" stroke="var(--skin-border)" />
    <text x="129" y="42" fill="var(--skin-text)" fontSize="8" fontWeight="700">{machineTitle}</text>
    <svg x="139" y="47" width="81" height="68" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <image href={photo} width="100" height="100" preserveAspectRatio="none" />
      {tintCase && <rect className="de1-tablet-case" width="100" height="100" />}
    </svg>
    <path d="M128 119h102" stroke="var(--skin-border)" />
    <text x="129" y="131" fill="var(--skin-text)" fontSize="8" fontWeight="700">Current bag</text>
    <rect x="129" y="136" width="12" height="12" rx="3" fill="var(--skin-accent)" fillOpacity="0.28" />
    <rect x="146" y="138" width="80" height="8" rx="4" fill="var(--skin-panel)" stroke="var(--skin-border)" />
  </g>;
}

function MachineTablet({ shot, preparing, photo, machineTitle, tintCase, benglePanel, whiteChassis, clearChassis }: {
  shot?: ShotProgress;
  preparing?: boolean;
  photo: string;
  machineTitle: string;
  tintCase: boolean;
  benglePanel?: BenglePanel;
  whiteChassis: boolean;
  clearChassis: boolean;
}) {
  const screenId = useId();
  const wandMaskId = `${screenId}-steam-wand`;
  const measurements = shot?.measurements;
  const series = useMemo(() => {
    const samples = shotGraphMeasurements(measurements ?? []).filter((sample) => sample.machine);
    const first = samples.length ? preferredTimestampMs(samples[0]) : null;
    const last = samples.length ? preferredTimestampMs(samples[samples.length - 1]) : null;
    const span = first !== null && last !== null ? Math.max(0, last - first) : 0;
    const stride = Math.max(1, Math.ceil(samples.length / 150));
    return TABLET_SERIES.map(({ key, color, low, high }) => {
      const points = samples.flatMap((sample, index) => {
        const value = sample.machine?.[key];
        if (typeof value !== "number" || !Number.isFinite(value) || (index % stride && index !== samples.length - 1)) return [];
        const time = preferredTimestampMs(sample);
        const progress = first !== null && time !== null && span > 0
          ? Math.min(1, Math.max(0, (time - first) / span))
          : index / Math.max(1, samples.length - 1);
        const normalized = Math.min(1, Math.max(0, (value - low) / (high - low)));
        return [`${(13 + progress * 218).toFixed(1)},${(146 - normalized * 120).toFixed(1)}`];
      }).join(" ");
      return { key, color, points };
    });
  }, [measurements]);

  const de1Tablet = clearChassis ? DE1_CLEAR_TABLET : whiteChassis ? DE1_WHITE_TABLET : DE1_BLACK_TABLET;
  const { screen, plot } = benglePanel ? BENGLE_TABLETS[benglePanel] : de1Tablet;
  return <svg className="de1-tablet-graph" data-display={preparing ? "preparing" : shot ? "graph" : "home"}
    viewBox={benglePanel ? "0 0 1313 1198" : "0 0 960 852"} preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <clipPath id={screenId}><path d={screen} /></clipPath>
      {!benglePanel && <mask id={wandMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="960" height="852">
        <rect width="960" height="852" fill="white" />
        <path d={de1Tablet.steamWand} fill="black" transform={clearChassis ? `translate(${DE1_CLEAR_TABLET.wandOffset})` : undefined} />
      </mask>}
    </defs>
    <g clipPath={`url(#${screenId})`} mask={benglePanel ? undefined : `url(#${wandMaskId})`}>
      <path fill="#172126" d={screen} />
      <g transform={plot}>
        {preparing ? <g className="de1-tablet-preparation">
          <circle cx="122" cy="62" r="33" fill="#f5b579" fillOpacity="0.12" stroke="#f5b579" strokeOpacity="0.24" />
          <circle className="de1-tablet-heat-ring" cx="122" cy="62" r="29" fill="none" stroke="#f5b579" strokeWidth="3" strokeLinecap="round" strokeDasharray="35 147" />
          <path d="M115 69V50a7 7 0 0 1 14 0v19a10 10 0 1 1-14 0Z" fill="none" stroke="#f8d4ad" strokeWidth="2.8" />
          <path d="M122 57v18" stroke="#f8d4ad" strokeWidth="3" strokeLinecap="round" />
          <text x="122" y="119" fill="#f8d4ad" fontSize="12" fontWeight="700" textAnchor="middle" letterSpacing="1.5">PREPARING</text>
          {[110, 122, 134].map((x) => <circle className="de1-tablet-preparation-dot" key={x} cx={x} cy="136" r="2.5" fill="#f5b579" />)}
        </g> : shot ? <>
          {[26, 66, 106, 146].map((y) => <path key={y} d={`M13 ${y}H231`} stroke="#3f535b" strokeWidth={0.9} />)}
          {series.map(({ key, color, points }) => points && <polyline key={key} data-series={key} points={points}
            fill="none" stroke={color} strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />)}
        </> : <TabletBrewHome photo={photo} machineTitle={machineTitle} tintCase={tintCase} gradientId={`${screenId}-home`} />}
      </g>
    </g>
  </svg>;
}

function formatWeight(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}

function SteamElapsed({ elapsedMs, flowingSince }: SteamTiming) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (flowingSince === null) return;
    let timer: number;
    const tick = () => {
      const current = performance.now();
      setNow(current);
      timer = window.setTimeout(tick, 1000 - (elapsedMs + current - flowingSince) % 1000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [elapsedMs, flowingSince]);
  const seconds = Math.floor((elapsedMs + (flowingSince === null ? 0 : Math.max(0, now - flowingSince))) / 1000);

  return <div className="brew-steam-elapsed">
    <span>Steam elapsed</span>
    <strong role="timer" aria-label="Steam elapsed time">{formatSteamTime(seconds)}</strong>
  </div>;
}

export function BrewStation({ appearance, shot, preparing, bag, profileTitle, action, steamFlowing, steamTiming, label = "Shot station" }: {
  appearance: BrewHomeSettings;
  shot?: ShotProgress;
  preparing?: boolean;
  bag?: Bag;
  profileTitle?: string;
  action?: ReactNode;
  steamFlowing?: boolean;
  steamTiming?: SteamTiming;
  label?: string;
}) {
  const paint = appearance.finish === "custom" ? appearance.caseColor : MACHINE_FINISHES[appearance.finish].color;
  const weight = shot?.weight ?? null;
  const progress = shot?.target && weight !== null ? Math.min(1, Math.max(0, weight / shot.target)) : null;
  const estimatedVolume = shot && weight === null ? estimatedPourVolume(shot.measurements) : 0;
  // The glass can show a pour even when there is no measured progress toward a yield target.
  const cupFill = progress ?? Math.min(1, Math.max(0, (weight ?? estimatedVolume) / VISUAL_CUP_CAPACITY));
  const surface = `translateY(${(1 - cupFill) * 100}%)`;
  const style = {
    "--de1-case": paint,
    "--de1-portafilter": appearance.portafilter === "custom" ? appearance.portafilterColor : HANDLE_FINISHES[appearance.portafilter].color,
    "--de1-group-handle": appearance.groupHandle === "custom" ? appearance.groupHandleColor : HANDLE_FINISHES[appearance.groupHandle].color
  } as CSSProperties;
  const bengle = appearance.model === "bengle";
  const benglePanel = bengle ? appearance.benglePanel : undefined;
  const whiteChassis = bengle || usesWhiteChassis(appearance.finish);
  const photo = benglePanel ? BENGLE_PANELS[benglePanel].photo : appearance.finish === "clear" ? "/de1xl-clear.webp" : whiteChassis ? "/de1xl-white.webp" : "/de1xl.webp";
  const tintCase = !bengle && whiteChassis && appearance.finish !== "white";
  const machineTitle = bengle ? "Decent Bengle" : "Decent DE1";
  const showBagName = appearance.liveBagFields.includes("name");
  const bagDetails = bag ? {
    roaster: bag.roaster,
    bean: bag.bean,
    origin: [bag.region, bag.country].filter(Boolean).join(", "),
    process: bag.process,
    roastLevel: bag.roastLevel,
    roastDate: appearance.liveBagFields.includes("roastDate") ? bagRoastDate(bag.roastDate) : undefined
  } : null;
  const visibleBagDetails = appearance.liveBagFields.flatMap((field) => {
    if (!bagDetails || field === "artwork" || field === "name") return [];
    const value = bagDetails[field]?.trim();
    return value ? [{ field, value }] : [];
  });
  const title = bag ? showBagName ? bagTitle(bag) : "Current bag" : shot ? "No bag selected" : machineTitle;
  return (
    <section className="brew-station" aria-label={label} data-model={appearance.model} data-finish={appearance.finish}
      data-chassis={whiteChassis ? "white" : "black"} data-bengle-panel={benglePanel} data-preparing={preparing || undefined}>
      <header className="brew-station-heading">
        <div className="bag-artwork-row">
          {bag && appearance.liveBagFields.includes("artwork") && <BagArtwork bag={bag} />}
          <div className="brew-station-title">
            <h2 className={bag && !showBagName ? "visually-hidden" : undefined}>{title}</h2>
            {shot?.state === "finishing" ? <span>Finishing shot</span> :
              profileTitle ? <span title={profileTitle}>{profileTitle}</span> : null}
            {visibleBagDetails.length > 0 && <dl className="brew-station-bag-details">
              {visibleBagDetails.map(({ field, value }) => <div key={field}>
                <dt>{LIVE_BAG_FIELDS[field]}</dt>
                <dd>{value}</dd>
              </div>)}
            </dl>}
          </div>
        </div>
        {action}
      </header>
      {steamTiming && <SteamElapsed {...steamTiming} />}
      <div className="de1-scene" style={style} aria-hidden="true">
        <div className="de1-machine-body"><img className="de1-photo" src={photo} alt="" /></div>
        {!bengle && <>
          {tintCase && <div className="de1-case-overlay" />}
          <div className="de1-portafilter" data-material={appearance.portafilter} />
          <div className="de1-group-handle" data-material={appearance.groupHandle} />
        </>}
        <MachineTablet shot={shot} preparing={preparing} photo={photo} machineTitle={machineTitle} tintCase={tintCase}
          benglePanel={benglePanel} whiteChassis={whiteChassis} clearChassis={appearance.finish === "clear"} />
        {preparing && <div className="de1-preparation-glow" />}
        <div className="de1-stream" data-pouring={shot?.pouring || undefined} />
        <div className="de1-cup"><div className="de1-coffee" style={{ transform: surface }} /></div>
        {steamFlowing && <div className="steam-spray"><span /><span /><span /></div>}
      </div>
      {shot && (
        <div className="brew-shot-reading">
          <div className="brew-shot-metrics">
            <div><span>Yield</span><strong>{weight == null ? "—" : formatWeight(weight)}{shot.target !== null && <small> / {formatWeight(shot.target)}</small>} <small>g</small></strong></div>
            <div><span>Elapsed</span><strong>{shot.elapsed === null ? "—" : Math.max(0, Math.round(shot.elapsed))} <small>s</small></strong></div>
          </div>
          {progress !== null && <div className="brew-shot-progress" role="progressbar" aria-label="Shot yield progress"
            aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ transform: `translateX(${(progress - 1) * 100}%)` }} />
          </div>}
          {weight == null && <p className="brew-shot-hint">{estimatedVolume > 0 ? "Cup fill estimated from flow" : "Waiting for scale weight"}</p>}
          {weight != null && shot.target === null && <p className="brew-shot-hint">No target yield set</p>}
        </div>
      )}
    </section>
  );
}
