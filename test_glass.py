"""Offline regression tests. No access to Obsidian or real vaults."""
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

import glass


class GlassTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.vault = root / 'vault'
        (root / 'obsidian.json').write_text(json.dumps({
            'vaults': {'mock': {'path': str(self.vault)}}
        }))
        self.package = root / 'mock.asar'
        self.backup = root / 'original.bak'
        main = b'var '+glass.TOKEN
        settings = patch.multiple(glass, ROOT=root, PACKAGE=self.package,
                                  BACKUP=self.backup, MAIN=hashlib.sha256(main).hexdigest())
        settings.start()
        self.addCleanup(settings.stop)
        header = {'files': {
            'main.js': {'size': len(main), 'offset': '0', 'integrity': {}},
            'subdir': {'files': {'file': {'size': 5, 'offset': str(len(main))}}}
        }}
        raw = json.dumps(header).encode()
        aligned = raw + bytes(-len(raw) % 4)
        n = len(aligned)
        self.original = struct.pack('<4I',4,n+8,n+4,len(raw))+aligned+main+b'hello'
        self.package.write_bytes(self.original)

    def test_roundtrip(self):
        glass.install('enable', self.vault)
        src = self.package.read_bytes()
        _, size, _, length = struct.unpack_from('<4I', src)
        header = json.loads(src[16:16+length])
        start = 8+size
        offset = int(header['files']['subdir']['files']['file']['offset'])
        self.assertEqual(src[start+offset:], b'hello')
        self.assertIn(b'--liquid-obsidian', src[start:start+offset])
        glass.install('enable', self.vault)
        self.assertEqual(src, self.package.read_bytes())
        glass.install('restore', self.vault)
        self.assertEqual(self.original, self.package.read_bytes())

    def test_new_package_is_preserved(self):
        glass.install('enable', self.vault)
        self.package.write_bytes(b'changed')
        with self.assertRaises(SystemExit):
            glass.install('restore', self.vault)
        self.assertEqual(self.package.read_bytes(), b'changed')

    def test_unknown_vault(self):
        with self.assertRaises(SystemExit):
            glass.install('enable', self.vault / 'other')
        self.assertEqual(self.package.read_bytes(), self.original)
        self.assertFalse(self.backup.exists())


if __name__ == '__main__':
    unittest.main()
