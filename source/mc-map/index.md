---
title: Fee MC World 实时地图
date: 2026-12-27 01:20:00
comments: false
---

{% raw %}
<style>
  .mc-map-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    margin-bottom: 0.85rem;
    padding: 0.65rem 0.9rem;
    border: 1px solid var(--fs-line-strong);
    border-radius: 12px;
    background: var(--fs-surface);
  }
  .mc-map-meta {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.875rem;
    color: var(--fs-ink-muted, var(--fs-ink));
  }
  .mc-map-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--fs-accent, #c9401a);
    flex-shrink: 0;
  }
  .mc-map-badge {
    font-size: 0.75rem;
    padding: 0.15rem 0.5rem;
    border: 1px solid var(--fs-line-strong);
    border-radius: 999px;
    color: var(--fs-ink-muted, var(--fs-ink));
  }
  .mc-map-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }
  .mc-map-btn {
    appearance: none;
    border: 1px solid var(--fs-line-strong);
    background: transparent;
    color: var(--fs-ink);
    font-size: 0.8125rem;
    line-height: 1.2;
    padding: 0.42rem 0.72rem;
    border-radius: 8px;
    cursor: pointer;
    text-decoration: none;
    transition: border-color 160ms ease, background-color 160ms ease, color 160ms ease;
  }
  .mc-map-btn:hover,
  .mc-map-btn:focus-visible {
    border-color: var(--fs-accent, #c9401a);
    color: var(--fs-accent, #c9401a);
  }
  .mc-map-btn.is-active {
    background: var(--fs-accent, #c9401a);
    border-color: var(--fs-accent, #c9401a);
    color: #fff;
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
  .mc-map-fallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 0.85rem;
    padding: 2rem 1.5rem;
    max-width: 480px;
  }
  .mc-map-fallback-cta {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.62rem 1.2rem;
    border-radius: 999px;
    background: var(--fs-accent, #c9401a);
    color: #fff !important;
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none !important;
    transition: opacity 160ms ease, transform 160ms ease;
  }
  .mc-map-fallback-cta:hover {
    opacity: 0.92;
    transform: translateY(-1px);
  }
  .mc-map-fallback-hint {
    font-size: 0.78rem;
    line-height: 1.6;
    color: var(--fs-ink-muted, #6f6e69);
    margin: 0;
  }
</style>

<section class="mc-map-shell" aria-label="Fee MC World 实时地图区域">
  <div class="mc-map-toolbar">
    <div class="mc-map-meta">
      <span class="mc-map-dot" aria-hidden="true"></span>
      <strong>ATM10A 互动沙盘地图</strong>
      <span class="mc-map-badge">每小时增量更新</span>
    </div>
    <div class="mc-map-actions" role="group" aria-label="地图视角与操作">
      <button type="button" class="mc-map-btn is-active" data-mc-view="diorama">沙盘视角</button>
      <button type="button" class="mc-map-btn" data-mc-view="flat">俯视 2D</button>
      <button type="button" class="mc-map-btn" data-mc-view="free3d">自由 3D</button>
      <button type="button" class="mc-map-btn" id="mc-map-fullscreen">全屏</button>
      <a class="mc-map-btn" id="mc-map-external" href="http://n3-10.yxsjcloud.com:20124/#world:0:64:0:360:0.78:0.78:0:0:perspective" target="_blank" rel="noopener noreferrer">新窗口打开 ↗</a>
    </div>
  </div>

  <div class="mc-map-stage" id="mc-map-embed-slot">
    <div class="mc-map-placeholder" id="mc-map-loading">
      <img class="mc-map-placeholder-logo no-lazy no-lightbox" src="/image/feemcworld-logo.webp" alt="Fee MC World" width="220" height="110">
      <p class="mc-map-placeholder-title">正在连接 Fee MC World 互动地图…</p>
      <p class="mc-map-placeholder-desc">BlueMap 正在加载 3D 沙盘切片，首次打开可能需要数秒。</p>
    </div>
  </div>
</section>

<script>
(function () {
  // 通过 EdgeOne Makers Edge Function (/bluemap/*) 反向代理游戏服 BlueMap（HTTPS 同源直显 + 1 小时缓存）
  var MAP_HTTPS_ORIGIN = (window.location.hostname === "luanyufei.cn" || window.location.hostname === "www.luanyufei.cn" || /\.edgeone\.dev$/.test(window.location.hostname))
    ? (window.location.origin + "/bluemap")
    : "https://luanyufei.cn/bluemap";
  var MAP_DIRECT_HTTP = "http://n3-10.yxsjcloud.com:20124";

  var VIEW_HASHES = {
    diorama: "#world:0:64:0:360:0.78:0.78:0:0:perspective",
    flat: "#world:0:64:0:480:0:0:0:0:flat",
    free3d: "#world:0:64:0:180:0.45:0.45:0:0:perspective"
  };

  var slot = document.getElementById("mc-map-embed-slot");
  var extLink = document.getElementById("mc-map-external");
  var fsBtn = document.getElementById("mc-map-fullscreen");
  var viewBtns = document.querySelectorAll("[data-mc-view]");
  if (!slot) return;

  var isHttpsPage = window.location.protocol === "https:";
  var embedOrigin = isHttpsPage ? MAP_HTTPS_ORIGIN.replace(/\/+$/, "") : MAP_DIRECT_HTTP;
  var externalOrigin = isHttpsPage ? MAP_HTTPS_ORIGIN.replace(/\/+$/, "") : MAP_DIRECT_HTTP;
  var currentView = "diorama";
  var iframe = null;

  function buildUrl(origin, viewKey) {
    return origin + "/index.html" + (VIEW_HASHES[viewKey] || VIEW_HASHES.diorama);
  }

  function updateExternalLink() {
    if (extLink) extLink.href = buildUrl(externalOrigin, currentView);
  }

  function mountIframe() {
    slot.innerHTML = "";
    iframe = document.createElement("iframe");
    iframe.className = "mc-map-frame";
    iframe.title = "Fee MC World 互动地图";
    iframe.allowFullscreen = true;
    iframe.loading = "eager";
    iframe.referrerPolicy = "no-referrer";
    iframe.src = buildUrl(embedOrigin, currentView);
    slot.appendChild(iframe);
  }

  function mountHttpsFallback() {
    slot.innerHTML =
      '<div class="mc-map-fallback">' +
        '<img class="mc-map-placeholder-logo no-lazy no-lightbox" src="/image/feemcworld-logo.webp" alt="Fee MC World" width="220" height="110">' +
        '<p class="mc-map-placeholder-title">Fee MC World 3D 沙盘地图已就绪</p>' +
        '<a class="mc-map-fallback-cta" id="mc-map-fallback-link" href="' + buildUrl(externalOrigin, currentView) + '" target="_blank" rel="noopener noreferrer">在新窗口打开互动地图 ↗</a>' +
        '<p class="mc-map-fallback-hint">当前站点使用 HTTPS，浏览器会拦截直接内嵌 HTTP 端口。在腾讯云 EdgeOne 将 <code>n3-10.yxsjcloud.com:20124</code> 绑定为 HTTPS 域名（如 <code>https://map.luanyufei.cn</code>）并填入本页 <code>MAP_HTTPS_ORIGIN</code> 即可站内直显。</p>' +
      '</div>';
  }

  viewBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var view = btn.getAttribute("data-mc-view");
      if (!view || !VIEW_HASHES[view]) return;
      currentView = view;
      viewBtns.forEach(function (b) { b.classList.toggle("is-active", b === btn); });
      updateExternalLink();
      if (iframe) {
        iframe.src = buildUrl(embedOrigin, currentView);
      } else {
        var fl = document.getElementById("mc-map-fallback-link");
        if (fl) fl.href = buildUrl(externalOrigin, currentView);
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
  if (embedOrigin) {
    mountIframe();
  } else {
    mountHttpsFallback();
  }
})();
</script>
{% endraw %}
