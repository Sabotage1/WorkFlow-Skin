import { ChevronDown, LayoutGrid, Move, Play, Plus, Workflow as WorkflowIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ComponentProps } from "react";
import type { ProfileRecord, ShotRecord, Workflow } from "../api/types";
import { BrewStation } from "../components/BrewStation";
import { BagPicker } from "../components/BagPicker";
import { BagHistory } from "../components/BagHistory";
import { BrewWidgetPicker } from "../components/BrewWidgetPicker";
import { BrewHomeWidget } from "../components/BrewHomeWidget";
import { BrewMainArea } from "../components/BrewMainArea";
import { BrewGaugeRow } from "../components/BrewGaugeRow";
import { BrewWidgetGrid } from "../components/BrewWidgetGrid";
import { ProfilePresetGrid } from "../components/ProfilePresetGrid";
import type { Combo } from "../lib/combos";
import type { Bag } from "../lib/bags";
import { BENGLE_PANELS, BREW_MAIN_CARDS, DEFAULT_BREW_MAIN_LAYOUT, HANDLE_FINISHES, HOME_WIDGETS, MACHINE_FINISHES,
  isHomeWidget, isWoodHandle, normalizeBrewHome, withMachineFinish,
  type BenglePanel, type BrewHomeSettings, type BrewMainCard, type HandleFinish, type HomeWidget, type MachineFinish, type MachineModel } from "../lib/brewHome";
import { BREW_GAUGES, gaugeRangeError } from "../lib/brewGauges";
import { drinkWorkflowStepLabel, drinkWorkflowStepSummary, type DrinkWorkflow } from "../lib/drinkWorkflows";
import { recommendProfiles } from "../lib/recommendations";
import { grindSizeFromShot, previousFiveForBag, shotContext, shotStats } from "../lib/shotStats";
import { brewTemperature } from "../lib/profileWorkflow";
import { selectedProfileIdFromWorkflow } from "../lib/workflowRouting";
import { useShotDurations } from "../lib/shotDuration";
import { HOME_WIDGET_SIZES } from "../lib/widgetLayout";
import { isProfileShown, startupPresetForSettings, visiblePresetSlots, type SkinSettings } from "../state/skinSettings";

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

function initialRecipe(workflow: Workflow): { dose: string; yield: string; ratio: string; temperature: string } {
  const contextDose = workflow.context?.targetDoseWeight;
  const contextYield = workflow.context?.targetYield ?? workflow.profile?.target_weight;
  const dose = typeof contextDose === "number" && Number.isFinite(contextDose) ? contextDose : undefined;
  const targetYield = typeof contextYield === "number" && Number.isFinite(contextYield) ? contextYield : undefined;
  const ratio = recipeRatio(dose, targetYield);
  return {
    dose: formatInputNumber(dose),
    yield: formatInputNumber(targetYield ?? (dose ? dose * ratio : undefined)),
    ratio: formatRatioValue(ratio),
    temperature: formatInputNumber(brewTemperature(workflow.profile))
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
  steamFlowing,
  gaugeModel,
  drinkWorkflows = [],
  selectedDrinkWorkflowId,
  selectedComboId,
  drinkWorkflowBusy = false,
  applyingCombo = false,
  onApplyProfile,
  onSelectDrinkWorkflow = () => undefined,
  onActivateDrinkWorkflow = () => undefined,
  onSelectCombo,
  onToggleStartupPreset,
  startupPresetSaving = false,
  onEditSlot,
  onUpdateRecipe,
  onSelectBag,
  grindSetting,
  bagHistory,
  loadShot,
  onSaveHome,
  onHomeEditorError,
  onOpenShot
}: {
  workflow: Workflow;
  profiles: ProfileRecord[];
  bags: Bag[];
  shots: ShotRecord[];
  settings: SkinSettings;
  steamFlowing?: boolean;
  gaugeModel?: MachineModel;
  drinkWorkflows?: DrinkWorkflow[];
  selectedDrinkWorkflowId?: string;
  selectedComboId?: string;
  drinkWorkflowBusy?: boolean;
  applyingCombo?: boolean;
  onApplyProfile: (profile: ProfileRecord) => void;
  onSelectDrinkWorkflow?: (workflow: DrinkWorkflow) => void;
  onActivateDrinkWorkflow?: (workflow: DrinkWorkflow) => void;
  onSelectCombo?: (combo: Combo) => void;
  onToggleStartupPreset?: (index: number) => void;
  startupPresetSaving?: boolean;
  onEditSlot: (index: number) => void;
  onUpdateRecipe?: (recipe: { dose?: number; yield?: number; temperature?: number }) => Promise<void> | void;
  onSelectBag?: (bagId: string) => Promise<void> | void;
  grindSetting?: { value: string; onChange: (grind: string) => void };
  bagHistory?: Omit<ComponentProps<typeof BagHistory>, "bag" | "openShot">;
  loadShot?: (id: string) => Promise<ShotRecord>;
  onSaveHome?: (home: BrewHomeSettings) => Promise<void>;
  onHomeEditorError?: (message: string | null) => void;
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
  const bagHistoryId = useId();
  const historyOpen = Boolean(selectedBag && showBagHistory);
  const [homeDraft, setHomeDraft] = useState<BrewHomeSettings | null>(null);
  const [homeEditor, setHomeEditor] = useState<"machine" | "widgets" | "layout">("machine");
  const [layoutKind, setLayoutKind] = useState<"main" | "home" | "live">("main");
  const homeEditorHeading = useRef<HTMLHeadingElement>(null);
  const homeEditorTrigger = useRef<HTMLButtonElement>(null);
  const arrangeTrigger = useRef<HTMLButtonElement>(null);
  const activeHomeEditor = homeDraft ? homeEditor : null;
  const [savingHome, setSavingHome] = useState(false);
  const home = settings.brewHome ?? normalizeBrewHome(undefined);
  const layoutHome = activeHomeEditor === "layout" && homeDraft ? homeDraft : home;
  const storedMain = layoutHome.mainLayout ?? DEFAULT_BREW_MAIN_LAYOUT;
  const isVisibleCard = (id: BrewMainCard) => !isHomeWidget(id) || layoutHome.widgets.includes(id);
  const mainLayout = { left: storedMain.left.filter(isVisibleCard), right: storedMain.right.filter(isVisibleCard) };
  const mainCards = [...mainLayout.left, ...mainLayout.right];
  const dockedGuidance = mainCards.includes("current-bag") && !mainCards.includes("bag-guide") &&
    layoutHome.widgets.includes("bag-guide") && layoutHome.bagGuidanceDocked !== false;
  const gridWidgets = layoutHome.widgets.filter((widget) => !mainCards.includes(widget) && (widget !== "bag-guide" || !dockedGuidance));
  const arrangingMain = activeHomeEditor === "layout" && layoutKind === "main";
  const fullWidthCards = (layoutHome.fullWidthCards ?? []).filter((card) => mainCards.includes(card));
  const isFullWidth = (card: BrewMainCard) => !arrangingMain && fullWidthCards.includes(card);
  const widgetModel = gaugeModel ?? (homeDraft ?? home).model;
  const latestShot = shots[0];
  const latestDurations = useShotDurations(latestShot && layoutHome.widgets.includes("last-shot") ? [latestShot] : [], loadShot);
  const latestShotStats = latestShot ? shotStats(latestShot) : null;
  const latestStats = latestShot && latestShotStats ? {
    ...latestShotStats, durationSeconds: latestShotStats.durationSeconds ?? latestDurations[latestShot.id] ?? null
  } : null;
  const latestExtraction = layoutHome.widgets.includes("extraction") ? shots.find((shot) =>
    Number.isFinite(shot.annotations?.drinkTds) || Number.isFinite(shot.annotations?.drinkEy)) : undefined;
  const weeklyShots = layoutHome.widgets.includes("shot-activity") ? shots.filter((shot) => {
    const age = Date.now() - Date.parse(shot.timestamp);
    return age >= 0 && age <= 7 * 24 * 60 * 60 * 1000;
  }).length : 0;
  const savedRecipe = initialRecipe(workflow);
  const recipe = recipeDraft?.profileId === selectedProfileId && recipeDraft ? recipeDraft : savedRecipe;
  const { dose: doseText, yield: yieldText, ratio: ratioText, temperature: temperatureText } = recipe;
  const recommendations = recommendProfiles({
    profiles: shownProfiles,
    shots,
    selectedBag,
    bags,
    preferredEy: [settings.preferredEyMin ?? 18, settings.preferredEyMax ?? 23]
  });

  useEffect(() => { setRecipeDraft(null); }, [selectedProfileId, savedRecipe.dose, savedRecipe.yield, savedRecipe.temperature]);

  useEffect(() => {
    if (!activeHomeEditor) {
      const trigger = homeEditorTrigger.current;
      if (trigger) (trigger.isConnected ? trigger : arrangeTrigger.current)?.focus();
      homeEditorTrigger.current = null;
      return;
    }
    const heading = homeEditorHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({
      block: "start",
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth"
    });
  }, [activeHomeEditor, layoutKind]);

  const updateDose = (value: string) => {
    const dose = cleanNumber(value);
    const ratio = cleanNumber(ratioText);
    const yieldValue = dose !== undefined && ratio !== undefined ? formatInputNumber(dose * ratio) : yieldText;
    setRecipeDraft({ ...recipe, profileId: selectedProfileId, dose: value, yield: yieldValue, ratio: ratioText });
  };

  const updateRatio = (value: string) => {
    const dose = cleanNumber(doseText);
    const ratio = cleanNumber(value);
    const yieldValue = dose !== undefined && ratio !== undefined ? formatInputNumber(dose * ratio) : yieldText;
    setRecipeDraft({ ...recipe, profileId: selectedProfileId, dose: doseText, yield: yieldValue, ratio: value });
  };

  const updateYield = (value: string) => {
    const dose = cleanNumber(doseText);
    const targetYield = cleanNumber(value);
    const ratio = dose && targetYield !== undefined ? formatRatioValue(targetYield / dose) : ratioText;
    setRecipeDraft({ ...recipe, profileId: selectedProfileId, dose: doseText, yield: value, ratio });
  };

  const openHomeEditor = (editor: typeof homeEditor, trigger: HTMLButtonElement) => {
    homeEditorTrigger.current = trigger;
    onHomeEditorError?.(null);
    setHomeEditor(editor);
    if (editor === "layout") setLayoutKind("main");
    setHomeDraft(homeDraft && homeEditor === editor ? null : homeDraft ?? normalizeBrewHome(home, widgetModel));
  };

  const saveHome = async () => {
    if (!homeDraft || !onSaveHome) return;
    for (const id of homeDraft.liveWidgets) {
      const range = homeDraft.gaugeRanges[id];
      const error = range && gaugeRangeError(id, range, widgetModel);
      if (error) {
        setHomeEditor("widgets");
        onHomeEditorError?.(`Check the ${BREW_GAUGES[id].label.toLowerCase()} range and zones. ${error}`);
        return;
      }
    }
    onHomeEditorError?.(null);
    setSavingHome(true);
    try { await onSaveHome(normalizeBrewHome(homeDraft, widgetModel)); setHomeDraft(null); }
    catch { /* Keep the draft open so the user can retry. */ }
    finally { setSavingHome(false); }
  };

  const renderWidget = (widget: HomeWidget, editing = false, docked = false) => <BrewHomeWidget widget={widget} docked={docked}
    data={{ guidance, recommendations, latestShot, latestStats, selectedBag, weeklyShots, latestExtraction }}
    selectedProfileId={selectedProfileId} onApplyProfile={editing ? undefined : onApplyProfile}
    onOpenShot={editing ? undefined : onOpenShot} />;

  function changeMainCard(card: BrewMainCard, added: boolean) {
    setHomeDraft((current) => {
      if (!current) return current;
      const layout = current.mainLayout ?? DEFAULT_BREW_MAIN_LAYOUT;
      const left = layout.left.filter((id) => id !== card);
      const right = layout.right.filter((id) => id !== card);
      if (added) left.push(card);
      const widgets = isHomeWidget(card)
        ? added ? [...new Set([...current.widgets, card])] : current.widgets.filter((id) => id !== card)
        : current.widgets;
      const fullWidthCards = current.fullWidthCards?.filter((id) => id !== card);
      return { ...current, mainLayout: { left, right }, widgets, fullWidthCards };
    });
  }

  function toggleFullWidth(card: BrewMainCard) {
    setHomeDraft((current) => {
      if (!current) return current;
      const cards = current.fullWidthCards ?? [];
      return { ...current, fullWidthCards: cards.includes(card) ? cards.filter((id) => id !== card) : [...cards, card] };
    });
  }
  const editorActions = <div className="recipe-actions">
    <button type="button" className="ghost-button" onClick={() => { onHomeEditorError?.(null); setHomeDraft(null); }}>Cancel</button>
    <button type="button" className="primary-button" onClick={() => void saveHome()}>{savingHome ? "Saving…" : "Save home"}</button>
  </div>;

  const homeActions = onSaveHome && <div className="brew-home-actions">
    <button type="button" className="ghost-button compact-button brew-customize-trigger brew-appearance-trigger"
      aria-label="Customize home" title="Customize home"
      aria-expanded={Boolean(homeDraft) && homeEditor === "machine"} aria-controls={homeDraft ? "brew-customization" : undefined}
      onClick={(event) => openHomeEditor("machine", event.currentTarget)} disabled={savingHome}>
      <LayoutGrid size={16} aria-hidden="true" /> <span>Customize <span>home</span></span>
    </button>
    <button type="button" className="ghost-button compact-button brew-customize-trigger"
      aria-expanded={Boolean(homeDraft) && homeEditor === "widgets"} aria-controls={homeDraft ? "brew-customization" : undefined}
      onClick={(event) => openHomeEditor("widgets", event.currentTarget)} disabled={savingHome}>
      <Plus size={16} aria-hidden="true" /> Widgets
    </button>
    <button type="button" className="ghost-button compact-button brew-customize-trigger brew-arrange-trigger"
      ref={arrangeTrigger}
      aria-label="Arrange widgets" title="Arrange widgets" aria-expanded={activeHomeEditor === "layout"}
      aria-controls={activeHomeEditor === "layout" ? "brew-customization" : undefined}
      onClick={(event) => openHomeEditor("layout", event.currentTarget)} disabled={savingHome}>
      <Move size={16} aria-hidden="true" /> <span>Arrange</span>
    </button>
  </div>;

  const presetsCard = <fieldset className="brew-home-controls" disabled={savingRecipe || applyingCombo}>
    <section className="brew-home-presets" aria-label="Presets">
      <div className="brew-home-section-heading">
        <h2>Presets</h2>
        <button type="button" className="ghost-button compact-button" aria-expanded={editingPresets}
          onClick={() => setEditingPresets((open) => !open)}>{editingPresets ? "Done editing" : "Edit presets"}</button>
      </div>
      <ProfilePresetGrid slots={slots} profiles={profiles} drinkWorkflows={drinkWorkflows} combos={settings.combos}
        selectedProfileId={selectedProfileId} selectedDrinkWorkflowId={selectedDrinkWorkflowId}
        selectedComboId={selectedComboId} onSelectCombo={onSelectCombo}
        startupPresetIndex={startupPresetForSettings(settings)?.slotIndex} startupPresetSaving={startupPresetSaving}
        onToggleStartupPreset={onToggleStartupPreset}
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
  </fieldset>;

  const doseField = <label>Dose<input aria-label="Dose" inputMode="decimal" value={doseText} onChange={(event) => updateDose(event.target.value)} /></label>;
  const yieldField = <label>Yield<input aria-label="Yield" inputMode="decimal" value={yieldText} onChange={(event) => updateYield(event.target.value)} /></label>;
  const ratioField = <label>Ratio<input aria-label="Ratio" type="number" min={0.1} step={0.1} inputMode="decimal"
    value={ratioText} onChange={(event) => updateRatio(event.target.value)} /></label>;
  const temperatureField = savedRecipe.temperature && <label>Temp °C
    <input aria-label="Temperature" inputMode="decimal" value={temperatureText}
      onChange={(event) => setRecipeDraft({ ...recipe, profileId: selectedProfileId, temperature: event.target.value })} />
  </label>;
  const recipeChanged = cleanNumber(doseText) !== cleanNumber(savedRecipe.dose) ||
    cleanNumber(yieldText) !== cleanNumber(savedRecipe.yield) ||
    cleanNumber(temperatureText) !== cleanNumber(savedRecipe.temperature);
  const saveRecipe = async () => {
    setSavingRecipe(true);
    try {
      const temperature = cleanNumber(temperatureText);
      if (savedRecipe.temperature && temperatureText !== savedRecipe.temperature && temperature === undefined) {
        onHomeEditorError?.("Enter a brew temperature from 20 to 105 °C.");
        return;
      }
      await onUpdateRecipe?.({ dose: cleanNumber(doseText), yield: cleanNumber(yieldText), temperature });
      setRecipeDraft(null);
    } catch { /* The save handler displays the error. */ }
    finally { setSavingRecipe(false); }
  };

  const recipeCard = <fieldset className="brew-home-controls" disabled={savingRecipe || applyingCombo}>
    <section className="brew-home-recipe" aria-label="Next shot">
      {isFullWidth("recipe") ? <form className="brew-recipe-inline" aria-label="Recipe" noValidate
        onSubmit={(event) => { event.preventDefault(); if (recipeChanged) void saveRecipe(); }}>
        {doseField}{ratioField}{yieldField}{temperatureField}
        {recipeChanged && <button type="submit" className="primary-button">{savingRecipe ? "Saving recipe…" : "Save recipe"}</button>}
      </form> : <details className="brew-recipe-editor">
        <summary aria-label="Edit recipe">
          <span>Recipe</span><strong>{savedRecipe.dose || "—"} g in → {savedRecipe.yield || "—"} g out</strong>
          <small>1:{savedRecipe.ratio}</small><ChevronDown size={16} aria-hidden="true" />
        </summary>
        <div className="brew-recipe-fields">
          {doseField}{yieldField}{ratioField}{temperatureField}
          <button type="button" className="ghost-button compact-button" onClick={() => void saveRecipe()}>{savingRecipe ? "Saving recipe…" : "Save recipe"}</button>
        </div>
      </details>}
    </section>
  </fieldset>;

  const machineCard = <BrewStation appearance={homeDraft ?? home} steamFlowing={steamFlowing}
    profileTitle={slots.some((slot) => selectedProfileId && slot.profileId === selectedProfileId) ? undefined : workflow.profile?.title}
    action={arrangingMain ? undefined : homeActions} />;

  const bagCard = <section className="brew-home-bag" aria-label="Current bag">
    {!(isFullWidth("current-bag") && selectedBag) && <span className="brew-current-bag-label">Current bag</span>}
    <div className="brew-current-bag-selection">
      <BagPicker bags={bags} value={selectedBag?.id ?? ""} label="Current bag" showRoaster={isFullWidth("current-bag")} onSelect={onSelectBag} />
      {bagHistory && <button type="button" className="ghost-button compact-button" aria-label="Bag history"
        disabled={!selectedBag} aria-expanded={historyOpen} aria-controls={historyOpen ? bagHistoryId : undefined}
        onClick={() => setShowBagHistory((open) => !open)}>
        History
      </button>}
      {grindSetting && <label className="brew-current-grind">
        Grind
        <input
          key={JSON.stringify([selectedBag?.id, selectedProfileId, grindSetting.value])}
          aria-label="Current grind"
          defaultValue={grindSetting.value}
          disabled={applyingCombo}
          maxLength={80}
          onBlur={(event) => {
            const grind = event.currentTarget.value.trim();
            if (grind !== grindSetting.value) grindSetting.onChange(grind);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </label>}
    </div>
    {dockedGuidance && renderWidget("bag-guide", false, true)}
    {bagHistory && historyOpen && selectedBag && <div id={bagHistoryId}>
      <BagHistory key={selectedBag.id} bag={selectedBag} {...bagHistory} openShot={onOpenShot} />
    </div>}
  </section>;

  const builtInCards = { presets: presetsCard, recipe: recipeCard, machine: machineCard, "current-bag": bagCard };
  const renderMainCard = (card: BrewMainCard) => isHomeWidget(card) ? renderWidget(card, arrangingMain) : builtInCards[card];
  const columnLayout = {
    left: mainLayout.left.filter((card) => !isFullWidth(card)),
    right: mainLayout.right.filter((card) => !isFullWidth(card))
  };
  const mainArea = <BrewMainArea layout={columnLayout} renderCard={renderMainCard}
    fullWidthCards={fullWidthCards} onToggleFullWidth={arrangingMain ? toggleFullWidth : undefined}
    onChange={arrangingMain ? (layout) => setHomeDraft((current) => current && { ...current, mainLayout: layout }) : undefined}
    onRemove={arrangingMain ? (card) => changeMainCard(card, false) : undefined} />;
  const availableMainCards = (Object.keys(BREW_MAIN_CARDS) as BrewMainCard[]).filter((card) => !mainCards.includes(card));

  return <div className="brew-home">
    {!mainCards.includes("machine") && !arrangingMain && homeActions}
    {!arrangingMain && fullWidthCards.length > 0 && <div className="brew-full-width">
      {fullWidthCards.map((card) => <div key={card} data-full-width-card={card}>{renderMainCard(card)}</div>)}
    </div>}
    {!arrangingMain && mainArea}
    {onSaveHome && homeDraft && homeEditor !== "layout" && <fieldset id="brew-customization" className="brew-customization-editor brew-customization"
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
      </div> : <BrewWidgetPicker home={homeDraft} model={widgetModel} onChange={(next) => { onHomeEditorError?.(null); setHomeDraft(next); }} />}
      {editorActions}
    </fieldset>}
    {homeDraft && homeEditor === "layout" && <fieldset id="brew-customization" className="brew-customization-editor brew-widgets brew-widget-layout-editor"
      aria-labelledby="brew-customization-title" disabled={savingHome}>
      <h2 id="brew-customization-title" className="brew-customization-title" tabIndex={-1} ref={homeEditorHeading}>Arrange widgets</h2>
      <div className="brew-widget-layout-choices" role="group" aria-label="Widget layout">
        <button type="button" className="ghost-button compact-button" aria-pressed={layoutKind === "main"}
          onClick={() => setLayoutKind("main")}>Main area</button>
        <button type="button" className="ghost-button compact-button" aria-pressed={layoutKind === "home"}
          onClick={() => setLayoutKind("home")}>Home widgets</button>
        <button type="button" className="ghost-button compact-button" aria-pressed={layoutKind === "live"}
          onClick={() => setLayoutKind("live")}>Pinned while brewing</button>
      </div>
      {layoutKind === "main" && <>
        <div className="brew-main-tools">
          <p className="muted">Drag the handles to move cards between columns. Full width cards appear above them.</p>
          <div className="brew-main-tools-actions">
            {dockedGuidance && <button type="button" className="ghost-button compact-button"
              onClick={() => changeMainCard("bag-guide", false)}>Remove Bag guidance</button>}
            {availableMainCards.length > 0 && <label>
              <span className="visually-hidden">Add to main area</span>
              <select value="" onChange={(event) => {
                const card = availableMainCards.find((id) => id === event.currentTarget.value);
                if (card) changeMainCard(card, true);
              }}>
                <option value="" disabled>Add card</option>
                {availableMainCards.map((id) => <option key={id} value={id}>
                  {dockedGuidance && id === "bag-guide" ? "Bag guidance (separate card)" : BREW_MAIN_CARDS[id]}
                </option>)}
              </select>
            </label>}
          </div>
        </div>
        {mainArea}
      </>}
      {layoutKind === "home" && <>
        {homeDraft.widgets.includes("bag-guide") && mainCards.includes("current-bag") && !mainCards.includes("bag-guide") &&
          <label className="inline-toggle brew-widget-dock-toggle">
            <input type="checkbox" checked={dockedGuidance}
              onChange={(event) => setHomeDraft({ ...homeDraft, bagGuidanceDocked: event.target.checked })} />
            Keep Bag guidance under Current bag
          </label>}
        <p className="muted brew-widget-layout-hint">{gridWidgets.length > 0 ? "Drag the handles to move or resize."
          : dockedGuidance ? "Bag guidance is under Current bag." : "Enable widgets in Widget settings to arrange them here."}</p>
        {gridWidgets.length > 0 && <BrewWidgetGrid ids={gridWidgets} layouts={homeDraft.widgetLayouts?.home}
          kind="home" sizeFor={(id) => HOME_WIDGET_SIZES[id]} labelFor={(id) => HOME_WIDGETS[id]} render={(id) => renderWidget(id, true)}
          onChange={(columns, layout) => setHomeDraft({ ...homeDraft, widgetLayouts: {
            ...homeDraft.widgetLayouts,
            home: { ...homeDraft.widgetLayouts?.home, [columns]: { ...homeDraft.widgetLayouts?.home?.[columns], ...layout } }
          } })} />}
      </>}
      {layoutKind === "live" && <>
        <p className="muted brew-widget-layout-hint">{homeDraft.liveWidgets.length > 0
          ? "Drag the handles to move or resize. Gauges show example readings." : "Enable widgets in Widget settings to arrange them here."}</p>
        <BrewGaugeRow home={homeDraft} model={widgetModel}
          onLayoutChange={(columns, layout) => setHomeDraft({ ...homeDraft, widgetLayouts: {
            ...homeDraft.widgetLayouts,
            live: { ...homeDraft.widgetLayouts?.live, [columns]: { ...homeDraft.widgetLayouts?.live?.[columns], ...layout } }
          } })} />
      </>}
      {editorActions}
    </fieldset>}

    {activeHomeEditor !== "layout" && gridWidgets.length > 0 && <section className="brew-widgets" aria-label="Home widgets">
      <BrewWidgetGrid ids={gridWidgets} layouts={home.widgetLayouts?.home} kind="home"
        sizeFor={(id) => HOME_WIDGET_SIZES[id]} labelFor={(id) => HOME_WIDGETS[id]} render={(id) => renderWidget(id)} />
    </section>}
  </div>;
}
