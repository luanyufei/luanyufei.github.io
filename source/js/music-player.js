(() => {
  'use strict';

  const STATE_KEY = 'fs-music-state';
  const PLAYLIST_URL = '/music/playlist.json';
  const MODES = ['list', 'single', 'shuffle'];

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  const formatTime = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const parseDurText = (str) => {
    if (!str || !/^\d+:\d+$/.test(str)) return 0;
    const [m, s] = str.split(':').map((n) => parseInt(n, 10));
    return m * 60 + s;
  };

  const readState = () => {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  };

  const saveState = (patch) => {
    try {
      const next = Object.assign(readState(), patch, { updatedAt: Date.now() });
      localStorage.setItem(STATE_KEY, JSON.stringify(next));
      return next;
    } catch (e) {
      return patch;
    }
  };

  /* ── Multi-Format LRC Parser (Standard + Bilingual + Enhanced Syllable LRC) ── */

  const parseTimestamp = (minStr, secStr) => {
    const mins = parseInt(minStr, 10) || 0;
    const secs = parseFloat(secStr) || 0;
    return mins * 60 + secs;
  };

  const parseLrc = (rawText) => {
    if (!rawText || typeof rawText !== 'string') return [];

    const rawLines = rawText.replace(/\r\n?/g, '\n').split('\n');
    const entries = [];
    const timeTagRe = /\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]/g;
    const wordTagRe = /<(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)>([^<]*)/g;

    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      const times = [];
      let match;
      timeTagRe.lastIndex = 0;
      while ((match = timeTagRe.exec(trimmed)) !== null) {
        times.push(parseTimestamp(match[1], match[2]));
      }
      if (!times.length) continue;

      const body = trimmed.replace(timeTagRe, '').trim();
      if (!body) continue;

      const words = [];
      wordTagRe.lastIndex = 0;
      let wMatch;
      while ((wMatch = wordTagRe.exec(body)) !== null) {
        words.push({
          start: parseTimestamp(wMatch[1], wMatch[2]),
          end: 0,
          text: wMatch[3],
        });
      }

      const plainText = words.length ? words.map((w) => w.text).join('') : body;
      if (!plainText.trim()) continue;

      for (const start of times) {
        const clonedWords = words.length
          ? words.map((w) => ({ start: w.start, end: w.end, text: w.text }))
          : null;
        entries.push({ start, end: 0, text: plainText, translation: '', words: clonedWords });
      }
    }

    entries.sort((a, b) => a.start - b.start);

    // Merge bilingual translation lines sharing the same timestamp (<= 0.08s)
    const merged = [];
    for (const item of entries) {
      const prev = merged[merged.length - 1];
      if (prev && Math.abs(prev.start - item.start) <= 0.08 && !prev.translation && !item.words) {
        prev.translation = item.text;
      } else {
        merged.push(item);
      }
    }

    const tokenizeLineForSweep = (text) => {
      // Split into CJK characters, punctuation, or Latin word+space chunks
      const tokens = text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|[^\s\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+\s*|\s+/g);
      return tokens && tokens.length ? tokens : [text];
    };

    for (let i = 0; i < merged.length; i++) {
      const curr = merged[i];
      const next = merged[i + 1];
      curr.end = next ? next.start : curr.start + 5;

      if (curr.words && curr.words.length) {
        for (let j = 0; j < curr.words.length; j++) {
          const w = curr.words[j];
          const wNext = curr.words[j + 1];
          w.end = wNext ? wNext.start : Math.max(w.start + 0.35, curr.end);
        }
        curr.words = curr.words.filter((w) => w.text.length > 0);
      } else {
        // Auto-synthesize smooth syllable timings for standard line-by-line LRC files
        const tokens = tokenizeLineForSweep(curr.text);
        const lineSpan = Math.max(0.8, curr.end - curr.start);
        const singSpan = Math.min(lineSpan * 0.92, Math.max(1.6, tokens.length * 0.36));
        const step = singSpan / Math.max(1, tokens.length);
        curr.words = tokens.map((tok, idx) => ({
          text: tok,
          start: curr.start + idx * step,
          end: curr.start + (idx + 1) * step,
        }));
      }
    }

    // Inject Apple Music instrumental interlude markers (•••)
    const withInterludes = [];
    if (merged.length && merged[0].start >= 3.2) {
      withInterludes.push({ isInterlude: true, start: 0, end: merged[0].start });
    }
    for (let i = 0; i < merged.length; i++) {
      const curr = merged[i];
      withInterludes.push(curr);
      const next = merged[i + 1];
      if (next) {
        const lyricDone = curr.words && curr.words.length
          ? curr.words[curr.words.length - 1].end
          : curr.start + 3.5;
        if (next.start - lyricDone >= 4.5) {
          withInterludes.push({ isInterlude: true, start: lyricDone, end: next.start });
        }
      }
    }

    return withInterludes;
  };

  /* ── Dominant Palette Extraction from Album Cover ── */

  const hexToRgb = (hex) => {
    const clean = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };

  const clampColorForLyrics = ([r, g, b], targetMax = 155, minSatBoost = 1.12) => {
    const avg = (r + g + b) / 3;
    let nr = avg + (r - avg) * minSatBoost;
    let ng = avg + (g - avg) * minSatBoost;
    let nb = avg + (b - avg) * minSatBoost;
    const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
    if (lum > targetMax) {
      const ratio = targetMax / lum;
      nr *= ratio;
      ng *= ratio;
      nb *= ratio;
    }
    return `rgb(${clamp(Math.round(nr), 18, 215)}, ${clamp(Math.round(ng), 18, 215)}, ${clamp(Math.round(nb), 18, 215)})`;
  };

  const applyPaletteToStage = (stageEl, imgEl, fallbackHex) => {
    if (!stageEl) return;

    const applyFallback = () => {
      const rgb = hexToRgb(fallbackHex) || [138, 48, 28];
      stageEl.style.setProperty('--am-c1', clampColorForLyrics(rgb, 148, 1.15));
      stageEl.style.setProperty('--am-c2', clampColorForLyrics([rgb[2] * 0.75, rgb[0] * 0.55, rgb[1] * 0.85], 115, 1.1));
      stageEl.style.setProperty('--am-c3', clampColorForLyrics([rgb[0] * 0.28, rgb[1] * 0.28, rgb[2] * 0.34], 55, 1));
      stageEl.style.setProperty('--am-c4', clampColorForLyrics([rgb[1] * 0.8, rgb[2] * 0.9, rgb[0] * 0.6], 125, 1.1));
    };

    if (!imgEl || imgEl.hidden || !imgEl.complete || !imgEl.naturalWidth) {
      applyFallback();
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      const size = 24;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(imgEl, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      const sampleRegion = (x0, y0, x1, y1) => {
        let r = 0; let g = 0; let b = 0; let n = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * size + x) * 4;
            if (data[i + 3] < 128) continue;
            r += data[i];
            g += data[i + 1];
            b += data[i + 2];
            n++;
          }
        }
        return n ? [r / n, g / n, b / n] : [90, 42, 34];
      };

      const tl = sampleRegion(0, 0, 12, 12);
      const tr = sampleRegion(12, 0, 24, 12);
      const bl = sampleRegion(0, 12, 12, 24);
      const br = sampleRegion(12, 12, 24, 24);

      stageEl.style.setProperty('--am-c1', clampColorForLyrics(tl, 148, 1.25));
      stageEl.style.setProperty('--am-c2', clampColorForLyrics(br, 138, 1.25));
      stageEl.style.setProperty('--am-c3', clampColorForLyrics([bl[0] * 0.45, bl[1] * 0.45, bl[2] * 0.5], 58, 1.1));
      stageEl.style.setProperty('--am-c4', clampColorForLyrics(tr, 132, 1.2));
    } catch (e) {
      applyFallback();
    }
  };

  /* ── Persistent Audio Singleton (Survives PJAX Page Transitions Uninterrupted!) ── */

  const createAudioEngine = () => {
    const audio = new Audio();
    audio.preload = 'metadata';

    const saved = readState();
    const state = {
      allTracks: [],
      trackMap: new Map(),
      playlists: [],
      activePlaylistId: typeof saved.playlistId === 'string' ? saved.playlistId : '',
      tracks: [],
      tracksLoaded: false,
      currentIndex: 0,
      playMode: MODES.includes(saved.mode) ? saved.mode : 'list',
      loadedSrc: '',
      pendingSeek: typeof saved.time === 'number' && saved.time > 0 ? saved.time : 0,
      savedDur: typeof saved.duration === 'number' && saved.duration > 0 ? saved.duration : 0,
      sidebarCollapsed: Boolean(saved.sidebarCollapsed),
      hideTranslation: Boolean(saved.hideTranslation),
      lrcCache: new Map(),
      lastPersistAt: 0,
    };

    audio.volume = typeof saved.volume === 'number' ? clamp(saved.volume, 0, 1) : 0.85;
    audio.muted = Boolean(saved.muted);

    const listeners = new Set();
    const emit = (type) => {
      listeners.forEach((fn) => {
        try { fn(type); } catch (e) {}
      });
    };

    const getPlaylist = (playlistId) =>
      state.playlists.find((pl) => pl.id === playlistId) || state.playlists[0] || null;

    const getPlaylistTracks = (playlistId) => {
      const pl = getPlaylist(playlistId);
      if (!pl) return state.allTracks;
      return pl.trackIds.map((id) => state.trackMap.get(id)).filter(Boolean);
    };

    const getTrack = () => state.tracks[state.currentIndex] || null;

    const getEffectiveDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration;
      if (state.savedDur > 0) return state.savedDur;
      return parseDurText(getTrack()?.duration);
    };

    const getEffectiveTime = () => {
      const track = getTrack();
      if (track && state.loadedSrc === track.audio && state.pendingSeek <= 0 && Number.isFinite(audio.currentTime)) {
        return audio.currentTime;
      }
      return state.pendingSeek;
    };

    const persist = (force = false) => {
      const now = Date.now();
      if (!force && now - state.lastPersistAt < 750) return;
      state.lastPersistAt = now;
      const track = getTrack();
      if (!track) return;
      saveState({
        playlistId: state.activePlaylistId,
        trackId: track.id,
        time: getEffectiveTime(),
        duration: getEffectiveDuration(),
        volume: audio.volume,
        muted: audio.muted,
        mode: state.playMode,
        sidebarCollapsed: state.sidebarCollapsed,
        hideTranslation: state.hideTranslation,
      });
    };

    const updateMediaSession = (track) => {
      if (!('mediaSession' in navigator) || !track) return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist,
          album: track.album || 'Fee Space',
          artwork: track.cover ? [{ src: track.cover, sizes: '512x512', type: 'image/webp' }] : [],
        });
      } catch (e) {}
    };

    const ensureAudioLoaded = (track, preloadMode = 'auto') => {
      if (!track) return;
      if (state.loadedSrc === track.audio) return;
      audio.preload = preloadMode;
      state.loadedSrc = track.audio;
      audio.src = track.audio;
      audio.load();
      updateMediaSession(track);
    };

    const applyPendingSeek = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (dur > 0) state.savedDur = dur;
      if (state.pendingSeek > 0 && dur > 0) {
        const target = clamp(state.pendingSeek, 0, Math.max(0, dur - 0.5));
        state.pendingSeek = 0;
        try { audio.currentTime = target; } catch (e) {}
      }
      emit('metadata');
      persist(true);
    };

    const pickNextIndex = (dir = 1) => {
      const len = state.tracks.length;
      if (len <= 1) return 0;
      if (state.playMode === 'shuffle') {
        let next = state.currentIndex;
        while (next === state.currentIndex) {
          next = Math.floor(Math.random() * len);
        }
        return next;
      }
      return (state.currentIndex + dir + len) % len;
    };

    const selectTrack = (index, opts = {}) => {
      if (!state.tracks.length) return;
      const safeIdx = ((index % state.tracks.length) + state.tracks.length) % state.tracks.length;
      const track = state.tracks[safeIdx];
      if (!track) return;

      const sameTrack = safeIdx === state.currentIndex && state.loadedSrc === track.audio;
      state.currentIndex = safeIdx;

      if (!sameTrack || opts.forceReload) {
        state.pendingSeek = typeof opts.seekTo === 'number' ? opts.seekTo : 0;
        state.savedDur = 0;
        ensureAudioLoaded(track, opts.preload || 'auto');
      } else if (typeof opts.seekTo === 'number') {
        seekTo(opts.seekTo);
      }

      emit('track');
      if (opts.autoplay) {
        audio.play().catch(() => emit('playstate'));
      } else if (!sameTrack) {
        emit('playstate');
      }
      persist(true);
    };

    const selectTrackInPlaylist = (playlistId, trackId, opts = {}) => {
      const pl = getPlaylist(playlistId);
      if (!pl) return;
      const queue = getPlaylistTracks(pl.id);
      if (!queue.length) return;
      state.activePlaylistId = pl.id;
      state.tracks = queue;
      const idx = queue.findIndex((t) => t.id === trackId);
      selectTrack(idx >= 0 ? idx : 0, opts);
    };

    const togglePlay = () => {
      const track = getTrack();
      if (!track) return;
      ensureAudioLoaded(track, 'auto');
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
    };

    const seekTo = (targetSec) => {
      const track = getTrack();
      if (!track) return;
      ensureAudioLoaded(track, 'auto');
      const dur = getEffectiveDuration();
      const safeTarget = dur > 0 ? clamp(targetSec, 0, Math.max(0, dur - 0.1)) : Math.max(0, targetSec);
      if (audio.readyState >= 1 && Number.isFinite(audio.duration) && audio.duration > 0) {
        state.pendingSeek = 0;
        audio.currentTime = safeTarget;
      } else {
        state.pendingSeek = safeTarget;
      }
      emit('seek');
      persist(true);
    };

    const nextTrack = (autoplay = true) => {
      selectTrack(pickNextIndex(1), { autoplay, seekTo: 0 });
    };

    const prevTrack = () => {
      if (getEffectiveTime() > 3) {
        seekTo(0);
      } else {
        selectTrack(pickNextIndex(-1), { autoplay: !audio.paused, seekTo: 0 });
      }
    };

    const cycleMode = () => {
      const nextIdx = (MODES.indexOf(state.playMode) + 1) % MODES.length;
      state.playMode = MODES[nextIdx];
      emit('mode');
      persist(true);
    };

    const setVolume = (val) => {
      const v = clamp(val, 0, 1);
      audio.volume = v;
      audio.muted = v <= 0.001;
      emit('volume');
      persist(true);
    };

    const toggleMute = () => {
      audio.muted = !audio.muted;
      emit('volume');
      persist(true);
    };

    const setSidebarCollapsed = (val) => {
      state.sidebarCollapsed = Boolean(val);
      persist(true);
    };

    const setHideTranslation = (val) => {
      state.hideTranslation = Boolean(val);
      persist(true);
    };

    const getTrackLyrics = async (track) => {
      if (!track || !track.lrc) return [];
      if (state.lrcCache.has(track.lrc)) return state.lrcCache.get(track.lrc);
      try {
        const res = await fetch(track.lrc);
        if (!res.ok) return [];
        const text = await res.text();
        const parsed = parseLrc(text);
        state.lrcCache.set(track.lrc, parsed);
        return parsed;
      } catch (e) {
        return [];
      }
    };

    const getCurrentLyricText = (t) => {
      const track = getTrack();
      if (!track) return '';
      const fallback = `${track.title} · ${track.artist}`;
      if (!track.lrc || !state.lrcCache.has(track.lrc)) return fallback;
      const items = state.lrcCache.get(track.lrc);
      if (!items || !items.length) return fallback;
      let found = null;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (t >= item.start - 0.06 && t < item.end - 0.02) {
          found = item;
          break;
        }
        if (t >= item.start - 0.06) found = item;
      }
      if (!found || found.isInterlude || !found.text) return fallback;
      return found.text;
    };

    const hydrateLibrary = (data) => {
      if (!data || !Array.isArray(data.tracks) || !data.tracks.length) return false;
      state.allTracks = data.tracks;
      state.trackMap = new Map(data.tracks.map((t) => [t.id, t]));

      const rawPlaylists = Array.isArray(data.playlists) ? data.playlists : [];
      const validPlaylists = rawPlaylists
        .map((pl) => ({
          id: String(pl.id),
          name: String(pl.name),
          cover: pl.cover ? String(pl.cover) : '',
          trackIds: (Array.isArray(pl.trackIds) ? pl.trackIds : [])
            .map(String)
            .filter((id) => state.trackMap.has(id)),
          isVirtual: false,
        }))
        .filter((pl) => pl.trackIds.length > 0);

      if (!validPlaylists.length) {
        validPlaylists.push({
          id: 'default',
          name: '播放列表',
          cover: data.tracks[0].cover || '',
          trackIds: data.tracks.map((t) => t.id),
          isVirtual: false,
        });
      }

      if (validPlaylists.length > 1) {
        validPlaylists.push({
          id: '__all__',
          name: '全部曲目',
          cover: '',
          trackIds: data.tracks.map((t) => t.id),
          isVirtual: true,
        });
      }

      state.playlists = validPlaylists;
      state.tracksLoaded = true;
      return true;
    };

    const loadTracks = async () => {
      if (state.tracksLoaded && state.allTracks.length) return state.tracks;

      const embedded = document.getElementById('fs-music-data');
      if (embedded) {
        try {
          hydrateLibrary(JSON.parse(embedded.textContent));
        } catch (e) {}
      }

      if (!state.tracksLoaded) {
        try {
          const res = await fetch(PLAYLIST_URL);
          if (res.ok) {
            hydrateLibrary(await res.json());
          }
        } catch (e) {}
      }

      if (state.allTracks.length) {
        const latest = readState();
        const savedPl = state.playlists.find((pl) => pl.id === latest.playlistId);
        let chosenPl = savedPl || state.playlists[0];
        let queue = getPlaylistTracks(chosenPl.id);
        let idx = latest.trackId ? queue.findIndex((t) => t.id === latest.trackId) : -1;

        // If the saved track belongs to a different playlist (e.g. playlists were reordered), locate it
        if (idx < 0 && latest.trackId && !savedPl) {
          const owner = state.playlists.find((pl) => !pl.isVirtual && pl.trackIds.includes(latest.trackId));
          if (owner) {
            chosenPl = owner;
            queue = getPlaylistTracks(owner.id);
            idx = queue.findIndex((t) => t.id === latest.trackId);
          }
        }

        state.activePlaylistId = chosenPl.id;
        state.tracks = queue;
        state.currentIndex = idx >= 0 ? idx : 0;
      }
      return state.tracks;
    };

    audio.addEventListener('loadedmetadata', applyPendingSeek);
    audio.addEventListener('canplay', () => {
      if (state.pendingSeek > 0) applyPendingSeek();
    });
    audio.addEventListener('progress', () => emit('buffer'));
    audio.addEventListener('play', () => {
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      emit('playstate');
      persist(true);
    });
    audio.addEventListener('pause', () => {
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      emit('playstate');
      persist(true);
    });
    audio.addEventListener('timeupdate', () => {
      if (state.pendingSeek > 0) return;
      emit('time');
      persist(false);
    });
    audio.addEventListener('ended', () => {
      if (state.playMode === 'single') {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }
      selectTrack(pickNextIndex(1), { autoplay: true, seekTo: 0 });
    });

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', () => {
          const t = getTrack();
          if (t) ensureAudioLoaded(t, 'auto');
          audio.play().catch(() => {});
        });
        navigator.mediaSession.setActionHandler('pause', () => audio.pause());
        navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
        navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack(true));
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (typeof details.seekTime === 'number') seekTo(details.seekTime);
        });
      } catch (e) {}
    }

    window.addEventListener('storage', (e) => {
      if (e.key !== STATE_KEY || !e.newValue || !audio.paused) return;
      try {
        const next = JSON.parse(e.newValue);
        if (next.playlistId && state.playlists.some((pl) => pl.id === next.playlistId)) {
          state.activePlaylistId = next.playlistId;
          state.tracks = getPlaylistTracks(next.playlistId);
        }
        const idx = state.tracks.findIndex((t) => t.id === next.trackId);
        if (idx >= 0) {
          state.currentIndex = idx;
          state.pendingSeek = typeof next.time === 'number' ? next.time : 0;
          state.savedDur = typeof next.duration === 'number' ? next.duration : 0;
          state.loadedSrc = '';
          emit('track');
        }
      } catch (err) {}
    });

    window.addEventListener('pagehide', () => persist(true));
    window.addEventListener('beforeunload', () => persist(true));

    return {
      audio,
      state,
      loadTracks,
      getPlaylist,
      getPlaylistTracks,
      getTrack,
      getEffectiveDuration,
      getEffectiveTime,
      ensureAudioLoaded,
      selectTrack,
      selectTrackInPlaylist,
      togglePlay,
      seekTo,
      nextTrack,
      prevTrack,
      cycleMode,
      setVolume,
      toggleMute,
      setSidebarCollapsed,
      setHideTranslation,
      getTrackLyrics,
      getCurrentLyricText,
      persist,
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
  };

  /* ── View 1: Full Apple Music Studio (/music/) ── */

  const mountFullStudio = (engine, studioEl) => {
    const { audio, state } = engine;
    if (!state.allTracks.length) return () => {};

    const escHtml = (str) =>
      String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const ac = new AbortController();
    const { signal } = ac;

    const stage = document.getElementById('am-stage');
    const playlistTrigger = document.getElementById('am-playlist-trigger');
    const playlistNameEl = document.getElementById('am-playlist-name');
    const playlistMenu = document.getElementById('am-playlist-menu');
    const searchInput = document.getElementById('am-search-input');
    const trackCountEl = document.getElementById('am-track-count');
    const trackListEl = document.getElementById('am-track-list');
    const mobileTabs = Array.from(studioEl.querySelectorAll('.am-mobile-tab'));
    const mobilePlaylistTab = mobileTabs.find((t) => t.dataset.tab === 'playlist');

    let viewingPlaylistId = state.activePlaylistId || (state.playlists[0] && state.playlists[0].id) || '';
    let viewedTracks = engine.getPlaylistTracks(viewingPlaylistId);
    let trackRows = Array.from(trackListEl.querySelectorAll('.am-track-row'));
    let playlistMenuOpen = false;

    const collapseSidebarBtn = document.getElementById('am-sidebar-collapse-btn');
    const expandSidebarBtn = document.getElementById('am-sidebar-expand-btn');

    const coverImg = document.getElementById('am-cover-img');
    const coverPlaceholder = document.getElementById('am-cover-placeholder');
    const nowTitle = document.getElementById('am-now-title');
    const nowSub = document.getElementById('am-now-sub');

    const scrubber = document.getElementById('am-scrubber');
    const scrubberBuffer = document.getElementById('am-scrubber-buffer');
    const scrubberFill = document.getElementById('am-scrubber-fill');
    const timeCurrent = document.getElementById('am-time-current');
    const timeRemain = document.getElementById('am-time-remain');

    const modeBtn = document.getElementById('am-mode-btn');
    const prevBtn = document.getElementById('am-prev-btn');
    const playBtn = document.getElementById('am-play-btn');
    const nextBtn = document.getElementById('am-next-btn');
    const muteBtn = document.getElementById('am-mute-btn');
    const volumeSlider = document.getElementById('am-volume-slider');
    const volumeFill = document.getElementById('am-volume-fill');

    const transToggleBtn = document.getElementById('am-trans-toggle');
    const lyricsToggleBtn = document.getElementById('am-lyrics-toggle');
    const fullscreenBtn = document.getElementById('am-fullscreen-btn');
    const lyricsViewport = document.getElementById('am-lyrics-viewport');
    const lyricsInner = document.getElementById('am-lyrics-inner');

    let parsedLyrics = [];
    let lyricNodes = [];
    let activeLyricIdx = -1;
    let userScrollUntil = 0;
    let springBoostUntil = 0;
    let isProgrammaticScroll = false;
    let scrollTarget = 0;
    let scrollVelocity = 0;
    let rafId = 0;
    let isDraggingScrub = false;
    let renderedTrackId = '';

    // Portal marker + FLIP clip-path fullscreen transition state
    let fsPlaceholder = null;
    let fsOriginRect = null;
    let fsCloseTimer = 0;
    let isFullscreen = false;

    const rectToClipInset = (r) => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const top = Math.max(0, Math.round(r.top));
      const left = Math.max(0, Math.round(r.left));
      const right = Math.max(0, Math.round(vw - r.right));
      const bottom = Math.max(0, Math.round(vh - r.bottom));
      return `inset(${top}px ${right}px ${bottom}px ${left}px round 20px)`;
    };

    const applySidebarCollapsedUI = () => {
      studioEl.classList.toggle('is-sidebar-collapsed', state.sidebarCollapsed);
    };

    const applyTranslationUI = () => {
      stage.classList.toggle('is-trans-hidden', state.hideTranslation);
      if (transToggleBtn) {
        transToggleBtn.setAttribute('aria-pressed', String(!state.hideTranslation));
        transToggleBtn.title = state.hideTranslation ? '显示译文' : '隐藏译文';
      }
    };

    const finishExitFullscreenNow = () => {
      if (fsCloseTimer) {
        clearTimeout(fsCloseTimer);
        fsCloseTimer = 0;
      }
      isFullscreen = false;
      studioEl.classList.remove('is-fullscreen', 'is-fs-animating', 'is-fs-closing');
      stage.style.clipPath = '';
      document.body.classList.remove('am-fullscreen-active', 'am-fullscreen-lock');
      if (fsPlaceholder && fsPlaceholder.parentNode) {
        fsPlaceholder.parentNode.insertBefore(studioEl, fsPlaceholder);
        fsPlaceholder.remove();
        fsPlaceholder = null;
      }
      fullscreenBtn.setAttribute('aria-pressed', 'false');
      fullscreenBtn.title = '沉浸全屏 (F)';
      fullscreenBtn.innerHTML = '<i class="fas fa-expand" aria-hidden="true"></i>';
      requestAnimationFrame(() => {
        if (activeLyricIdx >= 0) {
          scrollTarget = computeScrollTargetForIndex(activeLyricIdx);
          lyricsViewport.scrollTop = scrollTarget;
        }
      });
    };

    const exitFullscreen = (immediate = false) => {
      if (!isFullscreen) return;
      const reduceMotion = immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion || !fsOriginRect) {
        finishExitFullscreenNow();
        return;
      }

      isFullscreen = false;
      // Reveal underlying page cleanly while the fullscreen stage shrinks back into its card slot
      document.body.classList.remove('am-fullscreen-active');
      document.body.classList.add('am-fullscreen-lock');
      studioEl.classList.remove('is-fs-animating');
      studioEl.classList.add('is-fs-closing');
      stage.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
      void stage.offsetWidth;
      stage.style.clipPath = rectToClipInset(fsOriginRect);

      const onDone = (e) => {
        if (e && e.propertyName !== 'clip-path') return;
        stage.removeEventListener('transitionend', onDone);
        finishExitFullscreenNow();
      };
      stage.addEventListener('transitionend', onDone);
      fsCloseTimer = setTimeout(finishExitFullscreenNow, 370);
    };

    const enterFullscreen = () => {
      if (isFullscreen) return;
      if (fsCloseTimer) finishExitFullscreenNow();
      isFullscreen = true;

      // Capture exact stage rect BEFORE portaling (FLIP First)
      fsOriginRect = stage.getBoundingClientRect();
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!fsPlaceholder && studioEl.parentNode) {
        fsPlaceholder = document.createComment('am-studio-portal');
        studioEl.parentNode.insertBefore(fsPlaceholder, studioEl);
        document.body.appendChild(studioEl);
      }

      studioEl.classList.add('is-fullscreen');
      fullscreenBtn.setAttribute('aria-pressed', 'true');
      fullscreenBtn.title = '退出全屏 (Esc)';
      fullscreenBtn.innerHTML = '<i class="fas fa-compress" aria-hidden="true"></i>';

      if (reduceMotion) {
        document.body.classList.add('am-fullscreen-active');
      } else {
        // Keep underlying page visible during expansion, then lock & hide chrome once expanded
        document.body.classList.add('am-fullscreen-lock');
        stage.style.clipPath = rectToClipInset(fsOriginRect);
        void stage.offsetWidth;
        studioEl.classList.add('is-fs-animating');
        requestAnimationFrame(() => {
          stage.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
        });
        const onEnterDone = (e) => {
          if (e && e.propertyName !== 'clip-path') return;
          stage.removeEventListener('transitionend', onEnterDone);
          if (!isFullscreen) return;
          studioEl.classList.remove('is-fs-animating');
          stage.style.clipPath = '';
          document.body.classList.add('am-fullscreen-active');
        };
        stage.addEventListener('transitionend', onEnterDone);
        setTimeout(() => {
          if (isFullscreen) {
            studioEl.classList.remove('is-fs-animating');
            stage.style.clipPath = '';
            document.body.classList.add('am-fullscreen-active');
          }
        }, 460);
      }

      requestAnimationFrame(() => {
        if (activeLyricIdx >= 0) {
          scrollTarget = computeScrollTargetForIndex(activeLyricIdx);
          lyricsViewport.scrollTop = scrollTarget;
        }
      });
    };

    const toggleFullscreen = () => {
      if (isFullscreen) exitFullscreen(false);
      else enterFullscreen();
    };

    const updateModeUI = () => {
      const iconMap = {
        list: { icon: 'fa-repeat', title: '列表循环', active: false },
        single: { icon: 'fa-1', title: '单曲循环', active: true },
        shuffle: { icon: 'fa-shuffle', title: '随机播放', active: true },
      };
      const cfg = iconMap[state.playMode] || iconMap.list;
      modeBtn.title = cfg.title;
      modeBtn.setAttribute('aria-label', cfg.title);
      modeBtn.classList.toggle('is-on', cfg.active);
      modeBtn.innerHTML = `<i class="fas ${cfg.icon}" aria-hidden="true"></i>`;
    };

    const updateVolumeUI = () => {
      const eff = audio.muted ? 0 : audio.volume;
      volumeFill.style.width = `${Math.round(eff * 100)}%`;
      volumeSlider.setAttribute('aria-valuenow', String(Math.round(eff * 100)));
      let icon = 'fa-volume-high';
      if (eff <= 0.001) icon = 'fa-volume-xmark';
      else if (eff < 0.45) icon = 'fa-volume-low';
      muteBtn.innerHTML = `<i class="fas ${icon}" aria-hidden="true"></i>`;
      muteBtn.classList.toggle('is-on', audio.muted);
    };

    const updatePlayStateUI = () => {
      const playing = !audio.paused && !audio.ended;
      studioEl.classList.toggle('is-playing', playing);
      playBtn.innerHTML = `<i class="fas ${playing ? 'fa-pause' : 'fa-play'}" aria-hidden="true"></i>`;
      playBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
      if (playing) ensureLoop();
    };

    const updateProgressUI = (cur, dur) => {
      const ratio = dur > 0 ? clamp(cur / dur, 0, 1) : 0;
      scrubberFill.style.width = `${(ratio * 100).toFixed(3)}%`;
      scrubber.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
      timeCurrent.textContent = formatTime(cur);
      timeRemain.textContent = dur > 0 ? `-${formatTime(Math.max(0, dur - cur))}` : '-00:00';
    };

    const updateBufferUI = () => {
      if (!audio.buffered.length || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      const end = audio.buffered.end(audio.buffered.length - 1);
      scrubberBuffer.style.width = `${(clamp(end / audio.duration, 0, 1) * 100).toFixed(1)}%`;
    };

    /* ── Lyrics Rendering & Spring Scroll ── */

    const renderInstrumentalState = () => {
      parsedLyrics = [];
      lyricNodes = [];
      activeLyricIdx = -1;
      if (transToggleBtn) transToggleBtn.hidden = true;
      lyricsInner.innerHTML = `
        <div class="am-lyrics-instrumental">
          <div class="am-wave-bars" aria-hidden="true">
            <span></span><span></span><span></span><span></span><span></span>
          </div>
          <p>暂无歌词</p>
          <small>该曲目暂未添加 .lrc 歌词文件</small>
        </div>
      `;
    };

    const computeScrollTargetForIndex = (idx) => {
      const node = lyricNodes[idx];
      if (!node || !lyricsViewport) return 0;
      const vh = lyricsViewport.clientHeight;
      if (vh <= 0) return 0;
      const anchor = vh * 0.36;
      const maxScroll = Math.max(0, lyricsViewport.scrollHeight - vh);
      return clamp(node.el.offsetTop - anchor, 0, maxScroll);
    };

    const syncLyricsFrame = (t, snapScroll = false) => {
      if (!parsedLyrics.length || !lyricNodes.length) return;

      let found = -1;
      for (let i = 0; i < parsedLyrics.length; i++) {
        const item = parsedLyrics[i];
        if (t >= item.start - 0.06 && t < item.end - 0.02) {
          found = i;
          break;
        }
        if (t >= item.start - 0.06) found = i;
      }
      if (found < 0) found = 0;

      if (found !== activeLyricIdx || snapScroll) {
        activeLyricIdx = found;

        let activeLyricCount = 0;
        const visualIdx = new Array(lyricNodes.length).fill(0);
        for (let i = 0; i < lyricNodes.length; i++) {
          visualIdx[i] = activeLyricCount;
          if (!lyricNodes[i].line.isInterlude || i === found) activeLyricCount++;
        }
        const activeVisual = visualIdx[found];

        for (let i = 0; i < lyricNodes.length; i++) {
          const item = lyricNodes[i];
          if (item.line.isInterlude) {
            item.el.classList.toggle('is-active', i === found);
            continue;
          }
          const dist = Math.min(3, Math.abs(visualIdx[i] - activeVisual));
          item.el.dataset.dist = String(dist);
          item.el.classList.toggle('is-past', i < found);
        }

        scrollTarget = computeScrollTargetForIndex(found);
        if (snapScroll) {
          isProgrammaticScroll = true;
          lyricsViewport.scrollTop = scrollTarget;
          scrollVelocity = 0;
          requestAnimationFrame(() => { isProgrammaticScroll = false; });
        }
      }

      const activeNode = lyricNodes[found];
      if (!activeNode) return;

      if (activeNode.line.isInterlude && activeNode.dots) {
        const span = Math.max(0.5, activeNode.line.end - activeNode.line.start);
        const prog = clamp((t - activeNode.line.start) / span, 0, 1);
        activeNode.dots.forEach((dot, dIdx) => {
          const segStart = dIdx / 3;
          const local = clamp((prog - segStart) * 3, 0, 1);
          const pulse = 0.85 + Math.sin(t * 3.8 + dIdx * 0.9) * 0.12;
          dot.style.opacity = String((0.26 + local * 0.74).toFixed(3));
          dot.style.transform = `scale(${(0.84 + local * 0.24 * pulse).toFixed(3)})`;
        });
      } else if (activeNode.wordSpans && activeNode.wordSpans.length) {
        for (let i = 0; i < activeNode.wordSpans.length; i++) {
          const ws = activeNode.wordSpans[i];
          const dur = Math.max(0.08, ws.end - ws.start);
          const p = clamp((t - ws.start) / dur, 0, 1);
          const lift = p > 0 && p < 1 ? Math.sin(p * Math.PI) : 0;
          ws.el.style.setProperty('--p', `${(p * 100).toFixed(1)}%`);
          ws.el.style.setProperty('--lift', lift.toFixed(3));
        }
      } else {
        const dur = Math.max(0.4, activeNode.line.end - activeNode.line.start);
        const p = clamp((t - activeNode.line.start) / dur, 0, 1);
        activeNode.el.style.setProperty('--line-p', `${(p * 100).toFixed(1)}%`);
      }
    };

    const renderLyricsDom = (items) => {
      parsedLyrics = items;
      lyricNodes = [];
      activeLyricIdx = -1;
      lyricsInner.innerHTML = '';

      if (!items.length) {
        renderInstrumentalState();
        return;
      }

      const hasTranslation = items.some((item) => !item.isInterlude && Boolean(item.translation));
      if (transToggleBtn) transToggleBtn.hidden = !hasTranslation;
      applyTranslationUI();

      const frag = document.createDocumentFragment();
      items.forEach((line, idx) => {
        if (line.isInterlude) {
          const el = document.createElement('div');
          el.className = 'am-interlude-line';
          el.setAttribute('aria-hidden', 'true');
          el.innerHTML = '<span class="am-interlude-dot"></span><span class="am-interlude-dot"></span><span class="am-interlude-dot"></span>';
          frag.appendChild(el);
          lyricNodes.push({ el, line, dots: Array.from(el.querySelectorAll('.am-interlude-dot')) });
          return;
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'am-lyric-line';
        btn.dataset.index = String(idx);
        btn.dataset.dist = '3';
        if (!line.words) btn.classList.add('is-line-sweep');

        const mainSpan = document.createElement('span');
        mainSpan.className = 'am-lyric-main';
        const wordSpans = [];

        if (line.words && line.words.length) {
          line.words.forEach((w) => {
            const ws = document.createElement('span');
            ws.className = 'am-syl';
            ws.textContent = w.text;
            mainSpan.appendChild(ws);
            wordSpans.push({ el: ws, start: w.start, end: w.end });
          });
        } else {
          mainSpan.textContent = line.text;
        }

        btn.appendChild(mainSpan);

        if (line.translation) {
          const trans = document.createElement('span');
          trans.className = 'am-lyric-trans';
          trans.textContent = line.translation;
          btn.appendChild(trans);
        }

        btn.addEventListener('click', () => {
          userScrollUntil = 0;
          springBoostUntil = performance.now() + 950;
          engine.seekTo(line.start + 0.02);
          if (audio.paused) audio.play().catch(() => {});
          syncLyricsFrame(line.start + 0.02, false);
          ensureLoop();
        });

        frag.appendChild(btn);
        lyricNodes.push({ el: btn, line, wordSpans });
      });

      lyricsInner.appendChild(frag);
      lyricsViewport.scrollTop = 0;
      scrollTarget = 0;
      scrollVelocity = 0;
      syncLyricsFrame(engine.getEffectiveTime(), true);
    };

    const loadTrackLyrics = async (track) => {
      if (!track.lrc) {
        renderInstrumentalState();
        return;
      }
      if (state.lrcCache.has(track.lrc)) {
        renderLyricsDom(state.lrcCache.get(track.lrc));
        return;
      }
      try {
        const res = await fetch(track.lrc);
        if (!res.ok) throw new Error('lrc fetch failed');
        const text = await res.text();
        const parsed = parseLrc(text);
        state.lrcCache.set(track.lrc, parsed);
        if (!signal.aborted && engine.getTrack()?.id === track.id) {
          renderLyricsDom(parsed);
        }
      } catch (e) {
        if (!signal.aborted && engine.getTrack()?.id === track.id) renderInstrumentalState();
      }
    };

    const tick = () => {
      rafId = 0;
      if (signal.aborted) return;
      const playing = !audio.paused && !audio.ended;
      const cur = engine.getEffectiveTime();
      const dur = engine.getEffectiveDuration();

      if (!isDraggingScrub && dur > 0) {
        updateProgressUI(cur, dur);
      }
      if (parsedLyrics.length) {
        syncLyricsFrame(cur, false);
      }

      let springMoving = false;
      if (lyricsViewport && performance.now() > userScrollUntil) {
        const currentTop = lyricsViewport.scrollTop;
        const diff = scrollTarget - currentTop;
        if (Math.abs(diff) > 0.5 || Math.abs(scrollVelocity) > 0.18) {
          const boosted = performance.now() < springBoostUntil;
          const stiffness = boosted ? 0.145 : 0.095;
          const damping = boosted ? 0.72 : 0.74;
          scrollVelocity = (scrollVelocity + diff * stiffness) * damping;
          isProgrammaticScroll = true;
          lyricsViewport.scrollTop = currentTop + scrollVelocity;
          springMoving = true;
          requestAnimationFrame(() => { isProgrammaticScroll = false; });
        } else if (Math.abs(diff) > 0) {
          isProgrammaticScroll = true;
          lyricsViewport.scrollTop = scrollTarget;
          scrollVelocity = 0;
          requestAnimationFrame(() => { isProgrammaticScroll = false; });
        }
      }

      if (playing || springMoving) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const ensureLoop = () => {
      if (!rafId && !signal.aborted) rafId = requestAnimationFrame(tick);
    };

    const syncActiveRowUI = (scrollRow = false) => {
      const currentId = engine.getTrack()?.id || '';
      trackRows.forEach((row) => {
        const active = row.dataset.trackId === currentId;
        row.classList.toggle('is-active', active);
        row.setAttribute('aria-selected', String(active));
        if (active && scrollRow) {
          row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    };

    const setPlaylistMenuOpen = (open) => {
      if (!playlistTrigger || !playlistMenu) return;
      playlistMenuOpen = Boolean(open);
      playlistMenu.hidden = !playlistMenuOpen;
      playlistTrigger.setAttribute('aria-expanded', String(playlistMenuOpen));
    };

    const renderPlaylistMenu = () => {
      if (!playlistMenu) return;
      const items = state.playlists.map((pl) => {
        const selected = pl.id === viewingPlaylistId;
        const icon = pl.isVirtual ? 'fa-layer-group' : 'fa-compact-disc';
        const thumb = pl.cover
          ? `<img class="no-lightbox" src="${escHtml(pl.cover)}" alt="" loading="lazy" width="32" height="32">`
          : `<i class="fas ${icon}" aria-hidden="true"></i>`;
        const divider = pl.isVirtual ? '<div class="am-playlist-divider" role="separator"></div>' : '';
        return `${divider}<button class="am-playlist-option${selected ? ' is-selected' : ''}" type="button" role="option" aria-selected="${selected ? 'true' : 'false'}" data-playlist-id="${escHtml(pl.id)}">
          <span class="am-playlist-opt-thumb">${thumb}</span>
          <span class="am-playlist-opt-name">${escHtml(pl.name)}</span>
          <span class="am-playlist-opt-count">${pl.trackIds.length} 首</span>
          <span class="am-playlist-opt-check" aria-hidden="true"><i class="fas fa-check"></i></span>
        </button>`;
      });
      playlistMenu.innerHTML = items.join('');
    };

    const renderViewedPlaylist = (playlistId, scrollActive = false) => {
      const pl = engine.getPlaylist(playlistId);
      if (!pl) return;
      viewingPlaylistId = pl.id;
      viewedTracks = engine.getPlaylistTracks(pl.id);

      if (playlistNameEl) playlistNameEl.textContent = pl.name;
      if (trackCountEl) trackCountEl.textContent = `${viewedTracks.length} 首`;
      if (mobilePlaylistTab) mobilePlaylistTab.textContent = `歌单 (${viewedTracks.length})`;
      if (searchInput) searchInput.value = '';

      if (studioEl.dataset.renderedPlaylist === pl.id && trackListEl.children.length === viewedTracks.length) {
        trackRows = Array.from(trackListEl.querySelectorAll('.am-track-row'));
        syncActiveRowUI(scrollActive);
        renderPlaylistMenu();
        return;
      }

      const currentId = engine.getTrack()?.id || '';
      trackListEl.innerHTML = viewedTracks
        .map((t, i) => {
          const active = t.id === currentId;
          const thumbStyle = t.accent ? ` style="--thumb-accent:${escHtml(t.accent)}"` : '';
          const thumbHtml = t.cover
            ? `<img class="no-lightbox" src="${escHtml(t.cover)}" alt="" loading="lazy" decoding="async" width="44" height="44">`
            : `<span class="am-thumb-fallback"><i class="fas fa-music" aria-hidden="true"></i></span>`;
          return `<button class="am-track-row${active ? ' is-active' : ''}" type="button" role="option" aria-selected="${active ? 'true' : 'false'}" data-track-id="${escHtml(t.id)}" data-index="${i}">
            <span class="am-track-index" aria-hidden="true">
              <span class="am-track-num">${String(i + 1).padStart(2, '0')}</span>
              <span class="am-eq"><i></i><i></i><i></i></span>
            </span>
            <span class="am-track-thumb"${thumbStyle}>${thumbHtml}</span>
            <span class="am-track-meta">
              <strong class="am-track-title">${escHtml(t.title)}</strong>
              <span class="am-track-artist">${escHtml(t.artist)}${t.album ? ` · ${escHtml(t.album)}` : ''}</span>
            </span>
            <span class="am-track-dur">${escHtml(t.duration || '--:--')}</span>
          </button>`;
        })
        .join('');

      studioEl.dataset.renderedPlaylist = pl.id;
      trackRows = Array.from(trackListEl.querySelectorAll('.am-track-row'));
      trackListEl.scrollTop = 0;
      syncActiveRowUI(scrollActive);
      renderPlaylistMenu();
    };

    const syncTrackUI = (scrollRow = false) => {
      const track = engine.getTrack();
      if (!track) return;

      syncActiveRowUI(scrollRow);

      nowTitle.textContent = track.title;
      nowSub.textContent = `${track.artist}${track.album ? ` — ${track.album}` : ''}`;

      if (track.cover) {
        coverImg.hidden = false;
        coverPlaceholder.hidden = true;
        coverImg.onload = () => applyPaletteToStage(stage, coverImg, track.accent);
        coverImg.onerror = () => applyPaletteToStage(stage, null, track.accent);
        if (coverImg.getAttribute('src') !== track.cover) coverImg.src = track.cover;
        coverImg.alt = track.title;
        if (coverImg.complete && coverImg.naturalWidth) {
          applyPaletteToStage(stage, coverImg, track.accent);
        }
      } else {
        coverImg.hidden = true;
        coverPlaceholder.hidden = false;
        applyPaletteToStage(stage, null, track.accent);
      }

      if (renderedTrackId !== track.id) {
        renderedTrackId = track.id;
        loadTrackLyrics(track);
      }

      updateProgressUI(engine.getEffectiveTime(), engine.getEffectiveDuration());
      updateBufferUI();
      updatePlayStateUI();
    };

    const markUserScrolling = () => {
      if (isProgrammaticScroll) return;
      userScrollUntil = performance.now() + 3400;
      scrollVelocity = 0;
    };
    lyricsViewport.addEventListener('wheel', markUserScrolling, { passive: true, signal });
    lyricsViewport.addEventListener('touchstart', markUserScrolling, { passive: true, signal });

    /* ── Controls ── */

    playlistTrigger?.addEventListener('click', (e) => {
      e.stopPropagation();
      setPlaylistMenuOpen(!playlistMenuOpen);
    }, { signal });

    playlistMenu?.addEventListener('click', (e) => {
      const opt = e.target?.closest?.('.am-playlist-option');
      if (!opt) return;
      const plId = opt.dataset.playlistId;
      setPlaylistMenuOpen(false);
      if (plId && plId !== viewingPlaylistId) {
        renderViewedPlaylist(plId, false);
      }
    }, { signal });

    document.addEventListener('click', (e) => {
      if (!playlistMenuOpen) return;
      if (playlistTrigger?.contains(e.target) || playlistMenu?.contains(e.target)) return;
      setPlaylistMenuOpen(false);
    }, { signal });

    collapseSidebarBtn?.addEventListener('click', () => {
      setPlaylistMenuOpen(false);
      engine.setSidebarCollapsed(true);
      applySidebarCollapsedUI();
    }, { signal });

    expandSidebarBtn?.addEventListener('click', () => {
      engine.setSidebarCollapsed(false);
      applySidebarCollapsedUI();
    }, { signal });

    trackListEl.addEventListener('click', (e) => {
      const row = e.target?.closest?.('.am-track-row');
      if (!row) return;
      const trackId = row.dataset.trackId;
      if (!trackId) return;
      const current = engine.getTrack();
      if (current && current.id === trackId && viewingPlaylistId === state.activePlaylistId) {
        engine.togglePlay();
      } else {
        engine.selectTrackInPlaylist(viewingPlaylistId, trackId, { autoplay: true, seekTo: 0 });
      }
      if (window.innerWidth <= 860) {
        studioEl.dataset.mobileTab = 'player';
        mobileTabs.forEach((t) => {
          const on = t.dataset.tab === 'player';
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', String(on));
        });
      }
    }, { signal });

    playBtn.addEventListener('click', () => engine.togglePlay(), { signal });
    prevBtn.addEventListener('click', () => engine.prevTrack(), { signal });
    nextBtn.addEventListener('click', () => engine.nextTrack(true), { signal });
    modeBtn.addEventListener('click', () => engine.cycleMode(), { signal });
    muteBtn.addEventListener('click', () => engine.toggleMute(), { signal });

    const seekByClientX = (clientX, commit = false) => {
      const rect = scrubber.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const dur = engine.getEffectiveDuration();
      const target = ratio * dur;
      updateProgressUI(target, dur);
      if (commit && dur > 0) {
        userScrollUntil = 0;
        springBoostUntil = performance.now() + 900;
        engine.seekTo(target);
        syncLyricsFrame(target, false);
        ensureLoop();
      }
    };

    scrubber.addEventListener('pointerdown', (e) => {
      isDraggingScrub = true;
      scrubber.classList.add('is-dragging');
      try { scrubber.setPointerCapture(e.pointerId); } catch (err) {}
      seekByClientX(e.clientX, false);
    }, { signal });
    scrubber.addEventListener('pointermove', (e) => {
      if (isDraggingScrub) seekByClientX(e.clientX, false);
    }, { signal });
    const endScrub = (e) => {
      if (!isDraggingScrub) return;
      isDraggingScrub = false;
      scrubber.classList.remove('is-dragging');
      seekByClientX(e.clientX, true);
    };
    scrubber.addEventListener('pointerup', endScrub, { signal });
    scrubber.addEventListener('pointercancel', endScrub, { signal });

    let isDraggingVol = false;
    const setVolByClientX = (clientX) => {
      const rect = volumeSlider.getBoundingClientRect();
      engine.setVolume((clientX - rect.left) / Math.max(1, rect.width));
    };
    volumeSlider.addEventListener('pointerdown', (e) => {
      isDraggingVol = true;
      volumeSlider.classList.add('is-dragging');
      try { volumeSlider.setPointerCapture(e.pointerId); } catch (err) {}
      setVolByClientX(e.clientX);
    }, { signal });
    volumeSlider.addEventListener('pointermove', (e) => {
      if (isDraggingVol) setVolByClientX(e.clientX);
    }, { signal });
    const endVol = () => {
      isDraggingVol = false;
      volumeSlider.classList.remove('is-dragging');
    };
    volumeSlider.addEventListener('pointerup', endVol, { signal });
    volumeSlider.addEventListener('pointercancel', endVol, { signal });

    transToggleBtn?.addEventListener('click', () => {
      engine.setHideTranslation(!state.hideTranslation);
      applyTranslationUI();
      requestAnimationFrame(() => {
        if (activeLyricIdx >= 0) {
          scrollTarget = computeScrollTargetForIndex(activeLyricIdx);
          lyricsViewport.scrollTop = scrollTarget;
        }
      });
    }, { signal });

    lyricsToggleBtn.addEventListener('click', () => {
      const hidden = stage.classList.toggle('is-lyrics-hidden');
      lyricsToggleBtn.setAttribute('aria-pressed', String(!hidden));
    }, { signal });

    fullscreenBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleFullscreen();
    }, { signal });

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

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const q = searchInput.value.trim().toLocaleLowerCase();
        let visible = 0;
        trackRows.forEach((row, i) => {
          const t = viewedTracks[i];
          if (!t) return;
          const hay = `${t.title} ${t.artist} ${t.album}`.toLocaleLowerCase();
          const show = !q || hay.includes(q);
          row.hidden = !show;
          if (show) visible++;
        });
        if (trackCountEl) {
          trackCountEl.textContent = q ? `${visible} / ${viewedTracks.length} 首` : `${viewedTracks.length} 首`;
        }
      }, { signal });
    }

    document.addEventListener('keydown', (e) => {
      if (document.documentElement.classList.contains('search-open')) return;
      const target = e.target;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;
      if (typing) return;

      if (e.code === 'Space') {
        e.preventDefault();
        engine.togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        engine.seekTo(engine.getEffectiveTime() + 5);
        syncLyricsFrame(engine.getEffectiveTime(), true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        engine.seekTo(Math.max(0, engine.getEffectiveTime() - 5));
        syncLyricsFrame(engine.getEffectiveTime(), true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        engine.setVolume(audio.volume + 0.08);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        engine.setVolume(audio.volume - 0.08);
      } else if (e.key.toLowerCase() === 'n') {
        engine.nextTrack(true);
      } else if (e.key.toLowerCase() === 'p') {
        engine.prevTrack();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key === 'Escape') {
        if (playlistMenuOpen) {
          setPlaylistMenuOpen(false);
        } else if (isFullscreen) {
          exitFullscreen();
        }
      }
    }, { signal });

    const unsub = engine.subscribe((type) => {
      if (type === 'track') {
        syncTrackUI(true);
      } else if (type === 'playstate') {
        updatePlayStateUI();
      } else if (type === 'metadata') {
        const dur = engine.getEffectiveDuration();
        const curId = engine.getTrack()?.id;
        if (dur > 0 && curId) {
          const activeRow = trackRows.find((r) => r.dataset.trackId === curId);
          const durCell = activeRow?.querySelector('.am-track-dur');
          if (durCell) durCell.textContent = formatTime(dur);
        }
        updateProgressUI(engine.getEffectiveTime(), dur);
        syncLyricsFrame(engine.getEffectiveTime(), true);
      } else if (type === 'seek') {
        updateProgressUI(engine.getEffectiveTime(), engine.getEffectiveDuration());
        springBoostUntil = performance.now() + 900;
        syncLyricsFrame(engine.getEffectiveTime(), false);
        ensureLoop();
      } else if (type === 'buffer') {
        updateBufferUI();
      } else if (type === 'mode') {
        updateModeUI();
      } else if (type === 'volume') {
        updateVolumeUI();
      }
    });

    // Initial bind without interrupting live audio!
    studioEl.dataset.mobileTab = 'player';
    applySidebarCollapsedUI();
    applyTranslationUI();
    updateModeUI();
    updateVolumeUI();
    renderViewedPlaylist(viewingPlaylistId, false);

    const activeTrack = engine.getTrack();
    if (activeTrack && state.loadedSrc !== activeTrack.audio) {
      engine.ensureAudioLoaded(activeTrack, 'auto');
    }
    syncTrackUI(false);

    return () => {
      exitFullscreen(true);
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      ac.abort();
      unsub();
    };
  };

  /* ── View 2: Homepage Mini Player + Contextual Floating Now-Playing Dock ── */

  const mountMiniPlayers = (engine) => {
    const { audio, state } = engine;
    if (!state.tracks.length) return () => {};

    const ac = new AbortController();
    const { signal } = ac;

    const homePlayerEl = document.getElementById('fs-home-player');
    let heroVisible = Boolean(homePlayerEl);
    let dockCollapsed = !(!audio.paused && !audio.ended && window.innerWidth > 860);

    // Reuse or create persistent floating dock
    let dock = document.querySelector('.fs-mini-player');
    const radius = 23;
    const circumference = 2 * Math.PI * radius;

    if (!dock) {
      dock = document.createElement('aside');
      dock.className = 'fs-mini-player is-collapsed is-hidden';
      dock.setAttribute('aria-label', '悬浮音乐控制器');
      dock.innerHTML = `
        <div class="fs-mini-card">
          <div class="fs-mini-row">
            <a class="fs-mini-cover-link" href="/music/" title="打开音乐播放器与动态歌词">
              <img class="fs-mini-cover-img" src="" alt="" width="42" height="42" hidden>
              <span class="fs-mini-cover-fallback"><i class="fas fa-music" aria-hidden="true"></i></span>
              <span class="fs-mini-cover-badge" aria-hidden="true"><span class="am-eq"><i></i><i></i><i></i></span></span>
            </a>
            <a class="fs-mini-info" href="/music/" title="进入音乐页面查看歌词">
              <span class="fs-mini-title"></span>
              <span class="fs-mini-meta">
                <span class="fs-mini-artist"></span>
                <span>·</span>
                <span class="fs-mini-time">00:00</span>
              </span>
            </a>
            <div class="fs-mini-actions">
              <button class="fs-mini-btn is-play" type="button" aria-label="继续播放" title="播放 / 暂停">
                <i class="fas fa-play" aria-hidden="true"></i>
              </button>
              <button class="fs-mini-btn is-next" type="button" aria-label="下一首" title="下一首">
                <i class="fas fa-forward-step" aria-hidden="true"></i>
              </button>
              <button class="fs-mini-btn is-collapse" type="button" aria-label="收起播放器" title="收起为悬浮图标">
                <i class="fas fa-minus" aria-hidden="true"></i>
              </button>
            </div>
          </div>
          <div class="fs-mini-progress" role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="fs-mini-progress-fill"></div>
          </div>
        </div>

        <button class="fs-mini-disc" type="button" aria-label="展开音乐播放器" title="展开音乐播放器">
          <svg class="fs-mini-disc-ring" viewBox="0 0 50 50" aria-hidden="true">
            <circle class="ring-bg" cx="25" cy="25" r="${radius}"></circle>
            <circle class="ring-fg" cx="25" cy="25" r="${radius}" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${circumference.toFixed(2)}"></circle>
          </svg>
          <span class="fs-mini-disc-art">
            <img src="" alt="" width="38" height="38" hidden>
            <span class="fs-mini-disc-fallback"><i class="fas fa-music" aria-hidden="true"></i></span>
          </span>
        </button>
      `;
      document.body.appendChild(dock);
    }

    const hpCoverLink = homePlayerEl?.querySelector('.fs-hp-cover');
    const hpCoverImg = homePlayerEl?.querySelector('.fs-hp-cover-img');
    const hpCoverFallback = homePlayerEl?.querySelector('.fs-hp-cover-fallback');
    const hpTitle = homePlayerEl?.querySelector('.fs-hp-title');
    const hpArtist = homePlayerEl?.querySelector('.fs-hp-artist');
    const hpTime = homePlayerEl?.querySelector('.fs-hp-time');
    const hpPlayBtn = homePlayerEl?.querySelector('.fs-hp-btn.is-play');
    const hpNextBtn = homePlayerEl?.querySelector('.fs-hp-btn.is-next');
    const hpProgress = homePlayerEl?.querySelector('.fs-hp-progress');
    const hpProgressFill = homePlayerEl?.querySelector('.fs-hp-progress-fill');

    // Navbar Live Lyrics & Micro-Controls Pill (non-music pages only)
    const navEl = document.getElementById('nav');
    const navActions = navEl?.querySelector('.nav-actions');
    let navLyricsPill = navEl?.querySelector('#nav-lyrics-pill') || null;
    if (navEl && navActions && !navLyricsPill) {
      navLyricsPill = document.createElement('div');
      navLyricsPill.className = 'nav-lyrics-pill';
      navLyricsPill.id = 'nav-lyrics-pill';
      navLyricsPill.setAttribute('aria-label', '实时歌词与播放控制');
      navLyricsPill.innerHTML = `
        <a class="nav-lyrics-stage" href="/music/" title="打开音乐播放器查看完整歌词">
          <span class="nav-lyrics-eq" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="nav-lyrics-viewport">
            <span class="nav-lyrics-text"></span>
          </span>
        </a>
        <div class="nav-lyrics-controls">
          <button class="nav-lyrics-btn is-prev" type="button" aria-label="上一首" title="上一首">
            <i class="fas fa-backward-step" aria-hidden="true"></i>
          </button>
          <button class="nav-lyrics-btn is-play" type="button" aria-label="暂停" title="播放 / 暂停">
            <i class="fas fa-pause" aria-hidden="true"></i>
          </button>
          <button class="nav-lyrics-btn is-next" type="button" aria-label="下一首" title="下一首">
            <i class="fas fa-forward-step" aria-hidden="true"></i>
          </button>
        </div>
      `;
      navActions.insertBefore(navLyricsPill, navActions.firstChild);
    }

    const navLyricsViewport = navLyricsPill?.querySelector('.nav-lyrics-viewport');
    const navLyricsText = navLyricsPill?.querySelector('.nav-lyrics-text');
    const navPrevBtn = navLyricsPill?.querySelector('.nav-lyrics-btn.is-prev');
    const navPlayBtn = navLyricsPill?.querySelector('.nav-lyrics-btn.is-play');
    const navNextBtn = navLyricsPill?.querySelector('.nav-lyrics-btn.is-next');
    let navGraceTimer = 0;
    let navGraceActive = false;
    let navPillHover = false;
    let lastNavLyric = '';
    let navLyricsLoadedTrackId = '';

    const syncNavLyricsVisibility = () => {
      if (!navEl || !navLyricsPill) return;
      const playing = !audio.paused && !audio.ended;
      if (playing) {
        if (navGraceTimer) { clearTimeout(navGraceTimer); navGraceTimer = 0; }
        navGraceActive = false;
      }
      const show = playing || navGraceActive;
      navEl.classList.toggle('has-nav-lyrics', show);
      navLyricsPill.classList.toggle('is-playing', playing);
    };

    const syncNavLyricLine = () => {
      if (!navLyricsText) return;
      const line = engine.getCurrentLyricText(engine.getEffectiveTime());
      if (line && line !== lastNavLyric) {
        lastNavLyric = line;
        if (navLyricsViewport && navEl?.classList.contains('has-nav-lyrics')) {
          const prevW = navLyricsViewport.getBoundingClientRect().width;
          navLyricsText.textContent = line;
          if (prevW > 0) {
            navLyricsViewport.style.transition = 'none';
            navLyricsViewport.style.width = 'auto';
            const nextW = Math.ceil(navLyricsViewport.getBoundingClientRect().width);
            navLyricsViewport.style.width = `${prevW}px`;
            void navLyricsViewport.offsetWidth;
            navLyricsViewport.style.transition = '';
            navLyricsViewport.style.width = `${nextW}px`;
          } else {
            navLyricsViewport.style.width = '';
          }
        } else {
          navLyricsText.textContent = line;
        }
        navLyricsText.classList.remove('is-updating');
        void navLyricsText.offsetWidth;
        navLyricsText.classList.add('is-updating');
      }
    };

    navLyricsViewport?.addEventListener('transitionend', (event) => {
      if (event.propertyName === 'width') {
        navLyricsViewport.style.width = '';
      }
    }, { signal });

    const ensureNavTrackLyrics = () => {
      const track = engine.getTrack();
      if (!track) return;
      if (navLyricsLoadedTrackId !== track.id) {
        navLyricsLoadedTrackId = track.id;
        lastNavLyric = '';
        syncNavLyricLine();
        if (track.lrc) {
          engine.getTrackLyrics(track).then(() => {
            if (!signal.aborted && engine.getTrack()?.id === track.id) {
              syncNavLyricLine();
            }
          });
        }
      }
    };

    const dCoverLink = dock.querySelector('.fs-mini-cover-link');
    const dCoverImg = dock.querySelector('.fs-mini-cover-img');
    const dCoverFallback = dock.querySelector('.fs-mini-cover-fallback');
    const dDiscArt = dock.querySelector('.fs-mini-disc-art');
    const dDiscImg = dock.querySelector('.fs-mini-disc-art img');
    const dDiscFallback = dock.querySelector('.fs-mini-disc-fallback');
    const dTitle = dock.querySelector('.fs-mini-title');
    const dArtist = dock.querySelector('.fs-mini-artist');
    const dTime = dock.querySelector('.fs-mini-time');
    const dPlayBtn = dock.querySelector('.fs-mini-btn.is-play');
    const dNextBtn = dock.querySelector('.fs-mini-btn.is-next');
    const dCollapseBtn = dock.querySelector('.fs-mini-btn.is-collapse');
    const dDiscBtn = dock.querySelector('.fs-mini-disc');
    const dProgress = dock.querySelector('.fs-mini-progress');
    const dProgressFill = dock.querySelector('.fs-mini-progress-fill');
    const dRingFg = dock.querySelector('.ring-fg');

    const isWideDesktop = () => window.innerWidth >= 1420;

    const syncDockVisibility = () => {
      const playing = !audio.paused && !audio.ended;
      if (homePlayerEl) {
        const shouldShow = playing && !heroVisible;
        dock.classList.toggle('is-hidden', !shouldShow);
        if (shouldShow && !dock.dataset.userToggled) {
          dockCollapsed = window.innerWidth <= 860;
          dock.classList.toggle('is-collapsed', dockCollapsed);
        }
      } else {
        const shouldShow = playing || isWideDesktop();
        dock.classList.toggle('is-hidden', !shouldShow);
        if (playing && !dock.dataset.userToggled) {
          dockCollapsed = window.innerWidth <= 860;
          dock.classList.toggle('is-collapsed', dockCollapsed);
        } else if (!playing && !dock.dataset.userToggled) {
          dockCollapsed = true;
          dock.classList.add('is-collapsed');
        }
      }
    };

    let obs = null;
    if (homePlayerEl && 'IntersectionObserver' in window) {
      obs = new IntersectionObserver(
        (entries) => {
          heroVisible = entries[0]?.isIntersecting ?? true;
          syncDockVisibility();
        },
        { threshold: 0.1 }
      );
      obs.observe(homePlayerEl);
    }
    window.addEventListener('resize', () => {
      syncDockVisibility();
      if (navLyricsViewport) navLyricsViewport.style.width = '';
    }, { passive: true, signal });

    let isDraggingBar = false;

    const renderProgressValues = (cur, dur) => {
      const ratio = dur > 0 ? clamp(cur / dur, 0, 1) : 0;
      const pct = `${(ratio * 100).toFixed(2)}%`;
      const timeLabel = dur > 0 ? `${formatTime(cur)} / ${formatTime(dur)}` : formatTime(cur);

      if (hpProgressFill) hpProgressFill.style.width = pct;
      if (hpProgress) hpProgress.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
      if (hpTime) hpTime.textContent = timeLabel;

      dProgressFill.style.width = pct;
      dProgress.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
      dRingFg.style.strokeDashoffset = (circumference * (1 - ratio)).toFixed(2);
      dTime.textContent = timeLabel;
    };

    const syncProgress = () => {
      if (isDraggingBar) return;
      renderProgressValues(engine.getEffectiveTime(), engine.getEffectiveDuration());
    };

    const syncPlayState = () => {
      const playing = !audio.paused && !audio.ended;
      homePlayerEl?.classList.toggle('is-playing', playing);
      dock.classList.toggle('is-playing', playing);
      const iconHtml = `<i class="fas ${playing ? 'fa-pause' : 'fa-play'}" aria-hidden="true"></i>`;
      const label = playing ? '暂停' : '继续播放';
      if (hpPlayBtn) {
        hpPlayBtn.innerHTML = iconHtml;
        hpPlayBtn.setAttribute('aria-label', label);
      }
      dPlayBtn.innerHTML = iconHtml;
      dPlayBtn.setAttribute('aria-label', label);
      if (navPlayBtn) {
        navPlayBtn.innerHTML = iconHtml;
        navPlayBtn.setAttribute('aria-label', label);
      }
      syncDockVisibility();
      syncNavLyricsVisibility();
    };

    const syncTrack = () => {
      const track = engine.getTrack();
      if (!track) return;
      const hasCover = Boolean(track.cover);
      const accent = track.accent || '';

      if (hpTitle) hpTitle.textContent = track.title;
      if (hpArtist) hpArtist.textContent = track.artist;
      if (hpCoverLink) {
        if (accent) hpCoverLink.style.setProperty('--thumb-accent', accent);
        else hpCoverLink.style.removeProperty('--thumb-accent');
      }
      if (hpCoverImg) {
        hpCoverImg.hidden = !hasCover;
        if (hasCover) {
          hpCoverImg.src = track.cover;
          hpCoverImg.alt = track.title;
        }
      }
      if (hpCoverFallback) hpCoverFallback.hidden = hasCover;

      dTitle.textContent = track.title;
      dArtist.textContent = track.artist;
      if (dCoverLink) {
        if (accent) dCoverLink.style.setProperty('--thumb-accent', accent);
        else dCoverLink.style.removeProperty('--thumb-accent');
      }
      if (dDiscArt) {
        if (accent) dDiscArt.style.setProperty('--thumb-accent', accent);
        else dDiscArt.style.removeProperty('--thumb-accent');
      }
      dCoverImg.hidden = !hasCover;
      if (dCoverFallback) dCoverFallback.hidden = hasCover;
      dDiscImg.hidden = !hasCover;
      if (dDiscFallback) dDiscFallback.hidden = hasCover;
      if (hasCover) {
        dCoverImg.src = track.cover;
        dCoverImg.alt = track.title;
        dDiscImg.src = track.cover;
        dDiscImg.alt = track.title;
      }
      syncProgress();
      syncPlayState();
      ensureNavTrackLyrics();
    };

    const bindMiniScrubber = (barEl) => {
      if (!barEl) return;
      let dragging = false;

      const previewByX = (clientX, commit = false) => {
        const rect = barEl.getBoundingClientRect();
        const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        const dur = engine.getEffectiveDuration();
        if (dur <= 0) return;
        const target = ratio * dur;
        renderProgressValues(target, dur);
        if (commit) engine.seekTo(target);
      };

      barEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        dragging = true;
        isDraggingBar = true;
        barEl.classList.add('is-dragging');
        try { barEl.setPointerCapture(e.pointerId); } catch (err) {}
        previewByX(e.clientX, false);
      }, { signal });

      barEl.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        previewByX(e.clientX, false);
      }, { signal });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        isDraggingBar = false;
        barEl.classList.remove('is-dragging');
        previewByX(e.clientX, true);
      };

      barEl.addEventListener('pointerup', endDrag, { signal });
      barEl.addEventListener('pointercancel', endDrag, { signal });
    };

    hpPlayBtn?.addEventListener('click', () => engine.togglePlay(), { signal });
    hpNextBtn?.addEventListener('click', () => engine.nextTrack(true), { signal });
    bindMiniScrubber(hpProgress);

    const armNavGraceHide = () => {
      if (navGraceTimer) clearTimeout(navGraceTimer);
      navGraceActive = true;
      navGraceTimer = setTimeout(() => {
        if (navPillHover) {
          armNavGraceHide();
          return;
        }
        navGraceActive = false;
        navGraceTimer = 0;
        syncNavLyricsVisibility();
      }, 4500);
    };

    navLyricsPill?.addEventListener('mouseenter', () => { navPillHover = true; }, { signal });
    navLyricsPill?.addEventListener('mouseleave', () => { navPillHover = false; }, { signal });
    navPrevBtn?.addEventListener('click', () => engine.prevTrack(), { signal });
    navNextBtn?.addEventListener('click', () => engine.nextTrack(true), { signal });
    navPlayBtn?.addEventListener('click', () => {
      const wasPlaying = !audio.paused && !audio.ended;
      if (wasPlaying) armNavGraceHide();
      engine.togglePlay();
    }, { signal });

    dPlayBtn.addEventListener('click', () => engine.togglePlay(), { signal });
    dNextBtn.addEventListener('click', () => engine.nextTrack(true), { signal });
    bindMiniScrubber(dProgress);

    dCollapseBtn.addEventListener('click', () => {
      dockCollapsed = true;
      dock.dataset.userToggled = '1';
      dock.classList.add('is-collapsed');
    }, { signal });

    dDiscBtn.addEventListener('click', () => {
      dockCollapsed = false;
      dock.dataset.userToggled = '1';
      dock.classList.remove('is-collapsed');
    }, { signal });

    const unsub = engine.subscribe((type) => {
      if (type === 'track') syncTrack();
      else if (type === 'playstate') syncPlayState();
      else if (type === 'time' || type === 'metadata' || type === 'seek') {
        syncProgress();
        syncNavLyricLine();
      }
    });

    syncTrack();

    return () => {
      if (navGraceTimer) clearTimeout(navGraceTimer);
      navEl?.classList.remove('has-nav-lyrics');
      navLyricsPill?.remove();
      obs?.disconnect();
      ac.abort();
      unsub();
      dock.classList.add('is-hidden');
    };
  };

  /* ── Lightweight Same-Origin PJAX Router (Keeps Music Playing Continuously!) ── */

  const shouldUsePjax = (link, event) => {
    if (!link || event.defaultPrevented) return false;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    if (link.hasAttribute('download') || link.hasAttribute('data-no-pjax')) return false;
    const target = link.getAttribute('target');
    if (target && target !== '_self') return false;

    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      return false;
    }

    let url;
    try {
      url = new URL(link.href, window.location.origin);
    } catch (e) {
      return false;
    }
    if (url.origin !== window.location.origin) return false;
    // Standalone HTML5 mini-games under /games/<slug>/ use their own standalone page shell
    if (/^\/games\/[^/]+\/?/.test(url.pathname)) return false;
    // Non-HTML static assets / feeds
    if (/\.(xml|json|pdf|zip|png|jpe?g|webp|gif|svg|ico|mp3|m4a|flac|ogg|wav|lrc|txt|css|js)$/i.test(url.pathname)) {
      return false;
    }
    // Same path & search (only hash change)
    if (url.pathname === window.location.pathname && url.search === window.location.search) {
      return false;
    }
    return true;
  };

  const initApp = async () => {
    if (window.__fsMusicAppStarted) return;
    window.__fsMusicAppStarted = true;

    const engine = createAudioEngine();
    window.__fsMusicEngine = engine;
    await engine.loadTracks();

    let cleanupView = null;

    const mountForCurrentPage = async () => {
      if (cleanupView) {
        cleanupView();
        cleanupView = null;
      }
      await engine.loadTracks();

      const studio = document.getElementById('fs-music-studio');
      if (studio) {
        cleanupView = mountFullStudio(engine, studio);
      } else {
        cleanupView = mountMiniPlayers(engine);
      }
    };

    const PJAX_CACHE_LIMIT = 40;
    const pjaxCache = new Map();
    const pjaxInFlight = new Map();
    let parkedMusicStudio = null;
    let navToken = 0;

    // Slim top progress bar for uncached network navigations (zero flash on instant cache hits)
    let pjaxBar = document.getElementById('fs-pjax-bar');
    if (!pjaxBar) {
      pjaxBar = document.createElement('div');
      pjaxBar.id = 'fs-pjax-bar';
      pjaxBar.className = 'fs-pjax-bar';
      pjaxBar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(pjaxBar);
    }
    let barDelayTimer = 0;
    let barHideTimer = 0;

    const startPjaxBar = () => {
      if (barHideTimer) { clearTimeout(barHideTimer); barHideTimer = 0; }
      if (barDelayTimer) { clearTimeout(barDelayTimer); barDelayTimer = 0; }
      barDelayTimer = window.setTimeout(() => {
        barDelayTimer = 0;
        pjaxBar.classList.remove('is-done');
        pjaxBar.classList.add('is-loading');
      }, 75);
    };

    const finishPjaxBar = () => {
      if (barDelayTimer) {
        clearTimeout(barDelayTimer);
        barDelayTimer = 0;
        return;
      }
      if (!pjaxBar.classList.contains('is-loading')) return;
      pjaxBar.classList.remove('is-loading');
      pjaxBar.classList.add('is-done');
      barHideTimer = window.setTimeout(() => {
        barHideTimer = 0;
        pjaxBar.classList.remove('is-done');
      }, 260);
    };

    const getPjaxCacheKey = (parsedUrl) => `${parsedUrl.pathname}${parsedUrl.search}`;

    const setPjaxCache = (key, entry) => {
      if (pjaxCache.has(key)) pjaxCache.delete(key);
      pjaxCache.set(key, entry);
      if (pjaxCache.size > PJAX_CACHE_LIMIT) {
        const oldestKey = pjaxCache.keys().next().value;
        if (oldestKey) pjaxCache.delete(oldestKey);
      }
    };

    const fetchPageEntry = (parsedUrl, priority = 'high') => {
      const key = getPjaxCacheKey(parsedUrl);
      if (pjaxCache.has(key)) {
        return Promise.resolve(pjaxCache.get(key));
      }
      if (pjaxInFlight.has(key)) {
        return pjaxInFlight.get(key);
      }

      const fetchOpts = { credentials: 'same-origin' };
      if (priority) fetchOpts.priority = priority;

      const promise = fetch(parsedUrl.href, fetchOpts)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const contentType = res.headers.get('content-type') || '';
          if (!contentType.includes('text/html')) throw new Error('Not HTML');
          return res.text();
        })
        .then((htmlText) => {
          const nextDoc = new DOMParser().parseFromString(htmlText, 'text/html');
          const nextWrap = nextDoc.getElementById('body-wrap');
          if (!nextWrap) throw new Error('Missing #body-wrap');
          const entry = {
            title: nextDoc.title || document.title,
            bodyClass: nextDoc.body.className || '',
            bodyWrap: document.importNode(nextWrap, true),
          };
          setPjaxCache(key, entry);
          pjaxInFlight.delete(key);
          return entry;
        })
        .catch((err) => {
          pjaxInFlight.delete(key);
          throw err;
        });

      pjaxInFlight.set(key, promise);
      return promise;
    };

    const prefetchUrl = (rawHref, allowCurrent = false) => {
      if (navigator.connection?.saveData) return;
      let parsedUrl;
      try {
        parsedUrl = new URL(rawHref, window.location.origin);
      } catch (e) {
        return;
      }
      if (parsedUrl.origin !== window.location.origin) return;
      const key = getPjaxCacheKey(parsedUrl);
      if (!allowCurrent && key === `${window.location.pathname}${window.location.search}`) return;
      if (pjaxCache.has(key) || pjaxInFlight.has(key)) return;
      fetchPageEntry(parsedUrl, 'low').catch(() => {});
    };

    const navigatePjax = async (targetUrl, pushHistory = true) => {
      const token = ++navToken;
      let parsedUrl;
      try {
        parsedUrl = new URL(targetUrl, window.location.origin);
      } catch (e) {
        window.location.href = targetUrl;
        return;
      }

      // Close open search dialog if any
      const searchDialog = document.querySelector('dialog.site-search-dialog');
      if (searchDialog && searchDialog.open) searchDialog.close();

      const key = getPjaxCacheKey(parsedUrl);
      const isCached = pjaxCache.has(key);
      if (!isCached) startPjaxBar();

      try {
        const entry = await fetchPageEntry(parsedUrl, 'high');
        if (token !== navToken) return;

        const curWrap = document.getElementById('body-wrap');
        if (!curWrap) throw new Error('Missing #body-wrap');

        // Unmount previous music view cleanly (leaves persistent Audio untouched!)
        if (cleanupView) {
          cleanupView();
          cleanupView = null;
        }

        // Keep-Alive: detach live /music/ studio DOM instead of destroying decoded album covers & lyrics
        const liveMusicStudio = document.getElementById('fs-music-studio');
        if (liveMusicStudio) {
          parkedMusicStudio = liveMusicStudio;
          liveMusicStudio.remove();
        }

        document.documentElement.classList.add('fs-pjax-visited');
        document.title = entry.title || document.title;
        document.body.className = entry.bodyClass || '';

        const clonedWrap = entry.bodyWrap.cloneNode(true);
        if (parkedMusicStudio) {
          const placeholderStudio = clonedWrap.querySelector('#fs-music-studio');
          if (placeholderStudio) {
            placeholderStudio.replaceWith(parkedMusicStudio);
            parkedMusicStudio = null;
          }
        }
        curWrap.replaceWith(clonedWrap);

        if (pushHistory) {
          history.pushState({ fsPjax: true }, '', parsedUrl.pathname + parsedUrl.search + parsedUrl.hash);
        }

        if (parsedUrl.hash) {
          const anchor = document.getElementById(decodeURIComponent(parsedUrl.hash.slice(1)));
          if (anchor) anchor.scrollIntoView();
          else window.scrollTo(0, 0);
        } else {
          window.scrollTo(0, 0);
        }

        finishPjaxBar();

        // Re-initialize UI modules, games studio, footer brand & attach live persistent music engine
        if (typeof window.__fsReinitPage === 'function') window.__fsReinitPage();
        if (typeof window.__fsInitGamesStudio === 'function') window.__fsInitGamesStudio();
        if (typeof window.__fsInitFooterBrand === 'function') window.__fsInitFooterBrand();
        await mountForCurrentPage();
      } catch (err) {
        finishPjaxBar();
        if (token === navToken) {
          window.location.href = parsedUrl.href;
        }
      }
    };

    // Speculative hover & touchstart prefetch for instant perceived navigation
    let hoverPrefetchTimer = 0;
    const schedulePrefetch = (link, immediate = false) => {
      if (!link || !shouldUsePjax(link, { button: 0 })) return;
      if (hoverPrefetchTimer) { clearTimeout(hoverPrefetchTimer); hoverPrefetchTimer = 0; }
      if (immediate) {
        prefetchUrl(link.href);
      } else {
        hoverPrefetchTimer = window.setTimeout(() => {
          hoverPrefetchTimer = 0;
          prefetchUrl(link.href);
        }, 35);
      }
    };

    document.addEventListener('pointerover', (event) => {
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      const isNavLink = Boolean(link.closest('#nav'));
      schedulePrefetch(link, isNavLink);
    }, { passive: true });

    document.addEventListener('touchstart', (event) => {
      const link = event.target?.closest?.('a[href]');
      if (link) schedulePrefetch(link, true);
    }, { passive: true });

    document.addEventListener('click', (event) => {
      const link = event.target?.closest?.('a[href]');
      if (!shouldUsePjax(link, event)) return;
      event.preventDefault();
      navigatePjax(link.href, true);
    });

    window.addEventListener('popstate', () => {
      navigatePjax(window.location.href, false);
    });

    // Warm up current page + primary navbar routes shortly after load for instant tab switching
    const warmPrimaryNav = () => {
      if (navigator.connection?.saveData) return;
      prefetchUrl(window.location.href, true);
      const navLinks = Array.from(document.querySelectorAll('#nav .menus_items a.site-page[href]'));
      navLinks.forEach((a, idx) => {
        window.setTimeout(() => prefetchUrl(a.href), 120 + idx * 80);
      });
    };
    window.setTimeout(warmPrimaryNav, 180);

    await mountForCurrentPage();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp, { once: true });
  } else {
    initApp();
  }
})();
