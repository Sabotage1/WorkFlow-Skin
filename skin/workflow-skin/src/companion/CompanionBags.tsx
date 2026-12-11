import { useState } from "react";
import { Plus } from "lucide-react";
import type { ReaPrimeApi } from "../api/reaprime";
import { fillMissingBagFields } from "../api/geminiBagScan";
import { BagForm } from "../components/BagForm";
import { BagArtwork } from "../components/BagArtwork";
import { createBag, readBags, updateStoredBag } from "../lib/bagPersistence";
import { bagTitle, DEFAULT_REQUIRED_BAG_FIELDS, missingBagFields, type Bag } from "../lib/bags";
import type { SkinSettings } from "../state/skinSettings";
import { PhoneBagScan } from "./PhoneBagScan";
import { notifySharedLibraryChanged } from "./sharedLibrary";

export function CompanionBags({ api, bags, settings, reload, onShots }: {
  api: ReaPrimeApi; bags: Bag[]; settings: SkinSettings; reload: () => void; onShots: (bagId: string) => void;
}) {
  const [scanning, setScanning] = useState(false);
  const [original, setOriginal] = useState<Bag>();
  const [draft, setDraft] = useState<Bag>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("");
  const configuredRequired = settings.requiredBagFields ?? (original
    ? DEFAULT_REQUIRED_BAG_FIELDS.filter((field) => original[field]?.trim())
    : DEFAULT_REQUIRED_BAG_FIELDS);
  const required = original
    ? configuredRequired
    : [...new Set(["roaster" as const, "bean" as const, ...configuredRequired])];

  function edit(bag?: Bag) {
    setError("");
    setNotice("");
    setScanning(false);
    setOriginal(bag);
    setDraft(bag ?? { id: "", beanId: "" });
  }

  async function save(bag: Bag) {
    setError("");
    const missing = missingBagFields(bag, required);
    if (missing.length) {
      setError("Complete the fields marked with an asterisk.");
      return;
    }
    try {
      if (original) {
        const latest = await readBags(api);
        const batch = latest.batches.find(({ id }) => id === original.id);
        const current = latest.bags.find(({ id }) => id === original.id);
        if (!batch || !current) throw new Error("This bag is no longer available.");
        const changes = Object.entries(bag).filter(([key, value]) => current[key as keyof Bag] !== value && original[key as keyof Bag] !== value);
        await updateStoredBag(api, { ...current, ...Object.fromEntries(changes) }, current, batch);
      } else {
        await createBag(api, bag);
      }
      setDraft(undefined);
      setNotice("Bag saved on the tablet.");
      void notifySharedLibraryChanged(api);
      reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save this bag.");
    }
  }

  return (
    <>
      <div className="companion-section-heading">
        <div><h2>Bags</h2><p>Your coffee library</p></div>
        {!draft && <button type="button" className="primary-button" onClick={() => edit()}><Plus size={18} /> Add bag</button>}
      </div>
      {error && <p className="companion-feedback error" role="alert">{error}</p>}
      {notice && <p className="companion-feedback" role="status">{notice}</p>}
      {draft ? <section className="companion-card">
        <BagForm key={original?.id ?? "new"} deviceOnly mode={original ? "edit" : "create"} value={draft}
          requiredFields={required} bagSort={settings.bagSort} savedPhotos={bags} onChange={setDraft}
          onPhoneScan={() => setScanning(true)}
          onCancel={() => { setDraft(undefined); setError(""); }} onSave={save} />
        {scanning && <PhoneBagScan api={api} onCancel={() => setScanning(false)}
          onApply={({ fields, photo }) => {
            setDraft((current) => current ? { ...fillMissingBagFields(current, fields), ...(photo ? { photo } : {}) } : current);
            setScanning(false);
            setNotice(Object.keys(fields).length ? "Check the scanned details before saving." : "Photo added. Fill in the bag details before saving.");
          }} />}
      </section> : <>
        <label className="companion-field">Search bags
          <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} />
        </label>
        <div className="companion-list">
          {bags.filter((bag) => [bagTitle(bag), bag.roaster, bag.bean, bag.country].join(" ").toLowerCase().includes(filter.trim().toLowerCase()))
            .map((bag) => <div className="companion-row companion-bag-row" key={bag.id}>
              <BagArtwork bag={bag} />
              <div><strong>{bagTitle(bag)}</strong><small>{[bag.country, bag.process, bag.roastDate?.slice(0, 10)].filter(Boolean).join(" · ")}</small></div>
              <div className="companion-actions">
                <button type="button" className="ghost-button" onClick={() => edit(bag)}>Edit</button>
                <button type="button" className="ghost-button" onClick={() => onShots(bag.id)}>Shots</button>
              </div>
            </div>)}
        </div>
        {!bags.length && <p className="companion-empty">Your bags will appear here.</p>}
      </>}
    </>
  );
}
