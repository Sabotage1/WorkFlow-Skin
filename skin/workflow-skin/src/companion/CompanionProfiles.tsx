import { useState } from "react";
import { Plus } from "lucide-react";
import { ReaPrimeApiError, type ReaPrimeApi } from "../api/reaprime";
import type { Profile, ProfileRecord } from "../api/types";
import { ProfileEditor } from "../components/ProfileEditor";
import { isProfileShown, loadSkinSettings, replaceProfileIdInSettings, saveSkinSettings, type SkinSettings } from "../state/skinSettings";

import { notifySharedLibraryChanged } from "./sharedLibrary";

export function profileName(record: ProfileRecord) {
  return record.profile.title?.trim() || record.id;
}

export function CompanionProfiles({ api, profiles, settings, reload, onPlan }: {
  api: ReaPrimeApi; profiles: ProfileRecord[]; settings: SkinSettings; reload: () => void; onPlan: (profileId: string) => void;
}) {
  const [editor, setEditor] = useState<ProfileRecord | null>();
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");

  async function finishSave(saved: ProfileRecord, previousId?: string) {
    setNotice("Profile saved on the tablet.");
    try {
      const latest = await loadSkinSettings(api);
      const next = previousId
        ? replaceProfileIdInSettings(latest, previousId, saved.id)
        : isProfileShown(latest, saved.id) ? latest : { ...latest, shownProfileIds: [...latest.shownProfileIds, saved.id] };
      if (next !== latest) await saveSkinSettings(api, next);
    } catch {
      setNotice("Profile saved. The tablet could not update its preset assignments.");
    } finally {
      void notifySharedLibraryChanged(api);
      reload();
    }
  }

  async function create(profile: Profile, parentId?: string) {
    const saved = await api.createProfile({ profile, parentId });
    if (!saved?.id || !saved.profile) throw new Error("Decaid did not confirm the profile was created.");
    if (saved.id === parentId || saved.profile.title?.trim() !== profile.title) {
      throw new Error("A profile already uses these brew settings. Change a step or target to save a separate profile.");
    }
    await finishSave(saved);
  }

  async function update(id: string, profile: Profile) {
    let saved: ProfileRecord;
    try {
      saved = await api.updateProfile(id, { profile });
    } catch (error) {
      if (error instanceof ReaPrimeApiError && error.status === 400 && error.message.includes("Cannot modify default profile content")) {
        await create(profile, id);
        return;
      }
      throw error;
    }
    if (!saved?.id || !saved.profile) throw new Error("Decaid did not confirm that the profile was saved.");
    await finishSave(saved, id);
  }

  return <>
    <div className="companion-section-heading">
      <h2>Profiles</h2>
      <button className="primary-button" type="button" onClick={() => { setNotice(""); setEditor(null); }}><Plus size={18} /> New profile</button>
    </div>
    {notice && <p className="companion-feedback" role="status">{notice}</p>}
    <label className="companion-field">Find a profile
      <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
    </label>
    <div className="companion-list">
      {profiles.filter((profile) => profileName(profile).toLowerCase().includes(search.trim().toLowerCase())).map((record) =>
        <div className="companion-row" key={record.id}>
          <div><strong>{profileName(record)}</strong><small>{record.profile.steps?.length ?? 0} steps</small></div>
          <div className="companion-actions">
            <button type="button" className="ghost-button" onClick={() => { setNotice(""); setEditor(record); }}>Edit</button>
            {isProfileShown(settings, record.id) && <button type="button" className="ghost-button" onClick={() => onPlan(record.id)}>Send</button>}
          </div>
        </div>
      )}
    </div>
    {!profiles.length && <p className="companion-empty">Create a profile to start your library.</p>}
    {editor !== undefined && <ProfileEditor key={editor?.id ?? "new"} deviceOnly record={editor}
      onClose={() => setEditor(undefined)} onCreate={create} onSave={update} onLoadVersions={(id) => api.getProfileLineage(id)} />}
  </>;
}
