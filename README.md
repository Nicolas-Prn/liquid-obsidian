<p align="center">
  <img src="docs/images/banner.png" width="100%" alt="Liquid Obsidian in light and dark mode over a coastal landscape">
</p>

<p align="center">
  <a href="https://github.com/Nicolas-Prn/liquid-obsidian/releases/latest/download/liquid-obsidian.zip"><b>Download</b></a>
  &nbsp;·&nbsp; <a href="#install">Install</a>
  &nbsp;·&nbsp; <a href="#find-a-note">Find a note</a>
  &nbsp;·&nbsp; <a href="#when-obsidian-updates">Updates</a>
  &nbsp;·&nbsp; <a href="#how-it-works">How it works</a>
  &nbsp;·&nbsp; <a href="#go-back">Go back</a>
</p>

Liquid Obsidian brings [Liquid Code](https://github.com/Nicolas-Prn/liquid-code) to your notes. Your desktop shows through the editor, sidebar and vault switcher. Open one note in reading view and it becomes a home page built from the links and headings in your vault.

> [!IMPORTANT]
> Native glass is an optional, unofficial modification for macOS. It changes a local copy of Obsidian’s desktop package under Application Support and keeps a backup for each version. The signed app in Applications stays untouched. You can use the dashboard on its own.

## Light and dark

| Light | Dark |
| :---: | :---: |
| ![Light dashboard with topics and pinned notes](docs/images/light.png) | ![Dark dashboard with topics and pinned notes](docs/images/dark.png) |

Light mode uses the colours of [Ayu Light](https://github.com/ayu-theme/vscode-ayu), dark mode those of Dark 2026, the default dark theme of [VS Code](https://github.com/microsoft/vscode): interface, links, headings and code blocks. A community theme keeps its own colours. Turn off **Couleurs** to return to those of Obsidian.

These previews use a fictional vault and a simulated desktop backdrop. The dashboard interface is in French.

### In the Dock

<p align="center">
  <img alt="Pearl tile with a violet crystal" src="dock-light.png" width="116">
  &nbsp;&nbsp;&nbsp;
  <img alt="Midnight tile with a violet crystal" src="dock-dark.png" width="116">
</p>

The crystal follows the light and dark appearance of macOS while the plugin runs. Turn off **Icône du Dock** to return to the original icon. The artwork lives in the plugin folder. Finder and the application bundle keep their usual icon.

## Install

1. Download [liquid-obsidian.zip](https://github.com/Nicolas-Prn/liquid-obsidian/releases/latest/download/liquid-obsidian.zip). Extract its folder into `.obsidian/plugins/` in your vault. Press **⌘ ⇧ .** in Finder to see hidden folders.
2. Check that `.obsidian/plugins/liquid-obsidian/` contains `manifest.json`, `main.js`, `styles.css`, `glass.py`, `dock-light.png` and `dock-dark.png`. When upgrading, replace these six files and keep your own `data.json`.
3. Reload Obsidian and enable **Liquid Obsidian** under **Settings → Community plugins**.
4. In the plugin settings, set **Note d’accueil** to an existing note, including its folder and extension. Open it in reading view or run **Liquid Obsidian → Accueil** from the command palette.

### Turn on native glass

Tested with Obsidian 1.16.2 on macOS. Glass supports the main window of one vault using the standard `.obsidian` folder. It needs Python 3.9 or later at `/usr/bin/python3`, available with Apple’s Command Line Tools.

Run **Liquid Obsidian → Activer la transparence**, then quit with **⌘ Q** and reopen Obsidian. Enabling glass also enables automatic reapplication. Choose **Adapt to system** in Obsidian’s appearance settings to follow macOS. Reduce Transparency takes precedence.

## Find a note

Suppose you remember reading about currents in an oceanography course. Search for `courants`. The tree shows which sections link to each matching note, even if the file itself lives in a different folder.

<p align="center"><img src="docs/images/concepts.png" width="84%" alt="Searching for courants reveals two notes under oceanography and the sections that link to them"></p>

- **Sujets actuels** shows notes from your topic folders, most recently edited first. Swipe horizontally with two fingers or use the arrows. Add a local image link such as `cover: "[[Ocean.jpg]]"` in the note’s properties for a cover.
- **Par concept** follows links beneath Markdown headings. Search also matches note titles, aliases, headings and tags throughout the vault. Enter opens the first visible match. Cmd-click opens a new tab.
- **Épinglées** collects notes tagged `#pin`. The other tabs show today’s edits, the last 24 edited notes and the last 15 JPEG or PNG images.

The dashboard uses Obsidian’s local metadata cache. It leaves the original note intact. Click the panel button to read the note, then run **Alterner entre accueil et note** to return.

## Settings

| Setting | Default | What it controls |
| --- | --- | --- |
| Transparence | 50 | Tint from 0 to 100. Higher values let more of the desktop through. |
| Couleurs | On, unless a community theme is set | Ayu Light by day, Dark 2026 by night. |
| Mentions liées repliées | On | Folds the linked mentions under a note each time it opens. |
| Icône du Dock | On | Follows the system appearance on macOS, independently of window transparency. |
| Réappliquer après les mises à jour | On after enabling glass | Checks for new desktop packages while the plugin runs and at startup. |
| Prénom | Empty | Optional name in the greeting. |
| Note d’accueil | `Home.md` | Vault-relative path of the home note. |
| Dossiers des sujets | Empty | Separate folder paths with a vertical bar. Without matches, the home page shows recent notes. |

If you already use Bases, the optional `bases` array in `data.json` accepts four file paths in topic, pinned, image and today order. The arrows open those files directly. The dashboard uses its own filters.

## When Obsidian updates

Leave Obsidian’s updater enabled. Liquid Obsidian watches for completed desktop downloads and checks again when you open the vault.

- **Compatible package** — the plugin saves the original and prepares glass for the next launch. You choose when to restart. If the update was already running, one additional restart may be needed.
- **Unrecognized package** — the helper stops and reports the problem. The dashboard remains available. Check the [latest release](https://github.com/Nicolas-Prn/liquid-obsidian/releases/latest) for compatibility.
- **Manual control** — turn off **Réappliquer après les mises à jour** to stop automatic checks. This leaves the current glass in place.

## Go back

Run **Liquid Obsidian → Restaurer Obsidian** before removing the plugin. This turns off automatic reapplication and restores the original packages from their backups. Restart Obsidian and disable the plugin to remove the dashboard as well.

If the app cannot start, quit it, disable the plugin in the vault’s community plugin list and run the following from the plugin directory with your vault’s full path.

```sh
/usr/bin/python3 -I glass.py restore "/path/to/vault"
```

Backups are stored as `liquid-original-<version>.asar.bak` under `~/Library/Application Support/obsidian/`. The helper refuses to overwrite a package that differs from both its backup and the expected modification.

## How it works

```mermaid
flowchart LR
  A[Obsidian update] --> B{Known window layout?}
  B -->|Yes| C[Save original package]
  C --> D[Prepare local copy]
  D --> E[Native glass on next launch]
  B -->|No| F[Leave package alone]
```

Chromium needs a translucent window before it paints its first frame. Switching an opaque window to glass later can leave old pixels behind as you scroll. [The helper](glass.py) locates the vault window constructor and requests macOS vibrancy at creation. [The plugin](main.js) follows appearance changes and [the stylesheet](styles.css) controls how much colour each surface lets through.

The carousel keeps its cards mounted. Chromium handles trackpad momentum directly, and the arrows respect Reduce Motion.

## Development

No build step is required. Run the offline package tests and syntax check from the repository root.

```sh
python3 -B -m unittest -v
node --check main.js
node --test test_dock.cjs
```

If an update changes the window layout, [open an issue](https://github.com/Nicolas-Prn/liquid-obsidian/issues) with your Obsidian and macOS versions. Remove private paths and note titles before sharing logs.

The palettes come from Ayu and VS Code, both under the MIT licence, with some greys adjusted for reading on glass.

Liquid Obsidian is an independent project. It is unaffiliated with Obsidian or Apple.
