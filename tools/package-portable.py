#!/usr/bin/env python3
"""把项目打成可直接拷到另一台 Windows 电脑运行的 zip 包。

生成两个包（都在项目根目录）：
  1. Button-WiFi-接收页-运行包.zip  —— 内置 Node 22 + node_modules + 页面资源，
     解压后双击「启动接收页.bat」即可；不需要 npm install，也不需要目标机器装 Node。
  2. Button-WiFi-完整源码包.zip    —— 运行包全部内容 + voice/ 原始录音、
     media-originals/ 原始素材、firmware/ 固件、tools/ 验证脚本、工程说明等。

运行依赖 Vite 本地服务：它把浏览器同源的 /button-ws 反代到 ESP32，
同时提供 /news-search 新闻接口，所以必须带 web/node_modules 与源码一起打包。
浏览器验证产生的 *-profile/ 缓存目录、.workbuddy/ 与 web/dist/ 都不进包。

用法：python tools/package-portable.py
"""
import os
import shutil
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUN_ZIP = os.path.join(ROOT, 'Button-WiFi-接收页-运行包.zip')
FULL_ZIP = os.path.join(ROOT, 'Button-WiFi-完整源码包.zip')
APP_DIR = 'Button-WiFi-接收页'

README = '''Button + Face 接收页 · 使用说明
========================================

【Windows 运行方法】
1. 把本包解压到任意文件夹（建议路径不要太深）。
2. 双击「启动接收页.bat」，会弹出一个黑色命令行窗口——使用时不要关它。
3. 自动打开 Chrome/Edge 并显示 http://127.0.0.1:5177/ 。
4. 在页面右下角「信号与模块（诊断）」里点「连接」。
   电脑与 ESP32 必须连同一个 2.4G WiFi；固件默认静态 IP 192.168.8.50。
5. 按 G 进入游客模式：隐藏控制条与诊断面板并全屏；再按 G 或 Esc 退出。
6. 关闭命令行窗口即停止本地服务。

【包内已自带】
- runtime/node.exe：Node.js 22 便携版，目标机器无需安装 Node。
- web/node_modules：Vite、人脸检测依赖，目标机器无需 npm install。
- web/public：全部录音、视频与截图资源。

【常见问题】
- 没有 Chrome/Edge：会退回系统默认浏览器；有声自动播放可能被拦截，
  点一下页面即可解锁声音（页面也会有提示）。
- ESP32 用回退热点 BUTTON-S3CAM 时：把 web/vite.config.ts 里 proxy.target
  改成 ws://192.168.4.1:81，重启启动器。
- 5177 端口被占用：关掉占用程序，或改 web/vite.config.ts 与 launcher.mjs 的 PORT。
- 摄像头：必须用 127.0.0.1 打开（本包已固定），localhost 以外的地址浏览器不给摄像头权限。

【Mac / Linux】
包内 node.exe 仅适用于 Windows。其它系统请安装 Node.js 22+，
在 web/ 目录执行 npm install，然后 npm run dev，浏览器打开 http://127.0.0.1:5177/ 。

【完整源码包额外内容】
voice/ 原始录音、media-originals/ 原始素材、firmware/ 固件源码、
tools/ 验证脚本、工程说明.md。运行接收页不需要这些文件。
'''

BAT = '''@echo off
cd /d "%~dp0"
set "NODE="
if exist "%~dp0runtime\\node.exe" set "NODE=%~dp0runtime\\node.exe"
if not defined NODE (
  where node >nul 2>&1
  if %errorlevel%==0 set "NODE=node"
)
if not defined NODE if exist "%USERPROFILE%\\.workbuddy\\binaries\\node\\versions\\current\\node.exe" set "NODE=%USERPROFILE%\\.workbuddy\\binaries\\node\\versions\\current\\node.exe"
if not defined NODE (
  for /d %%D in ("%USERPROFILE%\\.workbuddy\\binaries\\node\\versions\\*") do if exist "%%D\\node.exe" set "NODE=%%D\\node.exe"
)
if not defined NODE (
  echo Node.js not found. Install Node.js or restore runtime\\node.exe.
  pause
  exit /b 1
)
if "%NODE%"=="node" (
  node launcher.mjs
) else (
  "%NODE%" launcher.mjs
)
pause
'''


def find_node():
    p = shutil.which('node')
    if p and os.path.isfile(p):
        return p
    base = os.path.join(os.environ.get('USERPROFILE', ''), '.workbuddy',
                        'binaries', 'node', 'versions')
    if os.path.isdir(base):
        for name in sorted(os.listdir(base), reverse=True):
            candidate = os.path.join(base, name, 'node.exe')
            if os.path.isfile(candidate):
                return candidate
    raise RuntimeError('未找到可用的 node.exe，无法内置运行时')


def copy_entry(src, dst):
    if os.path.isdir(src):
        shutil.copytree(src, dst)
    else:
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)


def build_run_stage(stage, node_src):
    app = os.path.join(stage, APP_DIR)
    os.makedirs(app, exist_ok=True)
    for name in ('launcher.mjs',):
        copy_entry(os.path.join(ROOT, name), os.path.join(app, name))
    copy_entry(os.path.join(ROOT, 'tools', 'browser.mjs'),
               os.path.join(app, 'tools', 'browser.mjs'))
    copy_entry(node_src, os.path.join(app, 'runtime', 'node.exe'))
    for name in ('index.html', 'package.json', 'package-lock.json',
                 'tsconfig.json', 'vite.config.ts', 'src', 'modules', 'server',
                 'public', 'node_modules'):
        copy_entry(os.path.join(ROOT, 'web', name), os.path.join(app, 'web', name))
    with open(os.path.join(app, '启动接收页.bat'), 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(BAT)
    with open(os.path.join(app, '使用说明.txt'), 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(README)
    return app


def build_full_stage(stage, node_src):
    app = build_run_stage(stage, node_src)
    for name in ('voice', 'media-originals', 'firmware', 'build-cli',
                 'image', '_lt_images', 'web-legacy', 'index.html',
                 'bili-meta.json', 'fable_storyboard_128x32.mp4', '工程说明.md'):
        src = os.path.join(ROOT, name)
        if os.path.exists(src):
            copy_entry(src, os.path.join(app, name))
    # tools 只带源码/脚本，排除验证时产生的浏览器 profile 缓存
    src_tools = os.path.join(ROOT, 'tools')
    dst_tools = os.path.join(app, 'tools')
    for name in os.listdir(src_tools):
        src = os.path.join(src_tools, name)
        if not os.path.isfile(src):
            continue
        copy_entry(src, os.path.join(dst_tools, name))
    with open(os.path.join(app, '使用说明.txt'), 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(README)
    return app


def zip_stage(stage, out):
    count = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for dp, _, files in os.walk(stage):
            for name in files:
                p = os.path.join(dp, name)
                z.write(p, os.path.relpath(p, stage))
                count += 1
    return count


def verify(out, required):
    with zipfile.ZipFile(out) as z:
        names = set(z.namelist())
        missing = [p for p in required if APP_DIR + '/' + p not in names]
        bad = z.testzip()
    if missing or bad:
        raise RuntimeError('包校验失败: missing=%s bad=%s' % (missing, bad))
    return len(names)


def main():
    node = find_node()
    print('使用 Node:', node)
    tmp = tempfile.mkdtemp(prefix='wb-package-')
    try:
        run_stage = os.path.join(tmp, 'run')
        full_stage = os.path.join(tmp, 'full')
        os.makedirs(run_stage)
        os.makedirs(full_stage)
        build_run_stage(run_stage, node)
        build_full_stage(full_stage, node)

        required = [
            '启动接收页.bat', '使用说明.txt', 'launcher.mjs',
            'runtime/node.exe', 'tools/browser.mjs',
            'web/index.html', 'web/vite.config.ts', 'web/package.json',
            'web/src/main.ts', 'web/public/narration/clock-technology-enter-01.mp3',
            'web/public/modules/tomorrow-mv.mp4',
            'web/node_modules/vite/bin/vite.js',
            'web/node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm',
        ]
        run_files = zip_stage(run_stage, RUN_ZIP)
        run_count = verify(RUN_ZIP, required)
        print('运行包  %s  %.1f MB  %d files' %
              (os.path.basename(RUN_ZIP), os.path.getsize(RUN_ZIP) / 1048576, run_count))

        full_files = zip_stage(full_stage, FULL_ZIP)
        full_count = verify(FULL_ZIP, required + [
            'voice/时间的墓碑.mp3', 'firmware/button_wifi/button_wifi.ino',
            'tools/verify-guest-mode.mjs', '工程说明.md',
        ])
        print('完整包  %s  %.1f MB  %d files' %
              (os.path.basename(FULL_ZIP), os.path.getsize(FULL_ZIP) / 1048576, full_count))
        print('RESULT PASS')
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('RESULT FAIL', exc)
        sys.exit(1)
