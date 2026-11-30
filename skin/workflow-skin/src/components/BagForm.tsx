import { useMemo, useState, type Ref } from "react";
import { bagPhotoMatches, type Bag } from "../lib/bags";
import { BagPhotoEditor } from "./BagPhotoEditor";
import type { ShotRecord } from "../api/types";

type BagField = { key: keyof Bag; label: string; type?: string; mandatory?: boolean };

const identityFields: BagField[] = [
  { key: "roaster", label: "Roaster", mandatory: true },
  { key: "name", label: "Bag Name" },
  { key: "bean", label: "Bean", mandatory: true }
];

const detailFields: BagField[] = [
  { key: "country", label: "Country", mandatory: true },
  { key: "region", label: "Region" },
  { key: "process", label: "Process", mandatory: true },
  { key: "roastDate", label: "Roast Date", type: "date", mandatory: true },
  { key: "roastLevel", label: "Roast Level" }
];

const reusableBagFields = ["name", "roaster", "bean", "country", "region", "process", "roastLevel", "notes"] as const;
const noPhotos: Bag[] = [];
const noShots: ShotRecord[] = [];

export function BagForm({
  ref,
  value,
  onChange,
  onCancel,
  onSave,
  savedPhotos = noPhotos,
  shots = noShots,
  mode = "create"
}: {
  ref?: Ref<HTMLFormElement>;
  value: Bag;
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
  const renderField = (field: BagField) => (
    <label key={field.key} className={field.mandatory ? "mandatory-field" : undefined}>
      <span>{field.mandatory ? `${field.label} *` : field.label}</span>
      <input
        aria-label={field.label}
        type={field.type ?? "text"}
        value={field.type === "date" ? value[field.key]?.slice(0, 10) ?? "" : value[field.key] ?? ""}
        onChange={(event) => onChange({ ...value, [field.key]: event.target.value })}
      />
      {field.key === "bean" && (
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
      <p className="mandatory-help">Mandatory for bag suggestions: roaster, bean, country, process, and roast date.</p>
      <div className="form-grid">
        {identityFields.map(renderField)}
        <BagPhotoEditor
          value={bagWithPhoto}
          matches={matches}
          onUseMatch={useMatchedBag}
          importing={importingPhoto}
          onImportingChange={setImportingPhoto}
          onChange={(patch) => {
            setAppearanceChoice("manual");
            onChange({ ...value, ...patch });
          }}
        />
        {detailFields.map(renderField)}
      </div>
      <label className="notes-field">
        <span>Notes</span>
        <textarea value={value.notes ?? ""} onChange={(event) => onChange({ ...value, notes: event.target.value })} />
      </label>
    </form>
  );
}
