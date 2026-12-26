const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const esc = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const safeJsonForScript = (obj) =>
  JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

const loadMusicLibrary = () => {
  const dataPath = path.join(hexo.source_dir, '_data', 'music.yml');
  if (!fs.existsSync(dataPath)) return { tracks: [], playlists: [] };
  try {
    const parsed = yaml.load(fs.readFileSync(dataPath, 'utf8'));
    const rawTracks = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.tracks)
        ? parsed.tracks
        : [];

    const tracks = rawTracks
      .filter((item) => item && item.title && item.audio)
      .map((item, idx) => ({
        id: String(item.id || `track-${idx + 1}`),
        title: String(item.title),
        artist: String(item.artist || '未知艺术家'),
        album: String(item.album || ''),
        cover: item.cover ? String(item.cover) : '',
        audio: String(item.audio),
        lrc: item.lrc ? String(item.lrc) : '',
        duration: item.duration ? String(item.duration) : '',
        accent: item.accent ? String(item.accent) : '',
      }));

    const trackIdSet = new Set(tracks.map((t) => t.id));
    const rawPlaylists = parsed && Array.isArray(parsed.playlists) ? parsed.playlists : [];

    let playlists = rawPlaylists
      .filter((pl) => pl && pl.name && Array.isArray(pl.tracks))
      .map((pl, idx) => {
        const validIds = pl.tracks.map(String).filter((id) => trackIdSet.has(id));
        const firstTrack = tracks.find((t) => t.id === validIds[0]);
        return {
          id: String(pl.id || `playlist-${idx + 1}`),
          name: String(pl.name),
          cover: pl.cover ? String(pl.cover) : (firstTrack && firstTrack.cover ? firstTrack.cover : ''),
          trackIds: validIds,
        };
      })
      .filter((pl) => pl.trackIds.length > 0);

    if (!playlists.length && tracks.length) {
      playlists = [
        {
          id: 'default',
          name: '播放列表',
          cover: tracks[0].cover || '',
          trackIds: tracks.map((t) => t.id),
        },
      ];
    }

    return { tracks, playlists };
  } catch (err) {
    hexo.log.warn('[music-render] Failed to parse source/_data/music.yml:', err.message);
    return { tracks: [], playlists: [] };
  }
};

hexo.extend.generator.register('music_playlist_json', () => {
  const { tracks, playlists } = loadMusicLibrary();
  return {
    path: 'music/playlist.json',
    data: JSON.stringify({ playlists, tracks }, null, 2),
  };
});

// Enable HTTP 206 Partial Content / Accept-Ranges in local `hexo server` so audio seeking works seamlessly
const TRACK_MIME = {
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.lrc': 'text/plain; charset=utf-8',
};

hexo.extend.filter.register('server_middleware', (app) => {
  const tracksDir = path.resolve(hexo.source_dir, 'music', 'tracks');
  app.use('/music/tracks', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const rawUrl = (req.url || '').split('?')[0];
    let relPath = '';
    try {
      relPath = decodeURIComponent(rawUrl).replace(/^\/+/, '');
    } catch (e) {
      return next();
    }
    if (!relPath) return next();

    const filePath = path.resolve(tracksDir, relPath);
    if (!filePath.startsWith(tracksDir + path.sep)) return next();

    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) return next();

      const ext = path.extname(filePath).toLowerCase();
      const mime = TRACK_MIME[ext] || 'application/octet-stream';
      const total = stat.size;
      const rangeHeader = req.headers.range;

      res.setHeader('Content-Type', mime);
      res.setHeader('Accept-Ranges', 'bytes');

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match) {
          res.statusCode = 416;
          res.setHeader('Content-Range', `bytes */${total}`);
          return res.end();
        }
        const start = match[1] ? parseInt(match[1], 10) : Math.max(0, total - parseInt(match[2], 10));
        const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
          res.statusCode = 416;
          res.setHeader('Content-Range', `bytes */${total}`);
          return res.end();
        }
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.statusCode = 200;
        res.setHeader('Content-Length', String(total));
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(filePath).pipe(res);
      }
    });
  });
}, 1);

hexo.extend.tag.register('music_studio', () => {
  const { tracks, playlists } = loadMusicLibrary();
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const activePlaylist = playlists[0] || null;
  const activeTracks = activePlaylist
    ? activePlaylist.trackIds.map((id) => trackMap.get(id)).filter(Boolean)
    : tracks;
  const initial = activeTracks[0] || tracks[0] || null;

  const listItemsHtml = activeTracks.length
    ? activeTracks
        .map(
          (t, i) => `
          <button class="am-track-row${i === 0 ? ' is-active' : ''}" type="button" role="option" aria-selected="${i === 0 ? 'true' : 'false'}" data-track-id="${esc(t.id)}" data-index="${i}">
            <span class="am-track-index" aria-hidden="true">
              <span class="am-track-num">${String(i + 1).padStart(2, '0')}</span>
              <span class="am-eq"><i></i><i></i><i></i></span>
            </span>
            <span class="am-track-thumb" style="${t.accent ? `--thumb-accent:${esc(t.accent)}` : ''}">
              ${
                t.cover
                  ? `<img class="no-lightbox" src="${esc(t.cover)}" alt="" loading="lazy" decoding="async" width="44" height="44">`
                  : `<span class="am-thumb-fallback"><i class="fas fa-music" aria-hidden="true"></i></span>`
              }
            </span>
            <span class="am-track-meta">
              <strong class="am-track-title">${esc(t.title)}</strong>
              <span class="am-track-artist">${esc(t.artist)}${t.album ? ` · ${esc(t.album)}` : ''}</span>
            </span>
            <span class="am-track-dur">${esc(t.duration || '--:--')}</span>
          </button>`
        )
        .join('')
    : `<div class="am-playlist-empty">
        <i class="fas fa-compact-disc" aria-hidden="true"></i>
        <p>歌单还没有曲目</p>
        <span>将音频文件放进 <code>source/music/tracks/</code> 并在 <code>source/_data/music.yml</code> 中登记即可播放。</span>
      </div>`;

  return `
<section class="am-studio" id="fs-music-studio" aria-label="音乐播放器">
  <div class="am-mobile-tabs" role="tablist" aria-label="切换视图">
    <button class="am-mobile-tab is-active" type="button" role="tab" aria-selected="true" data-tab="player">正在播放</button>
    <button class="am-mobile-tab" type="button" role="tab" aria-selected="false" data-tab="playlist">歌单 (${activeTracks.length})</button>
  </div>

  <aside class="am-sidebar" aria-label="歌单与曲目">
    <div class="am-sidebar-head">
      <div class="am-sidebar-title-row">
        <button class="am-playlist-trigger" id="am-playlist-trigger" type="button" aria-expanded="false" aria-controls="am-playlist-menu" title="切换歌单">
          <span class="am-playlist-name" id="am-playlist-name">${esc(activePlaylist ? activePlaylist.name : '播放列表')}</span>
          <i class="fas fa-chevron-down am-playlist-caret" aria-hidden="true"></i>
        </button>
        <div class="am-sidebar-head-right">
          <span class="am-track-count" id="am-track-count">${activeTracks.length} 首</span>
          <button class="am-sidebar-collapse-btn" id="am-sidebar-collapse-btn" type="button" title="收起歌单栏" aria-label="收起歌单栏">
            <i class="fas fa-angles-left" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <div class="am-playlist-menu" id="am-playlist-menu" role="listbox" aria-label="选择歌单" hidden></div>

      <label class="am-search-box" aria-label="筛选歌曲">
        <i class="fas fa-search" aria-hidden="true"></i>
        <input id="am-search-input" type="search" placeholder="筛选歌名、歌手或专辑…" autocomplete="off" spellcheck="false">
      </label>
    </div>
    <div class="am-track-list" id="am-track-list" role="listbox" aria-label="歌曲列表">
      ${listItemsHtml}
    </div>
  </aside>

  <div class="am-stage" id="am-stage" data-has-lyrics="true">
    <div class="am-mesh-bg" aria-hidden="true">
      <span class="am-mesh-orb orb-1"></span>
      <span class="am-mesh-orb orb-2"></span>
      <span class="am-mesh-orb orb-3"></span>
      <span class="am-mesh-vignette"></span>
    </div>

    <div class="am-stage-topbar">
      <div class="am-stage-left-tools">
        <button class="am-tool-btn am-sidebar-expand-btn" id="am-sidebar-expand-btn" type="button" title="展开歌单" aria-label="展开歌单">
          <i class="fas fa-list-ul" aria-hidden="true"></i>
          <span>歌单</span>
        </button>
      </div>
      <div class="am-stage-tools">
        <button class="am-tool-btn am-trans-btn" id="am-trans-toggle" type="button" title="显示 / 隐藏译文" aria-label="切换双语译文" aria-pressed="true" hidden>
          <span>译</span>
        </button>
        <button class="am-tool-btn" id="am-lyrics-toggle" type="button" title="切换歌词显示" aria-label="切换歌词显示" aria-pressed="true">
          <i class="fas fa-quote-right" aria-hidden="true"></i>
        </button>
        <button class="am-tool-btn" id="am-fullscreen-btn" type="button" title="沉浸全屏 (F)" aria-label="沉浸全屏" aria-pressed="false">
          <i class="fas fa-expand" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    <div class="am-stage-grid">
      <div class="am-deck">
        <div class="am-cover-frame">
          <div class="am-cover-shadow" id="am-cover-shadow" aria-hidden="true"></div>
          <div class="am-cover-box" id="am-cover-box">
            ${
              initial && initial.cover
                ? `<img id="am-cover-img" class="no-lazy no-lightbox" src="${esc(initial.cover)}" alt="${esc(initial.title)}" crossorigin="anonymous">`
                : `<img id="am-cover-img" class="no-lazy no-lightbox" src="" alt="" hidden>`
            }
            <div class="am-cover-placeholder" id="am-cover-placeholder"${initial && initial.cover ? ' hidden' : ''}>
              <i class="fas fa-music" aria-hidden="true"></i>
            </div>
          </div>
        </div>

        <div class="am-now-meta">
          <h2 class="am-now-title" id="am-now-title">${esc(initial ? initial.title : '未选择歌曲')}</h2>
          <p class="am-now-sub" id="am-now-sub">${esc(initial ? `${initial.artist}${initial.album ? ` — ${initial.album}` : ''}` : '从左侧歌单选择一首开始播放')}</p>
        </div>

        <div class="am-scrubber-wrap">
          <div class="am-scrubber" id="am-scrubber" role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="am-scrubber-track">
              <div class="am-scrubber-buffer" id="am-scrubber-buffer"></div>
              <div class="am-scrubber-fill" id="am-scrubber-fill"></div>
            </div>
          </div>
          <div class="am-time-row">
            <span id="am-time-current">00:00</span>
            <span id="am-time-remain">${esc(initial && initial.duration ? `-${initial.duration}` : '-00:00')}</span>
          </div>
        </div>

        <div class="am-controls">
          <button class="am-ctrl-btn is-subtle" id="am-mode-btn" type="button" title="列表循环" aria-label="切换播放模式">
            <i class="fas fa-repeat" aria-hidden="true"></i>
          </button>
          <button class="am-ctrl-btn" id="am-prev-btn" type="button" title="上一首 (P)" aria-label="上一首">
            <i class="fas fa-backward-step" aria-hidden="true"></i>
          </button>
          <button class="am-ctrl-btn is-play" id="am-play-btn" type="button" title="播放 / 暂停 (Space)" aria-label="播放">
            <i class="fas fa-play" aria-hidden="true"></i>
          </button>
          <button class="am-ctrl-btn" id="am-next-btn" type="button" title="下一首 (N)" aria-label="下一首">
            <i class="fas fa-forward-step" aria-hidden="true"></i>
          </button>
          <button class="am-ctrl-btn is-subtle" id="am-mute-btn" type="button" title="静音" aria-label="静音">
            <i class="fas fa-volume-high" aria-hidden="true"></i>
          </button>
        </div>

        <div class="am-volume-row">
          <i class="fas fa-volume-low" aria-hidden="true"></i>
          <div class="am-volume-slider" id="am-volume-slider" role="slider" tabindex="0" aria-label="音量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="85">
            <div class="am-volume-track">
              <div class="am-volume-fill" id="am-volume-fill"></div>
            </div>
          </div>
          <i class="fas fa-volume-high" aria-hidden="true"></i>
        </div>
      </div>

      <div class="am-lyrics-pane" id="am-lyrics-pane" aria-label="动态歌词">
        <div class="am-lyrics-viewport" id="am-lyrics-viewport">
          <div class="am-lyrics-inner" id="am-lyrics-inner"></div>
        </div>
      </div>
    </div>
  </div>
</section>
<script type="application/json" id="fs-music-data">${safeJsonForScript({ playlists, tracks })}</script>`;
});
