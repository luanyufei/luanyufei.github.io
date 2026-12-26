---
title: Fee MC World 实时地图
date: 2026-12-27 01:20:00
comments: false
---

{% raw %}
<style>
  body.is-mc-map-page #page-header #page-site-info {
    position: relative !important;
    z-index: 3 !important;
    width: min(calc(100% - 4rem), 1280px) !important;
    pointer-events: auto !important;
  }
  body.is-mc-map-page #page-header #page-site-info .fs-unified-hero {
    display: flex !important;
    flex-direction: row !important;
    flex-wrap: wrap !important;
    align-items: center !important;
    justify-content: space-between !important;
    gap: 0.75rem 1.25rem !important;
    width: 100% !important;
  }
  body.is-mc-map-page #page-site-info .fs-hero-title {
    margin: 0 !important;
  }
  .mc-map-actions {
    position: relative;
    z-index: 4;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    pointer-events: auto;
  }
  .mc-map-actions-fallback {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 0.75rem;
  }
  .mc-map-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--fs-line-strong);
    background: var(--fs-surface);
    color: var(--fs-ink) !important;
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1.2;
    padding: 0.44rem 0.78rem;
    border-radius: 8px;
    cursor: pointer;
    text-decoration: none !important;
    border-bottom: 1px solid var(--fs-line-strong) !important;
    transition: border-color 160ms ease, background-color 160ms ease, color 160ms ease;
  }
  .mc-map-btn:hover,
  .mc-map-btn:focus-visible {
    border-color: var(--fs-accent, #c9401a) !important;
    color: var(--fs-accent, #c9401a) !important;
    text-decoration: none !important;
  }
  .mc-map-btn.is-active {
    background: var(--fs-accent, #c9401a);
    border-color: var(--fs-accent, #c9401a) !important;
    color: #fff !important;
  }
  .mc-map-stage {
    min-height: clamp(500px, 74vh, 840px) !important;
  }
  .mc-map-frame {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
    background: #121211;
  }
  .mc-map-progress-overlay {
    position: absolute;
    inset: 0;
    z-index: 4;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    padding: 2rem 1.5rem;
    background: var(--fs-surface, #191917);
    transition: opacity 360ms ease, visibility 360ms ease;
  }
  .mc-map-progress-overlay.is-hidden {
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }
  #article-container .mc-map-progress-overlay img.mc-map-logo {
    width: 210px !important;
    max-width: 210px !important;
    height: auto !important;
    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    background: transparent !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  .mc-map-progress-box {
    width: min(380px, 88%);
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }
  .mc-map-progress-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.85rem;
    color: var(--fs-ink);
  }
  .mc-map-progress-stage {
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mc-map-progress-pct {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-weight: 700;
    font-size: 0.85rem;
    color: var(--fs-accent, #c9401a);
    flex-shrink: 0;
  }
  .mc-map-progress-track {
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background: var(--fs-line-strong, rgba(128, 128, 128, 0.25));
    overflow: hidden;
  }
  .mc-map-progress-fill {
    width: 6%;
    height: 100%;
    border-radius: 999px;
    background: var(--fs-accent, #c9401a);
    transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .mc-map-progress-detail {
    margin: 0;
    min-height: 1.2em;
    font-size: 0.76rem;
    color: var(--fs-ink-muted, #8a8882);
    text-align: center;
  }
</style>

<section class="mc-map-shell" aria-label="Fee MC World 实时地图区域">
  <div class="mc-map-actions-fallback" id="mc-map-actions-host">
    <div class="mc-map-actions" id="mc-map-actions" role="group" aria-label="地图视角与操作">
      <button type="button" class="mc-map-btn is-active" data-mc-view="diorama">沙盘视角</button>
      <button type="button" class="mc-map-btn" data-mc-view="flat">俯视 2D</button>
      <button type="button" class="mc-map-btn" data-mc-view="free3d">自由 3D</button>
      <button type="button" class="mc-map-btn" id="mc-map-fullscreen">全屏</button>
      <a class="mc-map-btn" id="mc-map-external" href="http://n3-10.yxsjcloud.com:20124/#world:-192:64:-32:320:0.78:0.78:0:0:perspective" target="_blank" rel="noopener noreferrer">新窗口打开 ↗</a>
    </div>
  </div>

  <div class="mc-map-stage" id="mc-map-embed-slot">
    <div class="mc-map-progress-overlay" id="mc-map-overlay" role="status" aria-live="polite">
      <img class="mc-map-logo no-lazy no-lightbox" src="/image/feemcworld-logo.webp" alt="Fee MC World" width="210" height="105">
      <div class="mc-map-progress-box">
        <div class="mc-map-progress-head">
          <span class="mc-map-progress-stage" id="mc-map-stage-text">正在连接 Fee MC World 互动地图…</span>
          <span class="mc-map-progress-pct" id="mc-map-pct-text">5%</span>
        </div>
        <div class="mc-map-progress-track">
          <div class="mc-map-progress-fill" id="mc-map-fill"></div>
        </div>
        <p class="mc-map-progress-detail" id="mc-map-detail-text">首次访问需下载 ATM10A 全模组材质图集，完成后自动缓存在本地</p>
      </div>
    </div>
  </div>
</section>

<script>
(function () {
  var MAP_HTTPS_ORIGIN = (window.location.hostname === "luanyufei.cn" || window.location.hostname === "www.luanyufei.cn" || /\.edgeone\.dev$/.test(window.location.hostname))
    ? (window.location.origin + "/bluemap")
    : "https://luanyufei.cn/bluemap";
  var MAP_DIRECT_HTTP = "http://n3-10.yxsjcloud.com:20124";

  // 以主世界出生点 (-192, 64, -32) 为默认镜头中心
  var VIEW_HASHES = {
    diorama: "#world:-192:64:-32:320:0.78:0.78:0:0:perspective",
    flat: "#world:-192:64:-32:450:0:0:0:0:flat",
    free3d: "#world:-192:64:-32:160:0.45:0.45:0:0:perspective"
  };

  // 将操作按钮组移动到页面主标题（Fee MC World 实时地图）右侧
  var actionsEl = document.getElementById("mc-map-actions");
  var actionsHost = document.getElementById("mc-map-actions-host");
  var heroContainer = document.querySelector("#page-site-info .fs-unified-hero") || document.getElementById("page-site-info");
  if (actionsEl && heroContainer) {
    heroContainer.appendChild(actionsEl);
    if (actionsHost && actionsHost.parentNode) {
      actionsHost.parentNode.removeChild(actionsHost);
    }
  }

  var slot = document.getElementById("mc-map-embed-slot");
  var overlay = document.getElementById("mc-map-overlay");
  var stageEl = document.getElementById("mc-map-stage-text");
  var pctEl = document.getElementById("mc-map-pct-text");
  var fillEl = document.getElementById("mc-map-fill");
  var detailEl = document.getElementById("mc-map-detail-text");
  var extLink = document.getElementById("mc-map-external");
  var fsBtn = document.getElementById("mc-map-fullscreen");
  var viewBtns = document.querySelectorAll("[data-mc-view]");
  if (!slot) return;

  var isHttpsPage = window.location.protocol === "https:";
  var embedOrigin = isHttpsPage ? MAP_HTTPS_ORIGIN.replace(/\/+$/, "") : MAP_DIRECT_HTTP;
  var externalOrigin = isHttpsPage ? MAP_HTTPS_ORIGIN.replace(/\/+$/, "") : MAP_DIRECT_HTTP;
  var currentView = "diorama";
  var currentPct = 5;
  var isReady = false;
  var iframe = null;

  function buildUrl(origin, viewKey) {
    return origin + "/index.html?v=4" + (VIEW_HASHES[viewKey] || VIEW_HASHES.diorama);
  }

  function setProgress(pct, stage, detail) {
    var clamped = Math.max(currentPct, Math.min(100, Math.round(pct)));
    currentPct = clamped;
    if (pctEl) pctEl.textContent = clamped + "%";
    if (fillEl) fillEl.style.width = clamped + "%";
    if (stage && stageEl) stageEl.textContent = stage;
    if (typeof detail === "string" && detail && detailEl) detailEl.textContent = detail;
    if (clamped >= 100 && !isReady) {
      isReady = true;
      setTimeout(function () {
        if (overlay) overlay.classList.add("is-hidden");
      }, 260);
    }
  }

  function updateExternalLink() {
    if (extLink) extLink.href = buildUrl(externalOrigin, currentView);
  }

  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || d.type !== "feemc-bluemap-progress") return;
    setProgress(d.pct, d.stage, d.detail);
  });

  var watcher = setInterval(function () {
    if (isReady) {
      clearInterval(watcher);
      return;
    }
    if (currentPct < 14) {
      setProgress(currentPct + 1);
    }
    if (!iframe) return;
    try {
      var iw = iframe.contentWindow;
      var idoc = iframe.contentDocument;
      if (!iw || !idoc || !idoc.body) return;
      var txt = idoc.body.innerText || "";
      var hasCanvas = !!idoc.querySelector("canvas");
      var entries = iw.performance ? iw.performance.getEntriesByType("resource") : [];
      var hasTex = false;
      var tileCount = 0;
      for (var i = 0; i < entries.length; i++) {
        var n = entries[i].name || "";
        if (n.indexOf("textures.json") !== -1) hasTex = true;
        if (n.indexOf("/tiles/") !== -1) tileCount++;
      }
      if (hasTex && currentPct < 86) {
        setProgress(86, "材质加载完成，正在渲染 3D 地形…", "");
      }
      if (hasCanvas && txt.indexOf("Loading") === -1 && hasTex && tileCount >= 3) {
        setProgress(100, "地图加载完成", "");
      }
    } catch (e) {}
  }, 300);

  function mountIframe() {
    iframe = document.createElement("iframe");
    iframe.className = "mc-map-frame";
    iframe.title = "Fee MC World 互动地图";
    iframe.allowFullscreen = true;
    iframe.loading = "eager";
    iframe.referrerPolicy = "no-referrer";
    iframe.src = buildUrl(embedOrigin, currentView);
    iframe.addEventListener("load", function () {
      if (!isHttpsPage) {
        setProgress(65, "正在渲染 3D 地图…", "");
        setTimeout(function () { setProgress(100, "地图加载完成", ""); }, 2000);
      }
    });
    slot.insertBefore(iframe, overlay);
  }

  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(mountIframe);
  } else {
    setTimeout(mountIframe, 0);
  }

  viewBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var view = btn.getAttribute("data-mc-view");
      if (!view || !VIEW_HASHES[view]) return;
      currentView = view;
      viewBtns.forEach(function (b) { b.classList.toggle("is-active", b === btn); });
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
    });
  });

  if (fsBtn) {
    fsBtn.addEventListener("click", function () {
      if (!document.fullscreenElement) {
        (slot.requestFullscreen || slot.webkitRequestFullscreen || function () {}).call(slot);
      } else if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    });
  }

  updateExternalLink();
})();
</script>
{% endraw %}
