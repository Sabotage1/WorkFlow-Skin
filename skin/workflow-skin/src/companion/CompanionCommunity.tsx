import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommunityApi } from "../api/community";
import type { ReaPrimeApi } from "../api/reaprime";
import type { ProfileRecord } from "../api/types";
import { installCommunityProfile } from "../community/profileInstall";
import { rateCommunityProfile } from "../community/ratings";
import type { CommunityRecommendation, DownloadedCommunityProfile } from "../community/types";
import { CommunityPage } from "../pages/CommunityPage";
import {
  loadCommunityRecommendationRatings, loadDownloadedCommunityProfiles, type CommunityRecommendationRatings
} from "../state/communityStorage";
import { isProfileShown, type SkinSettings } from "../state/skinSettings";
import { notifySharedLibraryChanged, updateSharedProfilePicker, useSharedLibraryUpdates } from "./sharedLibrary";

export function CompanionCommunity({ api, profiles, settings, connected, reload, onSend }: {
  api: ReaPrimeApi;
  profiles: ProfileRecord[];
  settings: SkinSettings;
  connected: boolean;
  reload: () => void;
  onSend: (id: string) => Promise<void>;
}) {
  const [items, setItems] = useState<CommunityRecommendation[]>([]);
  const [downloaded, setDownloaded] = useState<DownloadedCommunityProfile[]>([]);
  const [userRatings, setUserRatings] = useState<CommunityRecommendationRatings>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const generation = useRef(0);
  const baseUrl = settings.communityApiBaseUrl;
  const community = useMemo(() => new CommunityApi(baseUrl), [baseUrl]);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setLoadError(null);
    try {
      if (new URL(baseUrl).protocol !== "https:") throw new Error("The Community URL in tablet settings must use HTTPS.");
      const [index, saved, ratings] = await Promise.all([
        community.listRecommendations(),
        loadDownloadedCommunityProfiles(api).catch(() => null),
        loadCommunityRecommendationRatings(api).catch(() => null)
      ]);
      if (request !== generation.current) return;
      setItems(index.items);
      if (saved) setDownloaded(saved);
      if (ratings) setUserRatings(ratings);
    } catch (failure) {
      if (request === generation.current) setLoadError(failure instanceof TypeError
        ? "Could not reach Community. Check the internet connection and try again."
        : failure instanceof Error ? failure.message : "Could not load Community profiles.");
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [api, baseUrl, community]);

  useEffect(() => {
    void refresh();
    return () => { generation.current++; };
  }, [refresh]);

  useSharedLibraryUpdates(api, connected, refresh);

  async function add(recommendation: CommunityRecommendation) {
    const result = await installCommunityProfile(api, community, recommendation.id);
    setDownloaded(result.records);
    try {
      if (result.created || result.previousId) {
        await updateSharedProfilePicker(api, result.profile.id, result.previousId);
      }
      return `${result.profile.profile.title ?? "Profile"} is saved on the tablet.`;
    } catch {
      return "Profile saved. Enable it in the tablet’s preset picker before sending it.";
    } finally {
      void notifySharedLibraryChanged(api);
      reload();
    }
  }

  async function rate(recommendation: CommunityRecommendation, rating: number) {
    const result = await rateCommunityProfile(api, community, recommendation.id, rating);
    setItems(result.index.items);
    setUserRatings(result.userRatings);
    void notifySharedLibraryChanged(api);
  }

  async function send(id: string) {
    if (sending) return;
    setSending(true);
    setSendError("");
    try {
      await onSend(id);
    } catch (failure) {
      setSendError(failure instanceof Error ? failure.message : "Could not send the profile to the tablet.");
    } finally {
      setSending(false);
    }
  }

  return <div className="companion-community">
    {sendError && <p className="companion-feedback error" role="alert">{sendError}</p>}
    <CommunityPage recommendations={items} loading={loading} error={loadError} downloaded={downloaded}
      userRatings={userRatings} ratingDisabled={!connected} onRefresh={refresh}
      onLoadDetails={(item) => community.download(item.id)} onDownload={add} onRateRecommendation={rate}
      renderProfileActions={(item, { download, downloading }) => {
        const saved = downloaded.find((record) => record.recommendationId === item.id);
        const installed = profiles.find(({ id }) => id === saved?.localProfileId);
        const canSend = installed && isProfileShown(settings, installed.id);
        return <div className="companion-actions companion-profile-actions">
          {(!installed || saved?.updatedAt !== item.updatedAt) && <button type="button" className="ghost-button"
            disabled={!connected || downloading || sending} onClick={download}>
            {downloading ? "Saving…" : installed ? "Update on tablet" : "Add to tablet"}
          </button>}
          {canSend && <button type="button" className="primary-button" disabled={!connected || sending || downloading}
            onClick={() => void send(installed.id)}>Send</button>}
          {installed && !canSend && <p className="companion-muted">On tablet. Enable it in the preset picker to send it.</p>}
        </div>;
      }} />
  </div>;
}
