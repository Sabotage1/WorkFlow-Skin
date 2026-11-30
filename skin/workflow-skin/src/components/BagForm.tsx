import { useMemo, useState, type Ref } from "react";
import { BAG_FIELD_LABELS, bagPhotoMatches, type Bag, type BagSort, type RequiredBagField } from "../lib/bags";
import { BagPhotoEditor } from "./BagPhotoEditor";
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
  mode = "create"
}: {
  ref?: Ref<HTMLFormElement>;
  value: Bag;
  bagSort: BagSort;
  requiredFields: readonly RequiredBagField[];
  onChange: (value: Bag) => void;
  onCancel: () => void;
  onSave: (bag: Bag) => void;
  savedPhotos?: Bag[];
  shots?: ShotRecord[];
  mode?: "create" | "edit";
}) {
  const [appearanceChoice, setAppearanceChoice] = useState<"manual" | "match">();
  const [importingPhoto, setImportingPhoto] = useState(false);
  const editing = mode === "edit";
  const { roaster, name, bean } = value;
  const matches = useMemo(() => bagPhotoMatches({ roaster, name, bean }, savedPhotos, shots),
    [roaster, name, bean, savedPhotos, shots]);
  const automaticPhoto = !editing && !appearanceChoice && !value.photo
    ? matches.find(({ exact }) => exact)?.photo
    : undefined;
  const bagWithPhoto = automaticPhoto ? { ...value, photo: automaticPhoto } : value;
  const photoStatus = automaticPhoto ? "Photo matched from a previous bag" : appearanceChoice === "match" ? "Bag details copied" : "";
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
      onSubmit={(event) => {
        event.preventDefault();
        if (!importingPhoto) onSave(bagWithPhoto);
      }}
    >
      <div className="form-header">
        <div>
          <span className="eyebrow">{editing ? "Bean Library" : "New Bean"}</span>
          <h2>{editing ? "Edit a bag" : "Create a bag"}</h2>
        </div>
        <div className="form-actions">
          <button type="button" className="ghost-button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={importingPhoto}>
            Save
          </button>
        </div>
      </div>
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
    </form>
  );
}
