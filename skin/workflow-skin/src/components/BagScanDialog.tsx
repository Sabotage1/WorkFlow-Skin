import { useEffect, useId, useRef, useState } from "react";
import { automaticRoasterFields, canFillFromRoaster, fillMissingBagFields, lookUpRoasterBag, readBagLabels, type ScannedBagFields } from "../api/geminiBagScan";
import { cropFrontLabel, readBagImage, scanPhoto } from "../lib/bagPhotos";
import type { RequiredBagField } from "../lib/bags";
import { useFrontCamera } from "../state/useFrontCamera";

export type BagScanResult = {
  fields: ScannedBagFields;
  photo?: string;
  sourceUrl?: string;
  roasterUrl?: string;
  websiteFailed?: boolean;
};

type BagSide = "front" | "back";

export function BagScanDialog({ apiKey, draft, requiredFields, onCancel, onApply }: {
  apiKey: string;
  draft: ScannedBagFields;
  requiredFields: readonly RequiredBagField[];
  onCancel: () => void;
  onApply: (result: BagScanResult) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const work = useRef<AbortController | null>(null);
  const title = useId();
  const [side, setSide] = useState<BagSide>("front");
  const [front, setFront] = useState<string>();
  const [back, setBack] = useState<string>();
  const [importing, setImporting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const camera = useFrontCamera();
  const ready = Boolean(front && back);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => work.current?.abort();
  }, []);

  function acceptPhoto(photo: string) {
    setError("");
    if (side === "front") {
      setFront(photo);
      if (back) camera.stop();
      else setSide("back");
    } else {
      setBack(photo);
      if (front) camera.stop();
      else setSide("front");
    }
  }

  function retake(next: BagSide) {
    if (next === "front") setFront(undefined);
    else setBack(undefined);
    setSide(next);
    setError("");
  }

  async function openCamera() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInput.current?.click();
      return;
    }
    try { await camera.start(); }
    catch { setError("Camera unavailable. Check camera access or choose a photo."); }
  }

  function capture() {
    const video = camera.video.current;
    if (!video) return;
    try { acceptPhoto(scanPhoto(video, video.videoWidth, video.videoHeight)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not capture the bag photo."); }
  }

  async function importSide(file?: File) {
    if (!file || importing) return;
    camera.stop();
    const generation = camera.generation.current;
    setImporting(true);
    setError("");
    try {
      const photo = await readBagImage(file, scanPhoto);
      if (generation === camera.generation.current) acceptPhoto(photo);
    } catch {
      if (generation === camera.generation.current) setError("Could not read that photo. Choose a valid image.");
    } finally {
      if (generation === camera.generation.current) setImporting(false);
    }
  }

  async function analyze() {
    if (!front || !back || work.current) return;
    const controller = new AbortController();
    work.current = controller;
    setError("");
    setStatus("Reading both sides…");
    try {
      const scanned = await readBagLabels(apiKey, front, back, controller.signal);
      let fields = scanned.fields;
      const photo = scanned.frontLabelBox ? await cropFrontLabel(front, scanned.frontLabelBox).catch(() => undefined) : undefined;
      if (controller.signal.aborted) return;
      const identity = fillMissingBagFields(draft, fields);
      const missing = automaticRoasterFields(identity, requiredFields);
      let sourceUrl: string | undefined;
      let websiteFailed = false;
      if (scanned.roasterUrl && missing.length > 0 && canFillFromRoaster(identity)) {
        setStatus("Checking the roaster’s site…");
        try {
          const details = await lookUpRoasterBag(apiKey, identity, scanned.roasterUrl, controller.signal, missing);
          if (details) {
            fields = fillMissingBagFields(fields, details.fields);
            sourceUrl = details.sourceUrl;
          }
        } catch {
          websiteFailed = true;
        }
      }
      if (!controller.signal.aborted) onApply({ fields, photo, roasterUrl: scanned.roasterUrl, sourceUrl, websiteFailed });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not read the bag.");
    } finally {
      if (!controller.signal.aborted) setStatus("");
      if (work.current === controller) work.current = null;
    }
  }

  return <dialog ref={dialog} className="bag-scan-dialog bag-picker-dialog" aria-labelledby={title}
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onCancel(); }}>
    <div className="bag-picker-content bag-scan-content">
      <header><h2 id={title}>Scan bag</h2><button type="button" className="ghost-button compact-button" onClick={onCancel}>Cancel scan</button></header>
      <div className="bag-scan-body">
        {ready ? <p>Both sides are ready. WorkFlow sends the photos to Google Gemini and saves only the cropped front label as the bag image.</p>
          : <p>{side === "front" ? "Front · Hold the label straight and fill the frame." : "Back · Turn the bag around and keep the details in focus."}</p>}
        {(front || back) && <div className="bag-scan-previews">
          {front && <figure><img src={front} alt="Captured front of the bag" />
            <button type="button" className="ghost-button compact-button" disabled={Boolean(status) || importing} onClick={() => retake("front")}>Retake front</button>
          </figure>}
          {back && <figure><img src={back} alt="Captured back of the bag" />
            <button type="button" className="ghost-button compact-button" disabled={Boolean(status) || importing} onClick={() => retake("back")}>Retake back</button>
          </figure>}
        </div>}
        {!ready && <>
          {camera.stream && <div className="bag-scan-camera">
            <video ref={camera.video} autoPlay playsInline muted aria-label="Front-facing camera preview" />
            <button type="button" className="primary-button compact-button" onClick={capture}>Capture {side}</button>
          </div>}
          <div className="row-actions">
            {!camera.stream && <button type="button" className="primary-button compact-button" disabled={camera.pending || importing}
              onClick={() => void openCamera()}>{camera.pending ? "Opening camera…" : "Use front camera"}</button>}
            <label className="ghost-button compact-button bag-photo-upload">Choose {side} photo
              <input type="file" accept="image/*" className="visually-hidden" disabled={importing}
                onChange={(event) => {
                  void importSide(event.currentTarget.files?.[0]);
                  event.currentTarget.value = "";
                }} />
            </label>
            <input ref={cameraInput} type="file" accept="image/*" capture="user" hidden
              onChange={(event) => {
                void importSide(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }} />
          </div>
        </>}
        {importing && <p role="status">Preparing photo…</p>}
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      {ready && <footer><button type="button" className="primary-button" disabled={Boolean(status)} onClick={() => void analyze()}>
        Read both sides
      </button></footer>}
    </div>
  </dialog>;
}
