import { Plus, Trash2 } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ProfileRecord } from "../api/types";
import { bagTitle, type Bag } from "../lib/bags";
import { comboEntryDetails, newCombo, newComboEntry, normalizeCombos, type Combo, type ComboEntry } from "../lib/combos";
import { BagArtwork } from "./BagArtwork";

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

export function ComboLibraryDialog({ combos, bags, profiles, startNew, onSave, onDelete, onClose }: {
  combos: Combo[];
  bags: Bag[];
  profiles: ProfileRecord[];
  startNew?: boolean;
  onSave: (combo: Combo) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Combo | null>(() => startNew ? newCombo() : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleteId, setDeleteId] = useState<string>();
  const sortedProfiles = useMemo(() => [...profiles].sort((a, b) => (a.profile.title || a.id).localeCompare(b.profile.title || b.id)), [profiles]);
  const editing = draft && combos.some(({ id }) => id === draft.id);
  const openDraft = (next: Combo | null) => { setDraft(next); setError(""); setDeleteId(undefined); };
  const updateEntry = (id: string, patch: Partial<ComboEntry>) =>
    setDraft((current) => current && { ...current, entries: current.entries.map((entry) => entry.id === id ? { ...entry, ...patch } : entry) });

  async function commit(action: () => Promise<void>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await action();
      openDraft(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft?.name.trim()) { setError("Enter a Combo name."); return; }
    const [normalized] = normalizeCombos([draft]);
    if (!normalized) { setError("Choose a bag, a profile, or both."); return; }
    if (normalized.entries.some((entry) => !comboEntryDetails(entry, bags, profiles).available)) {
      setError("Replace or remove unavailable bags and profiles before saving.");
      return;
    }
    void commit(() => onSave(normalized));
  }

  return <ComboDialog title={draft ? editing ? "Edit Combo" : "New Combo" : "Combos"} busy={busy} onClose={onClose}>
    {error && <p role="alert" className="status-message error">{error}</p>}
    {draft ? <form aria-label={editing ? "Edit Combo" : "New Combo"} className="combo-form" onSubmit={save}>
      <fieldset disabled={busy} className="combo-form-fields">
        <label className="settings-field">Combo name
          <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        {draft.entries.map((entry, index) => {
          const details = comboEntryDetails(entry, bags, profiles);
          return <fieldset className="combo-pair" key={entry.id}>
            <legend>Pairing {index + 1}</legend>
            <div className="combo-pair-fields">
              <label className="settings-field">Coffee bag
                <select value={entry.bagId ?? ""} onChange={(event) => updateEntry(entry.id, { bagId: event.target.value || undefined })}>
                  <option value="">Keep current bag</option>
                  {entry.bagId && !details.bag && <option value={entry.bagId}>Bag unavailable</option>}
                  {bags.map((bag) => <option key={bag.id} value={bag.id}>{bagTitle(bag)}</option>)}
                </select>
              </label>
              <label className="settings-field">Profile
                <select value={entry.profileId ?? ""} onChange={(event) => updateEntry(entry.id, { profileId: event.target.value || undefined })}>
                  <option value="">Keep current profile</option>
                  {entry.profileId && !details.profile && <option value={entry.profileId}>Profile unavailable</option>}
                  {sortedProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.profile.title?.trim() || profile.id}</option>)}
                </select>
              </label>
              {draft.entries.length > 1 && <button type="button" className="ghost-button compact-button"
                aria-label={`Remove pairing ${index + 1}`}
                onClick={() => setDraft({ ...draft, entries: draft.entries.filter(({ id }) => id !== entry.id) })}>
                <Trash2 size={16} aria-hidden="true" />
              </button>}
            </div>
          </fieldset>;
        })}
        <div className="row-actions">
          <button type="button" className="ghost-button compact-button"
            onClick={() => setDraft({ ...draft, entries: [...draft.entries, newComboEntry()] })}>
            <Plus size={16} aria-hidden="true" /> Add pairing
          </button>
          <button type="button" className="ghost-button compact-button" onClick={() => startNew ? onClose() : openDraft(null)}>Cancel</button>
          <button type="submit" className="primary-button compact-button">Save Combo</button>
        </div>
      </fieldset>
    </form> : <div className="combo-form">
      <div className="row-actions">
        <button type="button" className="primary-button compact-button" onClick={() => openDraft(newCombo())}>
          <Plus size={16} aria-hidden="true" /> New Combo
        </button>
      </div>
      {!combos.length && <p className="muted">Save a Combo to assign it to a Brew preset.</p>}
      {combos.map((combo) => <section className="list-row combo-list-row" key={combo.id}>
        <strong>{combo.name}</strong>
        {combo.entries.map((entry) => {
          const details = comboEntryDetails(entry, bags, profiles);
          return <span key={entry.id}>{details.bagLabel} · {details.profileLabel}</span>;
        })}
        {deleteId === combo.id ? <div className="row-actions">
          <span>Delete this Combo and clear its preset assignments?</span>
          <button type="button" className="ghost-button compact-button" disabled={busy} onClick={() => setDeleteId(undefined)}>Keep Combo</button>
          <button type="button" className="primary-button compact-button" disabled={busy} onClick={() => void commit(() => onDelete(combo.id))}>Delete Combo</button>
        </div> : <div className="row-actions">
          <button type="button" className="ghost-button compact-button" disabled={busy} onClick={() => openDraft(combo)}>Edit {combo.name}</button>
          <button type="button" className="ghost-button compact-button" disabled={busy} onClick={() => setDeleteId(combo.id)}>Delete {combo.name}</button>
        </div>}
      </section>)}
    </div>}
  </ComboDialog>;
}

export function ComboChoiceDialog({ combo, bags, profiles, busy, error, onChoose, onClose }: {
  combo: Combo;
  bags: Bag[];
  profiles: ProfileRecord[];
  busy: boolean;
  error?: string;
  onChoose: (entry: ComboEntry) => void;
  onClose: () => void;
}) {
  return <ComboDialog title={combo.name} busy={busy} onClose={onClose}>
    {error && <p role="alert" className="status-message error">{error}</p>}
    <div className="combo-form">
      {combo.entries.map((entry) => {
        const details = comboEntryDetails(entry, bags, profiles);
        return <button type="button" className="ghost-button combo-choice" key={entry.id}
          disabled={busy || !details.available} onClick={() => onChoose(entry)}>
          {details.bag && <BagArtwork bag={details.bag} />}
          <span><strong>{details.bagLabel}</strong><small>{details.profileLabel}</small></span>
        </button>;
      })}
    </div>
  </ComboDialog>;
}
