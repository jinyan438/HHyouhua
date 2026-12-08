"""Verify small original CheckSeatCardWindow textures and record its UI contract."""
from datetime import datetime, timezone
from pathlib import Path
import io
import json
import zipfile
import zlib
from PIL import Image

LIMIT = 10485760
ROOT = Path(__file__).resolve().parents[1]
APK = Path('E:/AI/sanguosha/sanguosha2/yoka.game_g_android_4.0.2.apk')
CLIENT = Path('E:/AI/sanguosha/sanguosha2/work/main.js')
CACHE = 'assets/cache/https.__web.sanguosha.com_220_sgsolApp/'


def metadata(path):
    info = path.stat()
    return {'path': path.as_posix(), 'bytes': info.st_size,
            'modifiedUtc': datetime.fromtimestamp(info.st_mtime, timezone.utc).isoformat()}


def read_small(path):
    if path.stat().st_size >= LIMIT:
        raise ValueError('Large file content read blocked: ' + str(path))
    return path.read_bytes()


def read_entry(package, resource):
    # CRC32 names the short URL path, never the package contents.
    key = CACHE + format(zlib.crc32(('/' + resource).encode()), '08x')
    info = package.getinfo(key)
    if info.file_size >= LIMIT:
        raise ValueError('Large archive entry blocked: ' + key)
    return package.read(info), key


def main():
    package_info, client_info = metadata(APK), metadata(CLIENT)
    manifest_path = ROOT / 'assets/move-dialog/sources.json'
    previous = read_small(manifest_path).decode('utf-8')
    manifest = json.loads(previous)
    with zipfile.ZipFile(APK) as package:
        atlas_bytes, atlas_entry = read_entry(package, 'res/assets/game/gameBase.atlas')
        atlas = json.loads(atlas_bytes)
        image_bytes, image_entry = read_entry(package, 'res/assets/game/gameBase.png')
        image = Image.open(io.BytesIO(image_bytes)).convert('RGBA')
        record = next(item for item in manifest['files'] if item['file'] == 'btn-cancel.png')
        frame = atlas['frames']['seatui_btns_cancel.png']
        rect, size, offset = frame['frame'], frame['sourceSize'], frame['spriteSourceSize']
        cropped = image.crop((rect['x'], rect['y'], rect['x'] + rect['w'], rect['y'] + rect['h']))
        close = Image.new('RGBA', (size['w'], size['h']))
        close.paste(cropped, (offset['x'], offset['y']))
        installed = Image.open(io.BytesIO(read_small(manifest_path.parent / record['file']))).convert('RGBA')
        assert close.size == installed.size and close.tobytes() == installed.tobytes()
        background, background_entry = read_entry(package, 'res/assets/BigBg/skill2025_bg_small.png')
        original_bg = Image.open(io.BytesIO(background)).convert('RGBA')
        installed_bg = Image.open(io.BytesIO(read_small(manifest_path.parent / 'bg-small-half.png'))).convert('RGBA')
        assert original_bg.size == installed_bg.size and original_bg.tobytes() == installed_bg.tobytes()
    manifest['markViewer'] = {
        'logic': 'CheckSeatCardWindow (xRs) -> tEs -> Z2i -> rki',
        'clientMetadata': client_info, 'packageMetadata': package_info,
        'atlasEntry': atlas_entry, 'imageEntry': image_entry, 'backgroundEntry': background_entry,
        'winStyle': 2, 'backgroundY': 56, 'titleY': 78, 'cardY': 180,
        'cardSize': [126, 174], 'maximumCardGap': 38,
        'closeButton': {'asset': 'btn-cancel.png', 'frame': 'seatui_btns_cancel.png',
                        'size': [177, 63], 'centerY': 478, 'labelSize': 30},
        'needHideWindow': False, 'isFightWindow': False, 'onClickCard': 'no operation',
        'onClickCancel': 'Close()', 'inAnimation': False,
    }
    serialized = json.dumps(manifest, ensure_ascii=False, indent=2) + '\n'
    if '\r\n' in previous:
        serialized = serialized.replace('\n', '\r\n')
    manifest_path.write_bytes(serialized.encode('utf-8'))
    print('Verified original small background and close texture; recorded CheckSeatCardWindow geometry. Large originals use metadata only.')


if __name__ == '__main__':
    main()
