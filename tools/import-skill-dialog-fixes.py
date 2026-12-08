"""Extract additional original 2025 skill dialog textures from cards.atlas and record in sources.json."""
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
APK = Path('E:/AI/sanguosha/sanguosha2/yoka.game_g_android_4.0.2.apk')
CLIENT = Path('E:/AI/sanguosha/sanguosha2/work/main.js')
CACHE = 'assets/cache/https.__web.sanguosha.com_220_sgsolApp/'

EXTRACTS = [
    ('card-selected-gold.png', 'normalcard_selected2.png'),
    ('vcard-bars/chiling.png', 'C_ChiLing_Nor.png'),
    ('vcard-bars/lianjunshenyan.png', 'C_LianJunShenYan_Nor.png'),
    ('vcard-bars/lulitongxin.png', 'C_LuLiTongXin_Nor.png'),
    ('vcard-bars/mantianguohai.png', 'C_ManTianGuoHaiRace_Nor.png'),
    ('vcard-bars/shengsiyugong.png', 'C_ShengSiYuGong_Nor.png'),
    ('vcard-bars/tongzhougongji.png', 'C_TongZhouGongJi_Nor.png'),
    ('vcard-bars/xiongdiqixin.png', 'C_XiongDiQiXin_Nor.png'),
    ('vcard-bars/yihuajiemu.png', 'C_YiHuaJieMu_Nor.png'),
    ('vcard-bars/yuanjun.png', 'C_YuanJun_Nor.png'),
    ('vcard-bars/quanjiu.png', 'C_QuanJiu_Nor.png'),
    ('vcard-bars/xujiu.png', 'C_XuJiu_Nor.png'),
    ('vcard-bars/tunliang.png', 'C_TunLiang_Nor.png'),
    ('vcard-bars/langguzhiji.png', 'C_LangGuZhiJi_Nor.png'),
    ('vcard-bars/leigongzhuwo.png', 'C_LeiGongZhuWo_Nor.png'),
    ('vcard-bars/piliche.png', 'C_PiLiChe_Nor.png'),
    ('vcard-bars/sadouchengbing.png', 'C_SaDouChengBing_Nor.png'),
    ('vcard-bars/liaoyuanzhihuo.png', 'C_LiaoYuanZhiHuo_Nor.png'),
    ('vcard-bars/luojingxiashi.png', 'C_LuoJingXiaShi_Nor.png'),
    ('vcard-bars/nishuixingzhou.png', 'C_NiShuiXingZhou_Nor.png'),
    ('vcard-bars/younantongdang.png', 'C_YouNanTongDang_Nor.png'),
]


def read_small(path):
    if path.stat().st_size >= LIMIT:
        raise ValueError('Large file content read blocked: ' + str(path))
    return path.read_bytes()


def read_entry(package, resource):
    key = CACHE + format(zlib.crc32(('/' + resource).encode()), '08x')
    info = package.getinfo(key)
    if info.file_size >= LIMIT:
        raise ValueError('Large archive entry blocked: ' + key)
    return package.read(info), key


def main():
    manifest_path = ROOT / 'assets/move-dialog/sources.json'
    previous = read_small(manifest_path).decode('utf-8')
    manifest = json.loads(previous)
    files_by_name = {entry['file']: entry for entry in manifest['files']}

    with zipfile.ZipFile(APK) as package:
        atlas_bytes, _ = read_entry(package, 'res/assets/cards/cards.atlas')
        atlas = json.loads(atlas_bytes)
        image_bytes, _ = read_entry(package, 'res/assets/cards/cards.png')
        image = Image.open(io.BytesIO(image_bytes)).convert('RGBA')

        for rel_file, frame_name in EXTRACTS:
            frame = atlas['frames'][frame_name]
            rect = frame['frame']
            size = frame['sourceSize']
            offset = frame['spriteSourceSize']
            cropped = image.crop((rect['x'], rect['y'], rect['x'] + rect['w'], rect['y'] + rect['h']))
            canvas = Image.new('RGBA', (size['w'], size['h']))
            canvas.paste(cropped, (offset['x'], offset['y']))

            out_path = manifest_path.parent / rel_file
            out_path.parent.mkdir(parents=True, exist_ok=True)
            canvas.save(out_path, format='PNG', optimize=True)
            out_bytes = out_path.read_bytes()
            sha256 = hashlib.sha256(out_bytes).hexdigest()

            record = {
                'file': rel_file,
                'source': 'res/assets/cards/cards.png',
                'bytes': len(out_bytes),
                'sha256': sha256,
                'size': [size['w'], size['h']],
                'atlas': 'res/assets/cards/cards.atlas',
                'sourceFrame': frame_name,
                'sourceRect': [rect['x'], rect['y'], rect['w'], rect['h']],
                'sourceSize': [size['w'], size['h']],
                'sourceOffset': [offset['x'], offset['y']],
            }
            if rel_file in files_by_name:
                files_by_name[rel_file].update(record)
            else:
                manifest['files'].append(record)
                files_by_name[rel_file] = record

    serialized = json.dumps(manifest, ensure_ascii=False, indent=2) + '\n'
    if '\r\n' in previous:
        serialized = serialized.replace('\n', '\r\n')
    manifest_path.write_bytes(serialized.encode('utf-8'))
    print(f'Extracted {len(EXTRACTS)} original textures and updated sources.json.')


if __name__ == '__main__':
    main()
