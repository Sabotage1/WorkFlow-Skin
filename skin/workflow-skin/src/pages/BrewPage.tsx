import { ChevronDown, LayoutGrid, Play, Plus, Workflow as WorkflowIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ComponentProps } from "react";
import type { ProfileRecord, ShotRecord, Workflow } from "../api/types";
import { BrewStation } from "../components/BrewStation";
import { BagArtwork } from "../components/BagArtwork";
import { BagHistory } from "../components/BagHistory";
import { BrewWidgetPicker } from "../components/BrewWidgetPicker";
import { BrewHomeWidget } from "../components/BrewHomeWidget";
import { ProfilePresetGrid } from "../components/ProfilePresetGrid";
import { bagTitle, type Bag } from "../lib/bags";
import { BENGLE_PANELS, HANDLE_FINISHES, MACHINE_FINISHES, isWoodHandle, normalizeBrewHome, withMachineFinish,
  type BenglePanel, type BrewHomeSettings, type HandleFinish, type MachineFinish, type MachineModel } from "../lib/brewHome";
import { BREW_GAUGES, gaugeRangeError } from "../lib/brewGauges";
import { drinkWorkflowStepLabel, drinkWorkflowStepSummary, type DrinkWorkflow } from "../lib/drinkWorkflows";
import { recommendProfiles } from "../lib/recommendations";
import { grindSizeFromShot, previousFiveForBag, shotContext, shotStats } from "../lib/shotStats";
import { selectedProfileIdFromWorkflow } from "../lib/workflowRouting";
import { isProfileShown, visiblePresetSlots, type SkinSettings } from "../state/skinSettings";

const DEFAULT_BREW_RATIO = 2;

function cleanNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

function formatInputNumber(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatRatioValue(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return String(DEFAULT_BREW_RATIO);
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function recipeRatio(dose: number | undefined, targetYield: number | undefined): number {
  return dose && targetYield ? targetYield / dose : DEFAULT_BREW_RATIO;
}

function initialRecipe(workflow: Workflow): { dose: string; yield: string; ratio: string } {
  const contextDose = workflow.context?.targetDoseWeight;
  const contextYield = workflow.context?.targetYield ?? workflow.profile?.target_weight;
  const dose = typeof contextDose === "number" && Number.isFinite(contextDose) ? contextDose : undefined;
  const targetYield = typeof contextYield === "number" && Number.isFinite(contextYield) ? contextYield : undefined;
  const ratio = recipeRatio(dose, targetYield);
  return {
    dose: formatInputNumber(dose),
    yield: formatInputNumber(targetYield ?? (dose ? dose * ratio : undefined)),
    ratio: formatRatioValue(ratio)
  };
}

function bagGuidance(shots: ShotRecord[], bagId: string | undefined) {
  if (!bagId) return null;
  const previousShots = previousFiveForBag(shots, bagId);
  if (!previousShots.length) return null;
  const grind = previousShots.map(grindSizeFromShot).find((value): value is string => Boolean(value?.trim()));
  const doses = previousShots
    .map((shot) => shot.annotations?.actualDoseWeight ?? shotContext(shot)?.targetDoseWeight)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const yields = previousShots
    .map((shot) => shot.annotations?.actualYield ?? shotStats(shot).finalYield ?? shotContext(shot)?.targetYield)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return {
    count: previousShots.length,
    grind,
    dose: average(doses),
    yield: average(yields)
  };
}

function HandlePicker({ label, finish, color, woodOnly, onFinish, onColor }: {
  label: string; finish: HandleFinish; color: string; woodOnly: boolean;
  onFinish: (finish: HandleFinish) => void; onColor: (color: string) => void;
}) {
  return <div className="brew-handle-picker">
    <label>{label}<select value={finish} onChange={(event) => onFinish(event.target.value as HandleFinish)}>
      {Object.entries(HANDLE_FINISHES).filter(([id]) => !woodOnly || isWoodHandle(id as HandleFinish))
        .map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
    </select></label>
    {finish === "custom" && <label>{label} color<input type="color" value={color} onChange={(event) => onColor(event.target.value)} /></label>}
  </div>;
}

export function BrewPage({
  workflow,
  profiles,
  bags,
  shots,
  settings,
  gaugeModel,
  drinkWorkflows = [],
  selectedDrinkWorkflowId,
  drinkWorkflowBusy = false,
  onApplyProfile,
  onSelectDrinkWorkflow = () => undefined,
  onActivateDrinkWorkflow = () => undefined,
  onEditSlot,
  onUpdateRecipe,
  onSelectBag,
  bagHistory,
  onSaveHome,
  onOpenShot
}: {
  workflow: Workflow;
  profiles: ProfileRecord[];
  bags: Bag[];
  shots: ShotRecord[];
  settings: SkinSettings;
  gaugeModel?: MachineModel;
  drinkWorkflows?: DrinkWorkflow[];
  selectedDrinkWorkflowId?: string;
  drinkWorkflowBusy?: boolean;
  onApplyProfile: (profile: ProfileRecord) => void;
  onSelectDrinkWorkflow?: (workflow: DrinkWorkflow) => void;
  onActivateDrinkWorkflow?: (workflow: DrinkWorkflow) => void;
  onEditSlot: (index: number) => void;
  onUpdateRecipe?: (recipe: { dose?: number; yield?: number }) => Promise<void> | void;
  onSelectBag?: (bagId: string) => void;
  bagHistory?: Omit<ComponentProps<typeof BagHistory>, "bag" | "openShot">;
  onSaveHome?: (home: BrewHomeSettings) => Promise<void>;
  onOpenShot?: (shot: ShotRecord) => void;
}) {
  const selectedBag = bags.find((bag) => bag.id === workflow.context?.beanBatchId);
  const selectedProfileId = selectedProfileIdFromWorkflow(workflow, profiles);
  const shownProfiles = profiles.filter((profile) => isProfileShown(settings, profile.id));
  const slots = visiblePresetSlots(settings);
  const selectedDrinkWorkflow = drinkWorkflows.find((workflow) => workflow.id === selectedDrinkWorkflowId);
  const guidance = useMemo(() => bagGuidance(shots, selectedBag?.id), [shots, selectedBag?.id]);
  const [recipeDraft, setRecipeDraft] = useState<(ReturnType<typeof initialRecipe> & { profileId?: string }) | null>(null);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [editingPresets, setEditingPresets] = useState(false);
  const [showBagHistory, setShowBagHistory] = useState(false);
  const bagSelectId = useId();
  const bagHistoryId = useId();
  const historyOpen = Boolean(selectedBag && showBagHistory);
  const [homeDraft, setHomeDraft] = useState<BrewHomeSettings | null>(null);
  const [homeEditor, setHomeEditor] = useState<"machine" | "widgets">("machine");
  const homeEditorHeading = useRef<HTMLHeadingElement>(null);
  const homeEditorTrigger = useRef<HTMLButtonElement>(null);
  const activeHomeEditor = homeDraft ? homeEditor : null;
  const [homeError, setHomeError] = useState<string | null>(null);
  const [savingHome, setSavingHome] = useState(false);
  const home = settings.brewHome ?? normalizeBrewHome(undefined);
  const widgetModel = gaugeModel ?? (homeDraft ?? home).model;
  const latestShot = shots[0];
  const latestStats = latestShot ? shotStats(latestShot) : null;
  const latestExtraction = home.widgets.includes("extraction") ? shots.find((shot) =>
    Number.isFinite(shot.annotations?.drinkTds) || Number.isFinite(shot.annotations?.drinkEy)) : undefined;
  const weeklyShots = home.widgets.includes("shot-activity") ? shots.filter((shot) => {
    const age = Date.now() - Date.parse(shot.timestamp);
    return age >= 0 && age <= 7 * 24 * 60 * 60 * 1000;
  }).length : 0;
  const savedRecipe = initialRecipe(workflow);
  const recipe = recipeDraft?.profileId === selectedProfileId && recipeDraft ? recipeDraft : savedRecipe;
  const { dose: doseText, yield: yieldText, ratio: ratioText } = recipe;
  const recommendations = recommendProfiles({
    profiles: shownProfiles,
    shots,
    selectedBag,
    bags,
    preferredEy: [settings.preferredEyMin ?? 18, settings.preferredEyMax ?? 23]
  });

  useEffect(() => { setRecipeDraft(null); }, [selectedProfileId]);

  useEffect(() => {
    if (!activeHomeEditor) {
      homeEditorTrigger.current?.focus();
      homeEditorTrigger.current = null;
      return;
    }
    const heading = homeEditorHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({
      block: "start",
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth"
    });
  }, [activeHomeEditor]);

  const updateDose = (value: string) => {
    const dose = cleanNumber(value);
    const ratio = cleanNumber(ratioText);
    const yieldValue = dose !== undefined && ratio !== undefined ? formatInputNumber(dose * ratio) : yieldText;
    setRecipeDraft({ profileId: selectedProfileId, dose: value, yield: yieldValue, ratio: ratioText });
  };

  const updateRatio = (value: string) => {
    const dose = cleanNumber(doseText);
    const ratio = cleanNumber(value);
    const yieldValue = dose !== undefined && ratio !== undefined ? formatInputNumber(dose * ratio) : yieldText;
    setRecipeDraft({ profileId: selectedProfileId, dose: doseText, yield: yieldValue, ratio: value });
  };

  const updateYield = (value: string) => {
    const dose = cleanNumber(doseText);
    const targetYield = cleanNumber(value);
    const ratio = dose && targetYield !== undefined ? formatRatioValue(targetYield / dose) : ratioText;
    setRecipeDraft({ profileId: selectedProfileId, dose: doseText, yield: value, ratio });
  };

  const openHomeEditor = (editor: typeof homeEditor, trigger: HTMLButtonElement) => {
    homeEditorTrigger.current = trigger;
    setHomeError(null);
    setHomeEditor(editor);
    setHomeDraft(homeDraft && homeEditor === editor ? null : homeDraft ?? normalizeBrewHome(home, widgetModel));
  };

  const saveHome = async () => {
    if (!homeDraft || !onSaveHome) return;
    for (const id of homeDraft.liveWidgets) {
      const range = homeDraft.gaugeRanges[id];
      const error = range && gaugeRangeError(id, range, widgetModel);
      if (error) {
        setHomeEditor("widgets");
        setHomeError(`Check the ${BREW_GAUGES[id].label.toLowerCase()} range and zones. ${error}`);
        return;
      }
    }
    setHomeError(null);
    setSavingHome(true);
    try { await onSaveHome(normalizeBrewHome(homeDraft, widgetModel)); setHomeDraft(null); }
    catch { /* Keep the draft open so the user can retry. */ }
    finally { setSavingHome(false); }
  };

  return (
    <div className="brew-home">
      <fieldset className="brew-home-controls" disabled={savingRecipe}>
        <section className="brew-home-presets" aria-label="Presets">
          <div className="brew-home-section-heading">
            <h2>Presets</h2>
            <button type="button" className="ghost-button compact-button" aria-expanded={editingPresets}
              onClick={() => setEditingPresets((open) => !open)}>{editingPresets ? "Done editing" : "Edit presets"}</button>
          </div>
          <ProfilePresetGrid slots={slots} profiles={profiles} drinkWorkflows={drinkWorkflows}
            selectedProfileId={selectedProfileId} selectedDrinkWorkflowId={selectedDrinkWorkflowId}
            onApply={onApplyProfile} onSelectDrinkWorkflow={onSelectDrinkWorkflow} onEditSlot={onEditSlot} editing={editingPresets} />
          {selectedDrinkWorkflow && (
            <div className="workflow-preset-activation">
              <div className="workflow-preset-activation-copy">
                <WorkflowIcon size={20} />
                <span>
                  <strong>{selectedDrinkWorkflow.name}</strong>
                  <small>{selectedDrinkWorkflow.steps.map((step) => `${drinkWorkflowStepLabel(step)}: ${drinkWorkflowStepSummary(step)}`).join(" / ")}</small>
                </span>
              </div>
              <button type="button" className="activate-workflow-button" disabled={drinkWorkflowBusy}
                onClick={() => onActivateDrinkWorkflow(selectedDrinkWorkflow)}>
                <Play size={18} /> Activate Work Flow
              </button>
            </div>
          )}
        </section>
        <section className="brew-home-recipe" aria-label="Next shot">
          <div className="bag-artwork-row">
            {selectedBag && <BagArtwork bag={selectedBag} />}
            <div className="settings-field compact-field">
              <div className="brew-current-bag-heading">
                <label htmlFor={bagSelectId}>Current bag</label>
                {bagHistory && <button type="button" className="ghost-button compact-button"
                  disabled={!selectedBag} aria-expanded={historyOpen} aria-controls={historyOpen ? bagHistoryId : undefined}
                  onClick={() => setShowBagHistory((open) => !open)}>
                  Bag history
                </button>}
              </div>
              <select id={bagSelectId} value={selectedBag?.id ?? ""} onChange={(event) => onSelectBag?.(event.target.value)}>
                <option value="">No bag selected</option>
                {bags.map((bag) => <option key={bag.id} value={bag.id}>{bagTitle(bag)}</option>)}
              </select>
            </div>
          </div>
          {bagHistory && historyOpen && selectedBag && (
            <div id={bagHistoryId}>
              <BagHistory key={selectedBag.id} bag={selectedBag} {...bagHistory} openShot={onOpenShot} />
            </div>
          )}
          <details className="brew-recipe-editor">
            <summary aria-label="Edit recipe">
              <span>Recipe</span><strong>{savedRecipe.dose || "—"} g in → {savedRecipe.yield || "—"} g out</strong>
              <small>1:{savedRecipe.ratio}</small><ChevronDown size={16} aria-hidden="true" />
            </summary>
            <div className="brew-recipe-fields">
              <label>Dose<input aria-label="Dose" inputMode="decimal" value={doseText} onChange={(event) => updateDose(event.target.value)} /></label>
              <label>Yield<input aria-label="Yield" inputMode="decimal" value={yieldText} onChange={(event) => updateYield(event.target.value)} /></label>
              <label>Ratio<input aria-label="Ratio" type="number" min={0.1} step={0.1} inputMode="decimal"
                value={ratioText} onChange={(event) => updateRatio(event.target.value)} /></label>
              <button type="button" className="ghost-button compact-button" onClick={async () => {
                setSavingRecipe(true);
                try {
                  await onUpdateRecipe?.({ dose: cleanNumber(doseText), yield: cleanNumber(yieldText) });
                  setRecipeDraft(null);
                } catch { /* The save handler displays the error. */ }
                finally { setSavingRecipe(false); }
              }}>{savingRecipe ? "Saving recipe…" : "Save recipe"}</button>
            </div>
          </details>
        </section>
      </fieldset>
      <div className="brew-visual-column">
        <BrewStation appearance={homeDraft ?? home}
          profileTitle={slots.some((slot) => selectedProfileId && slot.profileId === selectedProfileId) ? undefined : workflow.profile?.title}
          action={onSaveHome && <div className="brew-home-actions">
            <button type="button" className="ghost-button compact-button brew-customize-trigger"
              aria-expanded={Boolean(homeDraft) && homeEditor === "machine"} aria-controls={homeDraft ? "brew-customization" : undefined}
              onClick={(event) => openHomeEditor("machine", event.currentTarget)} disabled={savingHome}>
              <LayoutGrid size={16} aria-hidden="true" /> Customize home
            </button>
            <button type="button" className="ghost-button compact-button brew-customize-trigger"
              aria-expanded={Boolean(homeDraft) && homeEditor === "widgets"} aria-controls={homeDraft ? "brew-customization" : undefined}
              onClick={(event) => openHomeEditor("widgets", event.currentTarget)} disabled={savingHome}>
              <Plus size={16} aria-hidden="true" /> Widgets
            </button>
          </div>} />
        {onSaveHome && homeDraft && <fieldset id="brew-customization" className="brew-customization-editor"
          aria-labelledby="brew-customization-title" disabled={savingHome}>
          <h2 id="brew-customization-title" className="brew-customization-title" ref={homeEditorHeading} tabIndex={-1}>
            {homeEditor === "machine" ? "Customize home" : "Widget settings"}
          </h2>
          {homeEditor === "machine" ? <div className="brew-home-finish">
            <label>Machine model
              <select value={homeDraft.model} onChange={(event) => setHomeDraft({ ...homeDraft, model: event.target.value === "bengle" ? "bengle" : "de1" })}>
                <option value="de1">Decent DE1</option>
                <option value="bengle">Decent Bengle</option>
              </select>
            </label>
            {homeDraft.model === "bengle" ? <label>Bengle panels
              <select value={homeDraft.benglePanel} onChange={(event) => setHomeDraft({ ...homeDraft, benglePanel: event.target.value as BenglePanel })}>
                {Object.entries(BENGLE_PANELS).map(([id, panel]) => <option key={id} value={id}>{panel.label}</option>)}
              </select>
            </label> : <>
              <label>Machine finish
                <select value={homeDraft.finish} onChange={(event) => setHomeDraft(withMachineFinish(homeDraft, event.target.value as MachineFinish))}>
                  {Object.entries(MACHINE_FINISHES).map(([id, finish]) => <option key={id} value={id}>{finish.label}</option>)}
                </select>
              </label>
              {homeDraft.finish === "custom" && <label>Case color
                <input type="color" value={homeDraft.caseColor} onChange={(event) => setHomeDraft({ ...homeDraft, caseColor: event.target.value })} />
              </label>}
              <HandlePicker woodOnly={homeDraft.finish === "white"} label="Portafilter handle" finish={homeDraft.portafilter} color={homeDraft.portafilterColor}
                onFinish={(portafilter) => setHomeDraft({ ...homeDraft, portafilter })}
                onColor={(portafilterColor) => setHomeDraft({ ...homeDraft, portafilterColor })} />
              <HandlePicker woodOnly={homeDraft.finish === "white"} label="Group-head handle" finish={homeDraft.groupHandle} color={homeDraft.groupHandleColor}
                onFinish={(groupHandle) => setHomeDraft({ ...homeDraft, groupHandle })}
                onColor={(groupHandleColor) => setHomeDraft({ ...homeDraft, groupHandleColor })} />
            </>}
          </div> : <BrewWidgetPicker home={homeDraft} model={widgetModel} onChange={(next) => { setHomeError(null); setHomeDraft(next); }} />}
          {homeError && <p className="brew-gauge-error" role="alert">{homeError}</p>}
          <div className="recipe-actions">
            <button type="button" className="ghost-button" onClick={() => setHomeDraft(null)}>Cancel</button>
            <button type="button" className="primary-button" onClick={() => void saveHome()}>{savingHome ? "Saving…" : "Save home"}</button>
          </div>
        </fieldset>}
      </div>
      {!!home.widgets.length && <div className="brew-widgets" aria-label="Home widgets">
        {home.widgets.map((widget) => <BrewHomeWidget key={widget} widget={widget}
          data={{ guidance, recommendations, latestShot, latestStats, selectedBag, weeklyShots, latestExtraction }}
          selectedProfileId={selectedProfileId} onApplyProfile={onApplyProfile} onOpenShot={onOpenShot} />)}
      </div>}
    </div>
  );
}
