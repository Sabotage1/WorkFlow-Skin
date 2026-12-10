import { Plus } from "lucide-react";
import { useState } from "react";
import type { ProfileRecord } from "../api/types";
import { BagListItem } from "../components/BagListItem";
import { ComboEditorDialog } from "../components/ComboDialog";
import type { Bag } from "../lib/bags";
import { comboEntriesByBag, comboEntryDetails, newCombo, type Combo } from "../lib/combos";

function groupCombosByProfile(combos: Combo[], bags: Bag[], profiles: ProfileRecord[]) {
  const byProfile = new Map<string | undefined, Map<string | undefined, Set<string>>>();
  for (const combo of combos) {
    for (const { profileId, bagId } of combo.entries) {
      const bagGroups = byProfile.get(profileId) ?? new Map();
      const names = bagGroups.get(bagId) ?? new Set();
      names.add(combo.name);
      bagGroups.set(bagId, names);
      byProfile.set(profileId, bagGroups);
    }
  }
  return Array.from(byProfile, ([profileId, bagGroups]) => {
    const profile = profiles.find(({ id }) => id === profileId);
    return {
      profileId,
      title: profile ? profile.profile.title?.trim() || profile.id : profileId ? "Profile unavailable" : "Current profile",
      rows: comboEntriesByBag(Array.from(bagGroups, ([bagId, names]) => ({ bagId, names })), bags)
    };
  }).sort((a, b) => Number(!a.profileId) - Number(!b.profileId) || a.title.localeCompare(b.title));
}

export function CombosPage({ combos, bags, profiles, onSave, onDelete }: {
  combos: Combo[];
  bags: Bag[];
  profiles: ProfileRecord[];
  onSave: (combo: Combo) => Promise<void>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [byProfile, setByProfile] = useState(false);
  const [draft, setDraft] = useState<Combo>();
  const [deleteId, setDeleteId] = useState<string>();
  const [deleting, setDeleting] = useState(false);

  return <div className="combo-page">
    <div className="combo-page-toolbar">
      <div className="shots-switch" role="group" aria-label="Combo view">
        <button type="button" className="ghost-button compact-button" aria-pressed={!byProfile}
          onClick={() => setByProfile(false)}>Saved Combos</button>
        <button type="button" className="ghost-button compact-button" aria-pressed={byProfile}
          onClick={() => setByProfile(true)}>By profile</button>
      </div>
      <button type="button" className="primary-button compact-button" disabled={deleting}
        onClick={() => setDraft(newCombo())}><Plus size={16} aria-hidden="true" /> New Combo</button>
    </div>
    {!combos.length && <p className="muted">Save a Combo to pair bags with profiles and assign it to a Brew preset.</p>}
    {byProfile ? groupCombosByProfile(combos, bags, profiles).map(({ profileId, title, rows }) => (
      <section className="panel combo-page-card" key={profileId ?? ""} aria-label={title}>
        <h2>{title}</h2>
        {rows.map(({ bagId, names }) => {
          const bag = bags.find(({ id }) => id === bagId);
          return <div className="bag-list-row" key={bagId ?? ""}>
            <BagListItem bag={bag} title={bag ? undefined : bagId ? "Bag unavailable" : "Keep current bag"}
              detail={Array.from(names).join(" · ")} />
          </div>;
        })}
      </section>
    )) : combos.map((combo) => (
      <section className="panel combo-page-card" key={combo.id} aria-label={combo.name}>
        <div className="combo-page-toolbar">
          <h2>{combo.name}</h2>
          <div className="row-actions">
            <button type="button" className="ghost-button compact-button" disabled={deleting}
              aria-label={`Edit ${combo.name}`} onClick={() => setDraft(combo)}>Edit</button>
            <button type="button" className="ghost-button compact-button" disabled={deleting}
              aria-label={`Delete ${combo.name}`} onClick={() => setDeleteId(combo.id)}>Delete</button>
          </div>
        </div>
        {comboEntriesByBag(combo.entries, bags).map((entry) => {
          const details = comboEntryDetails(entry, bags, profiles);
          return <div className="bag-list-row" key={entry.id}>
            <BagListItem bag={details.bag} title={details.bagLabel} detail={details.profileLabel} />
          </div>;
        })}
        {deleteId === combo.id && <div className="row-actions">
          <span>Delete this Combo and clear its preset assignments?</span>
          <button type="button" className="ghost-button compact-button" disabled={deleting}
            onClick={() => setDeleteId(undefined)}>Keep Combo</button>
          <button type="button" className="primary-button compact-button" disabled={deleting} onClick={async () => {
            setDeleting(true);
            try {
              if (await onDelete(combo.id)) setDeleteId(undefined);
            } finally {
              setDeleting(false);
            }
          }}>Delete Combo</button>
        </div>}
      </section>
    ))}
    {draft && <ComboEditorDialog combo={draft} editing={combos.some(({ id }) => id === draft.id)}
      bags={bags} profiles={profiles} onSave={onSave} onClose={() => setDraft(undefined)} />}
  </div>;
}
