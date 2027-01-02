import skinManifest from "../../skin-manifest.json";
import bundledNotes from "../../release-notes.json";

export const SKIN_RELEASE_REPO = "Sabotage1/WorkFlow-Skin";
export const SKIN_RELEASE_ASSET = "workflow-skin.zip";
export const CURRENT_SKIN_VERSION = skinManifest.version;
export const SKIN_RELEASES_URL = `https://github.com/${SKIN_RELEASE_REPO}/releases`;

export interface SkinRelease {
  version: string;
  notes: string;
}

function versionParts(value: unknown): number[] | null {
  if (typeof value !== "string") return null;
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(value.trim());
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

export function compareSkinVersions(left: unknown, right: unknown): number | null {
  const a = versionParts(left), b = versionParts(right);
  if (!a || !b) return null;
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

export const bundledSkinNotes = bundledNotes.version === CURRENT_SKIN_VERSION ? bundledNotes.notes : "";

export async function getSkinRelease(version?: string): Promise<SkinRelease> {
  const path = version ? `tags/v${encodeURIComponent(version)}` : "latest";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`https://api.github.com/repos/${SKIN_RELEASE_REPO}/releases/${path}`, {
      signal: controller.signal, cache: "no-cache"
    });
    if (!response.ok) throw new Error("Could not check WorkFlow releases. Try again when online.");
    const release = await response.json();
    const parts = versionParts(release?.tag_name);
    if (!parts || release.draft || release.prerelease ||
        (version && compareSkinVersions(release.tag_name, version) !== 0) ||
        !Array.isArray(release.assets) || !release.assets.some((asset: { name?: string }) => asset?.name === SKIN_RELEASE_ASSET)) {
      throw new Error("GitHub did not return a compatible WorkFlow release.");
    }
    return { version: parts.join("."), notes: typeof release.body === "string" ? release.body.trim() : "" };
  } catch (error) {
    if (error instanceof TypeError || (error instanceof Error && error.name === "AbortError")) {
      throw new Error("Could not check WorkFlow releases. Try again when online.");
    }
    throw error;
  } finally { clearTimeout(timer); }
}
