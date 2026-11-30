import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { BAG_ICONS, MAX_BAG_PHOTO_LENGTH, bagTitle, compareBags, type Bag, type BagAppearance, type BagSort, type bagPhotoMatches } from "../lib/bags";
import { BagArtwork } from "./BagArtwork";

function bagPhoto(source: CanvasImageSource, width: number, height: number): string {
  if (width < 1 || height < 1) throw new Error("The photo is not ready yet.");
  const size = Math.min(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(size, 320);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot create a bag photo.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, (width - size) / 2, (height - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
  const image = canvas.toDataURL("image/jpeg", 0.78);
  if (image.length > MAX_BAG_PHOTO_LENGTH || !image.startsWith("data:image/jpeg;base64,")) throw new Error("Could not save that photo.");
  return image;
}

export function BagPhotoEditor({ value, bagSort, onChange, onUseMatch, importing, onImportingChange, matches }: {
  value: Bag;
  bagSort: BagSort;
  onChange: (patch: BagAppearance) => void;
  onUseMatch: (bag: Bag) => void;
  importing: boolean;
  onImportingChange: (importing: boolean) => void;
  matches: ReturnType<typeof bagPhotoMatches>;
}) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const matchingPhotos = matches.filter(({ score }) => score > 0);
  const visiblePhotos = showAll ? [...matches].sort((a, b) => compareBags(a.bag, b.bag, bagSort)) : matchingPhotos;
  const galleryId = useId();
  const galleryTitle = showAll ? "Saved photos" : "Matching photos";
  const camera = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const generation = useRef(0);
  const captureInput = useRef<HTMLInputElement>(null);
  const update = useRef(onChange);
  update.current = onChange;

  useEffect(() => () => {
    generation.current += 1;
    camera.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream]);

  const closeCamera = () => {
    generation.current += 1;
    camera.current?.getTracks().forEach((track) => track.stop());
    camera.current = null;
    setStream(null);
    setPending(false);
    onImportingChange(false);
  };

  const startCamera = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      captureInput.current?.click();
      return;
    }
    const request = ++generation.current;
    setPending(true);
    try {
      const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      if (request !== generation.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      camera.current = next;
      setStream(next);
    } catch {
      if (request === generation.current) setError("Camera unavailable. Check camera access for this skin or choose a photo.");
    } finally {
      if (request === generation.current) setPending(false);
    }
  };

  const importPhoto = async (file?: File) => {
    if (!file) return;
    closeCamera();
    const request = generation.current;
    onImportingChange(true);
    let url: string | undefined;
    setError("");
    try {
      url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      await image.decode();
      const photo = bagPhoto(image, image.naturalWidth, image.naturalHeight);
      if (request === generation.current) update.current({ photo });
    } catch {
      if (request === generation.current) setError("Could not read that photo. Choose a valid image.");
    } finally {
      if (url) URL.revokeObjectURL(url);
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
          return <button type="button" key={bag.id} className="ghost-button bag-photo-option"
            aria-label={showAll ? `Use photo from ${title}` : `Use photo and details from ${title}`} aria-pressed={selected}
            onClick={() => {
              closeCamera();
              if (showAll) onChange({ photo });
              else onUseMatch(bag);
            }}>
            <BagArtwork bag={bag} />
            <span className="bag-photo-option-title">{title}</span>
            {selected && <Check className="bag-photo-selected" size={17} aria-hidden="true" />}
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
