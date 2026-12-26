import { BLUEMAP_INLINE_CSS } from "./_bluemap-css.js";

const ORIGIN = "http://n3-10.yxsjcloud.com:20124";
const CACHE_NAME = "feemc-bluemap-edge-v3";
const ESTIMATED_TEXTURES_BYTES = "30104988";

const INJECTED_BRIDGE_SCRIPT = String.raw`<script>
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

  function isLoadingVisible() {
    var txt = (document.body && document.body.innerText) || "";
    return txt.indexOf("Loading") !== -1;
  }

  function checkReady() {
    if (readySent) return;
    if (texDone && tilesDone >= 3 && !isLoadingVisible() && document.querySelector("canvas")) {
      readySent = true;
      notify(100, "地图加载完成", "");
    }
  }

  notify(10, "正在初始化 BlueMap 引擎…", "");

  if (origFetch) {
    window.fetch = function (input, init) {
      var rawUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
      var absUrl = rawUrl;
      try { absUrl = new URL(rawUrl, window.location.href).href; } catch (e) {}
      var basePath = absUrl.split("?")[0];

      if (basePath.endsWith("/textures.json")) {
        var cleanUrl = basePath;
        var doNetworkFetch = function () {
          notify(18, "正在下载 ATM10A 模组材质图集…", "首次访问需加载全模组材质，完成后自动缓存");
          return origFetch(cleanUrl, init).then(function (res) {
            if (!res.ok || !res.body || !res.body.getReader) {
              texDone = true;
              notify(86, "材质加载完成，正在构建 3D 沙盘…", "");
              setTimeout(checkReady, 200);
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
                  notify(86, "材质解析完成，正在渲染 3D 地形…", "");
                  setTimeout(checkReady, 250);
                  return new Response(blob, { status: res.status, statusText: res.statusText, headers: outHeaders });
                }
                chunks.push(step.value);
                loaded += step.value.byteLength;
                var now = Date.now();
                if (now - lastEmit > 120) {
                  lastEmit = now;
                  var ratio = Math.min(1, loaded / total);
                  var pct = 18 + Math.round(ratio * 66);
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
                  notify(85, "已命中本地材质缓存，正在渲染地形…", "极速缓存模式");
                  setTimeout(checkReady, 200);
                  return hit;
                }
              }
              return doNetworkFetch();
            });
          }).catch(doNetworkFetch);
        }
        return doNetworkFetch();
      }

      if (basePath.indexOf("/tiles/") !== -1) {
        var hourBucket = Math.floor(Date.now() / 3600000);
        var stableUrl = basePath + "?h=" + hourBucket;
        var nextReq = (typeof input === "string") ? stableUrl : new Request(stableUrl, input);
        return origFetch(nextReq, init).then(function (res) {
          if (!readySent) {
            tilesDone++;
            if (texDone) {
              notify(Math.min(98, 86 + tilesDone * 2), "正在加载 3D 地形切片…", "已载入 " + tilesDone + " 块");
            }
            checkReady();
          }
          return res;
        });
      }

      if (basePath.endsWith("/settings.json")) {
        notify(15, "正在读取世界配置…", "");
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
  }, 200);
})();
</script>`;

async function fetchWithRetry(targetUrl, method, headers, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(targetUrl, {
        method,
        headers,
        redirect: "follow",
      });
      if (res.status < 500 || i === attempts - 1) return res;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Upstream fetch failed");
}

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
  const isCss = subPath === "/assets/index-ffb10548.css";
  const isImmutableAsset = /^\/assets\//i.test(subPath) || /^\/lang\//i.test(subPath);
  const isTile = /\/tiles\//i.test(subPath);

  // Serve BlueMap's 19 KB CSS directly from Edge Function bundle with zero origin dependency!
  if (isCss) {
    return new Response(request.method === "HEAD" ? null : BLUEMAP_INLINE_CSS, {
      status: 200,
      headers: {
        "content-type": "text/css; charset=utf-8",
        "cache-control": "public, max-age=86400, s-maxage=86400, immutable",
        "access-control-allow-origin": "*",
        "x-feemc-edge-cache": "BUNDLED",
      },
    });
  }

  const stripQuery = isTextures || isImmutableAsset || isTile || isIndexHtml || /\/settings\.json$/i.test(subPath);
  const targetUrl = ORIGIN + subPath + (stripQuery ? "" : url.search);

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
    upstream = await fetchWithRetry(
      targetUrl,
      request.method === "HEAD" ? "GET" : request.method,
      reqHeaders,
      isTextures ? 2 : 3
    );
  } catch (err) {
    return new Response("BlueMap origin unreachable: " + (err && err.message ? err.message : String(err)), {
      status: 502,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const resHeaders = new Headers(upstream.headers);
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
    resHeaders.set("cache-control", "public, max-age=0, must-revalidate");
  } else if (isImmutableAsset) {
    resHeaders.set("cache-control", "public, max-age=86400, s-maxage=86400, immutable");
  } else {
    resHeaders.set("cache-control", "public, max-age=3600, s-maxage=3600");
  }

  if (isIndexHtml && upstream.ok && request.method !== "HEAD") {
    let html = await upstream.text();
    // Inline BlueMap's 19 KB stylesheet directly into index.html so CSS can NEVER fail, time out, or get blocked!
    const styleBlock = "<style id=\"feemc-bluemap-css\">\n" + BLUEMAP_INLINE_CSS + "\n</style>";
    if (html.includes('<link rel="stylesheet" href="./assets/index-ffb10548.css">')) {
      html = html.replace('<link rel="stylesheet" href="./assets/index-ffb10548.css">', styleBlock);
    } else if (html.includes("</head>")) {
      html = html.replace("</head>", styleBlock + "\n</head>");
    }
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
