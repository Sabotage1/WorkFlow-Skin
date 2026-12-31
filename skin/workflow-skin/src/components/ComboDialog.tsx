import { Plus, Trash2 } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ProfileRecord } from "../api/types";
import type { Bag } from "../lib/bags";
import { comboEntriesByBag, comboEntryDetails, newComboEntry, normalizeCombos, type Combo, type ComboEntry } from "../lib/combos";
import { BagListItem } from "./BagListItem";
import { BagPicker } from "./BagPicker";

function ComboDialog({ title, children, busy = false, onClose }: {
  title: string;
  children: ReactNode;
  busy?: boolean;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  return <dialog className="combo-dialog" ref={dialog} aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="form-header">
      <h2 id={id}>{title}</h2>
      <button type="button" className="ghost-button compact-button" disabled={busy} onClick={onClose}>Close</button>
    </header>
    <div className="combo-dialog-body">{children}</div>
  </dialog>;
}

type DraftPairing = { id: string; bagIds: string[]; profileId?: string };

function draftPairings(entries: ComboEntry[]) {
  const pairings: DraftPairing[] = [];
  const byProfile = new Map<string | undefined, DraftPairing>();
  for (const { id, bagId, profileId } of entries) {
    const existing = bagId ? byProfile.get(profileId) : undefined;
    if (existing && bagId) {
      if (!existing.bagIds.includes(bagId)) existing.bagIds.push(bagId);
    } else {
      const pairing = { id, bagIds: bagId ? [bagId] : [], profileId };
      pairings.push(pairing);
      if (bagId) byProfile.set(profileId, pairing);
    }
  }
  return pairings;
}

export function ComboEditorDialog({ combo, bags, profiles, editing, onSave, onClose }: {
  combo: Combo;
  bags: Bag[];
  profiles: ProfileRecord[];
  editing: boolean;
  onSave: (combo: Combo) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => ({ name: combo.name, pairings: draftPairings(combo.entries) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sortedProfiles = useMemo(() => [...profiles].sort((a, b) => (a.profile.title || a.id).localeCompare(b.profile.title || b.id)), [profiles]);
  const updatePairing = (id: string, patch: Partial<DraftPairing>) =>
    setDraft((current) => ({ ...current, pairings: current.pairings.map((pairing) => pairing.id === id ? { ...pairing, ...patch } : pairing) }));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!draft.name.trim()) { setError("Enter a Combo name."); return; }
    const entries = draft.pairings.flatMap(({ id, bagIds, profileId }): ComboEntry[] =>
      bagIds.length ? bagIds.map((bagId, index) => ({ id: index ? newComboEntry().id : id, bagId, profileId })) : [{ id, profileId }]);
    const uniqueEntries = Array.from(new Map(entries.map((entry) => [JSON.stringify([entry.bagId, entry.profileId]), entry])).values());
    const [normalized] = normalizeCombos([{ id: combo.id, name: draft.name, entries: uniqueEntries }]);
    if (!normalized) { setError("Choose a bag, a profile, or both."); return; }
    if (normalized.entries.some((entry) => !comboEntryDetails(entry, bags, profiles).available)) {
      setError("Replace or remove unavailable bags and profiles before saving.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await onSave(normalized);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return <ComboDialog title={editing ? "Edit Combo" : "New Combo"} busy={busy} onClose={onClose}>
    {error && <p role="alert" className="status-message error">{error}</p>}
    <form aria-label={editing ? "Edit Combo" : "New Combo"} className="combo-form" onSubmit={(event) => void save(event)}>
      <fieldset disabled={busy} className="combo-form-fields">
        <label className="settings-field">Combo name
          <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        {draft.pairings.map(({ id, bagIds, profileId }, index) => (
          <fieldset className="combo-pair" key={id}>
            <legend>Pairing {index + 1}</legend>
            <div className="combo-pair-fields">
              <div className="settings-field">
                <span>Coffee bags</span>
                <BagPicker multiple label="Coffee bags" emptyLabel="Keep current bag" bags={bags} value={bagIds}
                  onSelect={(ids) => updatePairing(id, { bagIds: ids })} />
              </div>
              <label className="settings-field">Profile
                <select value={profileId ?? ""} onChange={(event) => updatePairing(id, { profileId: event.target.value || undefined })}>
                  <option value="">Keep current profile</option>
                  {profileId && !profiles.some((profile) => profile.id === profileId) && <option value={profileId}>Profile unavailable</option>}
                  {sortedProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.profile.title?.trim() || profile.id}</option>)}
                </select>
              </label>
              {draft.pairings.length > 1 && <button type="button" className="ghost-button compact-button"
                aria-label={`Remove pairing ${index + 1}`}
                onClick={() => setDraft({ ...draft, pairings: draft.pairings.filter((pairing) => pairing.id !== id) })}>
                <Trash2 size={16} aria-hidden="true" />
              </button>}
            </div>
          </fieldset>
        ))}
        <div className="row-actions">
          <button type="button" className="ghost-button compact-button"
            onClick={() => setDraft({ ...draft, pairings: [...draft.pairings, { id: newComboEntry().id, bagIds: [] }] })}>
            <Plus size={16} aria-hidden="true" /> Add pairing
          </button>
          <button type="button" className="ghost-button compact-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary-button compact-button">Save Combo</button>
        </div>
      </fieldset>
    </form>
  </ComboDialog>;
}

export function ComboChoiceDialog({ combo, title = combo.name, bags, profiles, busy, error, onChoose, onClose }: {
  combo: Combo;
  title?: string;
  bags: Bag[];
  profiles: ProfileRecord[];
  busy: boolean;
  error?: string;
  onChoose: (entry: ComboEntry) => void;
  onClose: () => void;
}) {
  return <ComboDialog title={title} busy={busy} onClose={onClose}>
    {error && <p role="alert" className="status-message error">{error}</p>}
    <div className="combo-form">
      {comboEntriesByBag(combo.entries, bags).map((entry) => {
        const details = comboEntryDetails(entry, bags, profiles);
        return <button type="button" className="bag-list-row" key={entry.id}
          disabled={busy || !details.available} onClick={() => onChoose(entry)}>
          <BagListItem bag={details.bag} title={details.bagLabel} detail={details.profileLabel} />
        </button>;
      })}
    </div>
  </ComboDialog>;
}
