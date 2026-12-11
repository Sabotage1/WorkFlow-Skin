import { Camera } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import { bagPhoto, readBagImage, scanPhoto } from "../lib/bagPhotos";
import { GEMINI_SETUP_REMINDER, MAX_PHONE_SCAN_PHOTO, readScannerStatus, sendPhoneBagScan, type PhoneScanResult, type ScanPhotos } from "./phoneScanRelay";

type BagRead = Exclude<PhoneScanResult, { error: string }>;

function PhotoInput({ side, image, disabled, onPhoto }: {
  side: "front" | "back";
  image?: string;
  disabled: boolean;
  onPhoto: (file: File) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  function choose(input: HTMLInputElement | null) {
    if (!input) return;
    input.value = "";
    input.click();
  }
  function fileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (file) onPhoto(file);
  }
  return <div className="phone-bag-scan-side">
    <strong>{side === "front" ? "Front label" : "Back label (optional)"}</strong>
    {image && <img src={image} alt={`${side} label preview`} />}
    <div className="companion-actions">
      <button type="button" className="ghost-button" onClick={() => choose(camera.current)} disabled={disabled}>
        <Camera size={17} aria-hidden="true" /> {image ? "Retake" : "Take"} {side} photo
      </button>
      <button type="button" className="ghost-button" onClick={() => choose(library.current)} disabled={disabled}>Choose {side} photo</button>
    </div>
    <input ref={camera} type="file" accept="image/*" capture="environment" aria-label={`Camera photo of ${side} label`} hidden onChange={fileSelected} />
    <input ref={library} type="file" accept="image/*" aria-label={`File for ${side} label`} hidden onChange={fileSelected} />
  </div>;
}

export function PhoneBagScan({ api, onCancel, onApply }: {
  api: ReaPrimeApi;
  onCancel: () => void;
  onApply: (result: BagRead) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const operation = useRef<AbortController | null>(null);
  const active = useRef(false);
  const [photos, setPhotos] = useState<ScanPhotos>({ front: "" });
  const [scanner, setScanner] = useState<"ready" | "missing-key" | "offline">();
  const [frontBagPhoto, setFrontBagPhoto] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"photo" | "scan">();

  useEffect(() => {
    active.current = true;
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    return () => {
      active.current = false;
      operation.current?.abort();
      if (element?.open) element.close();
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let checking = false;
    async function check() {
      if (stopped || checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        const status = await readScannerStatus(api);
        if (!stopped) setScanner(status.kind);
      } catch {
        if (!stopped) setScanner("offline");
      } finally {
        checking = false;
      }
    }
    void check();
    const timer = window.setInterval(check, 2000);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [api]);

  async function acceptPhoto(side: keyof ScanPhotos, file: File) {
    setBusy("photo");
    setError("");
    try {
      const { image, photo } = await readBagImage(file, (source, width, height) => ({
        image: scanPhoto(source, width, height, MAX_PHONE_SCAN_PHOTO),
        photo: side === "front" ? bagPhoto(source, width, height) : undefined
      }));
      if (!active.current) return;
      setPhotos((current) => ({ ...current, [side]: image }));
      if (side === "front") setFrontBagPhoto(photo);
    } catch {
      if (active.current) setError("Could not prepare that photo. Retake it with the label in focus.");
    } finally {
      if (active.current) setBusy(undefined);
    }
  }

  async function scan() {
    if (scanner !== "ready" || !photos.front || busy || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy("scan");
    setError("");
    try {
      const result = await sendPhoneBagScan(api, photos, controller.signal);
      if (!result || controller.signal.aborted) return;
      if ("error" in result) setError(result.error);
      else onApply({ ...result, photo: result.photo ?? frontBagPhoto });
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "The scan did not finish.");
    } finally {
      if (!controller.signal.aborted) setBusy(undefined);
      operation.current = null;
    }
  }

  return <dialog ref={dialog} aria-labelledby={title} className="bag-picker-dialog phone-bag-scan"
    onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <div className="bag-picker-content bag-scan-content">
      <header><h2 id={title}>Scan bag</h2><button type="button" className="ghost-button" onClick={onCancel}>Cancel scan</button></header>
      <div className="bag-scan-body">
        <p>Photograph the label and add the back if it has more details. WorkFlow on your tablet sends the photos to Gemini.</p>
        <PhotoInput side="front" image={photos.front} disabled={Boolean(busy)} onPhoto={(file) => void acceptPhoto("front", file)} />
        <PhotoInput side="back" image={photos.back} disabled={Boolean(busy)} onPhoto={(file) => void acceptPhoto("back", file)} />
        {scanner === "missing-key" && <p role="status">{GEMINI_SETUP_REMINDER}</p>}
        {scanner === "offline" && <p role="status">Open WorkFlow on the tablet and check that it has a Gemini key under Skin settings.</p>}
        {error && <p className="companion-feedback error" role="alert">{error}</p>}
        {busy && <p role="status">{busy === "scan" ? "Waiting for Gemini on the tablet…" : "Preparing photo…"}</p>}
        <div className="companion-actions">
          <button type="button" className="primary-button" disabled={scanner !== "ready" || !photos.front || Boolean(busy)} onClick={() => void scan()}>
            Read label with Gemini
          </button>
          {frontBagPhoto && (scanner !== "ready" || error) && <button type="button" className="ghost-button" disabled={Boolean(busy)}
            onClick={() => onApply({ fields: {}, photo: frontBagPhoto })}>Use photo only</button>}
        </div>
      </div>
    </div>
  </dialog>;
}
