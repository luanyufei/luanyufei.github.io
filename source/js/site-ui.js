(() => {
  'use strict';

  const THEME_KEY = 'fs-theme';
  const THEME_TTL_MS = 365 * 24 * 60 * 60 * 1000;
  let pageAbort = null;
  let searchEntriesCache = null;
  let searchLoadingPromise = null;
  let themeMediaBound = false;

  /* ── Theme Management (Synced with inline head script & Fee Admin) ── */

  const normalizeThemeMode = (value) =>
    value === 'light' || value === 'dark' || value === 'system' ? value : undefined;

  const getUrlThemeOverride = () => {
    try {
      const value = new URLSearchParams(window.location.search).get('theme');
      if (value === 'dark' || value === 'light') return value;
    } catch (error) {}
    return null;
  };

  const readThemeMode = () => {
    const urlOverride = getUrlThemeOverride();
    if (urlOverride) return urlOverride;

    try {
      const raw = localStorage.getItem(THEME_KEY);
      if (!raw) return 'system';
      const saved = JSON.parse(raw);
      if (!saved || Date.now() - (saved.t || 0) > THEME_TTL_MS) return 'system';
      return normalizeThemeMode(saved.v) || 'system';
    } catch (error) {
      return 'system';
    }
  };

  const saveThemeMode = (mode) => {
    try {
      localStorage.setItem(THEME_KEY, JSON.stringify({ v: mode, t: Date.now() }));
    } catch (error) {}
  };

  const getSystemTheme = () =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

  const resolveTheme = (mode) =>
    mode === 'light' || mode === 'dark' ? mode : getSystemTheme();

  const syncThemeColor = (actualTheme) => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', actualTheme === 'dark' ? '#121211' : '#faf9f5');
  };

  const updateThemeButton = (button, mode, actualTheme) => {
    if (!button) return;

    let svgIcon = '';
    let label = '跟随系统';
    let nextLabel = '浅色';

    if (mode === 'light') {
      label = '浅色';
      nextLabel = '深色';
      svgIcon =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
    } else if (mode === 'dark') {
      label = '深色';
      nextLabel = '跟随系统';
      svgIcon =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
    } else {
      label = `跟随系统 (${actualTheme === 'dark' ? '深色' : '浅色'})`;
      nextLabel = '浅色';
      svgIcon =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>';
    }

    button.dataset.themeMode = mode;
    button.dataset.theme = actualTheme;
    button.setAttribute('aria-label', `当前外观：${label}，点击切换为${nextLabel}模式`);
    button.setAttribute('title', `外观：${label}（点击切换为${nextLabel}）`);
    button.innerHTML = svgIcon;
  };

  const applyThemeMode = (mode, persist = false) => {
    const validMode = normalizeThemeMode(mode) || 'system';
    const actualTheme = resolveTheme(validMode);
    document.documentElement.dataset.theme = actualTheme;
    document.documentElement.setAttribute('data-theme', actualTheme);
    if (persist) saveThemeMode(validMode);
    syncThemeColor(actualTheme);
    updateThemeButton(document.querySelector('.site-theme-toggle'), validMode, actualTheme);
  };

  const getNextThemeMode = (currentMode) => {
    if (currentMode === 'system') return 'light';
    if (currentMode === 'light') return 'dark';
    return 'system';
  };

  /* ── Navigation & Inline Controls ── */

  const initNavAndTheme = () => {
    const nav = document.getElementById('nav');
    const menus = document.getElementById('menus');
    let currentMode = readThemeMode();

    if (nav && menus) {
      const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
      const shortcutHint = isMac ? '⌘K' : 'Ctrl K';

      // Reuse static .nav-actions rendered at build time (prevents horizontal jump on navigation)
      let actions = nav.querySelector('.nav-actions');
      if (!actions) {
        actions = document.createElement('div');
        actions.className = 'nav-actions';
        actions.innerHTML = `
          <button class="site-search-toggle" type="button" aria-label="搜索文章" title="搜索 (${shortcutHint} 或 /)">
            <i class="fas fa-search" aria-hidden="true"></i>
            <span class="search-trigger-label">搜索</span>
            <kbd>${shortcutHint}</kbd>
          </button>
          <button class="site-theme-toggle" type="button"></button>
          <button class="site-menu-toggle" type="button" aria-label="打开导航" title="导航" aria-expanded="false" aria-controls="menus">
            <i class="fas fa-bars" aria-hidden="true"></i>
          </button>
        `;
        nav.appendChild(actions);
      } else {
        const kbd = actions.querySelector('.site-search-toggle kbd');
        if (kbd) kbd.textContent = shortcutHint;
      }

      const themeButton = actions.querySelector('.site-theme-toggle');
      applyThemeMode(currentMode, false);
      themeButton.addEventListener('click', (event) => {
        const nextMode = getNextThemeMode(currentMode);
        const currentActual = resolveTheme(currentMode);
        const nextActual = resolveTheme(nextMode);
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const canRipple =
          !reduceMotion &&
          currentActual !== nextActual &&
          typeof document.startViewTransition === 'function';

        currentMode = nextMode;

        if (!canRipple) {
          applyThemeMode(currentMode, true);
          return;
        }

        const rect = themeButton.getBoundingClientRect();
        const x = event.clientX || rect.left + rect.width / 2;
        const y = event.clientY || rect.top + rect.height / 2;
        const endRadius = Math.hypot(
          Math.max(x, window.innerWidth - x),
          Math.max(y, window.innerHeight - y)
        );

        const transition = document.startViewTransition(() => {
          applyThemeMode(currentMode, true);
        });

        transition.ready.then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 460,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        }).catch(() => {});
      });

      const menuButton = actions.querySelector('.site-menu-toggle');
      const closeMobileMenu = (restoreFocus = false) => {
        if (!nav.classList.contains('menu-open')) return;
        nav.classList.remove('menu-open');
        menuButton.setAttribute('aria-expanded', 'false');
        menuButton.setAttribute('aria-label', '打开导航');
        menuButton.innerHTML = '<i class="fas fa-bars" aria-hidden="true"></i>';
        if (restoreFocus) menuButton.focus();
      };

      menuButton.addEventListener('click', () => {
        const isOpen = nav.classList.toggle('menu-open');
        menuButton.setAttribute('aria-expanded', String(isOpen));
        menuButton.setAttribute('aria-label', isOpen ? '关闭导航' : '打开导航');
        menuButton.innerHTML = `<i class="fas ${isOpen ? 'fa-times' : 'fa-bars'}" aria-hidden="true"></i>`;
      });

      menus.addEventListener('click', (event) => {
        if (event.target.closest('a')) closeMobileMenu(false);
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && nav.classList.contains('menu-open')) {
          closeMobileMenu(true);
        }
      }, { signal: pageAbort.signal });
      document.addEventListener('pointerdown', (event) => {
        if (nav.classList.contains('menu-open') && !nav.contains(event.target)) {
          closeMobileMenu(false);
        }
      }, { signal: pageAbort.signal });

      const articleMenu = menus.querySelector('.menus_item-article');
      const articleMenuTrigger = articleMenu?.querySelector(':scope > .site-page');
      const setArticleMenu = (isOpen) => {
        if (!articleMenu || !articleMenuTrigger) return;
        articleMenu.classList.toggle('dropdown-open', isOpen);
        articleMenuTrigger.setAttribute('aria-expanded', String(isOpen));
      };

      articleMenu?.addEventListener('pointerenter', () => setArticleMenu(true), { passive: true });
      articleMenu?.addEventListener('pointerleave', () => setArticleMenu(false), { passive: true });
      articleMenu?.addEventListener('focusin', () => setArticleMenu(true));
      articleMenu?.addEventListener('focusout', (event) => {
        if (!articleMenu.contains(event.relatedTarget)) setArticleMenu(false);
      });
      articleMenu?.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          setArticleMenu(false);
          articleMenuTrigger?.focus();
        }
      });

      const currentPath = window.location.pathname.replace(/\/$/, '') || '/';
      menus.querySelectorAll('a.site-page, a.menu-dropdown-link').forEach((link) => {
        const linkPath = new URL(link.href, window.location.origin).pathname.replace(/\/$/, '') || '/';
        if (linkPath === currentPath || (linkPath !== '/' && currentPath.startsWith(`${linkPath}/`))) {
          link.classList.add('is-active');
          link.setAttribute('aria-current', 'page');
          if (link.classList.contains('menu-dropdown-link')) {
            articleMenuTrigger?.classList.add('is-active');
          }
        }
      });

      const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 12);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true, signal: pageAbort.signal });

      // Homepage scroll-linked morph: big Hero "Fee Space" glides smoothly into top-left nav wordmark
      const wordmark = nav.querySelector('.site-wordmark');
      const heroTitle = document.body.classList.contains('is-home-page')
        ? document.getElementById('site-title')
        : null;

      if (wordmark && heroTitle) {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let morphRaf = 0;
        let deltaX = 0;
        let deltaY = 0;

        const measureMorph = () => {
          const prevW = wordmark.style.transform;
          const prevH = heroTitle.style.transform;
          wordmark.style.transform = 'none';
          heroTitle.style.transform = 'none';
          const wRect = wordmark.getBoundingClientRect();
          const hRect = heroTitle.getBoundingClientRect();
          deltaX = Math.max(-40, Math.min(260, hRect.left - wRect.left));
          deltaY = Math.max(12, Math.min(90, hRect.top + window.scrollY - wRect.top));
          wordmark.style.transform = prevW;
          heroTitle.style.transform = prevH;
        };

        const updateMorph = () => {
          morphRaf = 0;
          const y = window.scrollY;
          const raw = Math.min(1, Math.max(0, (y - 16) / 128));
          // Smooth cubic ease-out curve
          const ease = 1 - Math.pow(1 - raw, 3);

          nav.classList.toggle('is-wordmark-visible', raw > 0.35);

          if (reduceMotion) {
            wordmark.style.opacity = raw > 0.5 ? '1' : '0';
            wordmark.style.transform = 'none';
            heroTitle.style.opacity = raw > 0.5 ? '0' : '1';
            heroTitle.style.transform = 'none';
            return;
          }

          if (raw <= 0.005) {
            wordmark.style.opacity = '0';
            wordmark.style.transform = `translate3d(${deltaX.toFixed(1)}px, ${deltaY.toFixed(1)}px, 0) scale(1.38)`;
            heroTitle.style.opacity = '1';
            heroTitle.style.transform = 'none';
            return;
          }

          if (raw >= 0.995) {
            wordmark.style.opacity = '1';
            wordmark.style.transform = 'translate3d(0, 0, 0) scale(1)';
            heroTitle.style.opacity = '0';
            heroTitle.style.transform = `translate3d(${(-deltaX * 0.25).toFixed(1)}px, -10px, 0) scale(0.84)`;
            return;
          }

          const wordOpacity = Math.min(1, Math.max(0, (raw - 0.28) / 0.62));
          const heroOpacity = Math.min(1, Math.max(0, 1 - raw / 0.72));
          const tx = deltaX * (1 - ease);
          const ty = deltaY * (1 - ease);
          const wScale = 1 + 0.38 * (1 - ease);

          wordmark.style.opacity = wordOpacity.toFixed(3);
          wordmark.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${wScale.toFixed(3)})`;

          heroTitle.style.opacity = heroOpacity.toFixed(3);
          heroTitle.style.transform = `translate3d(${(-deltaX * 0.25 * ease).toFixed(1)}px, ${(-10 * ease).toFixed(1)}px, 0) scale(${(1 - 0.16 * ease).toFixed(3)})`;
        };

        const scheduleMorph = () => {
          if (!morphRaf) morphRaf = requestAnimationFrame(updateMorph);
        };

        measureMorph();
        updateMorph();
        window.addEventListener('scroll', scheduleMorph, { passive: true, signal: pageAbort.signal });
        window.addEventListener('resize', () => {
          measureMorph();
          updateMorph();
        }, { passive: true, signal: pageAbort.signal });
      }

      // Exact sub-pixel centered gliding nav pill (zero jump on load/click)
      const menuList = menus.querySelector('.menus_items');
      const topLinks = menuList ? Array.from(menuList.querySelectorAll(':scope > .menus_item > .site-page:not(.nav-event-link)')) : [];
      const eventLink = menuList?.querySelector(':scope > .menus_item > .site-page.nav-event-link');
      if (menuList && topLinks.length && window.matchMedia('(hover: hover)').matches) {
        const pill = document.createElement('span');
        pill.className = 'fs-nav-pill no-transition';
        pill.setAttribute('aria-hidden', 'true');
        menuList.prepend(pill);

        const activeLink = topLinks.find((el) => el.classList.contains('is-active')) || null;
        const movePill = (target, instant = false) => {
          if (!target || window.innerWidth <= 860) {
            pill.classList.remove('is-visible');
            return;
          }
          if (instant) pill.classList.add('no-transition');
          const parentRect = menuList.getBoundingClientRect();
          const rect = target.getBoundingClientRect();
          pill.style.width = `${rect.width}px`;
          pill.style.height = `${rect.height}px`;
          pill.style.transform = `translate3d(${rect.left - parentRect.left}px, ${rect.top - parentRect.top}px, 0)`;
          pill.classList.add('is-visible');
          if (instant) {
            void pill.offsetWidth;
            pill.classList.remove('no-transition');
          }
        };

        topLinks.forEach((link) => {
          link.addEventListener('pointerenter', () => movePill(link, false), { passive: true });
          link.addEventListener('focus', () => movePill(link, false));
        });
        eventLink?.addEventListener('pointerenter', () => {
          if (activeLink) movePill(activeLink, false);
          else pill.classList.remove('is-visible');
        }, { passive: true });
        menuList.addEventListener('pointerleave', () => {
          if (activeLink) movePill(activeLink, false);
          else pill.classList.remove('is-visible');
        }, { passive: true });

        if (activeLink) {
          movePill(activeLink, true);
          window.addEventListener('resize', () => movePill(activeLink, true), { passive: true, signal: pageAbort.signal });
        } else {
          pill.classList.remove('no-transition');
        }
      }
    } else {
      applyThemeMode(currentMode, false);
    }

    if (!themeMediaBound) {
      themeMediaBound = true;
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (readThemeMode() === 'system' && !getUrlThemeOverride()) {
          applyThemeMode('system');
        }
      });
    }
  };

  /* ── Reusable Sliding Pill Helper for Segmented Controls ── */

  const attachPillSlider = (container, itemSelector) => {
    if (!container) return () => {};
    const slider = document.createElement('span');
    slider.className = 'fs-pill-slider';
    slider.setAttribute('aria-hidden', 'true');
    container.prepend(slider);

    const sync = (activeEl) => {
      const target = activeEl || container.querySelector(`${itemSelector}.is-active`);
      if (!target) return;
      slider.style.width = `${target.offsetWidth}px`;
      slider.style.transform = `translate3d(${target.offsetLeft}px, 0, 0)`;
    };

    window.requestAnimationFrame(() => sync());
    window.addEventListener('resize', () => sync(), { passive: true });
    return sync;
  };

  /* ── Homepage Instant Category Filter Bar ── */

  const initHomeCategoryBar = () => {
    const bar = document.getElementById('fs-category-bar');
    const items = Array.from(document.querySelectorAll('#recent-posts .recent-post-item'));
    if (!bar || !items.length) return;

    const counts = new Map();
    items.forEach((item) => {
      const cats = Array.from(item.querySelectorAll('.article-meta__categories'))
        .map((el) => el.textContent.trim())
        .filter(Boolean);
      item.dataset.fsCategories = cats.join('|');
      cats.forEach((cat) => counts.set(cat, (counts.get(cat) || 0) + 1));
    });

    if (counts.size < 2) {
      bar.remove();
      return;
    }

    const categories = [['__all__', '全部', items.length]];
    Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, count]) => categories.push([name, name, count]));

    const frag = document.createDocumentFragment();
    categories.forEach(([key, label, count], idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fs-cat-btn${idx === 0 ? ' is-active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(idx === 0));
      btn.dataset.category = key;
      btn.innerHTML = `<span>${label}</span><small>${count}</small>`;
      frag.appendChild(btn);
    });
    bar.appendChild(frag);

    const syncSlider = attachPillSlider(bar, '.fs-cat-btn');

    bar.addEventListener('click', (event) => {
      const btn = event.target.closest('.fs-cat-btn');
      if (!btn) return;
      const target = btn.dataset.category;

      bar.querySelectorAll('.fs-cat-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      syncSlider(btn);

      document.querySelector('#recent-posts .fs-list-hover-plate')?.classList.remove('is-visible');
      const grid = document.querySelector('#recent-posts .recent-post-items');
      if (grid) grid.classList.toggle('is-filtered', target !== '__all__');

      let visibleIndex = 0;
      items.forEach((item) => {
        const cats = (item.dataset.fsCategories || '').split('|').filter(Boolean);
        const visible = target === '__all__' || cats.includes(target);
        item.classList.toggle('is-filtered-out', !visible);
        item.classList.remove('is-filter-enter');
        if (visible) {
          void item.offsetWidth;
          item.style.animationDelay = `${Math.min(visibleIndex * 28, 160)}ms`;
          item.classList.add('is-filter-enter');
          visibleIndex++;
        }
      });
    });
  };

  /* ── Games Page Genre Filter ── */

  const initGamesFilter = () => {
    const filterBar = document.querySelector('.games-filters');
    const cards = Array.from(document.querySelectorAll('.game-card[data-genre]'));
    if (!filterBar || !cards.length) return;

    const syncSlider = attachPillSlider(filterBar, '.games-filter-btn');

    filterBar.addEventListener('click', (event) => {
      const btn = event.target.closest('.games-filter-btn');
      if (!btn) return;
      const genre = btn.dataset.genre || 'all';

      filterBar.querySelectorAll('.games-filter-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      syncSlider(btn);

      cards.forEach((card) => {
        const match = genre === 'all' || card.dataset.genre === genre;
        card.classList.toggle('is-hidden', !match);
      });
    });
  };

  /* ── Shared Gliding List Hover Plate (Archives) ── */

  const initGlidingListHover = () => {
    if (!window.matchMedia('(hover: hover)').matches) return;

    const container = document.querySelector('#archive .article-sort');
    const itemSel = '.article-sort-item.no-article-cover';
    if (!container) return;

    const plate = document.createElement('div');
    plate.className = 'fs-list-hover-plate';
    plate.setAttribute('aria-hidden', 'true');
    container.prepend(plate);
    container.classList.add('has-hover-plate');

    const moveTo = (item) => {
      const cRect = container.getBoundingClientRect();
      const iRect = item.getBoundingClientRect();
      plate.style.height = `${iRect.height}px`;
      plate.style.transform = `translate3d(0, ${iRect.top - cRect.top}px, 0)`;
      plate.classList.add('is-visible');
    };

    container.addEventListener('pointermove', (e) => {
      const item = e.target.closest(itemSel);
      if (item && container.contains(item)) moveTo(item);
    }, { passive: true });

    container.addEventListener('pointerleave', () => {
      plate.classList.remove('is-visible');
    }, { passive: true });
  };

  /* ── Subtle Card Pointer Sheen & Scroll Reveal ── */

  const initCardCraft = () => {
    const sheenTargets = document.querySelectorAll(
      '#recent-posts .recent-post-item, .project-showcase-card, .game-card, .flink-list-item a, #pagination.pagination-post .pagination-related'
    );

    if (window.matchMedia('(hover: hover)').matches) {
      sheenTargets.forEach((card) => {
        card.addEventListener('pointermove', (e) => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${(e.clientX - rect.left).toFixed(1)}px`);
          card.style.setProperty('--my', `${(e.clientY - rect.top).toFixed(1)}px`);
        }, { passive: true });
      });
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      return;
    }

    const revealTargets = Array.from(
      document.querySelectorAll('.project-showcase-card, .game-card, .shuoshuo-item, .resume-section-card')
    );
    if (!revealTargets.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    revealTargets.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) return;
      el.classList.add('fs-reveal');
      el.style.transitionDelay = `${Math.min((idx % 4) * 45, 135)}ms`;
      io.observe(el);
    });
  };

  /* ── Command-Palette Search (⌘K / Ctrl+K / /) ── */

  const stripHtml = (html) => {
    if (!html) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
  };

  const initSearch = () => {
    const box = document.getElementById('nav-search-box');
    const toggle = box?.querySelector('.site-search-toggle');
    const input = document.getElementById('nav-search-input');
    const clearBtn = box?.querySelector('.nav-search-clear');
    const popover = document.getElementById('nav-search-popover');
    const results = document.getElementById('nav-search-results');
    const shortcuts = document.getElementById('nav-search-shortcuts');
    const status = popover?.querySelector('.search-status');
    if (!box || !toggle || !input || !popover || !results || !shortcuts || !status) return;

    const { signal } = pageAbort;
    let debounceTimer = null;
    let isComposing = false;
    let selectedIndex = -1;

    const loadEntries = () => {
      if (searchEntriesCache) return Promise.resolve(searchEntriesCache);
      if (searchLoadingPromise) return searchLoadingPromise;

      status.textContent = '正在读取索引…';
      searchLoadingPromise = fetch('/search.xml')
        .then((response) => {
          if (!response.ok) throw new Error(`Search index failed: ${response.status}`);
          return response.text();
        })
        .then((xmlText) => {
          const xml = new DOMParser().parseFromString(xmlText, 'text/xml');
          if (xml.querySelector('parsererror')) throw new Error('XML parse error');
          searchEntriesCache = Array.from(xml.querySelectorAll('entry')).map((entry) => ({
            title: entry.querySelector('title')?.textContent?.trim() || '未命名',
            url: entry.querySelector('url')?.textContent?.trim() || '/',
            content: stripHtml(entry.querySelector('content')?.textContent || ''),
          }));
          status.textContent = '';
          return searchEntriesCache;
        })
        .catch(() => {
          status.textContent = '搜索索引暂时不可用';
          searchLoadingPromise = null;
          return [];
        });

      return searchLoadingPromise;
    };

    const highlightMatches = (text, terms) => {
      if (!terms || !terms.length) return document.createTextNode(text);
      const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean).join('|');
      if (!escaped) return document.createTextNode(text);
      const regex = new RegExp(`(${escaped})`, 'gi');
      const frag = document.createDocumentFragment();
      text.split(regex).forEach((part) => {
        if (!part) return;
        if (terms.some((t) => t.toLowerCase() === part.toLowerCase())) {
          const mark = document.createElement('mark');
          mark.className = 'search-highlight';
          mark.textContent = part;
          frag.appendChild(mark);
        } else {
          frag.appendChild(document.createTextNode(part));
        }
      });
      return frag;
    };

    const updateSelection = (newIndex) => {
      const items = Array.from(results.querySelectorAll('a'));
      if (!items.length) {
        selectedIndex = -1;
        return;
      }
      if (newIndex < 0) newIndex = items.length - 1;
      if (newIndex >= items.length) newIndex = 0;
      selectedIndex = newIndex;
      items.forEach((item, idx) => {
        const isSel = idx === selectedIndex;
        item.classList.toggle('is-selected', isSel);
        item.setAttribute('aria-selected', String(isSel));
        if (isSel) {
          input.setAttribute('aria-activedescendant', item.id);
          item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    };

    const renderResults = (query) => {
      const normalizedQuery = query.trim().toLocaleLowerCase();
      results.replaceChildren();
      selectedIndex = -1;

      if (!normalizedQuery) {
        status.textContent = '快捷跳转';
        shortcuts.hidden = false;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        return;
      }

      shortcuts.hidden = true;
      if (!searchEntriesCache) return;

      const terms = normalizedQuery.split(/\s+/).filter(Boolean);
      const matches = searchEntriesCache
        .filter((entry) => {
          const haystack = `${entry.title} ${entry.content}`.toLocaleLowerCase();
          return terms.every((term) => haystack.includes(term));
        })
        .slice(0, 8);

      status.textContent = matches.length ? `找到 ${matches.length} 条结果 · 回车直达首条` : '没有找到相关内容';
      input.setAttribute('aria-expanded', String(matches.length > 0));
      input.removeAttribute('aria-activedescendant');

      matches.forEach((entry, index) => {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.id = `nav-search-result-${index}`;
        link.setAttribute('role', 'option');
        link.setAttribute('aria-selected', 'false');
        link.href = entry.url;

        const number = document.createElement('span');
        number.className = 'search-result-number';
        number.textContent = String(index + 1).padStart(2, '0');

        const copy = document.createElement('span');
        copy.className = 'search-result-copy';

        const title = document.createElement('strong');
        title.appendChild(highlightMatches(entry.title, terms));

        const excerpt = document.createElement('small');
        const contentLower = entry.content.toLocaleLowerCase();
        const firstHit = terms.reduce((min, term) => {
          const pos = contentLower.indexOf(term);
          return pos !== -1 && (min === -1 || pos < min) ? pos : min;
        }, -1);

        let snippet = '';
        if (firstHit !== -1) {
          const start = Math.max(0, firstHit - 32);
          const end = Math.min(entry.content.length, firstHit + 56);
          snippet = (start > 0 ? '…' : '') + entry.content.slice(start, end).trim() + (end < entry.content.length ? '…' : '');
        } else {
          snippet = entry.content.slice(0, 86).trim() + (entry.content.length > 86 ? '…' : '');
        }

        excerpt.appendChild(highlightMatches(snippet, terms));
        copy.append(title, excerpt);
        link.append(number, copy);
        item.appendChild(link);
        results.appendChild(item);
      });
    };

    const scheduleRender = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => renderResults(input.value), 110);
    };

    const openSearch = () => {
      if (box.classList.contains('is-open')) {
        input.focus();
        return;
      }
      box.classList.add('is-open');
      popover.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      document.documentElement.classList.add('search-open');
      renderResults(input.value);
      loadEntries().then(() => {
        if (input.value.trim()) renderResults(input.value);
      });
      requestAnimationFrame(() => input.focus());
    };

    const closeSearch = (restoreFocus = false) => {
      if (!box.classList.contains('is-open')) return;
      box.classList.remove('is-open');
      popover.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      document.documentElement.classList.remove('search-open');
      if (restoreFocus) toggle.focus();
    };

    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      openSearch();
    }, { signal });

    clearBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (input.value) {
        input.value = '';
        renderResults('');
        input.focus();
      } else {
        closeSearch(true);
      }
    }, { signal });

    popover.addEventListener('click', (e) => {
      if (e.target.closest('a')) closeSearch(false);
    }, { signal });

    document.addEventListener('pointerdown', (e) => {
      if (box.classList.contains('is-open') && !box.contains(e.target)) {
        closeSearch(false);
      }
    }, { signal });

    input.addEventListener('compositionstart', () => { isComposing = true; }, { signal });
    input.addEventListener('compositionend', () => {
      isComposing = false;
      scheduleRender();
    }, { signal });
    input.addEventListener('input', () => {
      if (!isComposing) scheduleRender();
    }, { signal });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSearch(true);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        updateSelection(selectedIndex + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        updateSelection(selectedIndex - 1);
      } else if (event.key === 'Enter') {
        if (isComposing) return;
        event.preventDefault();
        if (debounceTimer) {
          clearTimeout(debounceTimer);
          renderResults(input.value);
        }
        const items = results.querySelectorAll('a');
        const targetLink = selectedIndex >= 0 && items[selectedIndex] ? items[selectedIndex] : items[0];
        if (targetLink) {
          closeSearch(false);
          targetLink.click();
        }
      }
    }, { signal });

    document.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (box.classList.contains('is-open')) closeSearch(true);
        else openSearch();
        return;
      }
      const target = event.target;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;
      if (event.key === '/' && !isTyping && !box.classList.contains('is-open')) {
        event.preventDefault();
        openSearch();
      }
    }, { signal });
  };

  /* ── Reading Progress Hairline ── */

  const initReadingProgress = () => {
    const article = document.getElementById('article-container');
    const post = document.getElementById('post');
    if (!article || !post) return;

    const progress = document.createElement('div');
    progress.className = 'reading-progress';
    progress.setAttribute('aria-hidden', 'true');
    document.body.appendChild(progress);

    let scheduled = false;
    const update = () => {
      const postTop = post.getBoundingClientRect().top + window.scrollY;
      const distance = post.offsetHeight - window.innerHeight * 0.35;
      const value = distance > 0 ? Math.min(1, Math.max(0, (window.scrollY - postTop) / distance)) : 1;
      progress.style.transform = `scaleX(${value})`;
      scheduled = false;
    };

    window.addEventListener('scroll', () => {
      if (!scheduled) {
        scheduled = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true, signal: pageAbort.signal });
    window.addEventListener('resize', update, { passive: true, signal: pageAbort.signal });
    update();
  };

  /* ── TOC Collapsing, Boundary Auto-Scroll & Mobile Drawer ── */

  const initTocCollapsing = () => {
    const toc = document.querySelector('#card-toc .toc-content');
    if (!toc) return;

    const originalScrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    if (originalScrollTop) {
      Object.defineProperty(toc, 'scrollTop', {
        get() {
          return originalScrollTop.get.call(this);
        },
        set(val) {
          const active = toc.querySelector('.toc-link.active');
          const sidebarHeight = toc.clientHeight;
          if (!active || sidebarHeight <= 0) {
            originalScrollTop.set.call(this, val);
            return val;
          }
          const currentScroll = originalScrollTop.get.call(this);
          const tocRect = toc.getBoundingClientRect();
          const activeRect = active.getBoundingClientRect();
          const relTop = activeRect.top - tocRect.top;
          const relBottom = relTop + activeRect.height;
          const buffer = 36;
          if (relTop < buffer) {
            originalScrollTop.set.call(this, Math.max(0, currentScroll + relTop - buffer));
          } else if (relBottom > sidebarHeight - buffer) {
            originalScrollTop.set.call(this, currentScroll + relBottom - sidebarHeight + buffer);
          }
          return val;
        },
        configurable: true,
      });
    }

    toc.classList.add('is-expand', 'is-user-collapsible');

    toc.querySelectorAll('.toc-item').forEach((item, index) => {
      const child = Array.from(item.children).find((el) => el.classList?.contains('toc-child'));
      const link = Array.from(item.children).find((el) => el.classList?.contains('toc-link'));
      if (!child || !link) return;

      const childId = child.id || `toc-branch-${index + 1}`;
      child.id = childId;
      item.classList.add('has-children');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toc-branch-toggle';
      button.setAttribute('aria-expanded', 'true');
      button.setAttribute('aria-controls', childId);
      button.setAttribute('aria-label', `收起 ${link.textContent.trim()}`);
      button.setAttribute('title', '收起下级目录');

      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const isCollapsed = item.classList.toggle('is-collapsed');
        button.setAttribute('aria-expanded', String(!isCollapsed));
        button.setAttribute('aria-label', `${isCollapsed ? '展开' : '收起'} ${link.textContent.trim()}`);
      });

      item.insertBefore(button, link.nextSibling);
    });

    const cardToc = document.getElementById('card-toc');
    if (!cardToc) return;

    // Gliding straight 2px vertical rail indicator (zero curved border)
    const railIndicator = document.createElement('div');
    railIndicator.className = 'fs-toc-rail-indicator';
    railIndicator.setAttribute('aria-hidden', 'true');
    cardToc.appendChild(railIndicator);

    const syncTocRail = () => {
      if (window.innerWidth <= 860) {
        railIndicator.classList.remove('is-visible');
        return;
      }
      const active = toc.querySelector('.toc-link.active');
      if (!active) {
        railIndicator.classList.remove('is-visible');
        return;
      }
      const cardRect = cardToc.getBoundingClientRect();
      const tocRect = toc.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      if (activeRect.height <= 0 || activeRect.bottom < tocRect.top || activeRect.top > tocRect.bottom) {
        railIndicator.classList.remove('is-visible');
        return;
      }
      const pad = 4;
      const top = activeRect.top - cardRect.top + pad;
      const height = Math.max(12, activeRect.height - pad * 2);
      railIndicator.style.height = `${height}px`;
      railIndicator.style.transform = `translate3d(0, ${top}px, 0)`;
      railIndicator.classList.add('is-visible');
    };

    const tocObserver = new MutationObserver(() => window.requestAnimationFrame(syncTocRail));
    tocObserver.observe(toc, { attributes: true, subtree: true, attributeFilter: ['class'] });
    pageAbort.signal.addEventListener('abort', () => tocObserver.disconnect(), { once: true });
    toc.addEventListener('scroll', () => window.requestAnimationFrame(syncTocRail), { passive: true, signal: pageAbort.signal });
    window.addEventListener('resize', () => window.requestAnimationFrame(syncTocRail), { passive: true, signal: pageAbort.signal });
    window.requestAnimationFrame(syncTocRail);

    // Lightweight TOC scroll-spy (keeps active heading synced even after PJAX navigation)
    const tocLinks = Array.from(toc.querySelectorAll('.toc-link'));
    const headings = tocLinks
      .map((l) => {
        const href = l.getAttribute('href');
        if (!href || !href.startsWith('#')) return null;
        const el = document.getElementById(decodeURIComponent(href.slice(1)));
        return el ? { link: l, el } : null;
      })
      .filter(Boolean);

    if (headings.length) {
      let spyRaf = 0;
      const updateActiveHeading = () => {
        spyRaf = 0;
        const offset = 110;
        let current = headings[0];
        for (let i = 0; i < headings.length; i++) {
          if (headings[i].el.getBoundingClientRect().top <= offset) current = headings[i];
          else break;
        }
        if (current && !current.link.classList.contains('active')) {
          tocLinks.forEach((l) => l.classList.remove('active'));
          current.link.classList.add('active');
        }
      };
      window.addEventListener('scroll', () => {
        if (!spyRaf) spyRaf = requestAnimationFrame(updateActiveHeading);
      }, { passive: true, signal: pageAbort.signal });
      updateActiveHeading();
    }

    const originalParent = cardToc.parentNode;
    const originalNextSibling = cardToc.nextSibling;
    let isBodyMounted = false;
    const syncTocMount = () => {
      if (window.innerWidth <= 860) {
        if (!isBodyMounted) {
          document.body.appendChild(cardToc);
          isBodyMounted = true;
        }
      } else if (isBodyMounted && originalParent) {
        originalParent.insertBefore(cardToc, originalNextSibling);
        isBodyMounted = false;
      }
    };

    let mobileTocToggle = document.querySelector('.site-toc-toggle');
    if (!mobileTocToggle) {
      mobileTocToggle = document.createElement('button');
      mobileTocToggle.type = 'button';
      mobileTocToggle.className = 'site-toc-toggle';
      mobileTocToggle.setAttribute('aria-label', '打开目录');
      mobileTocToggle.setAttribute('aria-expanded', 'false');
      mobileTocToggle.setAttribute('aria-controls', 'card-toc');
      mobileTocToggle.setAttribute('title', '文章目录');
      mobileTocToggle.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>';
      document.body.appendChild(mobileTocToggle);
    }

    let backdrop = document.querySelector('.mobile-toc-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'mobile-toc-backdrop';
      document.body.appendChild(backdrop);
    }

    const closeMobileToc = (restoreFocus = false) => {
      if (!cardToc.classList.contains('open')) return;
      cardToc.classList.remove('open');
      backdrop.classList.remove('show');
      mobileTocToggle.setAttribute('aria-expanded', 'false');
      cardToc.removeAttribute('role');
      cardToc.removeAttribute('aria-modal');
      if (restoreFocus) mobileTocToggle.focus();
    };

    const headline = cardToc.querySelector('.item-headline');
    if (headline && !headline.querySelector('.mobile-toc-close-btn')) {
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'mobile-toc-close-btn';
      closeBtn.innerHTML =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      closeBtn.setAttribute('aria-label', '关闭目录');
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMobileToc(true);
      });
      headline.appendChild(closeBtn);
    }

    mobileTocToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      syncTocMount();
      const isOpen = cardToc.classList.toggle('open');
      backdrop.classList.toggle('show', isOpen);
      mobileTocToggle.setAttribute('aria-expanded', String(isOpen));
      if (isOpen) {
        cardToc.setAttribute('role', 'dialog');
        cardToc.setAttribute('aria-modal', 'true');
      } else {
        cardToc.removeAttribute('role');
        cardToc.removeAttribute('aria-modal');
      }
    });

    backdrop.addEventListener('click', () => closeMobileToc(true));
    window.addEventListener('resize', () => {
      syncTocMount();
      if (window.innerWidth > 860) closeMobileToc(false);
    }, { passive: true });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && cardToc.classList.contains('open')) closeMobileToc(true);
    });

    cardToc.addEventListener('click', (e) => {
      const link = e.target.closest('.toc-link');
      if (!link) return;

      const href = link.getAttribute('href');
      if (href && href.startsWith('#')) {
        const targetId = decodeURIComponent(href.slice(1));
        const targetElement = document.getElementById(targetId);
        if (targetElement) {
          e.preventDefault();
          e.stopPropagation();
          const nav = document.getElementById('nav');
          const navHeight = nav ? nav.offsetHeight : 64;
          const targetTop = targetElement.getBoundingClientRect().top + window.scrollY - (navHeight + 14);
          const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          window.scrollTo({
            top: Math.max(0, targetTop),
            behavior: reduceMotion ? 'auto' : 'smooth',
          });
          cardToc.querySelectorAll('.toc-link').forEach((l) => l.classList.remove('active'));
          link.classList.add('active');
          if (history.replaceState) history.replaceState(null, '', href);
        }
      }

      if (window.innerWidth <= 860) {
        setTimeout(() => closeMobileToc(false), 120);
      }
    });
  };

  /* ── Trend Xiaohongshu-Style Adaptive Masonry Waterfall (4 → 3 → 2 → 1) ── */

  const initTrendPage = () => {
    const trendPage = document.querySelector('#body-wrap.type-shuoshuo');
    const container = trendPage?.querySelector('#article-container');
    if (!trendPage || !container) return;

    const items = Array.from(container.querySelectorAll(':scope > .shuoshuo-item'));
    if (!items.length) {
      container.innerHTML = `
        <section class="trend-empty">
          <h2>还没有动态</h2>
          <p>短想法和随手记录会留在这里。</p>
        </section>
      `;
      return;
    }

    // Hoist the first image of each note to a clean Xiaohongshu-style top cover
    items.forEach((item) => {
      const inner = item.querySelector(':scope > .container');
      const content = item.querySelector('.shuoshuo-content');
      if (!inner || !content) return;
      const firstFig = content.querySelector('figure');
      const firstImg = firstFig ? firstFig.querySelector('img') : content.querySelector('img');
      if (!firstImg) return;

      const cover = document.createElement('div');
      cover.className = 'shuoshuo-cover';
      cover.appendChild(firstImg);
      inner.prepend(cover);
      if (firstFig && !firstFig.textContent.trim()) firstFig.remove();
      else if (firstFig) firstFig.remove();

      // Clean trailing <br> left after hoisting the image
      content.querySelectorAll('p').forEach((p) => {
        p.innerHTML = p.innerHTML.replace(/(<br\s*\/?>\s*)+$/gi, '').trim();
        if (!p.innerHTML.trim()) p.remove();
      });
    });

    const getColumnCount = (width) => {
      let maxCols = 1;
      if (width >= 1180) maxCols = 4;
      else if (width >= 880) maxCols = 3;
      else if (width >= 560) maxCols = 2;
      // Avoid empty trailing columns when item count is small (e.g., 2 items => 2 balanced columns)
      return Math.max(1, Math.min(maxCols, items.length));
    };

    const grid = document.createElement('div');
    grid.className = 'fs-masonry-grid';
    container.innerHTML = '';
    container.appendChild(grid);
    container.classList.add('is-masonry-ready');

    let currentCols = 0;

    const layout = (force = false) => {
      const width = container.clientWidth || window.innerWidth;
      const cols = getColumnCount(width);
      if (!force && cols === currentCols) return;
      currentCols = cols;

      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      // When items < 4 on wide screens, cap max width gracefully so 2-card masonry stays balanced & centered
      if (cols === 2 && width >= 1000) {
        grid.style.maxWidth = '860px';
      } else if (cols === 3 && width >= 1200) {
        grid.style.maxWidth = '1120px';
      } else {
        grid.style.maxWidth = '100%';
      }

      const colEls = [];
      const colHeights = [];
      grid.innerHTML = '';
      for (let i = 0; i < cols; i++) {
        const col = document.createElement('div');
        col.className = 'fs-masonry-col';
        grid.appendChild(col);
        colEls.push(col);
        colHeights.push(0);
      }

      // Distribute chronologically left-to-right into shortest column (true Xiaohongshu flow)
      items.forEach((item, idx) => {
        let targetCol = idx < cols ? idx : 0;
        if (idx >= cols) {
          let minH = colHeights[0];
          for (let c = 1; c < cols; c++) {
            if (colHeights[c] < minH) {
              minH = colHeights[c];
              targetCol = c;
            }
          }
        }
        colEls[targetCol].appendChild(item);
        colHeights[targetCol] += item.offsetHeight || 240;
      });
    };

    layout(true);

    // Re-balance after cover images finish decoding
    items.forEach((item) => {
      item.querySelectorAll('img').forEach((img) => {
        if (!img.complete) {
          img.addEventListener('load', () => layout(true), { once: true });
        }
      });
    });

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => layout(false), 120);
    }, { passive: true });
  };

  /* ── Custom Lightweight Image Lightbox ── */

  const initLightbox = () => {
    let overlay = null;
    let viewImg = null;
    let state = null;
    let activePointerId = null;
    let closeTimer = 0;
    let lastTriggerEl = null;

    const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const applyTransform = (withTransition = false) => {
      if (!viewImg || !state) return;
      viewImg.style.transition =
        withTransition && !reduceMotion() ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      viewImg.style.transform = `translate3d(${state.x}px, ${state.y}px, 0) rotate(${state.r}deg) scale(${state.s})`;
    };

    const open = (srcImg) => {
      if (overlay) return;
      const src = srcImg.dataset.lazySrc || srcImg.src;
      if (!src || src.startsWith('data:')) return;

      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = 0;
        document.querySelectorAll('.fs-custom-lightbox.is-closing').forEach((el) => el.remove());
      }

      lastTriggerEl = srcImg;
      state = { x: 0, y: 0, r: 0, s: reduceMotion() ? 1.0 : 0.92 };

      overlay = document.createElement('div');
      overlay.className = 'fs-custom-lightbox';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', srcImg.alt ? `图片预览：${srcImg.alt}` : '图片预览');
      overlay.tabIndex = -1;

      viewImg = document.createElement('img');
      viewImg.className = 'fs-custom-lightbox-img';
      viewImg.src = src;
      viewImg.alt = srcImg.alt || '';
      viewImg.draggable = false;

      overlay.appendChild(viewImg);
      document.body.appendChild(overlay);
      document.body.classList.add('fs-lightbox-active');
      applyTransform(false);

      void overlay.offsetWidth;
      requestAnimationFrame(() => {
        if (!overlay) return;
        overlay.classList.add('is-open');
        state.s = 1.0;
        applyTransform(true);
        overlay.focus({ preventScroll: true });
      });

      setTimeout(() => {
        if (viewImg) viewImg.style.transition = 'none';
      }, 260);

      overlay.addEventListener('contextmenu', handleContextMenu);
      overlay.addEventListener('pointerdown', handlePointerDown);
      overlay.addEventListener('pointermove', handlePointerMove);
      overlay.addEventListener('pointerup', handlePointerUp);
      overlay.addEventListener('pointercancel', handlePointerUp);
      overlay.addEventListener('touchstart', handleTouchStart, { passive: false });
      overlay.addEventListener('touchmove', handleTouchMove, { passive: false });
      overlay.addEventListener('touchend', handleTouchEnd, { passive: false });
      overlay.addEventListener('wheel', handleWheel, { passive: false });
      document.addEventListener('keydown', handleKeyDown);
    };

    const close = () => {
      if (!overlay) return;
      document.body.classList.remove('fs-lightbox-dragging');
      const currentOverlay = overlay;
      const currentImg = viewImg;
      const restoreTarget = lastTriggerEl;
      overlay = null;
      viewImg = null;
      state = null;
      lastTriggerEl = null;

      currentOverlay.classList.remove('is-open');
      currentOverlay.classList.add('is-closing');
      if (currentImg && !reduceMotion()) {
        currentImg.style.transition = 'transform 200ms ease, opacity 200ms ease';
        currentImg.style.transform = 'translate3d(0, 0, 0) scale(0.94)';
        currentImg.style.opacity = '0';
      }

      document.removeEventListener('keydown', handleKeyDown);
      closeTimer = setTimeout(() => {
        closeTimer = 0;
        currentOverlay.remove();
        document.body.classList.remove('fs-lightbox-active');
        if (restoreTarget && typeof restoreTarget.focus === 'function') {
          restoreTarget.focus({ preventScroll: true });
        }
      }, reduceMotion() ? 0 : 210);
    };

    const handleContextMenu = (e) => {
      e.preventDefault();
      close();
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') close();
    };

    let isPointerDown = false;
    let startX = 0;
    let startY = 0;
    let startStateX = 0;
    let startStateY = 0;
    let movedDistance = 0;

    let initialTouchDist = 0;
    let initialTouchStateS = 1;
    let initialTouchStateX = 0;
    let initialTouchStateY = 0;
    let touchStartX = 0;
    let touchStartY = 0;
    let isTouchActive = false;
    let isMultiTouch = false;

    const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const handleTouchStart = (e) => {
      if (!state) return;
      if (e.touches.length === 1) {
        isTouchActive = true;
        isMultiTouch = false;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        initialTouchStateX = state.x;
        initialTouchStateY = state.y;
        movedDistance = 0;
      } else if (e.touches.length === 2) {
        isTouchActive = true;
        isMultiTouch = true;
        initialTouchDist = getTouchDist(e.touches[0], e.touches[1]);
        initialTouchStateS = state.s;
        initialTouchStateX = state.x;
        initialTouchStateY = state.y;
        touchStartX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        touchStartY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      }
    };

    const handleTouchMove = (e) => {
      if (!isTouchActive || !state) return;
      e.preventDefault();
      if (e.touches.length === 1 && !isMultiTouch) {
        const dx = e.touches[0].clientX - touchStartX;
        const dy = e.touches[0].clientY - touchStartY;
        movedDistance += Math.hypot(dx, dy);
        state.x = initialTouchStateX + dx;
        state.y = initialTouchStateY + dy;
        applyTransform(false);
      } else if (e.touches.length === 2) {
        const currentDist = getTouchDist(e.touches[0], e.touches[1]);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        if (initialTouchDist > 0) {
          state.s = Math.max(0.2, Math.min(10, initialTouchStateS * (currentDist / initialTouchDist)));
        }
        state.x = initialTouchStateX + (midX - touchStartX);
        state.y = initialTouchStateY + (midY - touchStartY);
        applyTransform(false);
      }
    };

    const handleTouchEnd = (e) => {
      if (e.touches.length === 0) {
        if (!isMultiTouch && movedDistance < 6 && e.target === overlay) close();
        isTouchActive = false;
        isMultiTouch = false;
      }
    };

    const handlePointerDown = (e) => {
      if (e.pointerType === 'touch' || !state || isPointerDown) return;
      if (e.button === 2) {
        e.preventDefault();
        close();
        return;
      }
      if (e.button !== 0) return;

      e.preventDefault();
      isPointerDown = true;
      activePointerId = e.pointerId;
      try { overlay.setPointerCapture(e.pointerId); } catch (err) {}
      document.body.classList.add('fs-lightbox-dragging');
      overlay.classList.add('is-dragging');
      if (viewImg) viewImg.classList.add('is-dragging');

      startX = e.clientX;
      startY = e.clientY;
      startStateX = state.x;
      startStateY = state.y;
      movedDistance = 0;
    };

    const handlePointerMove = (e) => {
      if (e.pointerType === 'touch' || !isPointerDown || !state) return;
      e.preventDefault();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      movedDistance += Math.hypot(dx, dy);
      state.x = startStateX + dx;
      state.y = startStateY + dy;
      applyTransform(false);
    };

    const handlePointerUp = (e) => {
      if (e.pointerType === 'touch' || !isPointerDown) return;
      document.body.classList.remove('fs-lightbox-dragging');
      if (overlay) overlay.classList.remove('is-dragging');
      if (viewImg) viewImg.classList.remove('is-dragging');
      if (activePointerId !== null && overlay?.hasPointerCapture?.(activePointerId)) {
        try { overlay.releasePointerCapture(activePointerId); } catch (err) {}
      }
      if (movedDistance < 6 && e.target === overlay) close();
      isPointerDown = false;
      activePointerId = null;
    };

    const handleWheel = (e) => {
      if (!state) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.86;
      state.s = Math.max(0.2, Math.min(10, state.s * factor));
      applyTransform(false);
    };

    document.querySelectorAll('#article-container img:not(.no-lightbox)').forEach((img) => {
      if (img.dataset.fsLightboxBound) return;
      img.dataset.fsLightboxBound = 'true';
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', img.alt ? `放大查看图片：${img.alt}` : '放大查看图片');
      img.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        open(img);
      });
      img.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open(img);
        }
      });
    });
  };

  /* ── Rightside Go-Up Visibility ── */

  const initRightside = () => {
    const rightside = document.getElementById('rightside');
    if (!rightside) return;
    const sync = () => {
      rightside.classList.toggle('fs-visible', window.scrollY > 320);
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true, signal: pageAbort.signal });

    const goUp = document.getElementById('go-up');
    if (goUp && !goUp.dataset.fsGoUpBound) {
      goUp.dataset.fsGoUpBound = '1';
      goUp.addEventListener('click', () => {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    }
  };

  /* ── Fee MC World Interactive Map (/mc-map/, PJAX-aware) ── */

  const initMcMapPage = () => {
    const slot = document.getElementById('mc-map-embed-slot');
    if (!slot || slot.dataset.mcMapBound === '1') return;
    slot.dataset.mcMapBound = '1';

    const MAP_HTTPS_ORIGIN =
      window.location.hostname === 'luanyufei.cn' ||
      window.location.hostname === 'www.luanyufei.cn' ||
      /\.edgeone\.dev$/.test(window.location.hostname)
        ? `${window.location.origin}/bluemap`
        : 'https://luanyufei.cn/bluemap';
    const MAP_DIRECT_HTTP = 'http://n3-10.yxsjcloud.com:20124';

    const VIEW_HASHES = {
      diorama: '#world:-192:64:-32:320:0.78:0.78:0:0:perspective',
      flat: '#world:-192:64:-32:450:0:0:0:0:flat',
      free3d: '#world:-192:64:-32:160:0.45:0.45:0:0:perspective',
    };

    const actionsEl = document.getElementById('mc-map-actions');
    const actionsHost = document.getElementById('mc-map-actions-host');
    const heroContainer =
      document.querySelector('#page-site-info .fs-unified-hero') ||
      document.getElementById('page-site-info');
    if (actionsEl && heroContainer) {
      heroContainer.appendChild(actionsEl);
      actionsHost?.remove();
    }

    const overlay = document.getElementById('mc-map-overlay');
    const stageEl = document.getElementById('mc-map-stage-text');
    const pctEl = document.getElementById('mc-map-pct-text');
    const fillEl = document.getElementById('mc-map-fill');
    const detailEl = document.getElementById('mc-map-detail-text');
    const extLink = document.getElementById('mc-map-external');
    const fsBtn = document.getElementById('mc-map-fullscreen');
    const viewBtns = Array.from(document.querySelectorAll('[data-mc-view]'));

    const isHttpsPage = window.location.protocol === 'https:';
    const embedOrigin = isHttpsPage ? MAP_HTTPS_ORIGIN.replace(/\/+$/, '') : MAP_DIRECT_HTTP;
    const externalOrigin = MAP_DIRECT_HTTP;
    let currentView = 'diorama';
    let currentPct = 5;
    let isReady = false;
    let iframe = null;

    const buildUrl = (origin, viewKey) =>
      `${origin}/index.html?v=8${VIEW_HASHES[viewKey] || VIEW_HASHES.diorama}`;

    const buildExternalUrl = (viewKey) =>
      `${externalOrigin}/${VIEW_HASHES[viewKey] || VIEW_HASHES.diorama}`;

    const setProgress = (pct, stage, detail) => {
      const clamped = Math.max(currentPct, Math.min(100, Math.round(pct)));
      currentPct = clamped;
      if (pctEl) pctEl.textContent = `${clamped}%`;
      if (fillEl) fillEl.style.width = `${clamped}%`;
      if (stage && stageEl) stageEl.textContent = stage;
      if (typeof detail === 'string' && detail && detailEl) detailEl.textContent = detail;
      if (clamped >= 100 && !isReady) {
        isReady = true;
        window.setTimeout(() => overlay?.classList.add('is-hidden'), 260);
      }
    };

    const updateExternalLink = () => {
      if (extLink) extLink.href = buildExternalUrl(currentView);
    };

    const signal = pageAbort.signal;

    window.addEventListener(
      'message',
      (ev) => {
        const d = ev.data;
        if (!d || d.type !== 'feemc-bluemap-progress') return;
        setProgress(d.pct, d.stage, d.detail);
      },
      { signal }
    );

    const watcher = window.setInterval(() => {
      if (isReady || signal.aborted) {
        window.clearInterval(watcher);
        return;
      }
      if (currentPct < 14) setProgress(currentPct + 1);
      if (!iframe) return;
      try {
        const iw = iframe.contentWindow;
        const idoc = iframe.contentDocument;
        if (!iw || !idoc || !idoc.body) return;
        const txt = idoc.body.innerText || '';
        const hasCanvas = !!idoc.querySelector('canvas');
        const entries = iw.performance ? iw.performance.getEntriesByType('resource') : [];
        let hasTex = false;
        let tileCount = 0;
        for (let i = 0; i < entries.length; i++) {
          const n = entries[i].name || '';
          if (n.indexOf('textures.json') !== -1) hasTex = true;
          if (n.indexOf('/tiles/') !== -1) tileCount++;
        }
        if (hasTex && currentPct < 86) {
          setProgress(86, '材质加载完成，正在渲染 3D 地形…', '');
        }
        if (hasCanvas && txt.indexOf('Loading') === -1 && hasTex && tileCount >= 3) {
          setProgress(100, '地图加载完成', '');
        }
      } catch (e) {}
    }, 300);

    signal.addEventListener('abort', () => window.clearInterval(watcher), { once: true });

    const mountIframe = () => {
      if (signal.aborted || !slot.isConnected) return;
      iframe = document.createElement('iframe');
      iframe.className = 'mc-map-frame';
      iframe.title = 'Fee MC World 互动地图';
      iframe.allowFullscreen = true;
      iframe.loading = 'eager';
      iframe.referrerPolicy = 'no-referrer';
      iframe.src = buildUrl(embedOrigin, currentView);
      iframe.addEventListener(
        'load',
        () => {
          if (!isHttpsPage) {
            setProgress(65, '正在渲染 3D 地图…', '');
            window.setTimeout(() => setProgress(100, '地图加载完成', ''), 2000);
          }
        },
        { signal }
      );
      slot.insertBefore(iframe, overlay);
    };

    window.requestAnimationFrame(mountIframe);

    viewBtns.forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const view = btn.getAttribute('data-mc-view');
          if (!view || !VIEW_HASHES[view]) return;
          currentView = view;
          viewBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
          updateExternalLink();
          if (iframe) {
            try {
              if (iframe.contentWindow && iframe.contentWindow.location.origin === window.location.origin) {
                iframe.contentWindow.location.hash = VIEW_HASHES[view];
                return;
              }
            } catch (e) {}
            iframe.src = buildUrl(embedOrigin, currentView);
          }
        },
        { signal }
      );
    });

    if (fsBtn) {
      fsBtn.addEventListener(
        'click',
        () => {
          if (!document.fullscreenElement) {
            (slot.requestFullscreen || slot.webkitRequestFullscreen || (() => {})).call(slot);
          } else if (document.exitFullscreen) {
            document.exitFullscreen();
          }
        },
        { signal }
      );
    }

    updateExternalLink();
  };

  /* ── Boot & PJAX Re-Init Hook ── */

  const cleanupPageArtifacts = () => {
    if (pageAbort) pageAbort.abort();
    pageAbort = new AbortController();
    document.querySelectorAll('.reading-progress, .site-toc-toggle, .mobile-toc-backdrop').forEach((el) => el.remove());
    document.querySelectorAll('body > #card-toc').forEach((el) => el.remove());
  };

  const start = () => {
    cleanupPageArtifacts();
    initNavAndTheme();
    initHomeCategoryBar();
    initGamesFilter();
    initGlidingListHover();
    initCardCraft();
    initSearch();
    initReadingProgress();
    initTocCollapsing();
    initTrendPage();
    initLightbox();
    initRightside();
    initMcMapPage();
    window.requestAnimationFrame(() => document.documentElement.classList.add('site-ready'));
  };

  window.__fsReinitPage = start;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
