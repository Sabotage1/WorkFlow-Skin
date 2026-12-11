import { useEffect, useId, useRef, useState } from "react";
import type { ShotRecord } from "../api/types";
import { BAG_FIELD_LABELS, missingBagFields, type Bag, type BagSort, type RequiredBagField } from "../lib/bags";
import { BagForm } from "./BagForm";

export function ReviewBagDialog({ bagSort, requiredFields, bags, shots, onCreate, onClose, onCreated, deviceOnly = false }: {
  bagSort: BagSort;
  requiredFields: readonly RequiredBagField[];
  bags: Bag[];
  shots: ShotRecord[];
  onCreate: (bag: Bag) => Promise<Bag>;
  onClose: () => void;
  onCreated: (bag: Bag) => void;
  deviceOnly?: boolean;
}) {
  const [draft, setDraft] = useState<Bag>({ id: "draft", beanId: "draft" });
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const saving = useRef(false);
  const label = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  useEffect(() => {
    if (error) errorMessage.current?.focus();
  }, [error]);

  function close() {
    if (saving.current) return;
    dialog.current?.close();
    onClose();
  }

  async function save(bag: Bag) {
    const missing = missingBagFields(bag, requiredFields);
    if (missing.length) {
      setError(`Complete the required fields to save this bag. Missing ${missing.map((field) => BAG_FIELD_LABELS[field]).join(", ")}.`);
      return;
    }
    saving.current = true;
    setError("");
    try {
      const created = await onCreate(bag);
      dialog.current?.close();
      onCreated(created);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the bag.");
    } finally {
      saving.current = false;
    }
  }

  return <dialog ref={dialog} className="bag-picker-dialog review-bag-dialog" aria-labelledby={label}
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); close(); }}>
    <div className="bag-picker-content review-bag-content">
      <span id={label} className="visually-hidden">Add a bag from Shot Review</span>
      {error && <p ref={errorMessage} role="alert" tabIndex={-1} className="status-message error">{error}</p>}
      <BagForm deviceOnly={deviceOnly} value={draft} onChange={setDraft} bagSort={bagSort} requiredFields={requiredFields}
        savedPhotos={bags} shots={shots} onSave={save} onCancel={close} />
    </div>
  </dialog>;
}
