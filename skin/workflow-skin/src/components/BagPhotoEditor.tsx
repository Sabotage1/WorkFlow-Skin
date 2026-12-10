import { Check } from "lucide-react";
import { useId, useRef, useState } from "react";
import { BAG_ICONS, bagTitle, compareBags, type Bag, type BagAppearance, type BagSort, type bagPhotoMatches } from "../lib/bags";
import { bagPhoto, readBagImage } from "../lib/bagPhotos";
import { useFrontCamera } from "../state/useFrontCamera";
import { BagArtwork } from "./BagArtwork";
import { BagListItem } from "./BagListItem";

export function BagPhotoEditor({ value, bagSort, onChange, onUseMatch, importing, onImportingChange, matches }: {
  value: Bag;
  bagSort: BagSort;
  onChange: (patch: BagAppearance) => void;
  onUseMatch: (bag: Bag) => void;
  importing: boolean;
  onImportingChange: (importing: boolean) => void;
  matches: ReturnType<typeof bagPhotoMatches>;
}) {
  const { stream, pending, video, generation, start, stop } = useFrontCamera();
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const matchingPhotos = matches.filter(({ score }) => score > 0);
  const visiblePhotos = (showAll ? [...matches] : matchingPhotos).sort((a, b) => compareBags(a.bag, b.bag, bagSort));
  const galleryId = useId();
  const galleryTitle = showAll ? "Saved photos" : "Matching photos";
  const captureInput = useRef<HTMLInputElement>(null);
  const update = useRef(onChange);
  update.current = onChange;

  const closeCamera = () => {
    stop();
    onImportingChange(false);
  };

  const startCamera = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      captureInput.current?.click();
      return;
    }
    try {
      await start();
    } catch {
      setError("Camera unavailable. Check camera access for this skin or choose a photo.");
    }
  };

  const importPhoto = async (file?: File) => {
    if (!file) return;
    closeCamera();
    const request = generation.current;
    onImportingChange(true);
    setError("");
    try {
      const photo = await readBagImage(file, bagPhoto);
      if (request === generation.current) update.current({ photo });
    } catch {
      if (request === generation.current) setError("Could not read that photo. Choose a valid image.");
    } finally {
      if (request === generation.current) onImportingChange(false);
    }
  };

  const takePhoto = () => {
    const frame = video.current;
    if (!frame) return;
    try {
      onChange({ photo: bagPhoto(frame, frame.videoWidth, frame.videoHeight) });
      setError("");
      closeCamera();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not take the photo.");
    }
  };

  return <div className="bag-photo-editor">
    <small className="muted">Photos match automatically as you enter the roaster, bag name, or bean.</small>
    {matches.length > 0 && <div className="bag-photo-library">
      <div className="bag-photo-library-heading">
        {visiblePhotos.length > 0 && <strong>{galleryTitle}</strong>}
        <button type="button" className="ghost-button compact-button"
          aria-controls={visiblePhotos.length > 0 ? galleryId : undefined} onClick={() => setShowAll(!showAll)}>
          {showAll ? matchingPhotos.length > 0 ? "Show matches" : "Hide saved photos" : "Browse all photos"}
        </button>
      </div>
      {!showAll && visiblePhotos.length > 0 && <small className="muted">Choose a match to fill the bag details.</small>}
      {visiblePhotos.length > 0 && <div className="bag-photo-grid" id={galleryId} role="group" aria-label={galleryTitle}>
        {visiblePhotos.map(({ bag, photo }) => {
          const selected = photo === value.photo;
          const title = bagTitle(bag);
          return <button type="button" key={bag.id} className="bag-list-row"
            aria-label={showAll ? `Use photo from ${title}` : `Use photo and details from ${title}`} aria-pressed={selected}
            onClick={() => {
              closeCamera();
              if (showAll) onChange({ photo });
              else onUseMatch(bag);
            }}>
            <BagListItem bag={bag} />
            {selected && <Check size={19} aria-hidden="true" />}
          </button>;
        })}
      </div>}
    </div>}
    <div className="bag-artwork-row">
      <BagArtwork bag={value} />
      <label className="settings-field">Bag icon
        <select value={value.icon ?? "bean"} onChange={(event) => {
          const icon = BAG_ICONS.find((option) => option === event.target.value);
          if (icon) {
            closeCamera();
            onChange({ icon, photo: undefined });
          }
        }}>
          {BAG_ICONS.map((icon) => <option value={icon} key={icon}>{icon[0].toUpperCase() + icon.slice(1)}</option>)}
        </select>
      </label>
    </div>
    <div className="row-actions">
      {!stream && !pending && <button type="button" className="ghost-button compact-button" disabled={importing} onClick={() => void startCamera()}>Take photo</button>}
      {(stream || pending) && <button type="button" className="ghost-button compact-button" onClick={closeCamera}>Cancel camera</button>}
      <label className="ghost-button compact-button bag-photo-upload">Choose photo
        <input type="file" className="visually-hidden" accept="image/*" onChange={(event) => {
          void importPhoto(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }} />
      </label>
      <input ref={captureInput} type="file" accept="image/*" capture="user" hidden onChange={(event) => {
        void importPhoto(event.currentTarget.files?.[0]);
        event.currentTarget.value = "";
      }} />
      {value.photo && <button type="button" className="ghost-button compact-button" onClick={() => {
        closeCamera();
        onChange({ photo: undefined });
      }}>Use icon instead</button>}
    </div>
    {importing && <p role="status">Preparing photo…</p>}
    {stream && <div className="bag-camera-preview">
      <video ref={video} autoPlay playsInline muted aria-label="Front camera preview" />
      <button type="button" className="primary-button compact-button" onClick={takePhoto}>Capture photo</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
