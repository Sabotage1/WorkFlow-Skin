import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import { canFillFromRoaster, fillMissingBagFields, getGeminiBagKey, lookUpRoasterBag } from "../api/geminiBagScan";
import { BAG_FIELD_LABELS, bagPhotoMatches, type Bag, type BagSort, type RequiredBagField } from "../lib/bags";
import { BagPhotoEditor } from "./BagPhotoEditor";
import { BagScanDialog, type BagScanResult } from "./BagScanDialog";
import type { ShotRecord } from "../api/types";

const identityFields = ["roaster", "name", "bean"] as const;
const detailFields = ["country", "region", "process", "roastDate", "roastLevel"] as const;

const reusableBagFields = ["name", "roaster", "bean", "country", "region", "process", "roastLevel", "notes"] as const;
const noPhotos: Bag[] = [];
const noShots: ShotRecord[] = [];

export function BagForm({
  ref,
  value,
  bagSort,
  requiredFields,
  onChange,
  onCancel,
  onSave,
  savedPhotos = noPhotos,
  shots = noShots,
  deviceOnly = false,
  onPhoneScan,
  mode = "create"
}: {
  ref?: Ref<HTMLFormElement>;
  value: Bag;
  bagSort: BagSort;
  requiredFields: readonly RequiredBagField[];
  onChange: (value: Bag) => void;
  onCancel: () => void;
  onSave: (bag: Bag) => Promise<void> | void;
  savedPhotos?: Bag[];
  shots?: ShotRecord[];
  deviceOnly?: boolean;
  onPhoneScan?: () => void;
  mode?: "create" | "edit";
}) {
  const [appearanceChoice, setAppearanceChoice] = useState<"manual" | "match">();
  const [importingPhoto, setImportingPhoto] = useState(false);
  const [scanKey, setScanKey] = useState("");
  const [scanStatus, setScanStatus] = useState("");
  const [scanError, setScanError] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [roasterUrl, setRoasterUrl] = useState("");
  const [scanned, setScanned] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const scanButton = useRef<HTMLButtonElement>(null);
  const pendingSave = useRef(false);
  const lookup = useRef<AbortController | null>(null);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => () => lookup.current?.abort(), []);
  const editing = mode === "edit";
  const { roaster, name, bean } = value;
  const matches = useMemo(() => bagPhotoMatches({ roaster, name, bean }, savedPhotos, shots),
    [roaster, name, bean, savedPhotos, shots]);
  const automaticPhoto = !editing && !appearanceChoice && !value.photo
    ? matches.find(({ exact }) => exact)?.photo
    : undefined;
  const bagWithPhoto = automaticPhoto ? { ...value, photo: automaticPhoto } : value;
  const photoStatus = automaticPhoto ? "Photo matched from a previous bag" : appearanceChoice === "match" ? "Bag details copied" : "";
  const formBusy = importingPhoto || saving || lookingUp;

  function startScan() {
    const key = getGeminiBagKey();
    if (!key) {
      setScanError("Add a Gemini API key in Settings → Skin settings to scan a bag.");
      return;
    }
    setScanError("");
    setScanKey(key);
  }

  function closeScan() {
    setScanKey("");
    requestAnimationFrame(() => scanButton.current?.focus());
  }

  function applyScan(result: BagScanResult) {
    const next = fillMissingBagFields(latest.current, result.fields);
    if (result.photo) {
      next.photo = result.photo;
      setAppearanceChoice("manual");
    }
    onChange(next);
    setScanned(true);
    setSourceUrl(result.sourceUrl ?? "");
    setRoasterUrl(result.sourceUrl ?? result.roasterUrl ?? "");
    setScanStatus("Both sides read. Review the filled details before saving.");
    setScanError(!result.photo ? "Could not isolate the front label. Scan again with the label filling the frame."
      : result.websiteFailed ? "The roaster’s site could not be checked. You can retry with a product link." : "");
    closeScan();
  }

  async function lookUpProduct() {
    const key = getGeminiBagKey();
    if (!key || lookup.current) return;
    const before = latest.current;
    const controller = new AbortController();
    lookup.current = controller;
    setScanError("");
    setLookingUp(true);
    try {
      const result = await lookUpRoasterBag(key, before, roasterUrl, controller.signal);
      if (controller.signal.aborted) return;
      const current = latest.current;
      if (identityFields.some((field) => current[field] !== before[field])) return;
      if (!result) {
        setScanError("Could not verify this coffee on the roaster’s site. Check the product link or enter the missing details.");
        return;
      }
      onChange(fillMissingBagFields(current, result.fields));
      setSourceUrl(result.sourceUrl);
      setScanStatus("Missing details filled from the roaster’s product page.");
    } catch (failure) {
      if (!controller.signal.aborted) setScanError(failure instanceof Error ? failure.message : "Could not check the roaster’s site.");
    } finally {
      if (lookup.current === controller) lookup.current = null;
      if (!controller.signal.aborted) setLookingUp(false);
    }
  }
  const useMatchedBag = (source: Bag) => {
    const next = { ...value, photo: source.photo };
    for (const field of reusableBagFields) {
      const text = source[field];
      if (text?.trim()) next[field] = text;
    }
    setAppearanceChoice("match");
    onChange(next);
  };
  const required = (field: RequiredBagField) => requiredFields.includes(field);
  const fieldLabel = (field: RequiredBagField) => `${BAG_FIELD_LABELS[field]}${required(field) ? " *" : ""}`;
  const renderField = (field: RequiredBagField) => (
    <label key={field} className={required(field) ? "mandatory-field" : undefined}>
      <span>{fieldLabel(field)}</span>
      <input
        aria-label={BAG_FIELD_LABELS[field]}
        aria-required={required(field) || undefined}
        type={field === "roastDate" ? "date" : "text"}
        value={(field === "roastDate" ? value[field]?.slice(0, 10) : value[field]) ?? ""}
        onChange={(event) => onChange({ ...value, [field]: event.target.value })}
      />
      {field === "bean" && (
        <small className="bag-photo-match-note muted" role="status">{photoStatus}</small>
      )}
    </label>
  );

  return (
    <form
      ref={ref}
      tabIndex={-1}
      aria-label={editing ? "Edit a bag" : "Create a bag"}
      className="bag-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (formBusy || scanKey || pendingSave.current) return;
        pendingSave.current = true;
        setSaving(true);
        try { await onSave(bagWithPhoto); }
        finally { pendingSave.current = false; setSaving(false); }
      }}
    >
      <div className="form-header">
        <div>
          <span className="eyebrow">{editing ? "Bean Library" : "New Bean"}</span>
          <h2>{editing ? "Edit a bag" : "Create a bag"}</h2>
        </div>
        <div className="form-actions">
          {!editing && (!deviceOnly || onPhoneScan) && <button ref={scanButton} type="button" className="ghost-button"
            disabled={formBusy} onClick={onPhoneScan ?? startScan}>Scan bag</button>}
          <button type="button" className="ghost-button" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={formBusy}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
      {scanStatus && <p className="bag-scan-message" role="status">{scanStatus}
        {sourceUrl && <> <a href={sourceUrl} rel="noreferrer">Roaster product page</a></>}
      </p>}
      {scanError && <p className="status-message error" role="alert">{scanError}</p>}
      {scanned && canFillFromRoaster(value) && <div className="bag-roaster-lookup">
        <label className="settings-field"><span>Roaster product page link</span>
          <input type="text" value={roasterUrl} inputMode="url" placeholder="https://roaster.example/products/coffee"
            onChange={(event) => setRoasterUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); if (roasterUrl.trim() && !formBusy) void lookUpProduct(); }
            }} />
        </label>
        <button type="button" className="ghost-button compact-button" disabled={formBusy || !roasterUrl.trim()}
          onClick={() => void lookUpProduct()}>{lookingUp ? "Looking up…" : "Find missing details"}</button>
      </div>}
      {requiredFields.length > 0 && <p className="mandatory-help">Fields marked * are required.</p>}
      <div className="form-grid">
        {identityFields.map(renderField)}
        <div className="bag-photo-field">
          {required("photo") && <strong>{fieldLabel("photo")}</strong>}
          <BagPhotoEditor
            value={bagWithPhoto}
            bagSort={bagSort}
            matches={matches}
            onUseMatch={useMatchedBag}
            importing={importingPhoto}
            onImportingChange={setImportingPhoto}
            onChange={(patch) => {
              setAppearanceChoice("manual");
              onChange({ ...value, ...patch });
            }}
          />
        </div>
        {detailFields.map(renderField)}
      </div>
      <label className="notes-field">
        <span>{fieldLabel("notes")}</span>
        <textarea aria-label="Notes" aria-required={required("notes") || undefined} value={value.notes ?? ""}
          onChange={(event) => onChange({ ...value, notes: event.target.value })} />
      </label>
      {scanKey && <BagScanDialog apiKey={scanKey} draft={value} requiredFields={requiredFields} onCancel={closeScan} onApply={applyScan} />}
    </form>
  );
}
