import { useEffect, useState } from "react";
import { toDataURL } from "qrcode";
import { ReaPrimeApi } from "../api/reaprime";
import { getGeminiBagKey } from "../api/geminiBagScan";
import { SKIN_NAMESPACE } from "../state/skinSettings";
import { companionLink } from "./companionLink";

export function CompanionSettings({ tabletAddress }: { tabletAddress?: string }) {
  const [address, setAddress] = useState<string>();
  const [skinId, setSkinId] = useState<string>();
  const host = address ?? (companionLink(tabletAddress ?? "", SKIN_NAMESPACE) ? tabletAddress ?? "" : "");
  const link = skinId ? companionLink(host, skinId) : "";
  const [qr, setQr] = useState<{ link: string; image: string }>();

  useEffect(() => {
    let active = true;
    const api = new ReaPrimeApi();
    void api.getDefaultSkin().then((skin) => {
      if (active) setSkinId(skin.id || skin.skinId || SKIN_NAMESPACE);
    }).catch(() => {
      if (active) setSkinId(SKIN_NAMESPACE);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!link) return;
    let active = true;
    void toDataURL(link, { width: 240, margin: 3, errorCorrectionLevel: "M" }).then((image) => {
      if (active) setQr({ link, image });
    }).catch(() => {
      if (active) setQr(undefined);
    });
    return () => { active = false; };
  }, [link]);

  return (
    <div className="list-row companion-pairing">
      <div>
        <h3>WorkFlow Companion</h3>
        <ol>
          <li>Keep Decaid running on the tablet and connect your phone to the same trusted Wi-Fi.</li>
          <li>Scan the QR code with your phone’s camera and open the link in Safari or Chrome.</li>
          <li>Bookmark the page. On iPhone, use Safari’s Share menu and tap <strong>Add to Home Screen</strong>. On Android, use Chrome’s menu and choose <strong>Create shortcut</strong> or <strong>Add to Home screen</strong>.</li>
        </ol>
        <p>The bookmark continues to work after Decaid restarts, as long as the tablet keeps this address. If your router assigns a new IP address, scan the new code or reserve the tablet’s address in your router.</p>
        <p>Shots, bags, profiles, and sent plans are stored by Decaid on the tablet. Keep WorkFlow open on the tablet to receive plans. Start a shot on the machine, or activate a Work Flow on the tablet. Live viewing resumes automatically when you reopen the web app or Wi-Fi returns.</p>
      </div>
      <label className="settings-field">
        Tablet Wi-Fi IP address or local hostname
        <input value={host} onChange={(event) => setAddress(event.target.value)}
          placeholder="192.168.1.42" autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </label>
      {link ? <>
        {qr?.link === link && <img width="200" height="200" src={qr.image} alt="QR code to open WorkFlow Companion" />}
        <a href={link} target="_blank" rel="noreferrer">{link}</a>
      </> : <p>{skinId ? "Enter the address shown in the tablet’s Wi-Fi settings." : "Finding the installed skin…"}</p>}
      <section className="companion-scan-pairing">
        <h3>Scan coffee bags from your phone</h3>
        <p>Use the same companion link. On your phone, go to <strong>Bags → Add bag → Scan bag</strong>. Keep WorkFlow open on the tablet while Gemini reads the label.</p>
        {!getGeminiBagKey() && <p>Add a <strong>Gemini API key</strong> under <strong>Skin settings</strong> to read bag labels.</p>}
      </section>
    </div>
  );
}
