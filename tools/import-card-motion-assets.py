"""Extract original card-motion, judge-mark, overlay textures and Spine 4.0 animations from APK."""
from pathlib import Path
import hashlib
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
OUT_DIR = ROOT / 'assets/card-motion'

CARDS_ATLAS_EXTRACTS = [
    ('change_card_bg2.png', 'change_card_bg2.png'),
    ('card_mask_face.png', 'card_mask_face.png'),
    ('normalcard_selected2.png', 'normalcard_selected2.png'),
    ('judge_status_0.png', 'judge_status_0.png'),
    ('judge_status_1.png', 'judge_status_1.png'),
    ('judge_status_2.png', 'judge_status_2.png'),
    ('Decide_BingLiangCunDuan_S_new.png', 'Decide_BingLiangCunDuan_S_new.png'),
    ('Decide_LeBuSiShu_S_new.png', 'Decide_LeBuSiShu_S_new.png'),
    ('Decide_ShanDian_S_new.png', 'Decide_ShanDian_S_new.png'),
    ('decideCardUI_queue_arrow_light.png', 'decideCardUI_queue_arrow_light.png'),
    ('decideCardUI_queue_arrow_gray.png', 'decideCardUI_queue_arrow_gray.png'),
]

SEAT_ATLAS_EXTRACTS = [
    ('DecideBingLiangCunDuan_new.png', 'DecideBingLiangCunDuan_new.png'),
    ('DecideLeBuSiShu_new.png', 'DecideLeBuSiShu_new.png'),
    ('DecideShanDian_new.png', 'DecideShanDian_new.png'),
]

SPINE_EXTRACTS = [
    ('panding/panding.skel', 'res/assets/animate/game/fight/panding.skel'),
    ('panding/panding.atlas.txt', 'res/assets/animate/game/fight/panding.atlas.txt'),
    ('panding/panding.png', 'res/assets/animate/game/fight/panding.png'),
    ('decide-icons/FX_BLCD_icon.skel', 'res/assets/animate/game/neweffect/OtherEffect/FX_BLCD_icon.skel'),
    ('decide-icons/FX_BLCD_icon.atlas.txt', 'res/assets/animate/game/neweffect/OtherEffect/FX_BLCD_icon.atlas.txt'),
    ('decide-icons/FX_BLCD_icon.png', 'res/assets/animate/game/neweffect/OtherEffect/FX_BLCD_icon.png'),
    ('decide-icons/FX_LBSS_icon.skel', 'res/assets/animate/game/neweffect/OtherEffect/FX_LBSS_icon.skel'),
    ('decide-icons/FX_LBSS_icon.atlas.txt', 'res/assets/animate/game/neweffect/OtherEffect/FX_LBSS_icon.atlas.txt'),
    ('decide-icons/FX_LBSS_icon.png', 'res/assets/animate/game/neweffect/OtherEffect/FX_LBSS_icon.png'),
    ('equip-saoguang/FX_PaiJu_ZhuangBei_saoguang.skel', 'res/assets/animate/game/equipCard/FX_PaiJu_ZhuangBei_saoguang.skel'),
    ('equip-saoguang/FX_PaiJu_ZhuangBei_saoguang.atlas.txt', 'res/assets/animate/game/equipCard/FX_PaiJu_ZhuangBei_saoguang.atlas.txt'),
    ('equip-saoguang/FX_PaiJu_ZhuangBei_saoguang.png', 'res/assets/animate/game/equipCard/FX_PaiJu_ZhuangBei_saoguang.png'),
]


def file_metadata(path):
    st = path.stat()
    return {
        'path': str(path).replace('\\', '/'),
        'bytes': st.st_size,
        'mtimeNs': st.st_mtime_ns,
    }


def read_entry(package, resource):
    key = CACHE + format(zlib.crc32(('/' + resource).encode()), '08x')
    info = package.getinfo(key)
    if info.file_size >= LIMIT:
        raise ValueError('Large archive entry blocked: ' + key)
    return package.read(info), key


def extract_atlas_group(package, atlas_res, png_res, extracts):
    atlas_bytes, _ = read_entry(package, atlas_res)
    atlas = json.loads(atlas_bytes)
    image_bytes, _ = read_entry(package, png_res)
    image = Image.open(io.BytesIO(image_bytes)).convert('RGBA')
    records = []
    for rel_file, frame_name in extracts:
        frame = atlas['frames'][frame_name]
        rect = frame['frame']
        size = frame['sourceSize']
        offset = frame['spriteSourceSize']
        cropped = image.crop((rect['x'], rect['y'], rect['x'] + rect['w'], rect['y'] + rect['h']))
        canvas = Image.new('RGBA', (size['w'], size['h']))
        canvas.paste(cropped, (offset['x'], offset['y']))

        out_path = OUT_DIR / rel_file
        out_path.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(out_path, format='PNG', optimize=True)
        out_bytes = out_path.read_bytes()
        records.append({
            'file': rel_file,
            'source': png_res,
            'atlas': atlas_res,
            'sourceFrame': frame_name,
            'sourceRect': [rect['x'], rect['y'], rect['w'], rect['h']],
            'sourceSize': [size['w'], size['h']],
            'sourceOffset': [offset['x'], offset['y']],
            'size': [size['w'], size['h']],
            'bytes': len(out_bytes),
            'sha256': hashlib.sha256(out_bytes).hexdigest(),
        })
    return records


def extract_spines(package):
    records = []
    for rel_file, res_path in SPINE_EXTRACTS:
        data, cache_key = read_entry(package, res_path)
        out_path = OUT_DIR / rel_file
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(data)
        record = {
            'file': rel_file,
            'source': res_path,
            'cacheKey': cache_key,
            'bytes': len(data),
            'sha256': hashlib.sha256(data).hexdigest(),
        }
        if rel_file.endswith('.png'):
            with Image.open(io.BytesIO(data)) as img:
                record['size'] = [img.width, img.height]
        records.append(record)
    return records


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(APK) as package:
        files = []
        files.extend(extract_atlas_group(package, 'res/assets/cards/cards.atlas', 'res/assets/cards/cards.png', CARDS_ATLAS_EXTRACTS))
        files.extend(extract_atlas_group(package, 'res/assets/game/seat.atlas', 'res/assets/game/seat.png', SEAT_ATLAS_EXTRACTS))
        files.extend(extract_spines(package))

    manifest = {
        'apk': file_metadata(APK),
        'client': file_metadata(CLIENT),
        'files': files,
    }
    manifest_path = OUT_DIR / 'assets.json'
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Extracted {len(files)} card-motion assets into {OUT_DIR}')


if __name__ == '__main__':
    main()
