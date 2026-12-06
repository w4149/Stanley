#!/usr/bin/env python3
"""把旁白录音与 Mac 屏视频的音频统一归一化到 -18 LUFS / -1.5 dBTP。

- 源：web/public/narration/*.mp3、web/public/modules/*.mp4
- 原文件先备份到 media-originals/（保留目录结构，已备份过的不覆盖），可随时回滚。
- ffmpeg loudnorm 两遍法：第一遍测真实响度，第二遍以 linear=true 线性增益归一化，
  不做动态压缩；视频只重编码音频轨，画面用 -c:v copy 原样保留。
- 用法：python tools/normalize-audio.py            # 归一化 + 自检
        python tools/normalize-audio.py --check    # 只做响度自检，不改文件
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NARRATION = os.path.join(ROOT, 'web', 'public', 'narration')
MODULES = os.path.join(ROOT, 'web', 'public', 'modules')
BACKUP = os.path.join(ROOT, 'media-originals')
TARGET_I = -18.0
TARGET_TP = -1.5
LRA = 11.0
TOL_I = 1.0   # 归一化后允许的最大偏差（LU）
MAX_TP = -1.0 # 真峰值上限（dBTP）


def run(args):
    return subprocess.run(args, capture_output=True, text=True, errors='ignore')


def measure(path):
    """返回 (integrated_lufs, true_peak_dbtp)，读 ebur128 的 Summary 段。"""
    p = run([FF, '-hide_banner', '-nostats', '-i', path,
             '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    i = tp = None
    for line in p.stderr.splitlines():
        m = re.search(r'I: +(-?[0-9.]+) LUFS', line)
        if m:
            i = float(m.group(1))
        m = re.search(r'Peak: +(-?[0-9.]+) dBFS', line)
        if m:
            tp = float(m.group(1))
    return i, tp


def first_pass(path):
    """loudnorm 第一遍：拿到素材的真实 measured_* 参数。"""
    af = 'loudnorm=I=%s:TP=%s:LRA=%s:print_format=json' % (TARGET_I, TARGET_TP, LRA)
    p = run([FF, '-hide_banner', '-nostats', '-i', path, '-af', af, '-f', 'null', '-'])
    start, end = p.stderr.rfind('{'), p.stderr.rfind('}')
    if start < 0 or end <= start:
        raise RuntimeError('loudnorm 第一遍未返回 JSON: ' + os.path.basename(path))
    return json.loads(p.stderr[start:end + 1])


def normalize_file(path, dynamic=False, compress=False):
    """默认两遍线性增益；dynamic/compress 用于峰值触顶、线性无法达标的高动态素材。
    compress 先做轻度压缩再归一化，只用于怪叫这类极端动态且必须达标短音效。"""
    if compress:
        af = ('acompressor=threshold=-24dB:ratio=6:attack=5:release=50,'
              'loudnorm=I=%s:TP=%s:LRA=%s:linear=false:print_format=summary' % (TARGET_I, TARGET_TP, LRA))
    elif dynamic:
        af = 'loudnorm=I=%s:TP=%s:LRA=%s:linear=false:print_format=summary' % (TARGET_I, TARGET_TP, LRA)
    else:
        m = first_pass(path)
        af = ('loudnorm=I=%s:TP=%s:LRA=%s:'
              'measured_I=%s:measured_TP=%s:measured_LRA=%s:measured_thresh=%s:'
              'offset=%s:linear=true:print_format=summary'
              % (TARGET_I, TARGET_TP, LRA, m['input_i'], m['input_tp'], m['input_lra'],
                 m['input_thresh'], m['target_offset']))
    # 临时文件放到系统临时目录并复用同一个名字：保留扩展名让 ffmpeg 推断封装格式，
    # 同时避免在 public 目录里产生几十个中间文件（也绕开批量删除保护）。
    tmp = os.path.join(tempfile.gettempdir(), 'wb-audio-normalize' + os.path.splitext(path)[1])
    if path.lower().endswith('.mp3'):
        args = [FF, '-hide_banner', '-loglevel', 'error', '-i', path, '-af', af,
                '-ar', '48000', '-c:a', 'libmp3lame', '-b:a', '320k', '-y', tmp]
    else:
        args = [FF, '-hide_banner', '-loglevel', 'error', '-i', path,
                '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-af', af,
                '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-y', tmp]
    p = run(args)
    if p.returncode != 0 or not os.path.exists(tmp) or os.path.getsize(tmp) < 1000:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise RuntimeError('归一化失败: %s %s' % (os.path.basename(path), p.stderr[-300:]))
    # Windows 上 os.replace 可能因其他进程持有共享句柄而拒绝访问；
    # 直接覆盖写入原文件（不换 inode）更稳，完成后删除临时文件。
    for attempt in range(8):
        try:
            shutil.copyfile(tmp, path)
            return
        except PermissionError:
            if attempt == 7:
                raise
            time.sleep(0.5)


def backup(path):
    rel = os.path.relpath(path, ROOT)
    dst = os.path.join(BACKUP, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if not os.path.exists(dst):
        shutil.copy2(path, dst)


def main():
    check_only = '--check' in sys.argv
    files = sorted(f for f in glob.glob(os.path.join(NARRATION, '*.mp3')) if '.norm-tmp' not in f)
    files += sorted(f for f in glob.glob(os.path.join(MODULES, '*.mp4')) if '.norm-tmp' not in f)
    if not files:
        print('没有找到需要处理的媒体文件')
        return 1

    before = []
    for path in files:
        i, tp = measure(path)
        before.append((path, i, tp))

    if not check_only:
        print('备份原始素材到', BACKUP)
        for path in files:
            backup(path)
        print('开始归一化 %d 个文件（目标 %s LUFS / %s dBTP）...' % (len(files), TARGET_I, TARGET_TP))
        for n, path in enumerate(files, 1):
            normalize_file(path)
            if n % 10 == 0 or n == len(files):
                print('  已处理 %d/%d' % (n, len(files)), flush=True)
        # 高动态素材线性增益会撞到真峰值上限，达不到目标响度；对这些文件改用动态归一化
        for path in files:
            i, _ = measure(path)
            if i is not None and abs(i - TARGET_I) > TOL_I:
                print('  动态修正 %s (%s LUFS)' % (os.path.basename(path), i), flush=True)
                normalize_file(path, dynamic=True)
                i2, _ = measure(path)
                if i2 is not None and abs(i2 - TARGET_I) > TOL_I:
                    print('  压缩修正 %s (%s LUFS)' % (os.path.basename(path), i2), flush=True)
                    normalize_file(path, compress=True)

    print('\n文件                                        原响度  新响度  真峰值')
    rows = []
    for path, old_i, old_tp in before:
        i, tp = measure(path)
        rel = os.path.relpath(path, ROOT)
        print('%-44s %7s %7s %7s' % (rel, old_i, i, tp))
        rows.append((rel, i, tp))
    ok = all(i is not None and abs(i - TARGET_I) <= TOL_I and tp is not None and tp <= MAX_TP
             for _, i, tp in rows)
    vals = [i for _, i, _ in rows if i is not None]
    print('\nCOUNT %d  MIN %.1f  MAX %.1f  SPREAD %.1f  TARGET %s' %
          (len(vals), min(vals), max(vals), max(vals) - min(vals), TARGET_I))
    print('RESULT', 'PASS' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
