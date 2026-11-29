import { Check, ChevronDown, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { bagRoastDate, bagTitle, type Bag } from "../lib/bags";
import { BagArtwork } from "./BagArtwork";

export function BrewBagPicker({ bags, selectedBag, onSelect }: {
  bags: Bag[];
  selectedBag?: Bag;
  onSelect?: (bagId: string) => Promise<void> | void;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedRowRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const selectedName = selectedBag ? bagTitle(selectedBag) : "No bag selected";

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
      selectedRowRef.current?.focus();
    }
  }, [open]);

  async function chooseBag(bagId: string) {
    dialogRef.current?.close();
    if (!onSelect || (selectedBag?.id ?? "") === bagId) return;
    setSaving(true);
    try {
      await onSelect(bagId);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button ref={triggerRef} type="button" className="brew-bag-trigger" aria-label={`Current bag: ${selectedName}`}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-busy={saving}
      aria-disabled={saving || !onSelect} title={selectedName} onClick={() => { if (!saving && onSelect) setOpen(true); }}>
      {selectedBag && <BagArtwork bag={selectedBag} />}
      <strong>{selectedName}</strong>
      <ChevronDown size={17} aria-hidden="true" />
    </button>
    {open && <dialog ref={dialogRef} id={id} className="brew-bag-dialog" aria-labelledby={`${id}-title`}
      onClose={() => { setOpen(false); triggerRef.current?.focus({ preventScroll: true }); }}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="brew-bag-dialog-content">
        <header>
          <h2 id={`${id}-title`}>Choose a bag</h2>
          <button type="button" className="ghost-button brew-bag-close" aria-label="Close bag picker"
            onClick={() => dialogRef.current?.close()}><X size={19} aria-hidden="true" /></button>
        </header>
        <ul className="brew-bag-list" aria-label="Coffee bags">
          {bags.map((bag) => {
            const selected = selectedBag?.id === bag.id;
            const details = [bag.name?.trim() ? [bag.roaster, bag.bean].filter(Boolean).join(" · ") : undefined,
              bagRoastDate(bag.roastDate)].filter(Boolean).join(" · ");
            return <li key={bag.id}>
              <button ref={selected ? selectedRowRef : undefined} type="button" className="brew-bag-option"
                aria-pressed={selected} onClick={() => void chooseBag(bag.id)}>
                <BagArtwork bag={bag} lazy />
                <span className="brew-bag-option-text">
                  <strong>{bagTitle(bag)}</strong>
                  {details && <small>{details}</small>}
                </span>
                {selected && <Check size={19} aria-hidden="true" />}
              </button>
            </li>;
          })}
          {bags.length === 0 && <li className="muted brew-bag-empty">No bags available.</li>}
        </ul>
        {selectedBag && <footer>
          <button type="button" className="ghost-button" onClick={() => void chooseBag("")}>Clear selection</button>
        </footer>}
      </div>
    </dialog>}
  </>;
}
