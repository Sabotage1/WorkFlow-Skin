import type { Profile } from "../api/types";
import type { CreateProfilePayload, ReaPrimeApi } from "../api/reaprime";
import type { CommunityApi } from "../api/community";
import { loadDownloadedCommunityProfiles, saveDownloadedCommunityProfiles } from "../state/communityStorage";
import type { CommunityRecommendation, DownloadedCommunityProfile } from "./types";

function displayPart(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed || fallback;
}

function cloneProfile(profileJson: Profile): Profile {
  return JSON.parse(JSON.stringify(profileJson)) as Profile;
}

export function shortRecommendationId(id: string): string {
  const trimmed = id.trim();
  return trimmed.split("-").slice(0, 2).join("-") || trimmed.slice(0, 12);
}

export function communityProfileTitle(recommendation: CommunityRecommendation): string {
  const originalTitle = displayPart(recommendation.profile.originalTitle, "Community Profile");
  const bagName = displayPart(recommendation.bag.name ?? recommendation.bag.bean, "Community Bag");
  const submittedBy = displayPart(recommendation.submittedBy, "Community");
  return `${originalTitle} - ${bagName} - ${submittedBy} - ${shortRecommendationId(recommendation.id)}`;
}

export function profilePayloadForCommunityInstall(recommendation: CommunityRecommendation, profileJson: Profile): CreateProfilePayload {
  const profile = cloneProfile(profileJson);
  const communityNote = `Community recommendation: ${recommendation.id}`;
  const existingNotes = profile.notes?.trim();

  profile.title = communityProfileTitle(recommendation);
  profile.author = recommendation.submittedBy;
  profile.notes = existingNotes ? `${existingNotes}\n\n${communityNote}` : communityNote;

  return {
    profile,
    metadata: {
      communityRecommendationId: recommendation.id,
      communityRecommendationUpdatedAt: recommendation.updatedAt,
      communitySubmittedBy: recommendation.submittedBy
    }
  };
}

export async function installCommunityProfile(api: ReaPrimeApi, community: CommunityApi, recommendationId: string) {
  const [{ recommendation, profileJson, evidence }, profiles, downloaded] = await Promise.all([
    community.download(recommendationId),
    api.listProfiles(),
    loadDownloadedCommunityProfiles(api)
  ]);
  const previous = downloaded.find((item) => item.recommendationId === recommendationId);
  const existingProfile = profiles.find((item) => item.metadata?.communityRecommendationId === recommendationId);
  const payload = profilePayloadForCommunityInstall(recommendation, profileJson);
  const profile = existingProfile ? await api.updateProfile(existingProfile.id, payload) : await api.createProfile(payload);
  if (!profile?.id || !profile.profile) throw new Error("Decaid did not confirm that the profile was saved.");
  if (profile.visibility && profile.visibility !== "visible") {
    throw new Error("Decaid matched a hidden or removed profile. Check the profile library on the tablet.");
  }

  const record: DownloadedCommunityProfile = {
    recommendationId,
    localProfileId: profile.id,
    localProfileTitle: profile.profile.title ?? recommendation.profile.installedTitle,
    downloadedAt: previous?.downloadedAt ?? new Date().toISOString(),
    updatedAt: recommendation.updatedAt,
    recommendation,
    evidence
  };
  const latest = await loadDownloadedCommunityProfiles(api);
  const records = [record, ...latest.filter((item) => item.recommendationId !== recommendationId)];
  await saveDownloadedCommunityProfiles(api, records);
  return {
    profile,
    records,
    previousId: existingProfile?.id,
    created: !existingProfile && !profiles.some(({ id }) => id === profile.id)
  };
}
