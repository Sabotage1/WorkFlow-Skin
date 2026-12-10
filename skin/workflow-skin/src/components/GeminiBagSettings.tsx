import { useState } from "react";
import { getGeminiBagKey, removeGeminiBagKey, saveGeminiBagKey } from "../api/geminiBagScan";

export function GeminiBagSettings() {
  const [configured, setConfigured] = useState(() => Boolean(getGeminiBagKey()));
  const [key, setKey] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pasting, setPasting] = useState(false);

  async function paste() {
    setError("");
    setStatus("");
    setPasting(true);
    try {
      const pasted = (await navigator.clipboard.readText()).trim();
      if (pasted) setKey(pasted);
      else setError("Copy your Gemini key, then try pasting it again.");
    } catch {
      setError("Use the key field’s context menu and choose Paste.");
    } finally {
      setPasting(false);
    }
  }

  function save() {
    setError("");
    setStatus("");
    try {
      saveGeminiBagKey(key);
      setKey("");
      setConfigured(true);
      setStatus("Gemini key saved on this device.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the Gemini key on this device.");
    }
  }

  function remove() {
    setError("");
    setStatus("");
    try {
      removeGeminiBagKey();
      setConfigured(false);
      setKey("");
      setStatus("Gemini key removed.");
    } catch {
      setError("Could not remove the Gemini key from this device.");
    }
  }

  return <section className="settings-field bag-scan-settings" aria-label="Bag scanning">
    <label>
      <span>Gemini API key for bag scanning</span>
      <input type="password" value={key} onChange={(event) => setKey(event.target.value)}
        autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={configured ? "Key saved" : undefined} />
    </label>
    <small className="muted">WorkFlow stores the key in this browser and sends it only to Google when you use the scanner.</small>
    <div className="row-actions">
      <button type="button" className="ghost-button compact-button" disabled={pasting} onClick={paste}>Paste Gemini key</button>
      <button type="button" className="ghost-button compact-button" disabled={pasting || !key.trim()} onClick={save}>Save Gemini key</button>
      {configured && <button type="button" className="ghost-button compact-button" onClick={remove}>Remove Gemini key</button>}
      <a href="https://aistudio.google.com/apikey" rel="noreferrer">Get a Google AI Studio key</a>
    </div>
    {status && <small role="status">{status}</small>}
    {error && <small role="alert">{error}</small>}
  </section>;
}
