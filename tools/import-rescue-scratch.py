"""Extract the native asking-for-Peach scratch layer (Pillow, texture2ddecoder)."""
from pathlib import Path
import hashlib
import json
import struct
import sys
import zipfile

from PIL import Image
import texture2ddecoder

source = Path(sys.argv[1] if len(sys.argv) > 1 else r'E:\AI\sanguosha')
output = Path(__file__).resolve().parents[1] / 'assets/rescue'
base = 'assets/cache/https.__web.sanguosha.com_220_sgsolApp/'
prefix = '/res/assets/animate/game/neweffect/OtherEffect/FX_duiju_WJdie_liefeng.'
keys = {'ktx': '85ce8332', 'atlas.txt': 'a7a4a7e0', 'skel': '23efaadc'}
files = {}
with zipfile.ZipFile(source / 'sanguosha2/yoka.game_g_android_4.0.2.apk') as archive:
    for ext, key in keys.items():
        data = archive.read(base + key)
        files[ext] = {'path': prefix + ext, 'cacheKey': key,
                      'sha256': hashlib.sha256(data).hexdigest()}
        if ext == 'ktx':
            ktx = data
        elif ext == 'atlas.txt':
            atlas = data.decode('utf-8')

header = struct.unpack_from('<13I', ktx, 12)
assert ktx[:12] == b'\xabKTX 11\xbb\r\n\x1a\n' and header[0] == 0x04030201
assert header[4] == 0x93B0  # ASTC 4x4 RGBA
width, height = header[6:8]
offset = 64 + header[12]
length = struct.unpack_from('<I', ktx, offset)[0]
pixels = texture2ddecoder.decode_astc(ktx[offset + 4:offset + 4 + length], width, height, 4, 4)
image = Image.frombytes('RGBA', (width, height), pixels, 'raw', 'BGRA')
lines = atlas.splitlines()
region = lines.index('liefeng_00000')
x, y, w, h = map(int, lines[region + 1].removeprefix('bounds:').split(','))
assert [x, y, w, h] == [317, 314, 134, 102]
target = output / 'liefeng-static.png'
image.crop((x, y, x + w, y + h)).save(target)

client = source / 'sanguosha2/work/main.js'
text = client.read_text('utf-8')
evidence = []
for term in ['showLieFeng(){', 'setLieFengEffectPos(){', 'clearAskTaoEffect(){']:
    offset = text.index(term)
    evidence.append({'offset': offset, 'code': text[offset:offset + 600]})
manifest = output / 'sources.json'
sources = json.loads(manifest.read_text('utf-8'))
sources['scratch'] = {
    'files': files,
    'client': 'sanguosha2/work/main.js',
    'client_sha256': hashlib.sha256(client.read_bytes()).hexdigest(),
    'evidence': evidence,
    'action': {'name': 'play', 'duration': 0, 'frame': 'liefeng_00000',
               'note': 'Native play has no timelines and holds the setup attachment. play2 is the separate death disappearance.'},
    'region': {'bounds': [x, y, w, h], 'offsets': [61, 77, 256, 256], 'rotate': 0},
    'placement': {'seat': [174, 232], 'center': [95, 80],
                  'scale': 'min(player.width / 174, player.height / 232)'},
    'decode': 'Decode original ASTC 4x4 KTX as BGRA, crop the unrotated atlas region; preserve RGBA without recoloring.',
    'output': {'file': target.name, 'size': [w, h],
               'sha256': hashlib.sha256(target.read_bytes()).hexdigest()},
}
manifest.write_text(json.dumps(sources, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
print(f'Imported native scratch: {target} ({w}x{h})')
