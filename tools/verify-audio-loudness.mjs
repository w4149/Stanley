/**
 * 验证全局响度均衡（2026-12-04）：
 *  - web/public/narration 下全部 mp3 与 web/public/modules 下全部 mp4 的音频轨
 *    都归一化到 -18 LUFS（容差 ±1 LU）、真峰值 ≤ -1 dBTP；
 *  - 原素材已备份到 media-originals/，可回滚；
 *  - 视频画面流未被重编码（分辨率与编码与备份一致）；
 *  - dev server 上这些媒体资源都能取到。
 * 不启动浏览器；测量复用 tools/normalize-audio.py --check（ffmpeg ebur128）。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BASE = 'http://127.0.0.1:5177/';
const check = spawnSync('python', [path.join(ROOT, 'tools', 'normalize-audio.py'), '--check'], {
  cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
});
const output = (check.stdout || '') + (check.stderr || '');
const summary = output.split('\n').filter((l) => /^(COUNT|RESULT)/.test(l)).join(' | ');

const listMedia = (dir, ext) => fs.readdirSync(path.join(ROOT, dir))
  .filter((f) => f.toLowerCase().endsWith(ext) && !f.includes('.norm-tmp')).sort();
const mp3s = listMedia('web/public/narration', '.mp3');
const mp4s = listMedia('web/public/modules', '.mp4');
const all = [...mp3s.map((f) => 'narration/' + f), ...mp4s.map((f) => 'modules/' + f)];

const backedUp = (p) => fs.existsSync(path.join(ROOT, 'media-originals', 'web', 'public', p));
const backupsOk = all.every(backedUp);

// 视频只重编码音频：画面分辨率/编码应与备份一致
const ffmpeg = spawnSync('python', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'],
  { cwd: ROOT, encoding: 'utf8' });
const FF = (ffmpeg.stdout || '').trim();
const videoStream = (file) => {
  const p = spawnSync(FF, ['-hide_banner', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' });
  const line = ((p.stderr || '') + (p.stdout || '')).split('\n').find((l) => l.includes('Video: h264'));
  return line ? line.slice(line.indexOf('Video: h264'), line.indexOf('Video: h264') + 90).replace(/\s+/g, ' ').trim() : '';
};
const videoStreamsOk = mp4s.every((f) => {
  const a = videoStream(path.join(ROOT, 'media-originals', 'web', 'public', 'modules', f));
  const b = videoStream(path.join(ROOT, 'web', 'public', 'modules', f));
  return a && b && a.includes('x264') === b.includes('x264') && a.replace(/kb\/s.*$/, '') === b.replace(/kb\/s.*$/, '');
});

const statuses = await Promise.all(all.map(async (p) => {
  try { return (await fetch(BASE + p)).status; } catch { return 0; }
}));

const loudnessOk = check.status === 0 && /RESULT PASS/.test(output);
const ok = loudnessOk && backupsOk && videoStreamsOk && statuses.every((s) => s === 200);
console.log('LOUDNESS', summary || output.slice(-400));
console.log('ASSETS', mp3s.length, 'mp3 +', mp4s.length, 'mp4 =', all.length, 'BACKUPS', backupsOk, 'HTTP', statuses.every((s) => s === 200), 'VIDEO STREAM', videoStreamsOk);
console.log('RESULT', ok ? 'PASS' : 'FAIL');
process.exitCode = ok ? 0 : 1;
