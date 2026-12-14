import { useEffect, useMemo, useState } from "react";
import { CommunityApi } from "../api/community";
import type { ReaPrimeApi } from "../api/reaprime";
import type { ProfileRecord } from "../api/types";
import { installCommunityProfile } from "../community/profileInstall";
import { matchesCommunitySearch } from "../community/search";
import type { CommunityRecommendation, DownloadedCommunityProfile } from "../community/types";
import { loadDownloadedCommunityProfiles } from "../state/communityStorage";
import { isProfileShown, type SkinSettings } from "../state/skinSettings";
import { notifySharedLibraryChanged, updateSharedProfilePicker } from "./sharedLibrary";

export function CompanionCommunity({ api, profiles, settings, connected, reload, onSend }: {
  api: ReaPrimeApi;
  profiles: ProfileRecord[];
  settings: SkinSettings;
  connected: boolean;
  reload: () => void;
  onSend: (id: string) => Promise<void>;
}) {
  const [items, setItems] = useState<CommunityRecommendation[] | null>(null);
  const [downloaded, setDownloaded] = useState<DownloadedCommunityProfile[]>([]);
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const baseUrl = settings.communityApiBaseUrl;
  const community = useMemo(() => new CommunityApi(baseUrl), [baseUrl]);

  useEffect(() => {
    let current = true;
    setItems(null);
    setLoadError("");
    async function loadCatalog() {
      try {
        if (new URL(baseUrl).protocol !== "https:") throw new Error("The Community URL in tablet settings must use HTTPS.");
        const index = await community.listRecommendations();
        if (current) setItems(index.items);
      } catch (failure) {
        if (current) setLoadError(failure instanceof TypeError
          ? "Could not reach Community. Check the internet connection and try again."
          : failure instanceof Error ? failure.message : "Could not load Community profiles.");
      }
    }
    void loadCatalog();
    void loadDownloadedCommunityProfiles(api).then((records) => {
      if (current) setDownloaded(records);
    }).catch(() => undefined);
    return () => { current = false; };
  }, [api, baseUrl, community, retry]);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The tablet could not complete this request.");
    } finally {
      setPending(false);
    }
  }

  async function add(recommendation: CommunityRecommendation) {
    const result = await installCommunityProfile(api, community, recommendation.id);
    setDownloaded(result.records);
    try {
      if (result.created || result.previousId) {
        await updateSharedProfilePicker(api, result.profile.id, result.previousId);
      }
      setNotice(`${result.profile.profile.title ?? "Profile"} is saved on the tablet.`);
    } catch {
      setNotice("Profile saved. Enable it in the tablet’s preset picker before sending it.");
    } finally {
      void notifySharedLibraryChanged(api);
      reload();
    }
  }

  const matches = items?.filter((item) => matchesCommunitySearch(item, search));
  return <>
    <label className="companion-field">Search Community
      <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
    </label>
    {notice && <p className="companion-feedback" role="status">{notice}</p>}
    {error && <p className="companion-feedback error" role="alert">{error}</p>}
    {loadError ? <div className="companion-card companion-form">
      <p className="companion-feedback error" role="alert">{loadError}</p>
      <button className="ghost-button" type="button" onClick={() => setRetry(retry + 1)}>Try again</button>
    </div> : !matches ? <p className="companion-muted" role="status">Loading Community profiles…</p>
      : !matches.length && <p className="companion-empty">No Community profiles found.</p>}
    {matches?.map((item) => {
      const saved = downloaded.find((record) => record.recommendationId === item.id);
      const installed = profiles.find(({ id }) => id === saved?.localProfileId);
      const coffee = [item.bag.roaster, item.bag.name || item.bag.bean].filter(Boolean).join(" · ");
      return <article className="companion-card companion-form companion-community-card" key={item.id}>
        <div>
          <h3>{item.profile.originalTitle}</h3>
          {coffee && <p>{coffee}</p>}
          <p className="companion-muted">Shared by {item.submittedBy}</p>
        </div>
        <p>{item.brew.beansWeight} g dose · {item.brew.drinkWeight} g yield</p>
        {item.brew.notes && <p className="companion-muted">{item.brew.notes}</p>}
        <div className="companion-actions companion-profile-actions">
          {(!installed || saved?.updatedAt !== item.updatedAt) && <button type="button" className="ghost-button"
            disabled={!connected || pending} onClick={() => void run(() => add(item))}>
            {installed ? "Update on tablet" : "Add to tablet"}
          </button>}
          {installed && isProfileShown(settings, installed.id) && <button type="button" className="primary-button"
            disabled={!connected || pending} onClick={() => void run(() => onSend(installed.id))}>Send</button>}
          {installed && !isProfileShown(settings, installed.id) && <p className="companion-muted">
            On tablet. Enable it in the preset picker to send it.
          </p>}
        </div>
      </article>;
    })}
  </>;
}
