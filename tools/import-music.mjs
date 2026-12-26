#!/usr/bin/env node
/**
 * Fee Space 音乐导入与智能压缩工具
 * 用法：node scripts/import-music.mjs "<音频文件夹路径>" "<歌单名称>" [歌单ID]
 *
 * 功能：
 * 1. 自动扫描文件夹内 flac / wav / m4a / mp3 / ogg / aac 音频文件
 * 2. 读取内嵌标签（title/artist/album），缺失时自动从「歌手 - 歌名」文件名解析
 * 3. 如内嵌封面图，自动提取并压缩为 600x600 WebP 存入 source/music/tracks/
 * 4. 使用 LAME VBR (-q:a 3, ~170kbps, 44.1kHz Joint Stereo, UTF-8 ID3v2.3) 无损感压缩为 MP3
 * 5. 自动去重写入 source/_data/music.yml 的 tracks 主曲库，并将曲目 id 加入目标歌单（不重复存音频）
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml');

const [srcDir, playlistName, customPlaylistId] = process.argv.slice(2);
if (!srcDir || !playlistName) {
  console.error('用法: node scripts/import-music.mjs "<文件夹路径>" "<歌单名称>" [playlist-id]');
  process.exit(1);
}

const ROOT = process.cwd();
const TRACKS_DIR = path.join(ROOT, 'source', 'music', 'tracks');
const DATA_YML = path.join(ROOT, 'source', '_data', 'music.yml');
const AUDIO_EXTS = new Set(['.flac', '.wav', '.m4a', '.mp3', '.ogg', '.aac', '.alac', '.ape']);

fs.mkdirSync(TRACKS_DIR, { recursive: true });

const slugify = (str) =>
  String(str || '')
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '') || `track-${Date.now()}`;

const formatDur = (sec) => {
  const t = Math.max(0, Math.round(Number(sec) || 0));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const existing = fs.existsSync(DATA_YML) ? yaml.load(fs.readFileSync(DATA_YML, 'utf8')) || {} : {};
const tracks = Array.isArray(existing.tracks) ? existing.tracks : [];
const playlists = Array.isArray(existing.playlists) ? existing.playlists : [];

const files = fs
  .readdirSync(srcDir)
  .filter((f) => !f.startsWith('.') && AUDIO_EXTS.has(path.extname(f).toLowerCase()))
  .sort();

const playlistTrackIds = [];

for (const file of files) {
  const fullPath = path.join(srcDir, file);
  const probeRaw = execFileSync('ffprobe', [
    '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', fullPath,
  ], { encoding: 'utf8' });
  const info = JSON.parse(probeRaw);
  const fmt = info.format || {};
  const tags = Object.fromEntries(Object.entries(fmt.tags || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const baseName = path.basename(file, path.extname(file));
  const parts = baseName.split(/\s*-\s*/);

  const artist = (tags.artist || (parts.length >= 2 ? parts[0] : '未知艺术家')).trim();
  const title = (tags.title || (parts.length >= 2 ? parts.slice(1).join(' - ') : baseName)).trim();
  const album = (tags.album || '').trim();
  const duration = formatDur(fmt.duration);

  let found = tracks.find((t) => t.title === title && t.artist === artist);
  if (!found) {
    const id = slugify(`${artist}-${title}`);
    const outMp3 = path.join(TRACKS_DIR, `${id}.mp3`);
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', fullPath, '-vn',
      '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-q:a', '3', '-joint_stereo', '1',
      '-id3v2_version', '3', '-map_metadata', '-1',
      '-metadata', `title=${title}`, '-metadata', `artist=${artist}`, '-metadata', `album=${album}`,
      outMp3,
    ]);

    let coverPath = '';
    const hasCover = (info.streams || []).some((s) => s.codec_type === 'video');
    if (hasCover) {
      const tmpPng = path.join(TRACKS_DIR, `${id}.tmp.png`);
      const outWebp = path.join(TRACKS_DIR, `${id}.webp`);
      try {
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', fullPath, '-an', '-vframes', '1', '-vf', 'scale=600:600:force_original_aspect_ratio=increase,crop=600:600', tmpPng]);
        execFileSync('cwebp', ['-quiet', '-q', '82', tmpPng, '-o', outWebp]);
        coverPath = `/music/tracks/${id}.webp`;
      } catch (e) {
      } finally {
        if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
      }
    }

    found = {
      id,
      title,
      artist,
      album,
      audio: `/music/tracks/${id}.mp3`,
      ...(coverPath ? { cover: coverPath } : {}),
      duration,
    };
    tracks.push(found);
    console.log(`+ Imported: ${artist} - ${title} (${duration})`);
  } else {
    console.log(`= Reused existing track: ${found.id} (${artist} - ${title})`);
  }
  if (!playlistTrackIds.includes(found.id)) playlistTrackIds.push(found.id);
}

const plId = customPlaylistId || slugify(playlistName);
const existingPl = playlists.find((p) => p.id === plId || p.name === playlistName);
if (existingPl) {
  existingPl.name = playlistName;
  existingPl.tracks = Array.from(new Set([...(existingPl.tracks || []), ...playlistTrackIds]));
} else {
  playlists.unshift({ id: plId, name: playlistName, tracks: playlistTrackIds });
}

fs.writeFileSync(DATA_YML, yaml.dump({ playlists, tracks }, { lineWidth: 120, noRefs: true }), 'utf8');
console.log(`Done! Playlist "${playlistName}" now has ${playlistTrackIds.length} tracks.`);
