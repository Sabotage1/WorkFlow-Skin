import { useRef, useState } from "react";
import { Plus, Upload } from "lucide-react";
import { ReaPrimeApiError, type ReaPrimeApi } from "../api/reaprime";
import type { Profile, ProfileRecord } from "../api/types";
import { ProfileEditor, type ImportedProfileDraft } from "../components/ProfileEditor";
import { profileForSave, readProfileFile, validateEditorProfile } from "../lib/profileEditor";
import { isProfileShown, type SkinSettings } from "../state/skinSettings";
import { CompanionCommunity } from "./CompanionCommunity";
import { notifySharedLibraryChanged, updateSharedProfilePicker } from "./sharedLibrary";

export function profileName(record: ProfileRecord) {
  return record.profile.title?.trim() || record.id;
}

export function CompanionProfiles({ api, profiles, settings, connected, reload, onSend }: {
  api: ReaPrimeApi;
  profiles: ProfileRecord[];
  settings: SkinSettings;
  connected: boolean;
  reload: () => void;
  onSend: (profileId: string) => Promise<void>;
}) {
  const [view, setView] = useState<"tablet" | "community">("tablet");
  const [editor, setEditor] = useState<{ record: ProfileRecord | null; importedDraft?: ImportedProfileDraft }>();
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"upload" | "send" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function finishSave(saved: ProfileRecord, previousId?: string) {
    setNotice("Profile saved on the tablet.");
    try {
      await updateSharedProfilePicker(api, saved.id, previousId);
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

  async function upload(file: File) {
    setPending("upload");
    setNotice("");
    setError("");
    try {
      const draft = await readProfileFile(file);
      const profile = profileForSave(draft);
      const issue = validateEditorProfile(profile);
      if (issue) {
        setEditor({ record: null, importedDraft: { profile: draft, issue } });
        return;
      }
      const before = await api.listProfiles();
      const saved = await api.createProfile({ profile });
      if (!saved?.id || !saved.profile) throw new Error("Decaid did not confirm the upload.");
      if (saved.visibility && saved.visibility !== "visible") {
        throw new Error("Decaid matched a hidden or removed profile. Check the profile library on the tablet.");
      }
      if (before.some(({ id }) => id === saved.id)) {
        setNotice(`${profileName(saved)} already uses these brew settings on the tablet.`);
        reload();
      } else {
        await finishSave(saved);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not upload the profile.");
    } finally {
      setPending(null);
    }
  }

  async function send(id: string) {
    setPending("send");
    setError("");
    try {
      await onSend(id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not send the profile to the tablet.");
    } finally {
      setPending(null);
    }
  }

  return <>
    <div className="companion-section-heading"><h2>Profiles</h2></div>
    <div className="companion-plan-tabs" role="group" aria-label="Profile source">
      <button type="button" aria-pressed={view === "tablet"} onClick={() => setView("tablet")}>On tablet</button>
      <button type="button" aria-pressed={view === "community"} onClick={() => setView("community")}>Community</button>
    </div>
    {view === "community" ? <CompanionCommunity api={api} profiles={profiles} settings={settings}
      connected={connected} reload={reload} onSend={onSend} /> : <>
      <div className="companion-actions companion-profile-actions">
        <button className="ghost-button" type="button" disabled={!connected || pending !== null} onClick={() => fileInput.current?.click()}>
          <Upload size={17} /> {pending === "upload" ? "Uploading…" : "Upload profile"}
        </button>
        {/* iOS Files can disable TCL exports when the input sets an accept filter. */}
        <input type="file" aria-label="Profile file (JSON or TCL)" ref={fileInput} hidden onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file);
        }} />
        <button className="primary-button" type="button" disabled={pending !== null}
          onClick={() => { setError(""); setNotice(""); setEditor({ record: null }); }}><Plus size={18} /> New profile</button>
      </div>
      {notice && <p className="companion-feedback" role="status">{notice}</p>}
      {error && <p className="companion-feedback error" role="alert">{error}</p>}
      <details className="companion-upload-help">
        <summary>Import from Google Drive</summary>
        <p>Tap <strong>Upload profile</strong>, then choose a .json or .tcl file from <strong>Google Drive</strong> in your phone’s file picker.</p>
        <p>On iPhone, install and sign in to Google Drive, then enable it in <strong>Files → Browse → … → Edit</strong>.</p>
        <p>If Drive is missing from the picker, download the file to your phone and upload it from there.</p>
      </details>
      <label className="companion-field">Find a profile
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <div className="companion-list">
        {profiles.filter((profile) => profileName(profile).toLowerCase().includes(search.trim().toLowerCase())).map((record) =>
          <div className="companion-row" key={record.id}>
            <div><strong>{profileName(record)}</strong><small>{record.profile.steps?.length ?? 0} steps</small></div>
            <div className="companion-actions">
              <button type="button" className="ghost-button" disabled={pending !== null}
                onClick={() => { setError(""); setNotice(""); setEditor({ record }); }}>Edit</button>
              {isProfileShown(settings, record.id) && <button type="button" className="ghost-button" title="Send to tablet for the next brew"
                disabled={!connected || pending !== null} onClick={() => void send(record.id)}>Send</button>}
            </div>
          </div>
        )}
      </div>
      {!profiles.length && <p className="companion-empty">Upload a Decent JSON or TCL file, or create a profile to start your library.</p>}
    </>}
    {editor && <ProfileEditor key={editor.record?.id ?? "new"} deviceOnly record={editor.record} importedDraft={editor.importedDraft}
      onClose={() => setEditor(undefined)} onCreate={create} onSave={update} onLoadVersions={(id) => api.getProfileLineage(id)} />}
  </>;
}
