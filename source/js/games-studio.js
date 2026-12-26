(() => {
  'use strict';

  const RECENT_KEY = 'fs-games-recent';
  const UI_KEY = 'fs-games-ui';
  const MAX_RECENT = 5;

  let activeCleanup = null;

  const readJson = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (e) {
      return fallback;
    }
  };

  const saveJson = (key, val) => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  };

  const mountGamesStudio = () => {
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }

    const studioEl = document.getElementById('fs-games-studio');
    if (!studioEl) return;

    const dataScript = document.getElementById('fs-games-data');
    let games = [];
    try {
      const parsed = dataScript ? JSON.parse(dataScript.textContent) : null;
      if (parsed && Array.isArray(parsed.games)) games = parsed.games;
    } catch (e) {}
    if (!games.length) return;

    const ac = new AbortController();
    const { signal } = ac;

    const stage = document.getElementById('gm-stage');
    const searchInput = document.getElementById('gm-search-input');
    const countEl = document.getElementById('gm-game-count');
    const genreBtns = Array.from(studioEl.querySelectorAll('.gm-genre-btn'));
    const allListEl = document.getElementById('gm-game-list');
    const allRows = Array.from(allListEl.querySelectorAll('.gm-game-row'));
    const mobileTabs = Array.from(studioEl.querySelectorAll('.gm-mobile-tab'));

    const collapseSidebarBtn = document.getElementById('gm-sidebar-collapse-btn');
    const expandSidebarBtn = document.getElementById('gm-sidebar-expand-btn');

    const recentSection = document.getElementById('gm-recent-section');
    const recentToggleBtn = document.getElementById('gm-recent-toggle');
    const recentListEl = document.getElementById('gm-recent-list');

    const stageTitleEl = document.getElementById('gm-stage-title');
    const stageGenreEl = document.getElementById('gm-stage-genre');
    const reloadBtn = document.getElementById('gm-reload-btn');
    const stopBtn = document.getElementById('gm-stop-btn');
    const webFsBtn = document.getElementById('gm-web-fs-btn');
    const nativeFsBtn = document.getElementById('gm-native-fs-btn');

    const launchScreen = document.getElementById('gm-launch-screen');
    const launchGenre = document.getElementById('gm-launch-genre');
    const launchTitle = document.getElementById('gm-launch-title');
    const launchDesc = document.getElementById('gm-launch-desc');
    const launchControls = document.getElementById('gm-launch-controls');
    const launchControlsText = document.getElementById('gm-launch-controls-text');
    const startBtn = document.getElementById('gm-start-btn');

    const loadingOverlay = document.getElementById('gm-loading-overlay');
    const loadingTitle = document.getElementById('gm-loading-title');
    const loadingPct = document.getElementById('gm-loading-pct');
    const progressTrack = loadingOverlay?.querySelector('.gm-progress-track');
    const progressFill = document.getElementById('gm-progress-fill');
    const frameHost = document.getElementById('gm-frame-host');

    const gameMap = new Map(games.map((g) => [g.id, g]));
    const uiState = readJson(UI_KEY, { sidebarCollapsed: false, recentCollapsed: false });
    let recentIds = readJson(RECENT_KEY, []).filter((id) => gameMap.has(id));

    let currentGame = (recentIds[0] && gameMap.get(recentIds[0])) || games[0];
    let activeGenre = 'all';
    let activeIframe = null;
    let loadTimer = 0;
    let hideLoaderTimer = 0;

    // Dual fullscreen state
    let isWebFs = false;
    let fsPlaceholder = null;
    let fsOriginRect = null;
    let fsCloseTimer = 0;

    const rectToClipInset = (r) => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const top = Math.max(0, Math.round(r.top));
      const left = Math.max(0, Math.round(r.left));
      const right = Math.max(0, Math.round(vw - r.right));
      const bottom = Math.max(0, Math.round(vh - r.bottom));
      return `inset(${top}px ${right}px ${bottom}px ${left}px round 20px)`;
    };

    const setProgress = (pct) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      if (progressFill) progressFill.style.width = `${clamped}%`;
      if (loadingPct) loadingPct.textContent = `${clamped}%`;
      if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(clamped));
    };

    const clearLoaderTimers = () => {
      if (loadTimer) { clearInterval(loadTimer); loadTimer = 0; }
      if (hideLoaderTimer) { clearTimeout(hideLoaderTimer); hideLoaderTimer = 0; }
    };

    const unloadGame = () => {
      clearLoaderTimers();
      if (activeIframe) {
        activeIframe.src = 'about:blank';
        activeIframe.remove();
        activeIframe = null;
      }
      frameHost.replaceChildren();
      loadingOverlay.hidden = true;
      loadingOverlay.classList.remove('is-fading');
      launchScreen.hidden = false;
      reloadBtn.hidden = true;
      stopBtn.hidden = true;
    };

    const syncThemeToIframe = () => {
      if (!activeIframe || !activeIframe.contentWindow) return;
      const theme = document.documentElement.getAttribute('data-theme') || 'light';
      try {
        activeIframe.contentWindow.postMessage({ type: 'fs-theme', theme }, window.location.origin);
      } catch (e) {}
    };

    const recordRecent = (gameId) => {
      recentIds = [gameId, ...recentIds.filter((id) => id !== gameId)].slice(0, MAX_RECENT);
      saveJson(RECENT_KEY, recentIds);
      renderRecentList();
    };

    const startGame = () => {
      if (!currentGame) return;
      unloadGame();
      recordRecent(currentGame.id);

      launchScreen.hidden = true;
      reloadBtn.hidden = false;
      stopBtn.hidden = false;
      loadingOverlay.hidden = false;
      loadingOverlay.classList.remove('is-fading');
      loadingTitle.textContent = `正在加载 ${currentGame.title}…`;

      let progress = 12;
      setProgress(progress);

      loadTimer = setInterval(() => {
        progress += (86 - progress) * 0.24;
        setProgress(progress);
      }, 90);

      const iframe = document.createElement('iframe');
      iframe.className = 'gm-iframe';
      iframe.title = currentGame.title;
      iframe.setAttribute('allow', 'fullscreen; gamepad');
      const sep = currentGame.path.includes('?') ? '&' : '?';
      iframe.src = `${currentGame.path}${sep}embed=1`;

      iframe.addEventListener('load', () => {
        clearLoaderTimers();
        setProgress(100);
        syncThemeToIframe();
        hideLoaderTimer = setTimeout(() => {
          loadingOverlay.classList.add('is-fading');
          setTimeout(() => {
            loadingOverlay.hidden = true;
            loadingOverlay.classList.remove('is-fading');
            try { iframe.contentWindow?.focus(); } catch (e) {}
          }, 240);
        }, 160);
      }, { once: true });

      frameHost.appendChild(iframe);
      activeIframe = iframe;
    };

    const syncSelectionUI = () => {
      if (!currentGame) return;
      stageTitleEl.textContent = currentGame.title;
      stageGenreEl.textContent = currentGame.genre;
      launchGenre.textContent = currentGame.genre;
      launchTitle.textContent = currentGame.title;
      launchDesc.textContent = currentGame.desc;
      if (currentGame.controls) {
        launchControls.hidden = false;
        launchControlsText.textContent = currentGame.controls;
      } else {
        launchControls.hidden = true;
      }

      studioEl.querySelectorAll('.gm-game-row').forEach((row) => {
        const active = row.dataset.gameId === currentGame.id;
        row.classList.toggle('is-active', active);
        row.setAttribute('aria-selected', String(active));
      });
    };

    const selectGame = (gameId) => {
      const target = gameMap.get(gameId);
      if (!target) return;
      if (currentGame && currentGame.id === target.id && !activeIframe) {
        syncSelectionUI();
        return;
      }
      currentGame = target;
      // Always unload previous game and show the launch screen (never auto-load on select!)
      unloadGame();
      syncSelectionUI();

      if (window.innerWidth <= 860) {
        studioEl.dataset.mobileTab = 'stage';
        mobileTabs.forEach((t) => {
          const on = t.dataset.tab === 'stage';
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', String(on));
        });
      }
    };

    const renderRecentList = () => {
      if (!recentIds.length) {
        recentSection.hidden = true;
        recentListEl.replaceChildren();
        return;
      }
      recentSection.hidden = false;
      const frag = document.createDocumentFragment();
      recentIds.forEach((id, idx) => {
        const g = gameMap.get(id);
        if (!g) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `gm-game-row${currentGame && currentGame.id === g.id ? ' is-active' : ''}`;
        btn.dataset.gameId = g.id;
        btn.innerHTML = `
          <span class="gm-row-num" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>
          <span class="gm-row-meta">
            <strong class="gm-row-title"></strong>
            <span class="gm-row-desc"></span>
          </span>
          <span class="gm-row-genre"></span>
        `;
        btn.querySelector('.gm-row-title').textContent = g.title;
        btn.querySelector('.gm-row-desc').textContent = g.controls || g.desc;
        btn.querySelector('.gm-row-genre').textContent = g.genre;
        btn.addEventListener('click', () => selectGame(g.id));
        frag.appendChild(btn);
      });
      recentListEl.replaceChildren(frag);
    };

    /* ── Sidebar & Recent Accordion Controls ── */

    const applySidebarUI = () => {
      studioEl.classList.toggle('is-sidebar-collapsed', Boolean(uiState.sidebarCollapsed));
    };

    const applyRecentCollapsedUI = () => {
      const collapsed = Boolean(uiState.recentCollapsed);
      recentSection.classList.toggle('is-collapsed', collapsed);
      recentToggleBtn?.setAttribute('aria-expanded', String(!collapsed));
    };

    collapseSidebarBtn?.addEventListener('click', () => {
      uiState.sidebarCollapsed = true;
      saveJson(UI_KEY, uiState);
      applySidebarUI();
    }, { signal });

    expandSidebarBtn?.addEventListener('click', () => {
      uiState.sidebarCollapsed = false;
      saveJson(UI_KEY, uiState);
      applySidebarUI();
    }, { signal });

    recentToggleBtn?.addEventListener('click', () => {
      uiState.recentCollapsed = !uiState.recentCollapsed;
      saveJson(UI_KEY, uiState);
      applyRecentCollapsedUI();
    }, { signal });

    /* ── Filtering ── */

    const applyFilters = () => {
      const q = (searchInput?.value || '').trim().toLocaleLowerCase();
      let visible = 0;
      allRows.forEach((row) => {
        const g = gameMap.get(row.dataset.gameId);
        if (!g) return;
        const matchGenre = activeGenre === 'all' || g.genre === activeGenre;
        const hay = `${g.title} ${g.genre} ${g.desc} ${g.controls}`.toLocaleLowerCase();
        const matchQ = !q || hay.includes(q);
        const show = matchGenre && matchQ;
        row.hidden = !show;
        if (show) visible++;
      });
      if (countEl) {
        countEl.textContent = q || activeGenre !== 'all' ? `${visible} / ${games.length} 款` : `${games.length} 款`;
      }
    };

    searchInput?.addEventListener('input', applyFilters, { signal });
    genreBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeGenre = btn.dataset.genre || 'all';
        genreBtns.forEach((b) => {
          const on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', String(on));
        });
        applyFilters();
      }, { signal });
    });

    allRows.forEach((row) => {
      row.addEventListener('click', () => selectGame(row.dataset.gameId), { signal });
    });

    mobileTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const name = tab.dataset.tab;
        studioEl.dataset.mobileTab = name;
        mobileTabs.forEach((t) => {
          const on = t.dataset.tab === name;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', String(on));
        });
      }, { signal });
    });

    startBtn?.addEventListener('click', startGame, { signal });
    reloadBtn?.addEventListener('click', startGame, { signal });
    stopBtn?.addEventListener('click', unloadGame, { signal });

    /* ── Fullscreen Mode 1: Browser Viewport FLIP Animation ── */

    const finishExitWebFsNow = () => {
      if (fsCloseTimer) { clearTimeout(fsCloseTimer); fsCloseTimer = 0; }
      isWebFs = false;
      studioEl.classList.remove('is-web-fullscreen', 'is-fs-animating', 'is-fs-closing');
      stage.style.clipPath = '';
      document.body.classList.remove('gm-fullscreen-active', 'gm-fullscreen-lock');
      if (fsPlaceholder && fsPlaceholder.parentNode) {
        fsPlaceholder.parentNode.insertBefore(studioEl, fsPlaceholder);
        fsPlaceholder.remove();
        fsPlaceholder = null;
      }
      webFsBtn.setAttribute('aria-pressed', 'false');
      webFsBtn.title = '浏览器内全屏';
      webFsBtn.innerHTML = '<i class="fas fa-expand" aria-hidden="true"></i>';
    };

    const exitWebFullscreen = (immediate = false) => {
      if (!isWebFs) return;
      const reduceMotion = immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion || !fsOriginRect) {
        finishExitWebFsNow();
        return;
      }
      isWebFs = false;
      document.body.classList.remove('gm-fullscreen-active');
      document.body.classList.add('gm-fullscreen-lock');
      studioEl.classList.remove('is-fs-animating');
      studioEl.classList.add('is-fs-closing');
      stage.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
      void stage.offsetWidth;
      stage.style.clipPath = rectToClipInset(fsOriginRect);

      const onDone = (e) => {
        if (e && e.propertyName !== 'clip-path') return;
        stage.removeEventListener('transitionend', onDone);
        finishExitWebFsNow();
      };
      stage.addEventListener('transitionend', onDone);
      fsCloseTimer = setTimeout(finishExitWebFsNow, 370);
    };

    const enterWebFullscreen = () => {
      if (isWebFs) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      if (fsCloseTimer) finishExitWebFsNow();
      isWebFs = true;

      fsOriginRect = stage.getBoundingClientRect();
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!fsPlaceholder && studioEl.parentNode) {
        fsPlaceholder = document.createComment('gm-studio-portal');
        studioEl.parentNode.insertBefore(fsPlaceholder, studioEl);
        document.body.appendChild(studioEl);
      }

      studioEl.classList.add('is-web-fullscreen');
      webFsBtn.setAttribute('aria-pressed', 'true');
      webFsBtn.title = '退出浏览器全屏 (Esc)';
      webFsBtn.innerHTML = '<i class="fas fa-compress" aria-hidden="true"></i>';

      if (reduceMotion) {
        document.body.classList.add('gm-fullscreen-active');
      } else {
        document.body.classList.add('gm-fullscreen-lock');
        stage.style.clipPath = rectToClipInset(fsOriginRect);
        void stage.offsetWidth;
        studioEl.classList.add('is-fs-animating');
        requestAnimationFrame(() => {
          stage.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
        });
        const onEnterDone = (e) => {
          if (e && e.propertyName !== 'clip-path') return;
          stage.removeEventListener('transitionend', onEnterDone);
          if (!isWebFs) return;
          studioEl.classList.remove('is-fs-animating');
          stage.style.clipPath = '';
          document.body.classList.add('gm-fullscreen-active');
        };
        stage.addEventListener('transitionend', onEnterDone);
        setTimeout(() => {
          if (isWebFs) {
            studioEl.classList.remove('is-fs-animating');
            stage.style.clipPath = '';
            document.body.classList.add('gm-fullscreen-active');
          }
        }, 460);
      }
    };

    webFsBtn?.addEventListener('click', () => {
      if (isWebFs) exitWebFullscreen(false);
      else enterWebFullscreen();
    }, { signal });

    /* ── Fullscreen Mode 2: Native Monitor Fullscreen API ── */

    const syncNativeFsUI = () => {
      const isNative = document.fullscreenElement === stage;
      nativeFsBtn.setAttribute('aria-pressed', String(isNative));
      nativeFsBtn.title = isNative ? '退出显示器全屏 (Esc)' : '整个显示器全屏';
      nativeFsBtn.innerHTML = isNative
        ? '<i class="fas fa-down-left-and-up-right-to-center" aria-hidden="true"></i>'
        : '<i class="fas fa-up-right-and-down-left-from-center" aria-hidden="true"></i>';
    };

    nativeFsBtn?.addEventListener('click', async () => {
      if (document.fullscreenElement === stage) {
        try { await document.exitFullscreen(); } catch (e) {}
      } else {
        if (isWebFs) exitWebFullscreen(true);
        try {
          if (stage.requestFullscreen) await stage.requestFullscreen();
          else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
        } catch (e) {}
      }
    }, { signal });

    document.addEventListener('fullscreenchange', syncNativeFsUI, { signal });
    document.addEventListener('webkitfullscreenchange', syncNativeFsUI, { signal });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isWebFs) {
        exitWebFullscreen(false);
      }
    }, { signal });

    // Live sync theme changes on parent blog into running embedded game iframe
    const themeObs = new MutationObserver(syncThemeToIframe);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // Initial state
    studioEl.dataset.mobileTab = 'stage';
    applySidebarUI();
    applyRecentCollapsedUI();
    renderRecentList();
    syncSelectionUI();
    syncNativeFsUI();

    activeCleanup = () => {
      unloadGame();
      exitWebFullscreen(true);
      if (document.fullscreenElement === stage) {
        document.exitFullscreen().catch(() => {});
      }
      themeObs.disconnect();
      ac.abort();
    };
  };

  window.__fsInitGamesStudio = mountGamesStudio;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountGamesStudio, { once: true });
  } else {
    mountGamesStudio();
  }
})();
