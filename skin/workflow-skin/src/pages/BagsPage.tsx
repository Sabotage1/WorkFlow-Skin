import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BagForm } from "../components/BagForm";
import { BagArtwork } from "../components/BagArtwork";
import { BagHistory, type BagShotPage } from "../components/BagHistory";
import type { ShotRecord } from "../api/types";
import { BAG_FIELD_LABELS, DEFAULT_BAG_SORT, DEFAULT_REQUIRED_BAG_FIELDS, bagTitle, filterBags, missingBagFields, type Bag, type BagFilters, type BagSort, type GrindEntry, type RequiredBagField } from "../lib/bags";

const emptyBag: Bag = {
  id: "draft",
  beanId: "draft",
  name: "",
  roaster: "",
  bean: "",
  country: "",
  region: "",
  process: "",
  roastDate: "",
  roastLevel: "",
  notes: ""
};

export function BagsPage({
  bags,
  bagSort = DEFAULT_BAG_SORT,
  requiredBagFields,
  onSaveBag,
  onUpdateBag,
  onArchiveBag,
  loadBrews,
  loadGrinds,
  addGrind,
  openShot,
  loadSavedPhotos,
  shots
}: {
  bags: Bag[];
  bagSort?: BagSort;
  requiredBagFields?: readonly RequiredBagField[];
  onSaveBag: (bag: Bag) => Promise<void> | void;
  onUpdateBag?: (bag: Bag) => Promise<void> | void;
  onArchiveBag?: (bag: Bag) => Promise<void> | void;
  loadBrews?: (bagId: string, offset: number) => Promise<BagShotPage>;
  loadGrinds?: (bagId: string) => Promise<GrindEntry[]>;
  addGrind?: (bagId: string, entry: GrindEntry) => Promise<GrindEntry[]>;
  openShot?: (shot: ShotRecord) => void;
  loadSavedPhotos?: () => Promise<Bag[]>;
  shots?: ShotRecord[];
}) {
  const [filters, setFilters] = useState<BagFilters>({});
  const [draft, setDraft] = useState<Bag>(emptyBag);
  const [editingBagId, setEditingBagId] = useState<string | null>(null);
  const [showBagForm, setShowBagForm] = useState(false);
  const [bagFormOpenVersion, setBagFormOpenVersion] = useState(0);
  const [historyBagId, setHistoryBagId] = useState<string | null>(null);
  const [savedPhotos, setSavedPhotos] = useState<Bag[]>([]);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const errorBanner = useRef<HTMLParagraphElement>(null);
  const bagForm = useRef<HTMLFormElement>(null);
  const visibleBags = useMemo(() => filterBags(bags, filters), [bags, filters]);
  const editingBag = editingBagId ? bags.find((bag) => bag.id === editingBagId) : undefined;
  // Existing bags can still be updated with their original incomplete details until requirements are configured.
  const requiredFields = requiredBagFields ?? (editingBag
    ? DEFAULT_REQUIRED_BAG_FIELDS.filter((field) => editingBag[field]?.trim())
    : DEFAULT_REQUIRED_BAG_FIELDS);
  const formOpen = showBagForm || Boolean(editingBag);
  const photoLibrary = useMemo(() => [...bags, ...savedPhotos.filter((photo) => !bags.some(({ id }) => id === photo.id))], [bags, savedPhotos]);

  useEffect(() => {
    if (status?.type !== "error") return;
    errorBanner.current?.scrollIntoView?.({ block: "start" });
    errorBanner.current?.focus({ preventScroll: true });
  }, [status]);

  useEffect(() => {
    bagForm.current?.scrollIntoView?.({ block: "start" });
    bagForm.current?.focus({ preventScroll: true });
  }, [bagFormOpenVersion]);

  useEffect(() => {
    if (!formOpen || !loadSavedPhotos) return;
    let alive = true;
    void loadSavedPhotos().then((photos) => { if (alive) setSavedPhotos(photos); }).catch(() => undefined);
    return () => { alive = false; };
  }, [formOpen, loadSavedPhotos]);

  const openCreateForm = () => {
    setDraft(emptyBag);
    setEditingBagId(null);
    setShowBagForm(true);
    setBagFormOpenVersion((version) => version + 1);
    setStatus(null);
  };

  const saveDraft = async (bag: Bag) => {
    const missing = missingBagFields(bag, requiredFields);
    if (missing.length > 0) {
      setStatus({ type: "error", message: `Complete the required fields to save this bag. Missing ${missing.map((field) => BAG_FIELD_LABELS[field]).join(", ")}.` });
      return;
    }

    try {
      if (editingBag && onUpdateBag) {
        await onUpdateBag(bag);
      } else {
        await onSaveBag(bag);
      }
      setDraft(emptyBag);
      setEditingBagId(null);
      setShowBagForm(false);
      setStatus({ type: "success", message: editingBag ? "Bag updated" : "Bag saved" });
    } catch (error) {
      setStatus({ type: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  const archiveBag = async (bag: Bag) => {
    if (!onArchiveBag) return;
    try {
      await onArchiveBag(bag);
      setStatus({ type: "success", message: "Bag archived" });
    } catch (error) {
      setStatus({ type: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <>
      {status?.type === "error" && (
        <p ref={errorBanner} className="status-message error" role="alert" tabIndex={-1}>
          {status.message}
        </p>
      )}
      <div className="page-title-row">
        <h1 className="visually-hidden">Bags</h1>
        <button type="button" className="primary-button compact-button" onClick={openCreateForm}>
          <Plus aria-hidden="true" size={16} />
          Add Bag
        </button>
      </div>
      <div className="workflow-grid">
        {formOpen && (
          <section className="wide">
            <BagForm
              key={editingBag?.id ?? `new-${bagFormOpenVersion}`}
              ref={bagForm}
              value={draft}
              bagSort={bagSort}
              requiredFields={requiredFields}
              onChange={setDraft}
              savedPhotos={photoLibrary}
              shots={shots}
              mode={editingBag ? "edit" : "create"}
              onCancel={() => {
                setDraft(emptyBag);
                setEditingBagId(null);
                setShowBagForm(false);
                setStatus(null);
              }}
              onSave={saveDraft}
            />
          </section>
        )}
        {status?.type === "success" && (
          <section className="wide">
            <p className="status-message" role="status">
              {status.message}
            </p>
          </section>
        )}
      <section className="panel wide">
        <h2>Bag Filters</h2>
        <div className="form-grid">
          <label>
            Roaster
            <input value={filters.roaster ?? ""} onChange={(event) => setFilters({ ...filters, roaster: event.target.value })} />
          </label>
          <label>
            Bag Name
            <input value={filters.name ?? ""} onChange={(event) => setFilters({ ...filters, name: event.target.value })} />
          </label>
          <label>
            Bean
            <input value={filters.bean ?? ""} onChange={(event) => setFilters({ ...filters, bean: event.target.value })} />
          </label>
          <label>
            Country
            <input value={filters.country ?? ""} onChange={(event) => setFilters({ ...filters, country: event.target.value })} />
          </label>
          <label>
            Process
            <input value={filters.process ?? ""} onChange={(event) => setFilters({ ...filters, process: event.target.value })} />
          </label>
          <label>
            Roast Level
            <input value={filters.roastLevel ?? ""} onChange={(event) => setFilters({ ...filters, roastLevel: event.target.value })} />
          </label>
        </div>
      </section>
      <section className="panel wide" aria-label="Bag library">
        {visibleBags.map((bag) => (
          <div className="list-row" key={bag.id}>
            <div className="bag-artwork-row">
              <BagArtwork bag={bag} />
              <div className="bag-identity">
                <strong>{bagTitle(bag)}</strong>
                <span className="muted">{[bag.country, bag.process, bag.roastLevel].filter(Boolean).join(" · ")}</span>
              </div>
            </div>
            <div className="row-actions">
              <button type="button" className="ghost-button compact-button" aria-expanded={historyBagId === bag.id}
                aria-label={`History for ${bagTitle(bag)}`} onClick={() => setHistoryBagId(historyBagId === bag.id ? null : bag.id)}>
                History
              </button>
              <button
                type="button"
                className="ghost-button compact-button"
                onClick={() => {
                  setDraft(bag);
                  setEditingBagId(bag.id);
                  setShowBagForm(true);
                  setBagFormOpenVersion((version) => version + 1);
                  setStatus(null);
                }}
              >
                Edit {bagTitle(bag)}
              </button>
              {onArchiveBag && (
                <button type="button" className="ghost-button compact-button" onClick={() => void archiveBag(bag)}>
                  Archive
                </button>
              )}
            </div>
            {historyBagId === bag.id && <BagHistory key={bag.id} bag={bag} loadBrews={loadBrews} loadGrinds={loadGrinds} addGrind={addGrind} openShot={openShot} />}
          </div>
        ))}
      </section>
      </div>
    </>
  );
}
