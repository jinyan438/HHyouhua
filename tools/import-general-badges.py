"""Extract Pki/wns badge textures from individual small original APK entries."""
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import io
import json
import zipfile
import zlib

from PIL import Image

LIMIT = 10485760
ROOT = Path(__file__).resolve().parents[1]
CLIENT = Path('E:/AI/sanguosha/sanguosha2/work/main.js')
APK = Path('E:/AI/sanguosha/sanguosha2/yoka.game_g_android_4.0.2.apk')
CACHE = 'assets/cache/https.__web.sanguosha.com_220_sgsolApp/'


def metadata(path):
    info = path.stat()
    return {'path': path.as_posix(), 'bytes': info.st_size,
            'modifiedUtc': datetime.fromtimestamp(info.st_mtime, timezone.utc).isoformat()}


def read_entry(package, source):
    # The cache key hashes the short resource path, never the APK contents.
    entry = CACHE + format(zlib.crc32(('/' + source).encode()), '08x')
    info = package.getinfo(entry)
    if info.file_size >= LIMIT:
        raise ValueError('Large entry read blocked: ' + entry)
    return package.read(info), entry


def main():
    package_info, client_info = metadata(APK), metadata(CLIENT)
    atlas_path = 'res/assets/Common/baseUI1.atlas'
    image_path = 'res/assets/Common/baseUI1.png'
    with zipfile.ZipFile(APK) as package:
        atlas_bytes, atlas_entry = read_entry(package, atlas_path)
        image_bytes, image_entry = read_entry(package, image_path)
    atlas = json.loads(atlas_bytes)
    image = Image.open(io.BytesIO(image_bytes)).convert('RGBA')
    manifest_path = ROOT / 'assets/move-dialog/sources.json'
    if manifest_path.stat().st_size >= LIMIT:
        raise ValueError('Large manifest read blocked')
    previous = manifest_path.read_bytes().decode('utf-8')
    manifest = json.loads(previous)
    for filename, frame_name in [('avatar-border.png', 'shopitem_border_0.png'), ('avatar-name-bg.png', 'window_white.png')]:
        frame = atlas['frames'][frame_name]
        rect, size, offset = frame['frame'], frame['sourceSize'], frame['spriteSourceSize']
        piece = image.crop((rect['x'], rect['y'], rect['x'] + rect['w'], rect['y'] + rect['h']))
        if frame.get('rotated'):
            piece = piece.transpose(Image.Transpose.ROTATE_90)
        result = Image.new('RGBA', (size['w'], size['h']))
        result.paste(piece, (offset['x'], offset['y']))
        encoded = io.BytesIO()
        result.save(encoded, format='PNG')
        data = encoded.getvalue()
        assert len(data) < LIMIT
        (manifest_path.parent / filename).write_bytes(data)
        record = {'file': filename, 'source': image_path, 'bytes': len(data),
                  'sha256': hashlib.sha256(data).hexdigest(), 'size': list(result.size),
                  'atlas': atlas_path, 'sourceFrame': frame_name,
                  'sourceRect': [rect[k] for k in ('x', 'y', 'w', 'h')],
                  'sourceSize': [size['w'], size['h']], 'sourceOffset': [offset['x'], offset['y']]}
        existing = next((item for item in manifest['files'] if item['file'] == filename), None)
        if existing is None:
            manifest['files'].append(record)
        else:
            existing.update(record)
    manifest['generalBadge'] = {
        'logic': 'Pki.createChild / wns.refreshData / Rns.SetChangeLabel',
        'clientMetadata': client_info, 'packageMetadata': package_info,
        'atlasEntry': atlas_entry, 'imageEntry': image_entry,
        'size': [106, 106], 'portrait': [4, 4, 98, 97], 'nameBackground': [4, 74, 98, 28],
        'nameText': [-50, 72, 207, 32], 'fontSize': 28, 'claimedScale': 0.75,
        'portraitCrop': 'cover; center 20% (same as Happy Versus hh-versus-portrait)',
    }
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + '\n'
    if '\r\n' in previous:
        text = text.replace('\n', '\r\n')
    manifest_path.write_bytes(text.encode('utf-8'))
    print('Extracted original 106x106 border and 16x16 name background; archive/client recorded by metadata only')


if __name__ == '__main__':
    main()
