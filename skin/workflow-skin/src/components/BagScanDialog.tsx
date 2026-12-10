import { Camera, Flashlight, FlashlightOff, FlipHorizontal2, ScanFace, SwitchCamera } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { automaticRoasterFields, canFillFromRoaster, fillMissingBagFields, lookUpRoasterBag, readBagLabels, type ScannedBagFields } from "../api/geminiBagScan";
import { cropFrontLabel, readBagImage, scanPhoto } from "../lib/bagPhotos";
import type { RequiredBagField } from "../lib/bags";
import { useBagCamera, type CameraFacing } from "../state/useBagCamera";

export type BagScanResult = {
  fields: ScannedBagFields;
  photo?: string;
  sourceUrl?: string;
  roasterUrl?: string;
  websiteFailed?: boolean;
};

type BagSide = "front" | "back";
const MIRRORED_PREVIEW_KEY = "workflow-skin:bag-scan-mirror-preview";
const defaultMirroring: Record<CameraFacing, boolean> = { user: true, environment: false };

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
  const [mirroring, setMirroring] = useState(() => {
    try {
      return {
        user: localStorage.getItem(`${MIRRORED_PREVIEW_KEY}:user`) !== "false",
        environment: localStorage.getItem(`${MIRRORED_PREVIEW_KEY}:environment`) === "true"
      };
    } catch {
      return defaultMirroring;
    }
  });
  const [facing, setFacing] = useState<CameraFacing>("user");
  const [flashOn, setFlashOn] = useState(false);
  const [settingFlash, setSettingFlash] = useState(false);
  const camera = useBagCamera();
  const track = camera.stream?.getVideoTracks()[0];
  const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
  const supportsFlash = capabilities?.torch === true;
  const switchLabel = facing === "user" ? "Switch to rear camera" : "Switch to front camera";
  const flashLabel = supportsFlash ? "Flash" : "Flash unavailable on this camera";
  const mirrored = mirroring[facing];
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

  async function openCamera(next: CameraFacing) {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInput.current?.setAttribute("capture", next);
      cameraInput.current?.click();
      return;
    }
    setFacing(next);
    setFlashOn(false);
    setSettingFlash(false);
    try { await camera.start(next); }
    catch {
      setError(next === "user"
        ? "Front camera unavailable. Check camera access or choose a photo."
        : "Rear camera unavailable. Try the front camera or choose a photo.");
    }
  }

  function togglePreviewMirror() {
    const next = !mirrored;
    setMirroring({ ...mirroring, [facing]: next });
    try { localStorage.setItem(`${MIRRORED_PREVIEW_KEY}:${facing}`, String(next)); }
    catch { /* Keep the current scan usable when storage is unavailable. */ }
  }

  async function toggleFlash() {
    if (!track || !supportsFlash || settingFlash) return;
    const generation = camera.generation.current;
    const next = !flashOn;
    const constraint: MediaTrackConstraintSet & { torch: boolean } = { torch: next };
    setError("");
    setSettingFlash(true);
    try {
      await track.applyConstraints({ advanced: [constraint] });
      if (generation !== camera.generation.current) return;
      const actual = track.getSettings().torch;
      if (typeof actual === "boolean" && actual !== next) throw new Error("Flash did not change.");
      setFlashOn(next);
    } catch {
      if (generation === camera.generation.current) setError("Could not change the flash on this camera.");
    } finally {
      if (generation === camera.generation.current) setSettingFlash(false);
    }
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
            <video ref={camera.video} autoPlay playsInline muted className={mirrored ? "is-mirrored" : undefined}
              aria-label={facing === "user" ? "Front-facing camera preview" : "Rear-facing camera preview"} />
            <div className="row-actions">
              <button type="button" className="primary-button compact-button" onClick={capture}><Camera size={18} aria-hidden="true" /> Capture {side}</button>
              <button type="button" className="ghost-button bag-camera-icon" aria-label="Mirror preview" title="Mirror preview"
                aria-pressed={mirrored} onClick={togglePreviewMirror}><FlipHorizontal2 size={20} aria-hidden="true" /></button>
              <button type="button" className="ghost-button bag-camera-icon" aria-label={switchLabel} title={switchLabel}
                onClick={() => void openCamera(facing === "user" ? "environment" : "user")}><SwitchCamera size={20} aria-hidden="true" /></button>
              <button type="button" className="ghost-button bag-camera-icon" aria-label={flashLabel} title={flashLabel}
                aria-pressed={flashOn} disabled={!supportsFlash || settingFlash} onClick={() => void toggleFlash()}>
                {flashOn ? <Flashlight size={20} aria-hidden="true" /> : <FlashlightOff size={20} aria-hidden="true" />}
              </button>
            </div>
          </div>}
          <div className="row-actions">
            {!camera.stream && <>
              <button type="button" className="primary-button compact-button" aria-label="Use front camera"
                disabled={camera.pending || importing} onClick={() => void openCamera("user")}>
                <ScanFace size={18} aria-hidden="true" /> Front
              </button>
              <button type="button" className="ghost-button compact-button" aria-label="Use rear camera"
                disabled={camera.pending || importing} onClick={() => void openCamera("environment")}>
                <Camera size={18} aria-hidden="true" /> Rear
              </button>
            </>}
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
        {camera.pending && <p role="status">Opening camera…</p>}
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
