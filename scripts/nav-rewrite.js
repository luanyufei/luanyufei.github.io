const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

// 首页活动入口开关：改为 false 即可隐藏首页左侧活动按钮（保留全部代码与页面）
const SHOW_MC_WORLD_EVENT = true;

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const getSiteStats = () => {
  let postCount = 0;
  let projectCount = 0;
  let gameCount = 0;

  try {
    const postsDir = path.join(hexo.source_dir, '_posts');
    if (fs.existsSync(postsDir)) {
      postCount = fs.readdirSync(postsDir).filter((f) => f.endsWith('.md')).length;
    }
  } catch (e) {}

  try {
    const projPath = path.join(hexo.source_dir, '_data', 'projects.yml');
    if (fs.existsSync(projPath)) {
      const parsed = yaml.load(fs.readFileSync(projPath, 'utf8'));
      if (parsed && Array.isArray(parsed.projects)) projectCount = parsed.projects.length;
    }
  } catch (e) {}

  try {
    const gamesPath = path.join(hexo.source_dir, '_data', 'games.yml');
    if (fs.existsSync(gamesPath)) {
      const parsed = yaml.load(fs.readFileSync(gamesPath, 'utf8'));
      if (Array.isArray(parsed)) {
        gameCount = parsed.filter((g) => g.status !== 'coming_soon' && g.path).length;
      }
    }
  } catch (e) {}

  return { postCount, projectCount, gameCount };
};

const getFirstTrack = () => {
  try {
    const filePath = path.join(hexo.source_dir, '_data', 'music.yml');
    if (!fs.existsSync(filePath)) return null;
    const parsed = yaml.load(fs.readFileSync(filePath, 'utf8'));
    const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.tracks) ? parsed.tracks : []);
    if (parsed && Array.isArray(parsed.playlists) && parsed.playlists[0] && Array.isArray(parsed.playlists[0].tracks)) {
      const firstId = String(parsed.playlists[0].tracks[0] || '');
      const hit = list.find((t) => t && String(t.id) === firstId && t.audio);
      if (hit) return hit;
    }
    return list.find((t) => t && t.title && t.audio) || null;
  } catch (e) {
    return null;
  }
};

const buildHomeMiniPlayerHtml = () => {
  const first = getFirstTrack();
  if (!first) return '';
  return `
  <div class="fs-home-player" id="fs-home-player" aria-label="快捷音乐播放器">
    <div class="fs-hp-row">
      <a class="fs-hp-cover" href="/music/" title="打开音乐播放器与动态歌词" style="${first.accent ? `--thumb-accent:${escapeHtml(first.accent)}` : ''}">
        <img class="fs-hp-cover-img no-lazy no-lightbox" src="${escapeHtml(first.cover || '')}" alt="${escapeHtml(first.title)}" width="40" height="40"${first.cover ? '' : ' hidden'}>
        <span class="fs-hp-cover-fallback"${first.cover ? ' hidden' : ''}><i class="fas fa-music" aria-hidden="true"></i></span>
        <span class="fs-hp-eq-badge" aria-hidden="true"><span class="am-eq"><i></i><i></i><i></i></span></span>
      </a>
      <a class="fs-hp-info" href="/music/" title="进入音乐页面查看动态歌词">
        <strong class="fs-hp-title">${escapeHtml(first.title)}</strong>
        <span class="fs-hp-sub">
          <span class="fs-hp-artist">${escapeHtml(first.artist || 'Fee Space')}</span>
          <span class="fs-hp-dot" aria-hidden="true">·</span>
          <span class="fs-hp-time">00:00 / ${escapeHtml(first.duration || '00:00')}</span>
        </span>
      </a>
      <div class="fs-hp-actions">
        <button class="fs-hp-btn is-play" type="button" aria-label="继续播放" title="播放 / 暂停">
          <i class="fas fa-play" aria-hidden="true"></i>
        </button>
        <button class="fs-hp-btn is-next" type="button" aria-label="下一首" title="下一首">
          <i class="fas fa-forward-step" aria-hidden="true"></i>
        </button>
      </div>
    </div>
    <div class="fs-hp-progress" role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <div class="fs-hp-progress-fill"></div>
    </div>
  </div>`;
};

const getLatestMomentHtml = () => {
  try {
    const filePath = path.join(hexo.source_dir, '_data', 'shuoshuo.yml');
    if (!fs.existsSync(filePath)) return '';
    const raw = fs.readFileSync(filePath, 'utf8');
    const dateMatch = raw.match(/^\s*date:\s*['"]?(\d{4}-\d{2}-\d{2})/m);
    const contentMatch = raw.match(/^\s*content:\s*(.+)$/m);
    if (!contentMatch) return '';

    const cleanText = contentMatch[1]
      .trim()
      .replace(/^['"]|['"]$/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '[图片]')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanText) return '';
    const dateText = dateMatch ? dateMatch[1] : '';

    return `
  <a class="fs-moment-bar" href="/trend/" aria-label="查看全部动态">
    <span class="fs-moment-badge"><i class="fas fa-bolt" aria-hidden="true"></i> 动态</span>
    <span class="fs-moment-text">${escapeHtml(cleanText)}</span>
    ${dateText ? `<time class="fs-moment-date">${escapeHtml(dateText)}</time>` : ''}
    <span class="fs-arrow-badge" aria-hidden="true"><i class="fas fa-arrow-right"></i></span>
  </a>`;
  } catch (error) {
    return '';
  }
};

const getAnnouncementHtml = () => {
  let bodyHtml = '';
  try {
    const filePath = path.join(hexo.source_dir, '_data', 'announcement.md');
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8')
        .replace(/<!--[\s\S]*?-->/g, '')
        .trim();
      if (raw) {
        const rendered = hexo.render.renderSync({ text: raw, engine: 'markdown' });
        if (rendered && rendered.trim()) {
          bodyHtml = `<div class="hero-notice-body">${rendered.trim()}</div>`;
        }
      }
    }
  } catch (error) {
    hexo.log.warn('[nav-rewrite] Failed to render announcement.md:', error.message);
  }

  if (!bodyHtml) {
    bodyHtml = '<div class="hero-notice-empty">暂无公告</div>';
  }

  return `
    <section class="hero-notice-card" aria-label="公告栏">
      <div class="hero-notice-head">
        <span class="hero-notice-title">公告栏</span>
      </div>
      ${bodyHtml}
    </section>`;
};

const buildHomeHero = () => {
  const { postCount, projectCount, gameCount } = getSiteStats();

  return `
<div id="site-info" class="feespace-hero">
  <div class="hero-split">
    <div class="hero-intro">
      <h1 id="site-title" class="hero-display-title">
        <span class="hero-title-main">Fee</span><span class="hero-title-sub">Space</span>
      </h1>
      <p class="hero-lead">乱与狒的个人博客</p>
      <div class="hero-socials" aria-label="社交与订阅链接">
        <a class="hero-social-btn is-github" href="https://github.com/luanyufei" target="_blank" rel="noopener" aria-label="GitHub" title="GitHub">
          <i class="fab fa-github" aria-hidden="true"></i>
        </a>
        <a class="hero-social-btn is-bilibili" href="https://space.bilibili.com/3493130162669961" target="_blank" rel="noopener" aria-label="Bilibili" title="Bilibili">
          <i class="fab fa-bilibili" aria-hidden="true"></i>
        </a>
        <a class="hero-social-btn is-email" href="mailto:noonyjufee@gmail.com" aria-label="Email" title="Email">
          <i class="fas fa-envelope" aria-hidden="true"></i>
        </a>
        <a class="hero-social-btn is-rss" href="/atom.xml" aria-label="RSS 订阅" title="RSS 订阅">
          <i class="fas fa-rss" aria-hidden="true"></i>
        </a>
      </div>
    </div>

    ${getAnnouncementHtml()}

    <aside class="hero-profile-card" aria-label="站点概览">
      <a class="hero-profile-head" href="/about/">
        <img class="hero-avatar no-lazy no-lightbox" src="/img/touxiang.webp" alt="乱与狒" width="52" height="52">
        <div class="hero-profile-meta">
          <strong>乱与狒</strong>
          <span>Alan NOON</span>
        </div>
        <span class="fs-arrow-badge" aria-hidden="true"><i class="fas fa-arrow-right"></i></span>
      </a>
      <div class="hero-profile-stats">
        <a class="hero-stat-cell" href="/archives/">
          <strong>${postCount}</strong>
          <span>文章</span>
        </a>
        <a class="hero-stat-cell" href="/projects/">
          <strong>${projectCount}</strong>
          <span>项目</span>
        </a>
        <a class="hero-stat-cell" href="/games/">
          <strong>${gameCount}</strong>
          <span>小游戏</span>
        </a>
      </div>
    </aside>
  </div>
  <div class="hero-strip">${getLatestMomentHtml()}${buildHomeMiniPlayerHtml()}
  </div>
</div>`;
};

const COLLECTION_HEAD = `
<header class="collection-head">
  <h2>最近文章</h2>
  <a class="collection-more-link" href="/archives/"><span>全部文章</span><span class="fs-arrow-badge" aria-hidden="true"><i class="fas fa-arrow-right"></i></span></a>
</header>
<div class="fs-category-bar" id="fs-category-bar" role="tablist" aria-label="按分类筛选文章"></div>`;

const NOT_FOUND = `
<div class="error-content fs-not-found">
  <p class="fs-not-found-code">404</p>
  <p class="fs-not-found-desc">页面不存在，可能已被移动或删除。</p>
  <div class="fs-not-found-actions">
    <a class="fs-not-found-btn" href="/">返回首页</a>
    <a class="fs-not-found-btn ghost" href="/archives/">全部文章</a>
  </div>
</div>`;

const buildSiteNav = (routePath = '') => {
  const p = String(routePath || '').replace(/index\.html$/, '');
  const isHome = p === '' || p.startsWith('page/');
  const isArchives = p.startsWith('archives/');
  const isCategories = p.startsWith('categories/');
  const isTags = p.startsWith('tags/');
  const isArticleGroup = isArchives || isCategories || isTags;
  const isProjects = p.startsWith('projects/');
  const isGames = p.startsWith('games/');
  const isMusic = p.startsWith('music/');
  const isTrend = p.startsWith('trend/');
  const isLink = p.startsWith('link/');
  const isAbout = p.startsWith('about/');
  const isMcMap = p.startsWith('mc-map/');

  const cls = (active, base) => (active ? `${base} is-active` : base);
  const aria = (active) => (active ? ' aria-current="page"' : '');

  return `
<nav id="nav" class="feespace-nav">
  <a class="site-wordmark" href="/" aria-label="Fee Space 首页"><span class="wordmark-main">Fee</span><span class="wordmark-sub">Space</span></a>
  <div id="blog-info" aria-hidden="true"><a href="/"><span class="site-name">Fee Space</span></a></div>
  <div id="menus">
    <div class="menus_items">
      <div class="menus_item menus_item-event"${SHOW_MC_WORLD_EVENT ? '' : ' hidden aria-hidden="true"'}><a class="${cls(isMcMap, 'site-page nav-event-link')}" href="/mc-map/" aria-label="Fee MC World 实时地图" title="Fee MC World 实时地图"${aria(isMcMap)}><img class="nav-event-logo no-lazy no-lightbox" src="/image/feemcworld-logo.webp" alt="Fee MC World" width="52" height="26"></a></div>
      <div class="menus_item"><a class="${cls(isHome, 'site-page')}" href="/"${aria(isHome)}><i class="fa-fw fas fa-home"></i><span>首页</span></a></div>
      <div class="menus_item menus_item-article">
        <a class="${cls(isArticleGroup, 'site-page')}" href="/archives/" aria-haspopup="true" aria-expanded="false"${aria(isArchives)}>
          <i class="fa-fw fas fa-layer-group"></i><span>文章</span><i class="menu-caret fas fa-chevron-down" aria-hidden="true"></i>
        </a>
        <div class="menu-dropdown" role="menu" aria-label="文章导航">
          <a class="${cls(isArchives, 'menu-dropdown-link')}" href="/archives/" role="menuitem"${aria(isArchives)}><span>全部归档</span></a>
          <a class="${cls(isCategories, 'menu-dropdown-link')}" href="/categories/" role="menuitem"${aria(isCategories)}><span>分类</span></a>
          <a class="${cls(isTags, 'menu-dropdown-link')}" href="/tags/" role="menuitem"${aria(isTags)}><span>标签</span></a>
        </div>
      </div>
      <div class="menus_item"><a class="${cls(isProjects, 'site-page')}" href="/projects/"${aria(isProjects)}><i class="fa-fw fas fa-code"></i><span>项目</span></a></div>
      <div class="menus_item"><a class="${cls(isGames, 'site-page')}" href="/games/"${aria(isGames)}><i class="fa-fw fas fa-gamepad"></i><span>游戏</span></a></div>
      <div class="menus_item"><a class="${cls(isMusic, 'site-page')}" href="/music/"${aria(isMusic)}><i class="fa-fw fas fa-music"></i><span>音乐</span></a></div>
      <div class="menus_item"><a class="${cls(isTrend, 'site-page')}" href="/trend/"${aria(isTrend)}><i class="fa-fw fas fa-bolt"></i><span>动态</span></a></div>
      <div class="menus_item"><a class="${cls(isLink, 'site-page')}" href="/link/"${aria(isLink)}><i class="fa-fw fas fa-compass"></i><span>链接</span></a></div>
      <div class="menus_item"><a class="${cls(isAbout, 'site-page')}" href="/about/"${aria(isAbout)}><i class="fa-fw fas fa-user"></i><span>关于</span></a></div>
    </div>
  </div>
  <div class="nav-actions">
    <div class="nav-search-box" id="nav-search-box">
      <button class="site-search-toggle" type="button" aria-label="搜索文章" title="搜索 (⌘K 或 /)" aria-expanded="false" aria-controls="nav-search-popover">
        <i class="fas fa-search" aria-hidden="true"></i>
        <span class="search-trigger-label">搜索</span>
        <kbd>⌘K</kbd>
      </button>
      <div class="nav-search-input-wrap">
        <i class="fas fa-search nav-search-icon" aria-hidden="true"></i>
        <input id="nav-search-input" class="nav-search-input" type="search" placeholder="搜索文章，回车直达…" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="nav-search-results">
        <button class="nav-search-clear" type="button" aria-label="关闭搜索" title="关闭 (Esc)">
          <i class="fas fa-times" aria-hidden="true"></i>
        </button>
      </div>
      <div class="nav-search-popover" id="nav-search-popover" hidden>
        <div class="search-status" aria-live="polite"></div>
        <div class="search-shortcuts" id="nav-search-shortcuts">
          <a class="search-shortcut-link" href="/archives/"><span>全部归档</span></a>
          <a class="search-shortcut-link" href="/projects/"><span>项目</span></a>
          <a class="search-shortcut-link" href="/games/"><span>小游戏</span></a>
          <a class="search-shortcut-link" href="/music/"><span>音乐</span></a>
          <a class="search-shortcut-link" href="/trend/"><span>动态</span></a>
        </div>
        <ol id="nav-search-results" class="search-results" role="listbox"></ol>
      </div>
    </div>
    <button class="site-theme-toggle" type="button" aria-label="切换外观模式" title="切换外观模式">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
    </button>
    <button class="site-menu-toggle" type="button" aria-label="打开导航" title="导航" aria-expanded="false" aria-controls="menus">
      <i class="fas fa-bars" aria-hidden="true"></i>
    </button>
  </div>
</nav>`;
};

hexo.extend.filter.register('after_render:html', (html, data) => {
  if (!html || typeof html !== 'string') return html;

  let output = html;
  const routePath = data && data.path ? data.path : '';

  output = output.replace(
    /<div id="sidebar">[\s\S]*?(?=<div[^>]*id="body-wrap"[^>]*>)/,
    ''
  );

  output = output.replace(/<nav id="nav">[\s\S]*?<\/nav>/, buildSiteNav(routePath));
  output = output.replace(/<div id="search-button">[\s\S]*?<\/div>/, '');
  output = output.replace(/<div id="toggle-menu">[\s\S]*?<\/div>/, '');
  output = output.replace(/<link rel="preconnect" href="\/\/cdn\.jsdelivr\.net"[^>]*>\s*/g, '');
  output = output.replace(/<div class="aside-content" id="aside-content"><div class="sticky_layout"><\/div><\/div>/g, '');

  output = output.replace(/<img (?![^>]*loading=)(?![^>]*class="[^"]*\bno-lazy\b)/g, '<img loading="lazy" decoding="async" ');
  output = output.replace(
    /(<div id="post-cover">[\s\S]*?<\/div>)/g,
    (cover) => cover.replace(/ loading="lazy" decoding="async"/g, '')
  );

  output = output.replace(/<nav id="pagination">[\s\S]*?<\/nav>/g, (pager) =>
    pager.includes('<a ') ? pager : ''
  );

  output = output.replace(
    /(<time class="shuoshuo-date"[^>]*>)(\d{4}-\d{2}-\d{2} \d{2}:\d{2}):\d{2}(<\/time>)/g,
    '$1$2$3'
  );

  output = output.replace(/<p>\s*(<figure[\s\S]*?<\/figure>)\s*<\/p>/g, '$1');

  if (routePath) {
    let bodyClass = '';
    if (routePath === 'index.html' || routePath.startsWith('page/')) bodyClass = 'is-home-page';
    else if (routePath.startsWith('trend/')) bodyClass = 'is-trend-page';
    else if (routePath.startsWith('link/')) bodyClass = 'is-link-page';
    else if (routePath.startsWith('projects/')) bodyClass = 'is-projects-page';
    else if (routePath.startsWith('games/')) bodyClass = 'is-games-page';
    else if (routePath.startsWith('about/')) bodyClass = 'is-about-page';
    else if (routePath.startsWith('music/')) bodyClass = 'is-music-page';
    else if (routePath.startsWith('mc-map/')) bodyClass = 'is-mc-map-page';

    if (bodyClass) {
      output = output.replace(/<body([^>]*)>/, (m, attrs) => {
        if (/class="([^"]*)"/.test(attrs)) {
          return `<body${attrs.replace(/class="([^"]*)"/, `class="$1 ${bodyClass}"`)}>`;
        }
        return `<body${attrs} class="${bodyClass}">`;
      });
    }
  }

  if (routePath === '404.html') {
    output = output.replace(
      /<title>[\s\S]*?<\/title>/,
      '<title>404 | Fee Space</title>'
    );
    return output.replace(/<div class="error-content">[\s\S]*?<\/div><\/div><\/div>/, NOT_FOUND);
  }

  if (output.includes('<header class="full_page fixed" id="page-header"')) {
    output = output.replace(
      /<div id="site-info">[\s\S]*?<div id="scroll-down">[\s\S]*?<\/div>/,
      buildHomeHero()
    );

    output = output.replace(
      /(<div class="recent-posts[^>]*" id="recent-posts">)/,
      `$1${COLLECTION_HEAD}`
    );

    // Enrich each homepage post card with a unified editorial footer ("阅读全文" + circular arrow badge)
    output = output.replace(
      /<div class="recent-post-info([^"]*)">([\s\S]*?)<div class="content">([\s\S]*?)<\/div><\/div>/g,
      (match, cls, metaAndTitle, excerpt) => {
        const hrefMatch = /<a class="article-title" href="([^"]+)"/.exec(metaAndTitle);
        const postHref = hrefMatch ? hrefMatch[1] : '#';
        return `<div class="recent-post-info${cls}">${metaAndTitle}<div class="content">${excerpt}</div><a class="fs-card-footer" href="${postHref}" tabindex="-1"><span>阅读全文</span><span class="fs-arrow-badge" aria-hidden="true"><i class="fas fa-arrow-right"></i></span></a></div>`;
      }
    );
  } else {
    output = output.replace(
      /<div id="page-site-info">[\s\S]*?<h1 id="site-title">([\s\S]*?)<\/h1>[\s\S]*?<\/div>/,
      (match, title) =>
        `<div id="page-site-info"><div class="fs-unified-hero"><h1 class="fs-hero-title">${title.trim()}</h1></div></div>`
    );

    let postTitlePlain = '';
    output = output.replace(
      /<div id="post-info">[\s\S]*?<h1 class="post-title">([\s\S]*?)<\/h1>/,
      (match, title) => {
        postTitlePlain = title.replace(/<[^>]+>/g, '').trim();
        return `<div id="post-info"><div class="fs-unified-hero"><h1 class="post-title">${title.trim()}</h1></div>`;
      }
    );

    // Extract post cover image from Butterfly's #page-header background-image into a clean 16:9 editorial figure
    const postHeaderBgRe = /(<header class="post-bg" id="page-header"\s+)style="background-image:\s*url\((['"]?)([^)'"]+)\2\);?"/;
    const bgMatch = postHeaderBgRe.exec(output);
    if (bgMatch && bgMatch[3]) {
      const coverUrl = bgMatch[3].trim();
      output = output.replace(postHeaderBgRe, '$1');
      output = output.replace(
        /(<article class="[^"]*post-content[^"]*" id="article-container">)/,
        `$1<figure class="fs-post-cover"><img class="no-lazy" src="${escapeHtml(coverUrl)}" alt="${escapeHtml(postTitlePlain)}"></figure>`
      );
    }
  }

  if (output.includes('class="toc')) {
    output = output.replace(
      /<a class="toc-link"([^>]*)>\s*(?:<span class="toc-number">([\s\S]*?)<\/span>\s*)?<span class="toc-text">([\s\S]*?)<\/span>\s*<\/a>/g,
      (match, attrs, numHtml, textHtml) => {
        if (hasHeadingIndex(textHtml)) {
          return `<a class="toc-link"${attrs}><span class="toc-text">${textHtml}</span></a>`;
        }
        if (numHtml) {
          return `<a class="toc-link"${attrs}><span class="toc-number">${numHtml}</span> <span class="toc-text">${textHtml}</span></a>`;
        }
        return match;
      }
    );
  }

  return output;
});

function hasHeadingIndex(rawText) {
  if (!rawText) return false;
  const text = String(rawText)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
  if (!text) return false;

  if (/^(?:第\s*[0-9一二三四五六七八九十百千]+\s*[章节部分篇点条步次项]|步骤\s*[0-9一二三四五六七八九十]+|篇\s*[0-9一二三四五六七八九十]+|其\s*[一二三四五六七八九十]+)/i.test(text)) {
    return true;
  }
  if (/^(?:Step|Part|Case|Section|Item|Phase)\s*[0-9]+[.:：、\s]/i.test(text)) {
    return true;
  }
  if (/^[（(【\[]\s*[一二三四五六七八九十]+\s*[）)】\]]/.test(text)) {
    return true;
  }
  if (/^[一二三四五六七八九十百千万]+[、.．:：\s]/.test(text)) {
    return true;
  }
  if (/^[（(【\[]\s*(?:[0-9]+(?:\.[0-9]+)*|[a-zA-Z]|[ivxIVX]+)\s*[）)】\]][、.．:：\s]?/.test(text)) {
    return true;
  }
  if (/^[①②③④⑤⑥⑦⑧⑨⑩⑴⑵⑶⑷⑸⑹⑺⑻⑼⑽⒈⒉⒊⒋⒌]/.test(text)) {
    return true;
  }
  if (/^(?:[IVXLCDMivxlcdm]+)[.、．:：]\s+/.test(text)) {
    return true;
  }
  if (/^[A-Za-z][.、．:：]\s+/.test(text)) {
    return true;
  }
  if (/^[0-9]+(?:\.[0-9]+)+[.、．:：\s]/.test(text) || /^[0-9]+(?:\.[0-9]+)+$/.test(text)) {
    return true;
  }
  if (/^[0-9]+[、.．:：]\s*/.test(text) || /^[0-9]+\s*-\s*[0-9]+/.test(text)) {
    return true;
  }

  return false;
}
