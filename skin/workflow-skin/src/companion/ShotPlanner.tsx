import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import type { ProfileRecord } from "../api/types";
import { bagTitle, type Bag } from "../lib/bags";
import { comboEntryDetails } from "../lib/combos";
import { drinkWorkflowStepLabel, drinkWorkflowStepSummary } from "../lib/drinkWorkflows";
import type { SkinSettings } from "../state/skinSettings";
import { profileName } from "./CompanionProfiles";
import { isPlannerChoiceShown, plannerOptions } from "./plannerOptions";
import { readPlan, readPlanResult, submitPlan, type CompanionPlan, type CompanionPlanResult, type PlanChoice } from "./companionPlan";

export function ShotPlanner({ api, settings, profiles, bags, initialProfileId, connected }: {
  api: ReaPrimeApi; settings: SkinSettings; profiles: ProfileRecord[]; bags: Bag[]; initialProfileId: string; connected: boolean;
}) {
  const [kind, setKind] = useState<PlanChoice["kind"]>("profile");
  const [profileId, setProfileId] = useState(initialProfileId);
  const [bagId, setBagId] = useState("");
  const [comboId, setComboId] = useState("");
  const [entryId, setEntryId] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [plan, setPlan] = useState<CompanionPlan | null>(null);
  const [result, setResult] = useState<CompanionPlanResult | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const readVersion = useRef(0);
  const options = plannerOptions(settings, profiles);
  const combo = options.combos.find(({ id }) => id === comboId);
  const entries = (combo?.entries ?? []).map((entry) => ({ entry, ...comboEntryDetails(entry, bags, profiles) }));
  const pairing = entries.find(({ entry }) => entry.id === entryId) ?? (!entryId && entries.length === 1 ? entries[0] : undefined);
  const workflow = options.workflows.find(({ id }) => id === workflowId);
  const profile = options.profiles.find(({ id }) => id === profileId);
  const recipe = profile ? settings.profileWorkflows[profile.id]?.brewRecipe : undefined;
  const currentResult = result?.id === plan?.id ? result : null;
  const planShown = plan && isPlannerChoiceShown(plan.choice, options);
  const choice: PlanChoice | null = kind === "profile" && profile
    ? { kind, profileId, ...(bagId ? { bagId } : {}) }
    : kind === "combo" && combo && pairing?.available
      ? { kind, comboId, entryId: pairing.entry.id }
      : kind === "workflow" && workflow ? { kind, workflowId } : null;

  useEffect(() => {
    let active = true;
    let reading = false;
    async function refresh() {
      if (!active || reading || document.visibilityState === "hidden") return;
      const version = readVersion.current;
      reading = true;
      try {
        const [latest, acknowledgement] = await Promise.all([readPlan(api), readPlanResult(api)]);
        if (active && version === readVersion.current) {
          setPlan(latest);
          setResult(acknowledgement);
        }
      } catch {
        // Keep the last acknowledged status while the tablet is unreachable.
      } finally {
        reading = false;
      }
    }

    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [api]);

  async function send() {
    if (!choice || sending || !connected) return;
    setError("");
    setSending(true);
    readVersion.current += 1;
    try {
      const submitted = await submitPlan(api, choice);
      readVersion.current += 1;
      setPlan(submitted);
      setResult(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not send the plan to the tablet.");
    } finally {
      setSending(false);
    }
  }

  return <>
    <div className="companion-section-heading"><div><h2>Shot planner</h2><p>Set up your next brew from your phone.</p></div></div>
    <form className="companion-card companion-form" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <div className="companion-plan-tabs" role="group" aria-label="Recipe type">
        <button type="button" aria-pressed={kind === "profile"} onClick={() => setKind("profile")}>Profile</button>
        <button type="button" aria-pressed={kind === "combo"} onClick={() => setKind("combo")}>Combo</button>
        <button type="button" aria-pressed={kind === "workflow"} onClick={() => setKind("workflow")}>Work Flow</button>
      </div>
      {kind === "profile" && <>
        <label className="companion-field">Profile
          <select value={profile?.id ?? ""} onChange={(event) => setProfileId(event.target.value)} required>
            <option value="">Select a profile</option>
            {options.profiles.map((item) => <option value={item.id} key={item.id}>{profileName(item)}</option>)}
          </select>
        </label>
        {!options.profiles.length && <p className="companion-muted">Enable profiles using “Show in preset picker” on the tablet.</p>}
        <label className="companion-field">Coffee bag
          <select value={bagId} onChange={(event) => setBagId(event.target.value)}>
            <option value="">Keep the current bag</option>
            {bags.map((bag) => <option value={bag.id} key={bag.id}>{bagTitle(bag)}</option>)}
          </select>
        </label>
        {recipe && <p className="companion-muted">
          {recipe.dose} g dose · {recipe.yield} g yield
        </p>}
      </>}
      {kind === "combo" && <>
        <label className="companion-field">Combo
          <select value={combo?.id ?? ""} onChange={(event) => { setComboId(event.target.value); setEntryId(""); }} required>
            <option value="">Select a Combo</option>
            {options.combos.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label>
        {(entries.length > 1 || (entries.length > 0 && entryId && !pairing)) && <label className="companion-field">Pairing
          <select value={pairing?.entry.id ?? ""} onChange={(event) => setEntryId(event.target.value)} required>
            <option value="">Select a bag and profile</option>
            {entries.map(({ entry, bagLabel, profileLabel, available }) =>
              <option value={entry.id} disabled={!available} key={entry.id}>{bagLabel} · {profileLabel}</option>)}
          </select>
        </label>}
        {pairing && <p className="companion-muted">{pairing.bagLabel} · {pairing.profileLabel}</p>}
        {!options.combos.length && <p className="companion-muted">No Combo pairings are available. Check profile visibility on the tablet.</p>}
      </>}
      {kind === "workflow" && <>
        <label className="companion-field">Work Flow
          <select value={workflow?.id ?? ""} onChange={(event) => setWorkflowId(event.target.value)} required>
            <option value="">Select a Work Flow</option>
            {options.workflows.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label>
        {workflow && <ol className="companion-steps">{workflow.steps.map((step) => <li key={step.id}>
          <strong>{drinkWorkflowStepLabel(step)}</strong> {drinkWorkflowStepSummary(step)}
        </li>)}</ol>}
        {!options.workflows.length && <p className="companion-muted">No Work Flows are available. Check profile visibility on the tablet.</p>}
      </>}
      <p className="companion-muted">WorkFlow prepares your selection when the machine is idle. Start a shot on the machine, or activate a Work Flow on the tablet.</p>
      <button type="submit" className="primary-button" disabled={!choice || sending || !connected}>
        <Send size={17} /> {sending ? "Sending…" : "Send to tablet"}
      </button>
      {error && <p className="companion-feedback error" role="alert">{error}</p>}
      {planShown && <p className={currentResult?.status === "error" ? "companion-feedback error" : "companion-feedback"} role="status">
        {currentResult?.message ?? "Queued on the tablet. Keep WorkFlow open there until the machine is idle."}
      </p>}
    </form>
  </>;
}
