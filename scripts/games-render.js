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

hexo.extend.tag.register('games_hub', () => {
  const dataPath = path.join(hexo.source_dir, '_data', 'games.yml');
  let games = [];

  try {
    if (fs.existsSync(dataPath)) {
      const parsed = yaml.load(fs.readFileSync(dataPath, 'utf8'));
      if (Array.isArray(parsed)) games = parsed;
    }
  } catch (err) {
    hexo.log.warn('[games-render] Failed to read source/_data/games.yml:', err.message);
  }

  const playableGames = games
    .filter((g) => g && g.status !== 'coming_soon' && g.path)
    .map((g, idx) => ({
      id: String(g.id || `game-${idx + 1}`),
      title: String(g.title || '未命名游戏'),
      genre: String(g.genre || '其他'),
      path: String(g.path),
      desc: String(g.desc || ''),
      controls: String(g.controls || ''),
    }));

  const initial = playableGames[0] || null;
  const genres = Array.from(new Set(playableGames.map((g) => g.genre).filter(Boolean)));

  const genrePillsHtml =
    genres.length > 1
      ? `<div class="gm-genre-bar" role="group" aria-label="按类型筛选">
          <button class="gm-genre-btn is-active" type="button" data-genre="all" aria-pressed="true">全部</button>
          ${genres
            .map(
              (genre) =>
                `<button class="gm-genre-btn" type="button" data-genre="${esc(genre)}" aria-pressed="false">${esc(genre)}</button>`
            )
            .join('')}
        </div>`
      : '';

  const rowsHtml = playableGames.length
    ? playableGames
        .map(
          (g, i) => `
          <button class="gm-game-row${i === 0 ? ' is-active' : ''}" type="button" role="option" aria-selected="${i === 0 ? 'true' : 'false'}" data-game-id="${esc(g.id)}" data-genre="${esc(g.genre)}">
            <span class="gm-row-num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
            <span class="gm-row-meta">
              <strong class="gm-row-title">${esc(g.title)}</strong>
              <span class="gm-row-desc">${esc(g.desc || g.controls)}</span>
            </span>
            <span class="gm-row-genre">${esc(g.genre)}</span>
          </button>`
        )
        .join('')
    : `<div class="gm-empty-list">
        <i class="fas fa-gamepad" aria-hidden="true"></i>
        <p>还没有收录小游戏</p>
      </div>`;

  return `
<section class="gm-studio" id="fs-games-studio" aria-label="小游戏游乐场">
  <div class="gm-mobile-tabs" role="tablist" aria-label="切换视图">
    <button class="gm-mobile-tab is-active" type="button" role="tab" aria-selected="true" data-tab="stage">游戏画面</button>
    <button class="gm-mobile-tab" type="button" role="tab" aria-selected="false" data-tab="sidebar">游戏列表 (${playableGames.length})</button>
  </div>

  <aside class="gm-sidebar" aria-label="游戏列表">
    <div class="gm-sidebar-head">
      <div class="gm-sidebar-title-row">
        <h2>游戏列表</h2>
        <div class="gm-sidebar-head-right">
          <span class="gm-game-count" id="gm-game-count">${playableGames.length} 款</span>
          <button class="gm-sidebar-collapse-btn" id="gm-sidebar-collapse-btn" type="button" title="收起游戏列表" aria-label="收起游戏列表">
            <i class="fas fa-angles-left" aria-hidden="true"></i>
          </button>
        </div>
      </div>
      <label class="gm-search-box" aria-label="筛选小游戏">
        <i class="fas fa-search" aria-hidden="true"></i>
        <input id="gm-search-input" type="search" placeholder="筛选游戏名称或玩法…" autocomplete="off" spellcheck="false">
      </label>
      ${genrePillsHtml}
    </div>

    <div class="gm-sidebar-scroll">
      <div class="gm-recent-section" id="gm-recent-section" hidden>
        <button class="gm-section-toggle" id="gm-recent-toggle" type="button" aria-expanded="true" aria-controls="gm-recent-body">
          <span class="gm-section-label"><i class="fas fa-clock-rotate-left" aria-hidden="true"></i> 最近玩过</span>
          <i class="fas fa-chevron-down gm-section-caret" aria-hidden="true"></i>
        </button>
        <div class="gm-recent-body" id="gm-recent-body">
          <div class="gm-recent-list" id="gm-recent-list"></div>
        </div>
      </div>

      <div class="gm-all-section">
        <div class="gm-section-heading">全部游戏</div>
        <div class="gm-game-list" id="gm-game-list" role="listbox" aria-label="全部游戏">
          ${rowsHtml}
        </div>
      </div>
    </div>
  </aside>

  <div class="gm-stage" id="gm-stage">
    <div class="gm-stage-topbar">
      <div class="gm-stage-left">
        <button class="gm-tool-btn gm-sidebar-expand-btn" id="gm-sidebar-expand-btn" type="button" title="展开游戏列表" aria-label="展开游戏列表">
          <i class="fas fa-gamepad" aria-hidden="true"></i>
          <span>游戏列表</span>
        </button>
        <div class="gm-stage-title-pill" id="gm-stage-title-pill">
          <strong id="gm-stage-title">${esc(initial ? initial.title : '未选择游戏')}</strong>
          <span id="gm-stage-genre">${esc(initial ? initial.genre : '')}</span>
        </div>
      </div>
      <div class="gm-stage-tools">
        <button class="gm-tool-btn" id="gm-reload-btn" type="button" title="重新加载游戏" aria-label="重新加载游戏" hidden>
          <i class="fas fa-rotate-right" aria-hidden="true"></i>
        </button>
        <button class="gm-tool-btn" id="gm-stop-btn" type="button" title="关闭游戏并返回封面" aria-label="关闭游戏" hidden>
          <i class="fas fa-xmark" aria-hidden="true"></i>
        </button>
        <button class="gm-tool-btn" id="gm-web-fs-btn" type="button" title="浏览器内全屏" aria-label="浏览器内全屏" aria-pressed="false">
          <i class="fas fa-expand" aria-hidden="true"></i>
        </button>
        <button class="gm-tool-btn" id="gm-native-fs-btn" type="button" title="整个显示器全屏" aria-label="整个显示器全屏" aria-pressed="false">
          <i class="fas fa-up-right-and-down-left-from-center" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    <div class="gm-viewport" id="gm-viewport">
      <div class="gm-launch-screen" id="gm-launch-screen">
        <div class="gm-launch-card">
          <span class="gm-launch-genre" id="gm-launch-genre">${esc(initial ? initial.genre : '')}</span>
          <h2 class="gm-launch-title" id="gm-launch-title">${esc(initial ? initial.title : '选择一款小游戏')}</h2>
          <p class="gm-launch-desc" id="gm-launch-desc">${esc(initial ? initial.desc : '')}</p>
          <div class="gm-launch-controls" id="gm-launch-controls"${initial && initial.controls ? '' : ' hidden'}>
            <i class="fas fa-keyboard" aria-hidden="true"></i>
            <span id="gm-launch-controls-text">${esc(initial ? initial.controls : '')}</span>
          </div>
          <button class="gm-start-btn" id="gm-start-btn" type="button"${initial ? '' : ' disabled'}>
            <i class="fas fa-play" aria-hidden="true"></i>
            <span>开始游戏</span>
          </button>
        </div>
      </div>

      <div class="gm-loading-overlay" id="gm-loading-overlay" hidden>
        <div class="gm-loading-box">
          <div class="gm-loading-label">
            <span id="gm-loading-title">正在加载游戏…</span>
            <span class="gm-loading-pct" id="gm-loading-pct">0%</span>
          </div>
          <div class="gm-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="gm-progress-fill" id="gm-progress-fill"></div>
          </div>
        </div>
      </div>

      <div class="gm-frame-host" id="gm-frame-host"></div>
    </div>
  </div>
</section>
<script type="application/json" id="fs-games-data">${safeJsonForScript({ games: playableGames })}</script>`;
});
