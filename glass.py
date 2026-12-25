"""Reversible macOS glass for one Obsidian vault. Standard library only."""
import fcntl
import hashlib
import json
import os
import plistlib
import re
import struct
import sys
import tempfile
from pathlib import Path

ROOT = Path.home() / "Library/Application Support/obsidian"
APP = Path("/Applications/Obsidian.app/Contents")
VERSION = r"[0-9]+\.[0-9]+\.[0-9]+"
MARKER = b"--liquid-obsidian"
LEGACY_MAIN = "f869ec6571c80014ef9759dfa0ec78b55e353c6e51796d48df6d76d5fc38cd28"
# Anchor on the vault window, its registration and the corresponding vault path.
# Identifiers in the minified desktop build can change between releases.
WINDOW = re.compile(
    rb'(?P<win>[$A-Za-z_][$\w]*)=new (?P<electron>[$\w]+)\.BrowserWindow\((?P<opts>[$\w]+)\);'
    rb'(?P<registration>[$\w]+\[(?P<id>[$\w]+)\]=(?P=win);)'
    rb'(?=let [$\w]+=(?P=win)\.webContents;[$\w]+\((?P<vaults>[$\w]+)\[(?P=id)\]\.path\))'
)


def check(valid, error):
    if not valid:
        raise SystemExit(error)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def entries(tree):
    for entry in tree["files"].values():
        if "files" in entry:
            yield from entries(entry)
        elif "offset" in entry:
            yield entry


def window_options(code, key):
    matches = list(WINDOW.finditer(code))
    check(len(matches) == 1, "Unrecognized vault window. No changes made.")
    match = matches[0]
    groups = {k: v.decode("ascii") for k, v in match.groupdict().items()}
    opts = groups["opts"]
    prefix = code[max(0, match.start()-1200):match.start()]
    options = prefix.rpartition(opts.encode()+b"={width:")[2]
    check(all(term in options for term in (b"trafficLightPosition:", b"webPreferences:",
                                          b"nodeIntegration:", b"backgroundColor:")),
          "Unrecognized window options. No changes made.")
    # Keep the original constructor as the only operation outside the guard.
    patch = """%(win)s=(()=>{try{if(%(id)s===%(key)s&&JSON.parse(require("fs").readFileSync(require("path").join(%(vaults)s[%(id)s].path,".obsidian","community-plugins.json"),"utf8")).includes("liquid-obsidian")){
      %(opts)s.backgroundColor="#00000000";
      %(opts)s.vibrancy=%(electron)s.nativeTheme.shouldUseDarkColors?"menu":"hud";
      %(opts)s.visualEffectState="active";
      %(opts)s.webPreferences.additionalArguments=[...(%(opts)s.webPreferences.additionalArguments||[]),"--liquid-obsidian"];
    }}catch{}return new %(electron)s.BrowserWindow(%(opts)s)})();%(registration)s""" % dict(groups, key=json.dumps(key))
    return code[:match.start()] + patch.encode() + code[match.end():]


def build(src, key, legacy=False):
    tag, size, payload, length = struct.unpack_from("<4I", src)
    start = 8 + size
    check(tag == 4 and payload + 4 == size and 0 < length <= size-8 < len(src),
          "Unexpected package header")
    header = json.loads(src[16:16+length])
    entry = header["files"]["main.js"]
    pos = start + int(entry["offset"])
    code = src[pos:pos+entry["size"]]
    info = entry["integrity"]
    check(len(code) == entry["size"] and MARKER not in code and info["algorithm"] == "SHA256"
          and digest(code) == info["hash"], "Unexpected main entry")
    modified = window_options(code, key)
    check(len(modified) < info["blockSize"], "Unexpected main entry size")
    info.update(hash=digest(modified), blocks=[digest(modified)])
    entry["size"] = len(modified)
    if legacy:
        # Only used to recognize and restore the old 1.1 package.
        check(digest(code) == LEGACY_MAIN, "Not a 1.1 installation")
        for item in entries(header):
            if int(item["offset"]) > int(entry["offset"]):
                item["offset"] = str(int(item["offset"])+len(modified)-len(code))
        data = src[start:pos]+modified+src[pos+len(code):]
    else:
        # Append instead of shifting files a running Electron may still read.
        entry["offset"] = str(len(src)-start)
        data = src[start:]+modified
    raw = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode()
    pad = bytes(-len(raw) % 4)
    n = len(raw)+len(pad)
    check(legacy or n+8 == size, "Cannot preserve archive offsets")
    return struct.pack("<4I", 4, n+8, n+4, len(raw))+raw+pad+data


def write_atomic(path, data, expected):
    with tempfile.NamedTemporaryFile(dir=ROOT, delete=False) as tmp:
        name = Path(tmp.name)
        try:
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
            check(not path.is_symlink() and (path.read_bytes() if path.exists() else None) == expected,
                  "Package changed while preparing glass. Retry.")
            os.replace(name, path)
        finally:
            name.unlink(missing_ok=True)


def versions():
    candidates = {}
    for package in ROOT.glob("obsidian-*.asar"):
        m = re.fullmatch("obsidian-("+VERSION+r")\.asar", package.name)
        if m and not package.is_symlink():
            candidates[m[1]] = package
    plist = APP / "Info.plist"
    if plist.is_file():
        with plist.open("rb") as f:
            version = plistlib.load(f)["CFBundleShortVersionString"]
        if re.fullmatch(VERSION, version) and (APP/"Resources/obsidian.asar").is_file():
            candidates.setdefault(version, APP/"Resources/obsidian.asar")
    return candidates


def apply(action, version, source, key):
    package = ROOT / ("obsidian-"+version+".asar")
    backup = ROOT / ("liquid-original-"+version+".asar.bak")
    check(not package.is_symlink() and not backup.is_symlink(), "Unexpected symbolic link")
    current = source.read_bytes()
    if action == "restore" and not backup.exists():
        return "unchanged"
    original = backup.read_bytes() if backup.exists() else current
    modified = build(original, key)
    if current not in (original, modified):
        check(version == "1.16.2" and current == build(original, key, legacy=True),
              "Package differs from backup. No changes made.")
    if action == "restore":
        if current == original:
            return "unchanged"
        check(source == package, "Cannot change the installed app")
        write_atomic(package, original, current)
        return "restored"
    if current != original:
        return "current"
    if not backup.exists():
        write_atomic(backup, original, None)
    write_atomic(package, modified, current if source == package else None)
    return "enabled"


def install(action, vault):
    check(action in ("enable", "restore"), "Choose enable or restore")
    ids = json.loads((ROOT/"obsidian.json").read_text())["vaults"]
    key = next((i for i, x in ids.items() if Path(x["path"]).resolve() == Path(vault).resolve()), None)
    check(key, "Unknown vault")
    with (ROOT/"liquid-obsidian.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        choices = versions()
        check(choices, "No supported Obsidian installation found")
        ordered = sorted(choices, key=lambda x: tuple(map(int, x.split("."))), reverse=True)
        for version in (ordered if action == "restore" else ordered[:1]):
            print(version, apply(action, version, choices[version], key))


if __name__ == "__main__":
    check(len(sys.argv) == 3, 'Usage: python3 glass.py enable|restore "/path/to/vault"')
    install(*sys.argv[1:])
