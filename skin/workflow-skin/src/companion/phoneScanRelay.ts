import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { bytesToHex, hexToBytes } from "@noble/ciphers/utils";
import { x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha2";
import type { ReaPrimeApi } from "../api/reaprime";
import type { ScannedBagFields } from "../api/geminiBagScan";

const namespace = "workflow-scan-phone";
const statusKey = "tablet";
const jobLifetime = 120_000;
const jobPattern = /^(request|result)-(\d{13})-([a-f0-9]{64})-[a-f0-9]{32}$/;
const keyPattern = /^[a-f0-9]{64}$/;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const MAX_PHONE_SCAN_PHOTO = 900_000;
export const GEMINI_SETUP_REMINDER = "Add a Gemini API key in WorkFlow on the tablet under More → Settings → Skin settings.";
export type ScanPhotos = { front: string; back?: string };
export type PhoneScanResult = { fields: ScannedBagFields; photo?: string } | { error: string };
type ScannerStatus = { kind: "ready"; publicKey: string } | { kind: "missing-key" } | { kind: "offline" };
type Envelope = { nonce: string; data: string };
type EncryptedRequest = Envelope & { sender: string };

export function createScanIdentity() {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  return { secret, publicKey: bytesToHex(x25519.getPublicKey(secret)) };
}

export async function readScannerStatus(api: ReaPrimeApi): Promise<ScannerStatus> {
  const status = await api.getKv<{ expiresAt: number; publicKey: string | null }>(namespace, statusKey);
  if (!status || status.expiresAt <= Date.now()) return { kind: "offline" };
  if (status.publicKey === null) return { kind: "missing-key" };
  return typeof status.publicKey === "string" && keyPattern.test(status.publicKey)
    ? { kind: "ready", publicKey: status.publicKey }
    : { kind: "offline" };
}

export async function announceScanner(api: ReaPrimeApi, publicKey: string, configured: boolean) {
  if (!configured) {
    const current = await readScannerStatus(api);
    if (current.kind === "ready" && current.publicKey !== publicKey) return;
  }
  await api.putKv(namespace, statusKey, { expiresAt: Date.now() + 20_000, publicKey: configured ? publicKey : null });
}

function scanKey(secret: Uint8Array, peer: string, tablet: string, phone: string) {
  const shared = x25519.getSharedSecret(secret, hexToBytes(peer));
  return hkdf(sha256, shared, undefined, textEncoder.encode(`${namespace}/v1:${tablet}:${phone}`), 32);
}

function cipher(key: Uint8Array, name: string, nonce: Uint8Array) {
  return xchacha20poly1305(key, nonce, textEncoder.encode(`${namespace}:${name}`));
}

function seal(key: Uint8Array, name: string, payload: ScanPhotos | PhoneScanResult): Envelope {
  const nonce = crypto.getRandomValues(new Uint8Array(24));
  const bytes = cipher(key, name, nonce).encrypt(textEncoder.encode(JSON.stringify(payload)));
  let data = "";
  for (let offset = 0; offset < bytes.length; offset += 16_384) {
    data += String.fromCharCode(...bytes.subarray(offset, offset + 16_384));
  }
  return { nonce: bytesToHex(nonce), data: btoa(data) };
}

function unseal(key: Uint8Array, name: string, envelope: Envelope | null): unknown {
  const maxSize = name.startsWith("request-") ? 2_500_000 : 260_000;
  if (!envelope || typeof envelope.data !== "string" || envelope.data.length > maxSize ||
    typeof envelope.nonce !== "string" || !/^[a-f0-9]{48}$/.test(envelope.nonce)) return null;
  try {
    const bytes = Uint8Array.from(atob(envelope.data), (character) => character.charCodeAt(0));
    const plaintext = cipher(key, name, hexToBytes(envelope.nonce)).decrypt(bytes);
    return JSON.parse(textDecoder.decode(plaintext));
  } catch {
    return null;
  }
}

function isScanPhoto(photo: unknown): photo is string {
  return typeof photo === "string" && photo.length <= MAX_PHONE_SCAN_PHOTO && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo);
}

export async function sendPhoneBagScan(api: ReaPrimeApi, photos: ScanPhotos, signal: AbortSignal) {
  const tablet = await readScannerStatus(api);
  if (signal.aborted) return;
  if (tablet.kind === "missing-key") throw new Error(GEMINI_SETUP_REMINDER);
  if (tablet.kind !== "ready") throw new Error("Keep WorkFlow open on the tablet, then try again.");

  const phone = createScanIdentity();
  const key = scanKey(phone.secret, tablet.publicKey, tablet.publicKey, phone.publicKey);
  const expiry = Date.now() + jobLifetime;
  const job = `${expiry}-${tablet.publicKey}-${bytesToHex(crypto.getRandomValues(new Uint8Array(16)))}`;
  const request = `request-${job}`;
  const result = `result-${job}`;
  try {
    await api.putKv(namespace, request, { ...seal(key, request, photos), sender: phone.publicKey });
    while (!signal.aborted && Date.now() < expiry) {
      const envelope = await api.getKv<Envelope>(namespace, result);
      const outcome = unseal(key, result, envelope) as PhoneScanResult | null;
      if (outcome && !signal.aborted) return outcome;
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1400));
    }
    if (!signal.aborted) throw new Error("The tablet did not respond. Keep WorkFlow open on the tablet, then try again.");
  } finally {
    await Promise.allSettled([api.deleteKv(namespace, request), api.deleteKv(namespace, result)]);
  }
}

export async function nextPhoneBagScan(api: ReaPrimeApi, tablet: ReturnType<typeof createScanIdentity>, configured: boolean) {
  const now = Date.now();
  const keys = (await api.listKvKeys(namespace)).sort();
  let request: string | undefined;
  let expiresAt = 0;
  const expired: string[] = [];
  for (const name of keys) {
    const job = jobPattern.exec(name);
    if (!job) continue;
    const expiry = Number(job[2]);
    if (expiry <= now) expired.push(name);
    else if (!request && configured && job[1] === "request" && job[3] === tablet.publicKey && expiry <= now + jobLifetime + 30_000) {
      request = name;
      expiresAt = expiry;
    }
  }
  await Promise.allSettled(expired.slice(0, 24).map((name) => api.deleteKv(namespace, name)));
  if (!request) return;

  const envelope = await api.getKv<EncryptedRequest>(namespace, request);
  if (!await api.deleteKv(namespace, request) || !envelope || typeof envelope.sender !== "string" || !keyPattern.test(envelope.sender)) return;
  let key: Uint8Array;
  try {
    key = scanKey(tablet.secret, envelope.sender, tablet.publicKey, envelope.sender);
  } catch {
    return;
  }
  const photos = unseal(key, request, envelope) as ScanPhotos | null;
  if (!photos || !isScanPhoto(photos.front) || (photos.back !== undefined && !isScanPhoto(photos.back))) return;
  const result = request.replace(/^request-/, "result-");
  return {
    photos,
    expiresAt,
    respond: (payload: PhoneScanResult) => api.putKv(namespace, result, seal(key, result, payload))
  };
}
