"""Opt one Obsidian vault into macOS vibrancy at BrowserWindow creation."""
from pathlib import Path
import hashlib, json, os, struct, sys, tempfile

ROOT = Path.home() / 'Library/Application Support/obsidian'
PACKAGE = ROOT / 'obsidian-1.16.2.asar'
BACKUP = ROOT / 'liquid-original-1.16.2.asar.bak'
TOKEN = b'y=new r.BrowserWindow(m);ae[o]=y;'
MAIN = 'f869ec6571c80014ef9759dfa0ec78b55e353c6e51796d48df6d76d5fc38cd28'

def check(condition, message):
    if not condition:
        raise SystemExit(message)

def entries(tree):
    for entry in tree['files'].values():
        if 'files' in entry:
            yield from entries(entry)
        elif 'offset' in entry:
            yield entry

def build(src, vault_id):
    start = 8 + struct.unpack_from('<I', src, 4)[0]
    header = json.loads(src[16:16+struct.unpack_from('<I',src,12)[0]])
    entry = header['files']['main.js']
    pos = start + int(entry['offset'])
    code = src[pos:pos+entry['size']]
    check(hashlib.sha256(code).hexdigest()==MAIN and code.count(TOKEN)==1, 'Unknown Obsidian build')
    # No vault JavaScript is loaded in the main process. Only check the enabled plugin list.
    patch = b'''y=(()=>{try{if(o===ID&&JSON.parse(require("fs").readFileSync(require("path").join(I[o].path,".obsidian","community-plugins.json"),"utf8")).includes("liquid-obsidian")){
      m.backgroundColor="#00000000";
      m.vibrancy=r.nativeTheme.shouldUseDarkColors?"menu":"hud";
      m.visualEffectState="active";
      m.webPreferences.additionalArguments=[...(m.webPreferences.additionalArguments||[]),"--liquid-obsidian"];
    }}catch{}return new r.BrowserWindow(m)})();ae[o]=y;'''.replace(b'===ID', b'==='+json.dumps(vault_id).encode())
    changed = code.replace(TOKEN,patch)
    digest = hashlib.sha256(changed).hexdigest()
    entry['integrity'].update(hash=digest, blocks=[digest])
    entry['size'] = len(changed)
    for item in entries(header):
        if int(item['offset'])>int(entry['offset']):
            item['offset']=str(int(item['offset'])+len(changed)-len(code))
    raw = json.dumps(header,separators=(',',':'),ensure_ascii=False).encode()
    pad = bytes(-len(raw)%4)
    size = len(raw)+len(pad)
    return struct.pack('<4I',4,size+8,size+4,len(raw))+raw+pad+src[start:pos]+changed+src[pos+len(code):]

def install(action,vault):
    check(action in ('enable','restore'),'Choose enable or restore')
    ids = json.loads((ROOT/'obsidian.json').read_text())['vaults']
    key = next((i for i,x in ids.items() if Path(x['path']).resolve()==Path(vault).resolve()),None)
    check(key,'Unknown vault')
    current = PACKAGE.read_bytes()
    source = BACKUP.read_bytes() if BACKUP.exists() else current
    modified = build(source,key)
    check(current in (source,modified),'Package differs from backup. No changes made.')
    target = modified if action=='enable' else source
    if current==target:
        return
    if not BACKUP.exists():
        with BACKUP.open('xb') as f:
            f.write(source)
    with tempfile.NamedTemporaryFile(dir=ROOT,delete=False) as f:
        f.write(target)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name,PACKAGE)
    print('Obsidian 1.16.2',action,'OK')

if __name__=='__main__':
    check(len(sys.argv)==3,'Usage: python3 glass.py enable|restore "/path/to/vault"')
    install(*sys.argv[1:])
