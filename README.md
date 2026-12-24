# Liquid Obsidian

A macOS desktop plugin inspired by [Liquid Code](https://github.com/Nicolas-Prn/liquid-code). Native window vibrancy, adjustable tint, floating panels and a French dashboard drawn over the reading view of an existing note.

## Install

1. Copy main.js, styles.css and manifest.json into .obsidian/plugins/liquid-obsidian/ inside your vault.
2. Reload Obsidian, enable Liquid Obsidian under Community plugins and open its settings.
3. Enter the exact vault-relative path to an existing note (default Home.md), your preferred first name and optional topic folders separated by a vertical bar.
4. Open that note in reading view or run the Liquid Obsidian Accueil command. A startup plugin such as Homepage can open it automatically.

The dashboard uses local cover image links in the cover property, #pin, modification dates and the last 15 JPEG or PNG files. With no matching folders it shows recent notes. Optional data.json field `bases` accepts four vault-relative Base paths in topic, pinned, image and today order. The arrows open those files directly. The dashboard does not parse Base queries.

## Restore

Use the panel icon to reveal the original note. Run the toggle command to switch back. Disable the plugin and restart Obsidian to restore the original appearance. Notes and existing themes are untouched.

Tested on macOS with Obsidian 1.16.2. Native effects depend on Obsidian's Electron window bridge and may change with desktop updates. Reduce Transparency disables the glass. Other themes can override surface colours.
