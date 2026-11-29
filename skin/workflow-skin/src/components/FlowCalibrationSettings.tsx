import { useState } from "react";
import type { ProfileRecord } from "../api/types";
import { FLOW_TESTS, MAX_FLOW_MULTIPLIER, MIN_FLOW_MULTIPLIER, flowMultiplier,
  type FlowCalibrationReading, type FlowTest } from "../lib/flowCalibration";

type FlowComparison = { measured: number; reported: number };
export type LoadedFlowTest = { test: FlowTest; multiplier: number; startedAt: number };

function message(error: unknown) {
  return error instanceof Error ? error.message : "Decaid could not complete the request.";
}

export function ProfileFlowCalibration({ value, onSave, disabled }: {
  value?: number;
  onSave: (value?: number) => Promise<void>;
  disabled?: boolean;
}) {
  const [choice, setChoice] = useState(value === undefined ? "default" : "custom");
  const [draft, setDraft] = useState(value === undefined ? "" : String(value));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const candidate = choice === "custom" ? flowMultiplier(Number(draft)) : undefined;
  const save = async () => {
    setBusy(true);
    setStatus("");
    try { await onSave(candidate); setStatus("Profile flow calibration saved."); }
    catch (error) { setStatus(message(error)); }
    finally { setBusy(false); }
  };
  return <fieldset className="flow-calibration-fields" disabled={busy || disabled}>
    <legend>Profile flow calibration</legend>
    <label className="settings-field">Calibration source
      <select value={choice} onChange={(event) => setChoice(event.target.value)}>
        <option value="default">Use machine default</option>
        <option value="custom">Use profile multiplier</option>
      </select>
    </label>
    {choice === "custom" && <label className="settings-field">Profile multiplier
      <input type="number" inputMode="decimal" min={MIN_FLOW_MULTIPLIER} max={MAX_FLOW_MULTIPLIER}
        step={0.001} value={draft} onChange={(event) => setDraft(event.target.value)} />
    </label>}
    <button type="button" className="ghost-button compact-button" disabled={(choice === "custom" && candidate === undefined) || candidate === value}
      onClick={() => void save()}>Save profile calibration</button>
    {status && <p role="status">{status}</p>}
  </fieldset>;
}

export function FlowCalibrationSettings({ profiles, overrides, loadedTest, read, saveDefault, saveProfile,
  loadTest, restoreTest, readTest, applyCorrection }: {
  profiles: ProfileRecord[];
  overrides: Record<string, number | undefined>;
  loadedTest: LoadedFlowTest | null;
  read: () => Promise<FlowCalibrationReading>;
  saveDefault: (value: number) => Promise<void>;
  saveProfile: (id: string, value?: number) => Promise<void>;
  loadTest: (test: FlowTest) => Promise<void>;
  restoreTest: () => Promise<void>;
  readTest: () => Promise<FlowComparison>;
  applyCorrection: (value: number, profileId?: string) => Promise<void>;
}) {
  const [reading, setReading] = useState<FlowCalibrationReading | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [profileId, setProfileId] = useState("");
  const [testIndex, setTestIndex] = useState(() => Math.max(0, FLOW_TESTS.findIndex(({ flow }) => flow === loadedTest?.test.flow)));
  const [wizard, setWizard] = useState(Boolean(loadedTest));
  const [reported, setReported] = useState("");
  const [measured, setMeasured] = useState("");
  const [scope, setScope] = useState("machine");
  const [status, setStatus] = useState("");
  const selectedTest = FLOW_TESTS[testIndex];
  const testReady = loadedTest?.test.flow === selectedTest.flow;
  const candidate = flowMultiplier(Number(draft));
  const reference = Number(measured);
  const estimate = Number(reported);
  const correction = testReady && reference > 0 && estimate > 0
    ? flowMultiplier(loadedTest.multiplier * reference / estimate) : undefined;
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setStatus("");
    try { await task(); }
    catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  };
  const refresh = async () => {
    const next = await read();
    setReading(next);
    setDraft(String(next.baseline));
  };
  const mutable = Boolean(reading && !reading.managedByPlugin);
  return <details className="flow-calibration-section" onToggle={(event) => {
    if (event.currentTarget.open && !reading && !busy) void run(refresh);
  }}>
    <summary>Flow calibration</summary>
    <p className="muted">The multiplier corrects the machine’s water-flow estimate. Set a profile’s target in mL/s in its brew steps.</p>
    {!reading && <button type="button" className="ghost-button" disabled={busy} onClick={() => void run(refresh)}>
      {busy ? "Reading calibration…" : "Read machine calibration"}
    </button>}
    {reading?.managedByPlugin && <p>Auto Flow Calibration is managing this machine. Turn off its automatic writes to use manual calibration here.</p>}
    {reading && <fieldset className="flow-calibration-fields" disabled={busy || !mutable}>
      <legend>Machine default</legend>
      <label className="settings-field">Flow estimation multiplier
        <input type="number" inputMode="decimal" min={MIN_FLOW_MULTIPLIER} max={MAX_FLOW_MULTIPLIER} step={0.001}
          value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <p className="muted">Machine reports {reading.machine.toFixed(3)}×. Profiles inherit {reading.baseline.toFixed(3)}× unless you set an override.</p>
      <div className="profile-workflow-controls">
        <button type="button" className="primary-button" disabled={candidate === undefined || candidate === reading.baseline}
          onClick={() => void run(async () => { await saveDefault(candidate!); await refresh(); setStatus("Machine default saved."); })}>
          Save machine calibration
        </button>
        <button type="button" className="ghost-button" onClick={() => setWizard(!wizard)} aria-expanded={wizard}>
          Calibration wizard
        </button>
      </div>
    </fieldset>}
    {wizard && <fieldset className="flow-calibration-fields" disabled={busy || !mutable}>
      <legend>Calibrate with a water test</legend>
      <ol className="flow-calibration-steps">
        <li>Fill the tank. Install an empty, perforated filter basket. Place a heat-safe cup of at least 150 mL on a scale beneath it and tare the scale. For a lower-flow test with puck-like resistance, use Decent’s puck simulator basket and check that pressure settles.</li>
        <li>Choose and load a test. Start espresso from the machine’s group-head control or Decaid when the cup is in place. Keep clear of the hot water and stop if the cup shifts or fills. The profile stops after its programmed step.</li>
        <li>After the test, return here and use the saved shot, or enter the two average rates for the same steady portion. Divide the grams of water collected in that interval by its duration in seconds to estimate measured mL/s. Skip the start and end of the pour.</li>
      </ol>
      <label className="settings-field">Test profile
        <select value={testIndex} onChange={(event) => { setTestIndex(Number(event.target.value)); setReported(""); setMeasured(""); }}>
          {FLOW_TESTS.map(({ flow, seconds }, index) => <option key={flow} value={index}>{flow} mL/s for {seconds} seconds</option>)}
        </select>
      </label>
      <div className="profile-workflow-controls">
        <button type="button" className="primary-button" onClick={() => void run(async () => {
          await loadTest(selectedTest); setMeasured(""); setReported(""); setStatus("Test loaded. Start it from the machine when the cup is ready.");
        })}>Load test profile</button>
        {loadedTest && <button type="button" className="ghost-button" onClick={() => void run(async () => {
          await restoreTest(); await refresh(); setStatus("Previous brew profile restored.");
        })}>Restore previous profile</button>}
      </div>
      {testReady && <>
        <p className="muted">Test multiplier {loadedTest.multiplier.toFixed(3)}×. Compare actual readings from the test.</p>
        <button type="button" className="ghost-button" onClick={() => void run(async () => {
          const result = await readTest();
          setMeasured(result.measured.toFixed(3));
          setReported(result.reported.toFixed(3));
        })}>Use recorded test readings</button>
        <div className="brew-gauge-limits">
          <label className="settings-field">Measured water flow (mL/s)
            <input type="number" step="any" min="0" value={measured} onChange={(event) => setMeasured(event.target.value)} />
          </label>
          <label className="settings-field">Machine reported flow (mL/s)
            <input type="number" step="any" min="0" value={reported} onChange={(event) => setReported(event.target.value)} />
          </label>
        </div>
        {reference > 0 && estimate > 0 && (correction === undefined
          ? <p>Suggested multiplier is outside the supported range. Check the measurement and repeat the test.</p>
          : <>
            <p>Suggested multiplier <strong>{correction.toFixed(3)}×</strong></p>
            <label className="settings-field">Save correction for
              <select value={scope} onChange={(event) => setScope(event.target.value)}>
                <option value="machine">Machine default</option>
                {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.profile.title ?? profile.id}</option>)}
              </select>
            </label>
            <button type="button" className="primary-button" onClick={() => void run(async () => {
              await applyCorrection(correction, scope === "machine" ? undefined : scope);
              await refresh();
              setStatus("Flow correction saved. Repeat a test to check the result.");
            })}>Apply correction</button>
          </>)}
      </>}
    </fieldset>}
    <label className="settings-field">Configure a profile
      <select value={profileId} onChange={(event) => setProfileId(event.target.value)}>
        <option value="">Choose profile</option>
        {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.profile.title ?? profile.id}</option>)}
      </select>
    </label>
    {profileId && <ProfileFlowCalibration key={profileId} value={overrides[profileId]} disabled={busy || Boolean(reading?.managedByPlugin)}
      onSave={(value) => saveProfile(profileId, value)} />}
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
  </details>;
}
