import { Check, ChevronDown, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { bagTitle, type Bag } from "../lib/bags";
import { BagArtwork } from "./BagArtwork";
import { BagListItem } from "./BagListItem";

type BagPickerProps = {
  bags: Bag[];
  label: string;
  emptyLabel?: string;
  showRoaster?: boolean;
} & (
  { multiple?: false; value: string; onSelect?: (bagId: string) => Promise<void> | void } |
  { multiple: true; value: string[]; onSelect: (bagIds: string[]) => void }
);

export function BagPicker(props: BagPickerProps) {
  const { bags, label, emptyLabel = "No bag selected", showRoaster = false } = props;
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedRowRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const savedIds = props.multiple ? props.value : props.value ? [props.value] : [];
  const selectedIds = props.multiple ? draftIds : savedIds;
  const selectedBag = savedIds.length === 1 ? bags.find(({ id }) => id === savedIds[0]) : undefined;
  const selectedName = savedIds.length > 1 ? `${savedIds.length} bags selected` :
    selectedBag ? bagTitle(selectedBag) : savedIds.length ? "Saved bag is unavailable" : emptyLabel;
  const unavailableIds = props.multiple ? draftIds.filter((id) => !bags.some((bag) => bag.id === id)) : [];

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
      selectedRowRef.current?.focus();
    }
  }, [open]);

  async function chooseBag(bagId: string) {
    if (props.multiple) {
      setDraftIds((ids) => ids.includes(bagId) ? ids.filter((id) => id !== bagId) : [...ids, bagId]);
      return;
    }
    dialogRef.current?.close();
    if (!props.onSelect || props.value === bagId) return;
    setSaving(true);
    try {
      await props.onSelect(bagId);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button ref={triggerRef} type="button" className="bag-picker-trigger" aria-label={`${label}: ${selectedName}`}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-busy={saving}
      aria-disabled={saving || !props.onSelect} title={selectedName} onClick={() => {
        if (saving || !props.onSelect) return;
        if (props.multiple) setDraftIds(props.value);
        setOpen(true);
      }}>
      {selectedBag && <BagArtwork bag={selectedBag} />}
      {showRoaster && selectedBag ? <span className="labelled-values">
        {selectedBag.roaster?.trim() && <span><small>Roaster</small><strong dir="auto">{selectedBag.roaster.trim()}</strong></span>}
        <span><small>Bag name</small><strong dir="auto">{selectedBag.name?.trim() || selectedBag.bean?.trim() || "Unnamed bag"}</strong></span>
      </span> : <strong>{selectedName}</strong>}
      <ChevronDown size={17} aria-hidden="true" />
    </button>
    {open && <dialog ref={dialogRef} id={id} className="bag-picker-dialog" aria-labelledby={`${id}-title`}
      onCancel={(event) => event.stopPropagation()}
      onClose={() => { setOpen(false); triggerRef.current?.focus({ preventScroll: true }); }}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="bag-picker-content">
        <header>
          <h2 id={`${id}-title`}>{props.multiple ? "Choose bags" : "Choose a bag"}</h2>
          <button type="button" className="ghost-button bag-picker-close" aria-label="Close bag picker"
            onClick={() => dialogRef.current?.close()}><X size={19} aria-hidden="true" /></button>
        </header>
        <ul className="bag-picker-list" aria-label="Coffee bags">
          {bags.map((bag) => {
            const selected = selectedIds.includes(bag.id);
            return <li key={bag.id}>
              <button ref={savedIds[0] === bag.id ? selectedRowRef : undefined} type="button" className="bag-list-row"
                aria-pressed={selected} onClick={() => void chooseBag(bag.id)}>
                <BagListItem bag={bag} />
                {selected && <Check size={19} aria-hidden="true" />}
              </button>
            </li>;
          })}
          {unavailableIds.map((id) => <li key={id}>
            <button type="button" className="bag-list-row" aria-pressed="true" onClick={() => void chooseBag(id)}>
              <BagListItem title="Saved bag is unavailable" detail="Tap to remove" />
              <Check size={19} aria-hidden="true" />
            </button>
          </li>)}
          {bags.length === 0 && <li className="muted bag-picker-empty">No bags available.</li>}
        </ul>
        {props.multiple ? <footer className="bag-picker-actions">
          <button type="button" className="ghost-button" disabled={!draftIds.length} onClick={() => setDraftIds([])}>
            Clear selection
          </button>
          <button type="button" className="primary-button" onClick={() => {
            dialogRef.current?.close();
            props.onSelect(draftIds);
          }}>{draftIds.length ? `Use ${draftIds.length} ${draftIds.length === 1 ? "bag" : "bags"}` : emptyLabel}</button>
        </footer> : props.value && <footer>
          <button type="button" className="ghost-button" onClick={() => void chooseBag("")}>
            {emptyLabel === "No bag selected" ? "Clear selection" : emptyLabel}
          </button>
        </footer>}
      </div>
    </dialog>}
  </>;
}
