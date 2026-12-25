"""Offline regression tests using only synthetic ASAR fixtures."""
import json
import plistlib
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import glass


def fixture(ident=b"e", extra=b""):
    source = (b'var opt={width:800,backgroundColor:"",trafficLightPosition:{},'
              b'webPreferences:{nodeIntegration:true}},w=new ELECTRON.BrowserWindow(opt);'
              b'windows[id]=w;let wc=w.webContents;open(vaults[id].path);'+extra).replace(b'ELECTRON', ident)
    header = {"files": {
        "main.js": {"size": len(source), "offset": "1000", "integrity": {
            "hash": glass.digest(source), "blocks": [glass.digest(source)],
            "algorithm": "SHA256", "blockSize": 4194304}},
        "subdir": {"files": {"file": {"size": 5, "offset": "0000"}}}
    }}
    raw = json.dumps(header, separators=(",", ":")).encode()
    pad = raw+bytes(-len(raw) % 4)
    return struct.pack("<4I",4,len(pad)+8,len(pad)+4,len(raw))+pad+b"hello"+bytes(995)+source


class GlassTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.vault = self.root / "vault"
        (self.root/"obsidian.json").write_text(json.dumps({
            "vaults": {"mock": {"path": str(self.vault)}}
        }))
        self.app = self.root/"Contents"
        self.package = self.root/"obsidian-1.2.3.asar"
        self.backup = self.root/"liquid-original-1.2.3.asar.bak"
        settings = patch.multiple(glass, ROOT=self.root, APP=self.app)
        settings.start()
        self.addCleanup(settings.stop)
        self.original = fixture()
        self.package.write_bytes(self.original)

    def test_roundtrip(self):
        glass.install("enable", self.vault)
        src = self.package.read_bytes()
        _, size, _, length = struct.unpack_from("<4I", src)
        header = json.loads(src[16:16+length])
        start = 8+size
        main = header["files"]["main.js"]
        self.assertEqual(src[start:len(self.original)], self.original[start:])
        self.assertEqual(src[start:start+5], b"hello")
        code = src[start+int(main["offset"]):]
        self.assertEqual(glass.digest(code), main["integrity"]["hash"])
        self.assertIn(b"--liquid-obsidian", code)
        glass.install("enable", self.vault)
        self.assertEqual(src, self.package.read_bytes())
        glass.install("restore", self.vault)
        self.assertEqual(self.original, self.package.read_bytes())

    def test_new_release_renamed_identifiers(self):
        glass.install("enable", self.vault)
        second = self.root/"obsidian-1.10.0.asar"
        original = fixture(b"$$")
        second.write_bytes(original)
        glass.install("enable", self.vault)
        self.assertIn(b"$$.nativeTheme", second.read_bytes())
        self.assertEqual(self.backup.read_bytes(), self.original)
        glass.install("restore", self.vault)
        self.assertEqual(second.read_bytes(), original)
        self.assertEqual(self.package.read_bytes(), self.original)

    def test_installer_update(self):
        (self.app/"Resources").mkdir(parents=True)
        (self.app/"Info.plist").write_bytes(plistlib.dumps({"CFBundleShortVersionString":"2.0.0"}))
        bundled = self.app/"Resources/obsidian.asar"
        bundled.write_bytes(self.original)
        glass.install("enable", self.vault)
        self.assertIn(glass.MARKER,(self.root/"obsidian-2.0.0.asar").read_bytes())
        self.assertEqual(self.original,bundled.read_bytes())

    def test_unknown_window(self):
        data = fixture(extra=b'w=new a.BrowserWindow(opt);w2[id]=w;let c=w.webContents;f(v[id].path)')
        self.package.write_bytes(data)
        with self.assertRaises(SystemExit):
            glass.install("enable", self.vault)
        self.assertFalse(self.backup.exists())
        self.assertEqual(data,self.package.read_bytes())

    def test_external_change(self):
        glass.install("enable", self.vault)
        self.package.write_bytes(b"changed")
        for action in ("enable","restore"):
            with self.assertRaises(SystemExit):
                glass.install(action, self.vault)
        self.assertEqual(self.package.read_bytes(), b"changed")

    def test_unknown_vault(self):
        with self.assertRaises(SystemExit):
            glass.install("enable", self.vault / "other")
        self.assertEqual(self.package.read_bytes(), self.original)
        self.assertFalse(self.backup.exists())


if __name__ == "__main__":
    unittest.main()
