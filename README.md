# WorkFlow Skin

WorkFlow Skin is a workflow-focused ReaPrime skin for Decent Espresso users who want the machine interface to remember more of the coffee workflow: bags, grinders, profiles, review notes, Extraction Yield, R2 readings, shot history, and community profile recommendations.

This repository is the public home for the WorkFlow Skin release asset and the community recommendation backend. The skin itself is designed to run inside ReaPrime/Decent Espresso, while this repo stores the shared recommendation data under `Profiles/` and serves it through the Cloudflare Worker in `worker/`.

## WorkFlow Skin 0.7

WorkFlow Companion brings the shot planner, live extraction, shot reviews, coffee
bags, and the visual profile editor to your phone. The web app runs from Decaid
on your local Wi-Fi and requires no app store installation.

- [WorkFlow Skin v0.7.11 release](https://github.com/Sabotage1/WorkFlow-Skin/releases/tag/v0.7.11)
- [Download the installable skin ZIP](https://github.com/Sabotage1/WorkFlow-Skin/releases/download/v0.7.11/workflow-skin.zip)
- [Companion setup, features, and screenshots](docs/releases/workflow-0.7.0.md)

Selecting a regular brew profile after a Work Flow restores the usual hot-water
and steam settings. If you open the skin without waking the machine, WorkFlow
returns to the dim sleep screen after one minute without interaction.

The Brew screen shows an animated preparation panel while the group heats,
then opens the live graph from the first extraction samples. The Last shot
widget and Brew bag history include extraction time when the full shot record
has measurements. Espresso steps started by a Work Flow tare twice, one second
apart, before requesting the brew.

On startup and wake, WorkFlow selects the default grinder and the newest active
coffee bag by creation time. Wife Mode and manually chosen preset or Combo bags
can override these defaults. Shot Review uses the default grinder when no
available grinder is recorded and provides a shorter **+ New bag** button.

In Brew, tap a preset's star to select it automatically on startup and wake.
You can star one preset at a time. For a Combo with multiple pairings, choose
which profile and coffee bag to restore. Wife Mode takes priority, and a
starred Work Flow is selected for manual activation. Tap the filled star again
to remove the startup preset. Preset cards keep a compact layout even when
startup stars are shown. Regular profile and brew Work Flow presets recall
their own last used active bag when selected, including a new manual bag choice.
If no previous bag is available, the newest active bag is selected.

Pinned live gauges display the maximum recorded reading in the current recipe
step. Shot Review marks recorded step transitions and summarizes the maximum
readings for each step. Drag across the graph to inspect measured pressure,
flow, temperature, and scale readings at individual times.

## WorkFlow Companion

Update WorkFlow in Decaid using `Sabotage1/WorkFlow-Skin` or import the
release ZIP. On the tablet, open **More → Settings → Companion** and scan
the QR code with your phone on the same Wi-Fi. Open the link in Safari or
Chrome and bookmark it or add it to your Home Screen. The saved link keeps
working while the tablet address stays the same. The Companion reconnects
automatically when the local connection returns.

The app opens in **Planner**, where you can send a profile and bag, a Combo,
or a Work Flow to the tablet. **Live** shows the machine status, temperature,
shot graph, yield, and active target, then opens **Shot Review** after a completed
extraction. Saved reviews, coffee bags, and profiles stay in Decaid and are
shared with the tablet. From **Bags**, you can also photograph a label with your
phone and use the Gemini key configured on the tablet to fill in the details.

From **Profiles → Upload profile**, choose a Decent JSON or TCL profile file
on your phone to save it to the tablet. To import from Google Drive, choose
**Google Drive** in your phone's file picker. On iPhone, install and sign in
to Google Drive, then [enable it in the Files app](https://support.apple.com/en-us/102238).
If Drive is unavailable in the picker, download the file to your phone and
select the downloaded copy. WorkFlow receives the file you choose and saves
the profile on the tablet. If the recipe needs a correction, WorkFlow opens it
in the profile editor. Follow the message in the editor and tap **Create
profile** to save it to the tablet.

In **Profiles → Community**, tap a
recommendation to see its coffee, grinder, recipe, and shared shot data.
You can see the uploader's score and community ratings, and your own rank
syncs with the tablet. Add a shared profile and tap **Send** to prepare it
for the next brew. Both screens show the measured group temperature at idle
and show the measured and target temperatures while heating.

| Shot Planner | Shot Review | Visual profile editor |
| --- | --- | --- |
| <img src="docs/releases/workflow-0.7.0/shot-planner.jpg" alt="WorkFlow Companion Shot Planner" width="225"> | <img src="docs/releases/workflow-0.7.0/shot-review.jpg" alt="WorkFlow Companion Shot Review and graph" width="225"> | <img src="docs/releases/workflow-0.7.0/profile-editor.jpg" alt="WorkFlow Companion visual profile editor" width="225"> |

## WorkFlow Skin 0.6

- [WorkFlow Skin v0.6.16 release and installable ZIP](https://github.com/Sabotage1/WorkFlow-Skin/releases/tag/v0.6.16)
- [WorkFlow 0.6 feature overview, setup paths, and screenshots](docs/releases/workflow-0.6.0.md)
- Community API at `https://workflow-skin-community.sabotage1.workers.dev`

The 0.6 release brings a redesigned Brew home, animated DE1 and Bengle
illustrations, configurable live gauges, bag photos and history, a flow
calibration wizard, and optional startup defaults. The machine illustration and
the full live graph share the Brew screen during extraction.

WorkFlow supports two-sided coffee bag scanning with automatic front-label
cropping and lets you add a new bag directly from Shot Review. Version 0.6.16
adds front and rear camera selection, a mirror toggle, and flash control.

Open **Combos** in the main menu to create and edit bag and profile pairings.
Select several coffee bags in one pairing to assign them the same profile. Use
**By profile** to see which bags are paired with each profile. In Brew, open
**Edit presets** and choose a saved Combo to assign it to a preset.

In the profile editor, drag a pressure, flow or temperature line up or down to
change its target. The graph shows the value and units as you drag. To reorder
steps, drag their handles. The grabbed step follows your finger and the other
steps move aside as you drag. You can also focus a handle and use the arrow keys.

Tap **WorkFlow** at the top of the menu to collapse it. Tap **WF** to expand it again.
The **Scale** button and hot-water Work Flow preparation send a second tare 0.5 seconds after the first.
For espresso Work Flow preparation, the interval is one second.

Version 0.5.0 adds a visual profile editor. In **Profiles**, choose **Edit** on
an existing profile or **New Profile** to start from an espresso template. The
preview updates as you change steps, pressure, flow, temperature, exits and limits.
Use **Details** to set profile targets, import or export JSON, and load versions
available in Decaid. **Save as copy** keeps the original profile in the library.

Version 0.4.9 keeps the current screen after standalone steaming. Steam-only Work
Flows return to the page they started from. Espresso shots still open Shot Review.

The **Settings → Updates** screen shows installed versions, update availability
and release notes for WorkFlow Skin, machine firmware and Decaid. WorkFlow 0.7.11
adds direct skin installation and a green update notification in the main menu.
The version button opens the Updates screen and starts an available skin update.
Current WorkFlow release notes are available offline. The screen supports managed firmware installation,
manual file uploads, progress and cancellation. Android builds that support app installation can update Decaid;
other builds provide a release link. See the [Updates screen notes](docs/settings-updates.md).

It retains the 0.4.7 fix for the refill kit's **Always on** setting being rejected and
returning to **Automatic** after refresh. The choices now match Decaid: Off (`0`),
Always on (`1`), and Automatic (`2`). The incorrectly labelled Manual choice has
been removed. After updating, select Always on again and save machine settings.

It retains the 0.4.6 changes that remember saved Brew dose and yield per profile, including across
profile switches, startup selection, and Work Flow brew steps. Older background
refreshes cannot overwrite a newly saved recipe.

Profiles also include opt-in Atom65 grinder choices: leave unchanged (default),
follow the Brew dose, or use a fixed grind weight. Install the companion
[Atom65 Profile Sync 0.1.1 update](integrations/atom65-profile-sync/README.md)
for the grinder controls. See the [profile dose and validation notes](docs/atom65-profile-dose.md).

It retains the 0.4.4 changes that keep scale scan, connection and tare messages in the structured
logs, alongside the R2 diagnostics. Raw HTTP errors and connection progress no
longer appear in page banners. The scale indicator still shows connection state,
and reconnect, tare and tare blocking during a shot retain their behavior.

Review displays imported TDS directly, without R2 status banners.
Automatic readings require a currently connected, available R2 and a registered
sensor; a saved sensor ID or stale metadata does not trigger a measurement.
Disconnecting the R2 cancels a queued automatic reading.

It retains the 0.4.2 automatic and manual R2 integration with the dedicated
`difluid-r2.reaplugin` driver on Decaid 0.9.0 and 0.9.1. It starts the test with the plugin's
empty parameter object and waits for its completed result, preserves the native
R2 path, and migrates a saved native sensor ID after a successful plugin reading.
See the [R2 driver integration notes](docs/r2-driver-readings-0.4.2.md).

It retains the 0.4.1 scale recovery improvements on Decaid 0.8.8: native scan-and-connect, joining active BLE recovery, and retrying while the skin stays open. It handles primary/auxiliary scale roles and intentional tare lockout, and supports safe early reconnect on Decaid 0.9.0-beta.2. See the [compatibility and scale recovery report](docs/decaid-0.8.8-scale-recovery-0.4.1.md).

It retains external machine sleep and wake synchronization. Apple Home sleep enters the screensaver and dims the display; Home Assistant wake restores brightness, the idle timer, and the startup preset. It retains confirmed sleep and immediate Review, including shots without a scale. See the
[sleep/wake validation report](docs/external-sleep-wake-0.4.0.md) for Decaid 0.8.5 and 0.8.6 checks, and the [existing compatibility report](docs/decaid-0.8.5-compatibility.md) for feature coverage.

## Screenshots

![WorkFlow Brew home with a customized DE1 and its idle tablet display](assets/screenshots/v0.6.0/brew-de1.png)

![WorkFlow live Brew with a Bengle, three pinned gauges, and the full shot graph](assets/screenshots/v0.6.0/live-bengle.png)

[See the bag, profile editor, widget, calibration, and startup settings screenshots.](docs/releases/workflow-0.6.0.md#screenshots)

| Brew | Review | Community |
| --- | --- | --- |
| ![WorkFlow Brew page with profile presets and current bag](assets/screenshots/workflow-brew.png) | ![WorkFlow Review page with shot graph and extraction details](assets/screenshots/workflow-review.png) | ![WorkFlow Community page with profile recommendations](assets/screenshots/workflow-community.png) |

## Install In ReaPrime

WorkFlow Skin runs inside the ReaPrime app. It is not a standalone app.

When installing from a GitHub release in ReaPrime, use:

```text
Sabotage1/WorkFlow-Skin
```

The release asset is:

```text
workflow-skin.zip
```

If an older install flow or saved entry requests `Sabotage1/WorkFlow`, a compatibility release exists there as well, but `Sabotage1/WorkFlow-Skin` is the canonical repository.

## What The Skin Adds

WorkFlow Skin turns the machine screen into a complete espresso workflow surface rather than only a profile launcher.

| Area | What it does |
| --- | --- |
| Brew | Fast profile preset access, current workflow context, and machine-aware navigation. |
| Review | Post-shot graph review, dose/yield/TDS/EY tracking, taste score, notes, grinder correction, new bag creation, and optional R2 import. |
| Bags | Two-sided label scanning, cropped bag photos, and saved coffee details such as roaster, origin, process, roast date, and tasting notes. |
| Grinders | Saved grinder records with model, setting type, burrs, and mandatory Burrs Type: Flat or Conical. |
| Profiles | Profile visibility, startup profile, workflow settings, and preset assignment. |
| History | Searchable shot history with bag/profile/grinder context and quick sharing to Community. |
| Community | Search, download, rank, upload, edit, and delete community profile recommendations. |
| Settings | Menu layout, top indicators, themes, preset count, R2 setup, screensaver, wake/auto-sleep, and machine settings. |

## Core Features

### Brew home

Brew keeps presets, the current bag and the next recipe together. Open
**Customize home** to choose a DE1 or Bengle illustration and its finish. Open
**Widgets** to preview and add home cards or configure the gauges and bag details
shown during brewing. Use **Arrange** to move and resize home widgets and pinned
brew gauges on a grid, then choose **Save home**. The current bag and its artwork
sit beneath the machine. If Bag guidance is enabled, it appears below the bag by
default and can be moved into the widget grid from **Arrange**. Choose **Full
width** on a card in **Arrange** to show it above the columns. At full width, the
current bag lists its roaster and name, and dose, ratio and yield can be edited directly.

During extraction, the machine illustration shows a pour and live pressure, flow,
and temperature traces on its tablet. Cup fill uses measured weight when available
and estimates from flow otherwise. A yield progress bar appears when a target
and a scale reading are available. The full live graph appears beside
the smaller machine during a shot and below it on narrow screens. Open **Shot
details** for the current step and live readings. **Shots** contains the latest
review and History. In **Settings → Skin settings → Menu layout**, choose Main
menu, More, or Hidden for each item and use the arrows to set the order.

### Profile Presets

The main brew screen can show up to eight configurable preset cards in two rows of four. Users can choose how many preset cards appear, rename each preset, and assign visible profiles from the Profiles page.

The Profiles page lets users:

- Show or hide profiles from the preset picker.
- Choose a startup profile.
- Enable or disable post-shot review behavior per profile.
- Mark profiles as milk-focused and configure steam timers.
- Change steam power (1–5) on the Steam page or in the floating steam panel, including while steaming.
- Save dose, yield, and brew temperature per profile from Brew. Changing the temperature moves each step by the same amount. Switching profiles and startup selection restore the saved recipe.
- Set each profile’s Atom65 grinder dose choice: leave unchanged (default), follow the Brew coffee dose, or use a fixed grind weight.

For grinder choices, open **Profiles → Grinder dose** next to the recipe, choose a mode and save. This requires **Atom65 Profile Sync 0.1.1 or later**, connected through Decaid. Choices are stored by the driver per physical grinder and recipe, including across restarts. Editing an inactive recipe’s choice does not select it or send its dose; selecting an enabled recipe updates CUSTOM. A renamed or edited recipe requires a new opt-in. Fixed grinder weights leave the Brew dose unchanged. Driver pauses remain in effect.

### Bag Tracking

In **More → Settings → Skin settings**, use **Paste Gemini key** and **Save Gemini key** with your own [Google AI Studio key](https://aistudio.google.com/apikey). Then open **More → Bags → Add bag → Scan bag**. Choose the front or rear camera and capture both sides, or choose a photo for each side. Select **Read both sides** to send the photos to Google Gemini 3.5 Flash-Lite. Review the filled fields and the cropped front label before saving the bag.

The front-camera preview is mirrored by default. Use the mirror icon to change the preview. WorkFlow remembers your choice for each camera and keeps captured text readable. Use the camera switch icon to change cameras during a scan and the flash icon to light up the bag on supported cameras.

WorkFlow checks the roaster’s site automatically only when critical coffee details such as origin country or process are missing. You can paste a product link for a manual lookup. In **Shot Review**, choose **Add new bag** to create and select a bag, then **Save Review** to attach it to the shot.

The Bags page stores the coffee information that usually gets lost between shots:

- Roaster
- Bag name
- Bean or coffee name
- Country
- Region
- Process
- Roast date
- Roast level
- Notes

Community recommendations are intentionally built around saved bags, so users recommend profiles against real beans they have already entered instead of typing loose metadata every time.

### Grinder Setup

The Grinders page stores grinder metadata used during shot review, history, and community recommendations.

Required grinder fields include:

- Grinder model
- Burrs Type: Flat or Conical

Optional fields include:

- Burr set, for example SSP MP
- Setting type, numeric or preset
- Grinder notes

The Community search can filter recommendations by grinder name and by Flat or Conical burr type.

### Post-Shot Review

After a shot, the Review page is the main place to understand and annotate the result. To go back to Brew instead, turn on **Return to Brew after a shot instead of opening Review** in Settings. The shot stays available in Shots.

It includes:

- Shot graph and selected-shot details.
- Dose, yield, TDS, and calculated Extraction Yield.
- Taste score from 1 to 10.
- Golden shot marking for top scores.
- Tasting notes.
- Grinder and grind-size correction.
- Same-bag comparison against recent shots.
- Upload to Visualizer.
- Share recommendation directly from the Review page.

The Review page prefers the grinder saved with the shot before falling back to the default grinder, so recommendations created from review preserve the actual shot context.

### DiFluid R2 Support

WorkFlow Skin can read a DiFluid R2 directly through ReaPrime's native sensor execution API.

Options include:

- Detect and save the R2 sensor.
- Refresh R2 detection from Settings.
- Read TDS from the Review page.
- Auto-read after a shot with a configurable delay.
- Hide R2 status when it is not part of the workflow.

### Shot History

The History page is designed for finding and reusing real shot context.

Users can search and filter by:

- Profile
- Bag name
- Roaster
- Bean
- Country
- Region
- Process
- Roast date
- Roast level
- Grinder
- Taste score and golden shots

History entries can open the full Review page or start a community recommendation with the shot data prefilled.

## Community Profile Recommendations

The Community page lets users share and download working profile recommendations for specific bags and grinders.

### Browsing And Search

Community recommendations are searchable across the recommendation fields, including bag details, profile name, grinder model, burrs, burr type, brew recipe, notes, submitter name, shot score, uploader rating, and community rank.

The list shows quick reference details such as:

- Profile title
- 1-5 star recommendation rating
- Community rank from people who tried or inspected the profile
- Bag and roaster
- Grinder model and burrs
- Flat or Conical burr type
- Grind setting
- Beans in and drink out
- Shot score
- Submitter display name
- Upload date

Users can also filter recommendations by minimum stars. Ranked recommendations use the community rank first, and unrated recommendations fall back to the uploader's own recommendation rating.

Opening a recommendation shows full details, optional shot evidence, a community rank control, and a download action.

### Downloading Profiles

When a user downloads a recommendation, the skin installs the profile into the app's local profiles area and stores a local reference in Downloaded Profiles.

Downloaded Profiles keeps the recommendation metadata visible later, including:

- Bag details
- Grinder and burr details
- Brew recipe
- Notes
- Shot score
- Optional TDS/EY and shot evidence

### Uploading Recommendations

A recommendation can be uploaded from:

- The Community page.
- A History entry.
- The Review page after finishing shot notes.

Required fields for upload:

- Existing saved bag
- Existing local profile
- Existing saved grinder
- Burrs Type on the grinder
- Recommended grind setting
- Beans weight
- Drink weight
- Seconds goal or seconds range
- Notes
- Recommendation rating from 1 to 5 stars
- Public display name when no safe Decent profile username is available

Optional but highly recommended:

- Shot evidence from history
- Visualizer link

Shot evidence helps other users understand the profile more deeply by showing graph data, shot details, taste score, TDS, EY, and notes when available.

### Uploaded Profiles

The Uploaded Profiles page lets the original uploader manage their own recommendations from the machine that created them.

Uploaders can:

- View the recommendations they uploaded.
- Open full details.
- Edit fields and save an updated recommendation.
- Validate mandatory fields before saving.
- Delete a recommendation when it should no longer be shared.

Ownership is local to the machine through a saved owner key. The public recommendation does not expose that key.

## Settings And Customization

WorkFlow Skin includes user-facing settings for the machine, app behavior, and skin appearance.

### Machine Settings

Machine settings include normal machine controls and an Advanced settings section. Advanced settings are hidden until the user acknowledges that these controls can affect low-level machine behavior and should be changed with caution.

### App And Screen Behavior

Options include:

- Keep screen awake
- Screensaver brightness
- Auto-sleep timeout
- Wake-lock behavior
- Display brightness controls

### Skin Appearance

Appearance options include:

- Skin font size
- Theme selection
- Editable theme colors
- Top status indicators
- Main menu ordering and visibility
- Collapsed or expanded menu
- Number and names of main page presets

### Community API

The Community API base URL is configurable, but the default is:

```text
https://workflow-skin-community.sabotage1.workers.dev
```

## Privacy And Safety

Bag scanning sends both photos to Google Gemini after you select **Read both sides**. The Gemini key stays in the browser outside scan requests and can be removed in Skin settings. WorkFlow saves the cropped front label with the bag. Roaster lookup uses URL Context within your project’s Gemini quota. See [Gemini API pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite).

**Anonymous usage counts are off by default.** To opt in or out, use **Settings → Skin settings → Share anonymous usage counts**. WorkFlow counts an opted-in installation when it opens the skin during the UTC calendar month. The code sent to the counter changes every month. The service stores no account, device, shot, or IP information in the count and deletes the monthly codes at month-end, retaining the totals. Opting out stops future reports.

The community system is intentionally narrow.

- The Worker can only write community profile data under `Profiles/index.json`, `Profiles/recommendations/`, `Profiles/profiles/`, `Profiles/evidence/`, `Profiles/history/`, and `Profiles/ratings/`.
- The Worker cannot edit the skin bundle, release assets, `.github/`, README files, or other repository content.
- GitHub token and owner-key secrets live in Cloudflare Worker secrets, not in the open-source skin.
- Public recommendations do not expose owner keys.
- Email-only Decent usernames should not be published as submitter names; the skin falls back to a saved local display name when needed.

## Repository Layout

```text
Profiles/
  index.json              Public recommendation index used by the skin.
  recommendations/        Public recommendation metadata.
  profiles/               Uploaded ReaPrime profile JSON files.
  evidence/               Optional shot-history evidence JSON.

skin/workflow-skin/
  src/                     ReaPrime WorkFlow Skin source.
  public/                  Bundled skin assets.
  scripts/                 Skin package script for workflow-skin.zip.

worker/
  src/                    Cloudflare Worker API source.
  test/                   Worker validation, API, ownership, and path-safety tests.
  wrangler.jsonc          Worker deployment configuration.
```

## Community API

The Worker serves the skin-facing API:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/recommendations` | Return the public recommendation index. |
| `POST` | `/api/recommendations` | Create a recommendation, profile JSON, optional evidence, and rebuild the index. |
| `GET` | `/api/recommendations/:id` | Return one public recommendation. |
| `PUT` | `/api/recommendations/:id` | Update an owned recommendation. |
| `DELETE` | `/api/recommendations/:id` | Delete an owned recommendation and its profile/evidence files. |
| `POST` | `/api/recommendations/:id/rating` | Save or update this machine's 1-5 community rank and rebuild the public rank aggregate. |
| `GET` | `/api/download/:id` | Return recommendation metadata plus profile JSON and optional evidence. |

Managed GitHub writes are restricted to `Profiles/index.json`, `Profiles/recommendations/`, `Profiles/profiles/`, `Profiles/evidence/`, `Profiles/history/`, and `Profiles/ratings/`. Skin files, release assets, workflows, and repository metadata remain outside the Worker allowlist.

## Development

Worker commands:

```bash
cd worker
npm install
npm test
npm run typecheck
npm run deploy
```

The Worker test suite covers:

- Recommendation creation.
- Profile JSON upload.
- Download payloads.
- Owner-key protected edits.
- Owner-key protected deletes.
- Community rank aggregation.
- Index rebuilding.
- Validation of required recommendation fields.
- Safe filename handling.
- GitHub path allowlist protection.

Maintainers can view the current opted-in installation count with `node worker/usage/report.mjs`. Pass a UTC calendar month in `YYYY-MM` format for a previous total. The command uses the private `USAGE_REPORT_TOKEN` from the environment or `~/.config/workflow-skin-usage/secrets.json`.

## Release Model

The app can bundle WorkFlow Skin directly, and this repository also publishes `workflow-skin.zip` through GitHub Releases for distribution and verification.

Production-style skin release metadata follows ReaPrime's GitHub Release skin deployment shape:

```dart
{
  'type': 'github_release',
  'repo': 'Sabotage1/WorkFlow-Skin',
  'asset': 'workflow-skin.zip',
  'prerelease': false,
}
```

The skin itself no longer contains GitHub update controls. Updates should come from the app bundle or from a curated release/install path outside the open-source skin UI.

## Earlier Releases

WorkFlow Skin v0.5.0 adds the visual editor for new and existing profiles. It includes the firmware and Decaid Updates screen in Settings and keeps the refill kit Always on fix, per-profile saved Brew recipes and opt-in Atom65 grinder dose controls. It keeps scale and R2 diagnostics in logs and requires a current connection for automatic readings. It retains dedicated-driver R2 readings on Decaid 0.9.0 and 0.9.1. It retains native scale recovery and compatibility checks for Decaid 0.8.8 and 0.9.0-beta.2 while retaining Apple Home sleep and Home Assistant wake synchronization. It retains startup preset restoration, confirmed sleep, immediate post-shot Review, and scale-free shot completion, with API contract checks against Decaid 0.8.5 and 0.8.6. It includes community uploads, downloads, downloader profile ranks, emoji star badges in the top-right of community recommendation cards, half-star display for rounded-up community averages, sorting by rank count and uploader score, uploaded-profile edits and deletes, Review-page sharing, History-page sharing, shot ranks inside shorter History cards, recommendation star ratings and rating filters, burr type filtering, grinder search, default-grinder-first Review dropdowns, up to eight brew-page presets, a narrower expanded menu, R2 review support, upload status messages above the recommendation form fields, Android WebView scroll tuning, a low-water refill warning screen, and the Worker path allowlist that keeps community data separate from skin release files.
