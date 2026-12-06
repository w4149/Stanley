@echo off
chcp 65001 >nul
cd /d "%~dp0"
start "" "index.html"
echo 已用系统默认浏览器打开 index.html（file:// 协议）
echo 请确认电脑已连上 BUTTON-S3CAM，然后点“连接” -^> “自检 T”
timeout /t 6 >nul
