<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/logo-dark.png">
    <img src="images/logo-light.png" width="440" alt="Split Export">
  </picture>
</p>
<h3 align="center">Multiple clips, one export button.</h3>

<p align="center">
  <a href="https://github.com/platy4/split-export/releases/latest"><img src="https://img.shields.io/github/v/release/platy4/split-export?include_prereleases&label=download&color=2680eb" alt="Download"></a>
  <img src="https://img.shields.io/badge/Premiere%20Pro-2022%2B-9999ff" alt="Premiere Pro 2022+">
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS-555" alt="Windows | macOS">
</p>

A Premiere Pro panel built to export multiple clips in one click (instagram carousel videos was my main reason for it). Lay the clips out on the timeline with a gap between each, select them, click **Export**: every group of clips becomes its own export, with your usual export preset.

No more setting In and Out points and exporting one clip at a time. No Media Encoder queue either: Premiere exports them directly.

<p align="center"><img src="images/hero.png" width="900" alt="Five groups of clips on a Premiere timeline, separated by gaps. Split Export lists them and exports each one to its own file: Summer edit_01.mp4 to Summer edit_05.mp4"></p>

## What it does

- **Finds the groups for you.** Clips that touch or overlap are one export. A gap, even a single frame, starts the next one. Logos, titles and overlays stacked on the tracks above go with the clip under them. Adjustment layers don't join groups, so one laid over the whole edit still gives one file per group.
- **Works by selection**, Select a few clips or all of them (Ctrl+A, ⌘A on a Mac); the panel lists them with their length, one click to export them all.
- **Use your own presets.** The Preset menu lists the presets you saved in Premiere's Export Settings, then Premiere's built-in H.264 presets. Your last pick is set by default.
- **Names the files after the project:** `Summer edit_01.mp4`, `Summer edit_02.mp4`… A new batch carries on after the highest number already in the folder, so nothing gets overwritten.

<p align="center"><img src="images/panel-states.png" width="900" alt="The panel with nothing selected (a yellow hint to select clips), while exporting (3 done, the 4th in progress) and when done (5 clips exported, Open folder)"></p>

## Install

1. **[Download the latest release](https://github.com/platy4/split-export/releases/latest)**: under *Assets*, click **Split-Export-v….zip**. Unzip it anywhere. The same download works on Windows and macOS.
2. Run the installer:
   - **Windows:** double-click **`install.bat`**.
   - **macOS:** double-click **`install.command`**. If macOS says it can't be opened, open **Terminal**, type `bash ` (with a space), drag `install.command` into the window and press Return.

   It copies the panel into Premiere's extensions folder and lets Premiere load it (the panel isn't signed by Adobe, so this turns on the per-user "allow unsigned panels" setting, `PlayerDebugMode`).
3. Restart Premiere Pro. In the **menu bar at the top of Premiere**, open **Window → Extensions → Split Export**. Dock it next to your other panels like any Premiere panel.

**Updating:** download the newest ZIP and run the installer again. Your preset and folder choices are kept.
**Removing:** run `uninstall.bat` (Windows) or `uninstall.command` (macOS).

## Use

1. **Lay out your clips** in one sequence, with a gap between each video you want as its own file.
2. **Select them** in the timeline: a single clip of a group is enough to pick the whole group. Ctrl+A (⌘A) takes everything.
3. **Check the list:** each group shows its clip names and length. A group of touching clips reads `GX010247 + GX010248` (or `DJI_0036 + 2 others` when the panel is narrow; hover it for the full list).
4. Pick your **Preset** and where to **Save to**, then click **Export N clips**.

The files go to a **Split Export** folder next to your `.prproj` until you **Change** it; the panel remembers the folder you pick. When it's done, **Open folder** shows the files.

<p align="center"><img src="images/panel.png" width="330" alt="The panel with five groups selected, preset Instagram, saving to the project's Split Export folder"></p>

### Your presets

The Preset menu works like the one in Premiere's **Export Settings** for H.264:

- **Your saved presets** come first (File → Export → Media, then the *Save Preset* button next to the Preset menu). They live in `Documents/Adobe/Adobe Media Encoder/<version>/Presets`. A preset saved while the panel is open shows up once you close and reopen the panel.
- **Premiere's built-in H.264 presets** follow: *Match Source – High bitrate*, *High Quality 1080p HD*, *Mobile Device…* and the rest, named in Premiere's language.
- **Browse…** at the bottom picks any other `.epr` file.

### Good to know

- **Premiere is busy while each clip renders**, just like when you export from Premiere's own dialog. The panel updates between clips: the list ticks off each one and the bar shows how far along the batch is.
- **What counts as a group:** the video tracks. Clips you turned off (*Enable* unticked) and adjustment layers are left out; an adjustment layer's effects still show in the files. Audio follows the video: anything under a group's range is in its export.
- **Each export covers the group exactly**, from its first frame to its last, whatever your sequence's In and Out points were.
- **Save the project first** if it's new: the default folder sits next to the `.prproj`, and the files are named after it.

## Troubleshooting

- **Split Export isn't under Window → Extensions:** run the installer again and restart Premiere.
- **Your preset isn't in the menu:** save your export settings as a preset in Premiere (see [Your presets](#your-presets)) and reopen the panel, or use **Browse…**.
- **Something failed:** the panel shows why under the progress bar. `panel_log.txt` lists what the panel asked Premiere to do; attach it if you open an issue. It's in `%APPDATA%\Adobe\CEP\extensions\splitexport` on Windows, `~/Library/Application Support/Adobe/CEP/extensions/splitexport` on macOS.

## Requirements

- **Windows 10 or 11, or macOS**
- **Premiere Pro 2022 or newer.** Built and tested on Premiere Pro 2022, on Windows and macOS.
- Nothing else to install: no Media Encoder, Python or ffmpeg needed.
