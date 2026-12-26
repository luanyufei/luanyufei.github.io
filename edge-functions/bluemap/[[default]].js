const ORIGIN = "http://n3-10.yxsjcloud.com:20124";
const CACHE_NAME = "feemc-bluemap-edge-v2";
const ESTIMATED_TEXTURES_BYTES = "30104988";

const INJECTED_BRIDGE_SCRIPT = `<script>
(function () {
  var CACHE_KEY = "feemc-bluemap-client-v1";
  var TEX_TTL_MS = 24 * 60 * 60 * 1000;
  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  var tilesDone = 0;
  var texDone = false;
  var readySent = false;

  function notify(pct, stage, detail) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: "feemc-bluemap-progress",
          pct: pct,
          stage: stage || "",
          detail: detail || ""
        }, "*");
      }
    } catch (e) {}
  }

  function isLoadingTextVisible() {
    var txt = (document.body && document.body.innerText) || "";
    return /Loading map|Loading/i.test(txt);
  }

  function checkReady() {
    if (readySent) return;
    if (texDone && !isLoadingTextVisible() && (tilesDone >= 2 || document.querySelector("canvas"))) {
      readySent = true;
      notify(100, "地图加载完成", "");
    }
  }

  notify(8, "正在初始化 BlueMap 引擎…", "");

  if (origFetch) {
    window.fetch = function (input, init) {
      var rawUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
      var absUrl = rawUrl;
      try { absUrl = new URL(rawUrl, window.location.href).href; } catch (e) {}

      // 1. Intercept textures.json: strip random ?digits cache-buster, use Browser Cache API + real byte progress
      if (/\/textures\.json(\?|$)/i.test(absUrl)) {
        var cleanUrl = absUrl.replace(/\?\d+$/, "");
        var fetchReq = function () {
          notify(16, "正在下载 ATM10A 模组材质图集…", "首次访问需加载全模组材质，之后自动缓存秒开");
          return origFetch(cleanUrl, init).then(function (res) {
            if (!res.ok || !res.body || !res.body.getReader) {
              texDone = true;
              notify(85, "材质加载完成，正在加载地形…", "");
              return res;
            }
            var total = Number(res.headers.get("content-length")) || Number(res.headers.get("x-estimated-bytes")) || 30104988;
            var reader = res.body.getReader();
            var chunks = [];
            var loaded = 0;
            var lastEmit = 0;

            function pump() {
              return reader.read().then(function (step) {
                if (step.done) {
                  var blob = new Blob(chunks, { type: "application/json" });
                  var outHeaders = new Headers(res.headers);
                  outHeaders.set("content-type", "application/json");
                  outHeaders.set("x-feemc-cached-at", String(Date.now()));
                  if ("caches" in window) {
                    caches.open(CACHE_KEY).then(function (c) {
                      return c.put(cleanUrl, new Response(blob.slice(0), { status: 200, headers: outHeaders }));
                    }).catch(function () {});
                  }
                  texDone = true;
                  notify(85, "材质解析中，正在构建 3D 沙盘地形…", "");
                  setTimeout(checkReady, 300);
                  return new Response(blob, { status: res.status, statusText: res.statusText, headers: outHeaders });
                }
                chunks.push(step.value);
                loaded += step.value.byteLength;
                var now = Date.now();
                if (now - lastEmit > 120) {
                  lastEmit = now;
                  var ratio = Math.min(1, loaded / total);
                  var pct = 16 + Math.round(ratio * 68);
                  notify(
                    pct,
                    "正在下载 ATM10A 模组材质图集…",
                    (loaded / 1048576).toFixed(1) + " / " + (total / 1048576).toFixed(1) + " MB"
                  );
                }
                return pump();
              });
            }
            return pump();
          });
        };

        if ("caches" in window) {
          return caches.open(CACHE_KEY).then(function (cache) {
            return cache.match(cleanUrl).then(function (hit) {
              if (hit) {
                var ts = Number(hit.headers.get("x-feemc-cached-at") || 0);
                if (!ts || (Date.now() - ts < TEX_TTL_MS)) {
                  texDone = true;
                  notify(84, "已命中本地材质缓存，正在构建 3D 沙盘…", "秒开模式");
                  setTimeout(checkReady, 300);
                  return hit;
                }
              }
              return fetchReq();
            });
          }).catch(fetchReq);
        }
        return fetchReq();
      }

      // 2. Replace random ?digits cache-buster on tiles with 1-hour bucket so EdgeOne & browser cache hit cleanly
      if (/\/tiles\//i.test(absUrl)) {
        var hourBucket = Math.floor(Date.now() / 3600000);
        var stableTileUrl = absUrl.replace(/\?\d+$/, "") + "?h=" + hourBucket;
        var nextInput = (typeof input === "string") ? stableTileUrl : new Request(stableTileUrl, input);
        return origFetch(nextInput, init).then(function (res) {
          if (!readySent) {
            tilesDone++;
            if (texDone) {
              var p = Math.min(98, 85 + tilesDone * 2);
              notify(p, "正在加载 3D 地形切片…", "已载入 " + tilesDone + " 块");
            }
            checkReady();
          }
          return res;
        });
      }

      if (/\/settings\.json(\?|$)/i.test(absUrl)) {
        notify(13, "正在读取世界配置…", "");
      }

      return origFetch(input, init);
    };
  }

  var poll = setInterval(function () {
    if (readySent) {
      clearInterval(poll);
      return;
    }
    checkReady();
  }, 250);

  // Failsafe: never leave progress overlay stuck forever if BlueMap already rendered
  setTimeout(function () {
    if (!readySent && !isLoadingTextVisible() && document.querySelector("canvas")) {
      readySent = true;
      notify(100, "地图加载完成", "");
    }
  }, 15000);
})();
</script>`;

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  if (url.pathname === "/bluemap" || url.pathname === "/bluemap/") {
    return Response.redirect(url.origin + "/bluemap/index.html" + url.search, 301);
  }

  const subPath = url.pathname.replace(/^\/bluemap/, "") || "/index.html";
  const isLive = /\/live\/(players|markers)\.json$/i.test(subPath);
  const isIndexHtml = subPath === "/index.html";
  const isTextures = /\/textures\.json$/i.test(subPath);
  const isImmutableAsset = /^\/assets\//i.test(subPath) || /^\/lang\//i.test(subPath);
  const isTile = /\/tiles\//i.test(subPath);

  // Strip BlueMap's random ?123456 cache-buster when fetching from origin for stable caching
  const stripQuery = isTextures || isImmutableAsset || isTile || isIndexHtml || /\/settings\.json$/i.test(subPath);
  const upstreamQuery = stripQuery ? "" : url.search;
  const targetUrl = ORIGIN + subPath + upstreamQuery;

  // Try EdgeOne independent cache for fast static assets, settings, and tiles (skip live endpoints & huge 30MB textures.json)
  const useEdgeCache = request.method === "GET" && !isLive && !isTextures && !isIndexHtml;
  const hourBucket = Math.floor(Date.now() / 3600000);
  const cacheKeyUrl = isImmutableAsset
    ? `${url.origin}/bluemap${subPath}`
    : `${url.origin}/bluemap${subPath}?h=${hourBucket}`;

  let edgeCache = null;
  let cacheReq = null;
  if (useEdgeCache && typeof caches !== "undefined" && caches.open) {
    try {
      edgeCache = await caches.open(CACHE_NAME);
      cacheReq = new Request(cacheKeyUrl, {
        eo: { cacheKey: cacheKeyUrl },
      });
      const cached = await edgeCache.match(cacheReq);
      if (cached) {
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set("x-feemc-edge-cache", "HIT");
        return new Response(cached.body, {
          status: cached.status,
          statusText: cached.statusText,
          headers: hitHeaders,
        });
      }
    } catch (e) {
      edgeCache = null;
    }
  }

  const reqHeaders = new Headers();
  for (const name of ["accept", "if-modified-since", "if-none-match"]) {
    const val = request.headers.get(name);
    if (val) reqHeaders.set(name, val);
  }

  let upstream;
  try {
    upstream = await fetch(targetUrl, {
      method: request.method === "HEAD" ? "GET" : request.method,
      headers: reqHeaders,
      redirect: "follow",
    });
  } catch (err) {
    return new Response("BlueMap origin unreachable: " + (err && err.message ? err.message : String(err)), {
      status: 502,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const resHeaders = new Headers(upstream.headers);
  // EdgeOne fetch() auto-decompresses gzip upstream bodies; strip stale encoding/length headers
  resHeaders.delete("content-encoding");
  resHeaders.delete("content-length");
  resHeaders.delete("transfer-encoding");
  resHeaders.delete("x-frame-options");
  resHeaders.set("access-control-allow-origin", "*");
  resHeaders.set("x-feemc-edge-cache", "MISS");

  if (isTextures) {
    resHeaders.set("x-estimated-bytes", ESTIMATED_TEXTURES_BYTES);
    resHeaders.set("cache-control", "public, max-age=86400, s-maxage=86400");
  } else if (isLive) {
    resHeaders.set("cache-control", "public, max-age=5");
  } else if (isIndexHtml) {
    resHeaders.set("cache-control", "public, max-age=120");
  } else if (isImmutableAsset) {
    resHeaders.set("cache-control", "public, max-age=86400, s-maxage=86400, immutable");
  } else {
    resHeaders.set("cache-control", "public, max-age=3600, s-maxage=3600");
  }

  // Inject lightweight progress + local Cache API bridge into BlueMap's index.html
  if (isIndexHtml && upstream.ok && request.method !== "HEAD") {
    let html = await upstream.text();
    if (html.includes("</head>")) {
      html = html.replace("</head>", INJECTED_BRIDGE_SCRIPT + "\n</head>");
    } else {
      html = INJECTED_BRIDGE_SCRIPT + html;
    }
    return new Response(html, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: resHeaders,
    });
  }

  const response = new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  });

  if (edgeCache && cacheReq && (upstream.status === 200 || upstream.status === 204)) {
    try {
      const toCache = response.clone();
      const putPromise = edgeCache.put(cacheReq, toCache).catch(() => {});
      if (typeof context.waitUntil === "function") {
        context.waitUntil(putPromise);
      }
    } catch (e) {}
  }

  return response;
}

export default onRequest;
