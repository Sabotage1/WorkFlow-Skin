# WorkFlow Skin v0.7.0

WorkFlow Companion is a local phone web app for Decaid. Plan your next brew,
watch an extraction, review a shot, edit your coffee bags, or build a profile
while WorkFlow runs on the tablet.

[GitHub release](https://github.com/Sabotage1/WorkFlow-Skin/releases/tag/v0.7.0) ·
[Download workflow-skin.zip](https://github.com/Sabotage1/WorkFlow-Skin/releases/download/v0.7.0/workflow-skin.zip)

## Set up the phone

1. Install or update WorkFlow in Decaid from `Sabotage1/WorkFlow-Skin`, or import
   the release ZIP. Open WorkFlow on the tablet.
2. Connect the tablet and phone to the same trusted Wi-Fi. On the tablet,
   open **More → Settings → Companion** and scan the QR code with your phone.
   If the link is missing, enter the address from the tablet’s Wi-Fi settings.
3. Open the link in Safari or Chrome. Bookmark it, or use Safari’s **Add to
   Home Screen** or Chrome’s **Add to Home screen** or **Create shortcut**.
   You can use the same link after restarting Decaid as long as the tablet’s
   address stays the same.

Decaid hosts the app and stores shots, reviews, bags, profiles, and sent plans
on the tablet. The Companion reconnects when Wi-Fi returns. If the router gives
the tablet a new address, scan the updated QR code or reserve the tablet’s address
in the router. Keep WorkFlow open on the tablet to receive plans and process
phone bag scans.

## What you can do

- **Planner** is the first tab and opens by default. Choose a profile and an
  optional coffee bag, a saved Combo, or a Work Flow. The picker follows the
  tablet’s **Show in preset picker** settings. The latest plan waits while
  the machine sleeps or brews and is prepared when the machine is idle. Start
  a shot on the machine or activate a Work Flow on the tablet.
- **Live** shows pressure, flow, temperature, and yield with colors that match
  the graph. The target appears beside Yield and shows the relevant stop
  weight, volume, or time. The app opens Shot Review when the shot finishes
  while you’re in Live. The header shows machine state and temperature, with
  sunrise and **zzz** controls for wake and sleep. Tap the Wi-Fi icon or red X
  to see the tablet connection state.
- **Shots** shows saved shots and their graphs. In a review, change the bag
  or grinder, record dose and yield, enter TDS to calculate extraction yield
  (EY), compare shots, and add tasting notes. Under **Measurements and R2**,
  use **Read from R2** when a supported DiFluid R2 is connected to Decaid.
  The color-coded taste slider runs from 1 to 10 and starts at 7 for an unrated
  shot. Tap **Save Review** to store the changes on the tablet.
- **Bags** lets you add or edit coffee bags. For camera scanning, save a Gemini
  key on the tablet under **More → Settings → Skin settings**. On the phone,
  choose **Bags → Add bag → Scan bag** and photograph the front and optionally
  the back. The tablet sends those photos to Gemini to read the label. Review
  the suggested fields and photo, then save the bag and its front photo to
  Decaid. The same Companion link works for scanning.
- **Profiles** brings the visual editor to the phone. Create or edit profiles,
  move steps, and adjust pressure, flow, temperature, exits, and limits.
  Save to update the library on both screens. To load a profile for the next
  brew, select it in Planner and tap **Send to tablet**.

## Screenshots

| Shot Planner | Shot Review | Visual profile editor |
| --- | --- | --- |
| <img src="workflow-0.7.0/shot-planner.jpg" alt="Shot Planner with Profile, Combo, and Work Flow options" width="250"> | <img src="workflow-0.7.0/shot-review.jpg" alt="Shot Review with a saved extraction graph" width="250"> | <img src="workflow-0.7.0/profile-editor.jpg" alt="Profile editor with pressure, flow, and temperature preview" width="250"> |
