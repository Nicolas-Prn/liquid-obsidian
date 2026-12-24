# Liquid Obsidian

A French dashboard for Obsidian desktop with optional native macOS glass inspired by [Liquid Code](https://github.com/Nicolas-Prn/liquid-code).

## Dashboard

1. Copy `main.js`, `styles.css` and `manifest.json` into `.obsidian/plugins/liquid-obsidian/` in the vault.
2. Reload Obsidian, enable Liquid Obsidian under Community plugins and open its settings.
3. Enter an existing note's vault-relative path (default `Home.md`), a first name and topic folders separated by a vertical bar.
4. Open that note in reading view or run the Liquid Obsidian Accueil command. A startup plugin such as Homepage can open it automatically.

The panel icon shows the original note. Use the toggle command to bring the dashboard back. The original file stays untouched.

- Swipe horizontally or use the arrows to change the page of topics. Cards open the corresponding notes. Add a local image link to a note's `cover` property to give it artwork.
- Expand a topic under **Par concept** to browse the notes linked under each heading. The search field matches all words across topic names, sections and linked notes. It also checks titles, headings, aliases and tags throughout the vault. Search uses the local metadata cache. Enter opens the first visible match.
- Switch between pins (`#pin`), today's edits, recent edits and the last 15 JPEG or PNG images. Cmd-click opens a new tab.
- The optional `bases` array in `data.json` takes four vault-relative Base paths in topic, pinned, image and today order. The arrows open those files directly. The dashboard uses its own filters.

## Optional native glass on macOS

Tested with the **Obsidian 1.16.2** desktop app and local 1.16.2 update package. This unofficial modification changes window creation in the local update package. It leaves the signed application in Applications untouched. Chromium must know the window is translucent before the first frame to avoid stale pixels on scroll. If the startup modification is missing, the dashboard works with the normal window background.

After enabling the plugin, quit Obsidian. With Python 3, run the following from the folder containing `glass.py`, replacing the path with the vault's full path.

```sh
python3 glass.py enable "/path/to/vault"
```

Reopen Obsidian. Use the plugin's Transparence slider to adjust tint. The startup change targets one vault with the standard .obsidian configuration folder and the main window. Reduce Transparency disables glass.

The script requires the existing `~/Library/Application Support/obsidian/obsidian-1.16.2.asar` and checks its main entry before writing. It saves the original alongside it as `liquid-original-1.16.2.asar.bak`. A later Obsidian update may replace or remove the modified package. Keep updates enabled. This script does not patch other builds.

## Restore

Disable Liquid Obsidian and quit the app. To restore the original 1.16.2 package while it is still installed, use the same vault path.

```sh
python3 glass.py restore "/path/to/vault"
```

The script stops if the package no longer matches the original or the expected modification. Relaunch Obsidian after restoring.
