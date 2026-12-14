import type { CommunityApi } from "../api/community";
import {
  getOrCreateCommunityOwnerKey,
  loadCommunityRecommendationRatings,
  saveCommunityRecommendationRatings
} from "../state/communityStorage";
import type { KvApi } from "../state/skinSettings";

export async function rateCommunityProfile(api: KvApi, community: CommunityApi, id: string, rating: number) {
  const ownerKey = await getOrCreateCommunityOwnerKey(api);
  const result = await community.rate(id, { ownerKey, rating });
  const stored = await loadCommunityRecommendationRatings(api);
  const userRatings = { ...stored, [id]: result.rating };
  await saveCommunityRecommendationRatings(api, userRatings);
  return { ...result, userRatings };
}
