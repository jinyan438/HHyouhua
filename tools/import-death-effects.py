"""Import native death ash and scratch disappearance; requires Pillow and texture2ddecoder."""
from pathlib import Path
import hashlib
import json
import struct
import sys
import zipfile

from PIL import Image
import texture2ddecoder

source = Path(sys.argv[1] if len(sys.argv) > 1 else r'E:\AI\sanguosha')
output = Path(__file__).resolve().parents[1] / 'assets/death-effects'
paths = json.loads((source / 'sanguosha2/work/rx_pathmap_full.json').read_text('utf-8-sig'))
keys = {url: key for key, url in paths.items()}
prefix = '/res/assets/animate/game/neweffect/OtherEffect/'
files = []
with zipfile.ZipFile(source / 'sanguosha2/yoka.game_g_android_4.0.2.apk') as archive:
    for name in ['FX_duiju_WJdie', 'FX_duiju_WJdie_liefeng']:
        folder = output / name
        folder.mkdir(parents=True, exist_ok=True)
        for extension in ['skel', 'atlas.txt', 'ktx']:
            original_path = prefix + name + '.' + extension
            key = keys[original_path]
            data = archive.read('assets/cache/https.__web.sanguosha.com_220_sgsolApp/' + key)
            original_hash = hashlib.sha256(data).hexdigest()
            target = folder / (name + '.' + extension)
            if extension == 'ktx':
                header = struct.unpack_from('<13I', data, 12)
                assert data[:12] == b'\xabKTX 11\xbb\r\n\x1a\n' and header[0] == 0x04030201
                assert header[4] == 0x93B0  # original ASTC 4x4 RGBA
                width, height = header[6:8]
                offset = 64 + header[12]
                length = struct.unpack_from('<I', data, offset)[0]
                pixels = texture2ddecoder.decode_astc(data[offset + 4:offset + 4 + length], width, height, 4, 4)
                target = folder / (name + '.png')
                Image.frombytes('RGBA', (width, height), pixels, 'raw', 'BGRA').save(target)
            else:
                target.write_bytes(data)
            files.append({'file': target.relative_to(output).as_posix(), 'original_path': original_path,
                          'cache_key': key, 'original_sha256': original_hash,
                          'sha256': hashlib.sha256(target.read_bytes()).hexdigest()})

client = source / 'sanguosha2/work/main.js'
text = client.read_text('utf-8')
evidence = []
for term, length in [('ShowDeadFlag(){', 420), ('playWjDieHuiEffect(){', 650),
                     ('playLieFengDisappearEffect(){', 420), ('setLieFengEffectPos(){', 130)]:
    offset = text.index(term)
    evidence.append({'offset': offset, 'code': text[offset:offset + length]})
(output / 'sources.json').write_text(json.dumps({
    'source': str(source / 'sanguosha2/yoka.game_g_android_4.0.2.apk'),
    'client': 'sanguosha2/work/main.js', 'client_sha256': hashlib.sha256(client.read_bytes()).hexdigest(),
    'decode': 'Original ASTC 4x4 KTX decoded to RGBA PNG without resampling; original skeletons and atlases retained.',
    'seat': [174, 232], 'ash': {'action': 'play', 'duration': 1, 'center': [87, 116]},
    'scratch': {'action': 'play2', 'duration': 0.9000000357627869, 'center': [95, 80]},
    'evidence': evidence, 'files': files,
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
print(f'Imported {len(files)} native death animation files into {output}')
