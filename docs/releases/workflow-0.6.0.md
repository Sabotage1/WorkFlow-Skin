# WorkFlow Skin 0.6.0

WorkFlow 0.6 brings the beta features together in a stable Decaid skin release. Download `workflow-skin.zip` from the [GitHub release](https://github.com/Sabotage1/WorkFlow-Skin/releases/tag/v0.6.0) or use `Sabotage1/WorkFlow-Skin` as the GitHub release source in Decaid’s skin installer.

## What’s new

### Brew home and live view

- Presets, the current bag, and the next shot recipe share a compact Brew home. **Shots** brings the latest review and shot history together. **Shot details** opens the current step and readings during brewing.
- **Customize home** offers DE1 case finishes, custom case and handle colors, and wood finishes including oak, olive, and walnut. Colored DE1 illustrations use a white chassis, and the white configuration has a white group-head controller and wood handles. The Bengle illustration offers oak, silver, and gold side panels.
- The rendered machine’s tablet shows a miniature Brew home at idle and switches to live pressure, flow, and temperature traces during extraction.
- The live view keeps the machine animation and full graph visible together. The machine card shows the espresso stream, cup fill, elapsed time, and yield. Cup fill uses measured scale weight when available and is labeled as an estimate when based on machine flow.

### Widgets and navigation

- **Brew → Widgets** previews six home widgets with example data. Choose from Bag guidance, Recommended profiles, Last shot, Coffee bag, Shot activity, and Extraction.
- Pin pressure and flow dials or group and mix temperature thermometers at the top during brewing. Set display bounds and colored zones, and move a sample reading in the preview. Espresso widget settings enforce machine-specific flow limits and an 80–100°C temperature range.
- Choose which parts of the current bag appear above the live machine, including its photo or icon, name, roaster, bean, origin, process, roast level, and date.
- **Settings → Skin settings** lets you choose the gradient color. **Menu layout** sets which items appear on the main menu, under More, or hidden, and lets you reorder them.

### Bags, photos, and review

- Give each bag an icon, upload a photo, or capture one with a front camera where the host grants camera access. The selected bag’s artwork appears on Brew and in the Coffee bag widget.
- Saved photos are suggested as you type the roaster, bag name, or bean. An exact roaster-and-bean match can fill the photo automatically on a new bag. Tapping a suggestion also copies the saved bag details and keeps the new bag’s roast date as entered. **Browse all photos** is available for photo reuse.
- **Bag history** on Brew opens the current bag’s recorded shots and grind settings. Open a shot for review, load older entries, or log a grind directly. The Bags library offers the same history per bag.
- Required-field errors appear at the top of Bags. Review keeps its graph and save action prominent and groups measurement and R2 controls, dial-in details, same-bag comparisons, and sharing into expandable sections.

### Profiles and scale handling

- Drag pressure, flow, and temperature targets directly on the profile graph. Values update beside the line while dragging. Step cards follow the touch or pointer as you reorder them. Keyboard reordering is available from the step handles.
- Advanced step settings keep exits and limits together. Profile options group startup and profile-specific settings.
- WorkFlow shows a warning when a weight-based profile needs a scale and the scale is disconnected. A confirmation covers continuing an active shot without weight-based stops. Work Flows ask before starting a scale-dependent brew without a scale. Decaid can still block a start according to its machine and scale rules.

### Setup for everyday brewing

- **Settings → Machine settings → Flow calibration** reads and adjusts the machine’s flow estimation multiplier. Profiles inherit the machine default or specify their own multiplier. The wizard supplies timed tests at **2 mL/s for 30 s**, **8 mL/s for 10 s**, and **5 mL/s for 12 s**, with measured-versus-reported guidance and restoration of the previous profile after testing.
- **Settings → Wife Mode** is optional. Save a startup profile, bag, grinder, grind setting, dose, yield, opening screen, and awake brightness for launch or wake. Turning it off restores the usual profile and recipe once the machine is idle.

## Screenshots

The screenshots show the packaged skin running with demo bags and simulated shot data.

### Brew home and live extraction

![Brew home with presets, current bag, home widgets, and a blue DE1](../../assets/screenshots/v0.6.0/brew-de1.png)

![Bengle pouring with a live tablet graph, pressure and flow dials, and group temperature](../../assets/screenshots/v0.6.0/live-bengle.png)

### Photo matching and profile editing

![A matched photo with copied coffee details and an empty roast date](../../assets/screenshots/v0.6.0/bag-photo-match.png)

![The profile editor showing a live pressure value during a graph drag and step cards with drag handles](../../assets/screenshots/v0.6.0/profile-editor.png)

### Widgets, calibration, and startup defaults

![Previewing the group-temperature gauge in widget settings](../../assets/screenshots/v0.6.0/widget-preview.png)

![The flow calibration wizard with its timed water-test selector](../../assets/screenshots/v0.6.0/flow-calibration.png)

![Wife Mode settings showing profile, bag, recipe, and display choices](../../assets/screenshots/v0.6.0/wife-mode.png)

## Validation

The build passed 520 Vitest tests and 132 browser checks on the packaged skin at desktop and tablet sizes. REST and WebSocket contract checks cover Decaid 0.8.5, 0.8.6, 0.8.8, 0.9.0-beta.2, 0.9.0, 0.9.1, 0.9.2, and 0.9.3. Physical-machine flow calibration, scale behavior, and tablet camera capture require device verification.
