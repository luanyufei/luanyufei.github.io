import { BLUEMAP_INLINE_CSS } from "./_bluemap-css.js";

const ORIGIN = "http://n3-10.yxsjcloud.com:20124";
const CACHE_NAME = "feemc-bluemap-edge-v5";
const ESTIMATED_TEXTURES_GZ_BYTES = "11588920";
const ESTIMATED_TEXTURES_RAW_BYTES = "28677897";

const INLINE_CSS_STATIC = BLUEMAP_INLINE_CSS.replace(
  /url\(\.\/assets\/Quicksand-06927fae\.ttf\)/g,
  "url(/bluemap-assets/Quicksand-06927fae.ttf)"
);

const INJECTED_BRIDGE_SCRIPT = String.raw`<script>
(function () {
  var TEX_CACHE_KEY = "feemc-bluemap-client-v2";
  var TILE_CACHE_PREFIX = "feemc-bluemap-tiles-v2-";
  var STATIC_TEX_GZ = "/bluemap-assets/textures.json.gz";
  var TEX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  var tilesDone = 0;
  var texDone = false;
  var texDoneAt = 0;
  var readySent = false;

  var currentHour = Math.floor(Date.now() / 3600000);
  var activeTileCacheName = TILE_CACHE_PREFIX + currentHour;
  var tileCachePromise = ("caches" in window) ? caches.open(activeTileCacheName).catch(function () { return null; }) : Promise.resolve(null);

  // Clean up old hourly tile caches & legacy texture cache in background
  if ("caches" in window && caches.keys) {
    caches.keys().then(function (keys) {
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k === "feemc-bluemap-client-v1" || (k.indexOf(TILE_CACHE_PREFIX) === 0 && k !== activeTileCacheName)) {
          caches.delete(k).catch(function () {});
        }
      }
    }).catch(function () {});
  }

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
    if (!texDone || isLoadingVisible() || !document.querySelector("canvas")) return;
    if (tilesDone >= 2 || (texDoneAt && Date.now() - texDoneAt > 1200)) {
      readySent = true;
      notify(100, "地图加载完成", "");
    }
  }

  function markTexReady(stage, detail) {
    texDone = true;
    texDoneAt = Date.now();
    notify(86, stage || "材质解析完成，正在渲染 3D 地形…", detail || "");
    setTimeout(checkReady, 180);
  }

  notify(10, "正在初始化 BlueMap 引擎…", "");

  if (origFetch) {
    window.fetch = function (input, init) {
      var rawUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
      var absUrl = rawUrl;
      try { absUrl = new URL(rawUrl, window.location.href).href; } catch (e) {}
      var basePath = absUrl.split("?")[0];

      // 1. Textures atlas: local Cache API -> EdgeOne static CDN .json.gz (DecompressionStream) -> origin fallback
      if (basePath.endsWith("/textures.json")) {
        var cleanUrl = basePath;

        var fetchOriginFallback = function () {
          notify(18, "正在下载 ATM10A 模组材质图集…", "首次访问需加载全模组材质，完成后自动缓存");
          return origFetch(cleanUrl, { credentials: "same-origin" }).then(function (res) {
            if (!res.ok || !res.body || !res.body.getReader) {
              markTexReady();
              return res;
            }
            var total = Number(res.headers.get("content-length")) || Number(res.headers.get("x-estimated-bytes")) || 28677897;
            var reader = res.body.getReader();
            var chunks = [];
            var loaded = 0;
            var lastEmit = 0;
            function pump() {
              return reader.read().then(function (step) {
                if (step.done) {
                  var blob = new Blob(chunks, { type: "application/json" });
                  var outHeaders = new Headers({ "content-type": "application/json", "x-feemc-cached-at": String(Date.now()) });
                  if ("caches" in window) {
                    caches.open(TEX_CACHE_KEY).then(function (c) {
                      return c.put(cleanUrl, new Response(blob.slice(0), { status: 200, headers: outHeaders }));
                    }).catch(function () {});
                  }
                  markTexReady();
                  return new Response(blob, { status: 200, headers: outHeaders });
                }
                chunks.push(step.value);
                loaded += step.value.byteLength;
                var now = Date.now();
                if (now - lastEmit > 120) {
                  lastEmit = now;
                  var ratio = Math.min(1, loaded / total);
                  notify(
                    18 + Math.round(ratio * 66),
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

        var fetchStaticCdnGz = function () {
          if (typeof DecompressionStream !== "function") return fetchOriginFallback();
          notify(18, "正在从 CDN 极速下载模组材质图集…", "首次访问下载压缩图集 (11.1 MB)，完成后永久缓存");
          return origFetch(STATIC_TEX_GZ, { credentials: "same-origin" }).then(function (res) {
            if (!res.ok || !res.body || !res.body.getReader) {
              return fetchOriginFallback();
            }
            var total = Number(res.headers.get("content-length")) || 11588920;
            var reader = res.body.getReader();
            var chunks = [];
            var loaded = 0;
            var lastEmit = 0;

            function pumpGz() {
              return reader.read().then(function (step) {
                if (step.done) {
                  notify(82, "正在本地极速解压材质图集…", "");
                  var gzBlob = new Blob(chunks, { type: "application/gzip" });
                  var ds = new DecompressionStream("gzip");
                  var decompressedStream = gzBlob.stream().pipeThrough(ds);
                  return new Response(decompressedStream).blob().then(function (jsonBlob) {
                    var typedBlob = new Blob([jsonBlob], { type: "application/json" });
                    var outHeaders = new Headers({
                      "content-type": "application/json",
                      "x-feemc-cached-at": String(Date.now())
                    });
                    if ("caches" in window) {
                      caches.open(TEX_CACHE_KEY).then(function (c) {
                        return c.put(cleanUrl, new Response(typedBlob.slice(0), { status: 200, headers: outHeaders }));
                      }).catch(function () {});
                    }
                    markTexReady("材质解压完成，正在按需渲染 3D 地形…", "");
                    return new Response(typedBlob, { status: 200, headers: outHeaders });
                  });
                }
                chunks.push(step.value);
                loaded += step.value.byteLength;
                var now = Date.now();
                if (now - lastEmit > 100) {
                  lastEmit = now;
                  var ratio = Math.min(1, loaded / total);
                  notify(
                    18 + Math.round(ratio * 62),
                    "正在从 CDN 极速下载模组材质图集…",
                    (loaded / 1048576).toFixed(1) + " / " + (total / 1048576).toFixed(1) + " MB"
                  );
                }
                return pumpGz();
              });
            }
            return pumpGz();
          }).catch(fetchOriginFallback);
        };

        if ("caches" in window) {
          return caches.open(TEX_CACHE_KEY).then(function (cache) {
            return cache.match(cleanUrl).then(function (hit) {
              if (hit) {
                var ts = Number(hit.headers.get("x-feemc-cached-at") || 0);
                if (!ts || (Date.now() - ts < TEX_TTL_MS)) {
                  markTexReady("已命中本地材质缓存，正在渲染地形…", "极速缓存模式");
                  return hit;
                }
              }
              return fetchStaticCdnGz();
            });
          }).catch(fetchStaticCdnGz);
        }
        return fetchStaticCdnGz();
      }

      // 2. Hires .prbm & lowres tiles: Browser Cache API (hourly bucket) -> EdgeOne gzipped CDN
      if (basePath.indexOf("/tiles/") !== -1) {
        var hourBucket = Math.floor(Date.now() / 3600000);
        var stableUrl = basePath + "?h=" + hourBucket;

        var onTileDone = function (res) {
          if (!readySent) {
            tilesDone++;
            if (texDone) {
              notify(Math.min(98, 86 + tilesDone * 3), "正在加载 3D 精细地形切片…", "已载入 " + tilesDone + " 块");
            }
            checkReady();
          }
          return res;
        };

        var fetchAndCacheTile = function (cache) {
          return origFetch(stableUrl, { credentials: "same-origin" }).then(function (res) {
            if (cache && (res.status === 200 || res.status === 404 || res.status === 204)) {
              try {
                cache.put(stableUrl, res.clone()).catch(function () {});
              } catch (e) {}
            }
            return onTileDone(res);
          });
        };

        return tileCachePromise.then(function (cache) {
          if (!cache) return fetchAndCacheTile(null);
          return cache.match(stableUrl).then(function (hit) {
            if (hit) return onTileDone(hit);
            return fetchAndCacheTile(cache);
          }).catch(function () {
            return fetchAndCacheTile(null);
          });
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
  }, 180);
})();
</script>`;

const STATIC_INDEX_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="user-scalable=no, width=device-width, initial-scale=1, maximum-scale=1">
  <meta name="version" content="5.7">
  <meta name="theme-color" content="#121211">
  <meta name="robots" content="noindex,nofollow">
  <link rel="icon" href="/bluemap-assets/favicon-8768b872.png">
  <title>Fee MC World 实时地图</title>
  <style id="feemc-bluemap-css">
${INLINE_CSS_STATIC}
  </style>
${INJECTED_BRIDGE_SCRIPT}
  <script type="module" crossorigin src="/bluemap-assets/app.v6.js"></script>
</head>
<body>
  <noscript><strong>请启用 JavaScript 以查看 Fee MC World 3D 互动地图。</strong></noscript>
  <div id="map-container"></div>
  <div id="app"></div>
</body>
</html>`;

function isGzipBytes(buf) {
  const u8 = new Uint8Array(buf);
  return u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
}

async function gzipBuffer(buf) {
  if (typeof CompressionStream !== "function") return null;
  try {
    const cs = new CompressionStream("gzip");
    const outPromise = new Response(cs.readable).arrayBuffer();
    const writer = cs.writable.getWriter();
    writer.write(new Uint8Array(buf)).catch(() => {});
    writer.close().catch(() => {});
    return await outPromise;
  } catch (e) {
    return { __err: e && e.message ? e.message : String(e) };
  }
}

async function gunzipBuffer(buf) {
  if (typeof DecompressionStream !== "function") return null;
  try {
    const ds = new DecompressionStream("gzip");
    const outPromise = new Response(ds.readable).arrayBuffer();
    const writer = ds.writable.getWriter();
    writer.write(new Uint8Array(buf)).catch(() => {});
    writer.close().catch(() => {});
    return await outPromise;
  } catch (e) {
    return null;
  }
}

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

function buildBinaryResponse(buf, status, contentType, cacheControl, isGzipped, cacheStatus, gzTag, isHead, gzErr) {
  const headers = new Headers({
    "content-type": contentType,
    "cache-control": cacheControl,
    "access-control-allow-origin": "*",
    "vary": "Accept-Encoding",
    "x-feemc-edge-cache": cacheStatus,
  });
  if (gzTag) headers.set("x-feemc-gz", gzTag);
  if (gzErr) headers.set("x-feemc-gz-err", String(gzErr).slice(0, 120));
  if (isGzipped) headers.set("content-encoding", "gzip");
  if (buf) headers.set("content-length", String(buf.byteLength));
  return new Response(isHead ? null : buf, { status, headers });
}

export async function onRequest(context) {
  try {
    return await handleRequest(context);
  } catch (err) {
    return new Response("EdgeOne bluemap error: " + (err && err.stack ? err.stack : String(err)), {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8", "access-control-allow-origin": "*" },
    });
  }
}

async function handleRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const isHead = request.method === "HEAD";

  if (url.pathname === "/bluemap" || url.pathname === "/bluemap/") {
    return Response.redirect(url.origin + "/bluemap/index.html" + url.search, 301);
  }

  const subPath = url.pathname.replace(/^\/bluemap/, "") || "/index.html";
  const isIndexHtml = subPath === "/index.html";
  const isCss = subPath === "/assets/index-ffb10548.css";
  const isLive = /\/live\/(players|markers)\.json$/i.test(subPath);
  const isTextures = /\/textures\.json$/i.test(subPath);
  const isPrbm = /\.prbm$/i.test(subPath);
  const isPng = /\.png$/i.test(subPath);
  const isJsonOrConf = /\.(json|conf)$/i.test(subPath) && !isLive && !isTextures;
  const isImmutableAsset = /^\/assets\//i.test(subPath) || /^\/lang\//i.test(subPath);
  const isTile = /\/tiles\//i.test(subPath);

  // 1. Instant zero-origin HTML shell & CSS
  if (isIndexHtml) {
    return new Response(isHead ? null : STATIC_INDEX_HTML, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=300, s-maxage=300",
        "access-control-allow-origin": "*",
        "x-feemc-edge-cache": "BUNDLED",
      },
    });
  }

  if (isCss) {
    return new Response(isHead ? null : INLINE_CSS_STATIC, {
      status: 200,
      headers: {
        "content-type": "text/css; charset=utf-8",
        "cache-control": "public, max-age=86400, s-maxage=86400, immutable",
        "access-control-allow-origin": "*",
        "x-feemc-edge-cache": "BUNDLED",
      },
    });
  }

  // Redirect static font/favicon/js requests if anything still asks under /bluemap/assets/
  if (subPath === "/assets/Quicksand-06927fae.ttf") {
    return Response.redirect(url.origin + "/bluemap-assets/Quicksand-06927fae.ttf", 301);
  }
  if (subPath === "/assets/favicon-8768b872.png") {
    return Response.redirect(url.origin + "/bluemap-assets/favicon-8768b872.png", 301);
  }
  if (subPath === "/assets/index-b72fc5a8.js") {
    return Response.redirect(url.origin + "/bluemap-assets/app.v6.js", 301);
  }

  const acceptsGzip = (request.headers.get("accept-encoding") || "").toLowerCase().includes("gzip");
  const shouldStoreGzip = isPrbm || isJsonOrConf;
  const useEdgeCache = (request.method === "GET" || isHead) && !isLive && !isTextures;

  const stripQuery = isTextures || isImmutableAsset || isTile || isJsonOrConf;
  const targetUrl = ORIGIN + subPath + (stripQuery ? "" : url.search);

  const hourBucket = Math.floor(Date.now() / 3600000);
  const cacheKeyUrl = isImmutableAsset
    ? `${url.origin}/bluemap${subPath}?v=e4`
    : `${url.origin}/bluemap${subPath}?h=${hourBucket}&v=e4`;

  const cacheControl = isImmutableAsset
    ? "public, max-age=86400, s-maxage=86400, immutable"
    : "public, max-age=3600, s-maxage=3600";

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
        if (cached.status === 404 || cached.status === 204) {
          return new Response(null, {
            status: cached.status,
            headers: {
              "cache-control": "public, max-age=600, s-maxage=600",
              "access-control-allow-origin": "*",
              "x-feemc-edge-cache": "HIT-404",
            },
          });
        }
        // Buffer into ArrayBuffer (never pass cached.body stream directly — avoids EdgeOne stream stall bug!)
        const buf = await cached.arrayBuffer();
        const origCt = cached.headers.get("x-feemc-orig-ct") || cached.headers.get("content-type") || "application/octet-stream";
        const bufIsGz = isGzipBytes(buf);

        if (shouldStoreGzip) {
          if (acceptsGzip) {
            if (bufIsGz) {
              return buildBinaryResponse(buf, cached.status, origCt, cacheControl, true, "HIT", "hit-gz", isHead);
            }
            const gzRes = await gzipBuffer(buf);
            if (gzRes && gzRes instanceof ArrayBuffer) {
              return buildBinaryResponse(gzRes, cached.status, origCt, cacheControl, true, "HIT", "hit-regz", isHead);
            }
            // Fallback: let EdgeOne platform smart-compress text/plain (fetch().arrayBuffer() ignores Content-Type)
            const fallbackCt = isPrbm ? "text/plain" : origCt;
            const errMsg = gzRes && gzRes.__err ? gzRes.__err : "no-cs";
            return buildBinaryResponse(buf, cached.status, fallbackCt, cacheControl, false, "HIT", "hit-platform-gz", isHead, errMsg);
          } else {
            const plainBuf = bufIsGz ? (await gunzipBuffer(buf)) || buf : buf;
            return buildBinaryResponse(plainBuf, cached.status, origCt, cacheControl, false, "HIT", "hit-plain", isHead);
          }
        }

        return buildBinaryResponse(buf, cached.status, origCt, cacheControl, false, "HIT", "hit-raw", isHead);
      }
    } catch (e) {
      edgeCache = null;
    }
  }

  // 2. Fetch from upstream Minecraft BlueMap server
  const reqHeaders = new Headers();
  for (const name of ["accept", "if-modified-since", "if-none-match"]) {
    const val = request.headers.get(name);
    if (val) reqHeaders.set(name, val);
  }

  let upstream;
  try {
    upstream = await fetchWithRetry(
      targetUrl,
      isHead ? "GET" : request.method,
      reqHeaders,
      isTextures ? 2 : 3
    );
  } catch (err) {
    return new Response("BlueMap origin unreachable: " + (err && err.message ? err.message : String(err)), {
      status: 502,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  // 3. Cache & return 404 / 204 missing tiles for 10 min so edge-of-map panning never stalls on origin
  if (upstream.status === 404 || upstream.status === 204) {
    if (edgeCache && cacheReq && (isTile || isImmutableAsset)) {
      try {
        const emptyCacheRes = new Response(null, {
          status: upstream.status,
          headers: {
            "cache-control": "public, max-age=600, s-maxage=600",
            "access-control-allow-origin": "*",
          },
        });
        const p = edgeCache.put(cacheReq, emptyCacheRes).catch(() => {});
        if (typeof context.waitUntil === "function") context.waitUntil(p);
      } catch (e) {}
    }
    return new Response(null, {
      status: upstream.status,
      headers: {
        "cache-control": isLive ? "public, max-age=5" : "public, max-age=600, s-maxage=600",
        "access-control-allow-origin": "*",
        "x-feemc-edge-cache": "MISS-404",
      },
    });
  }

  // 4. Buffered, guaranteed-gzipped path for .prbm hires tiles & JSON/conf (18x smaller!)
  if (useEdgeCache && upstream.ok && shouldStoreGzip) {
    const origCt = upstream.headers.get("content-type") || (isPrbm ? "application/octet-stream" : "application/json; charset=utf-8");
    const rawBuf = await upstream.arrayBuffer();
    const rawIsGz = isGzipBytes(rawBuf);
    let gzBuf = null;
    let gzErr = "";
    let gzTag = "";

    if (rawIsGz) {
      gzBuf = rawBuf;
      gzTag = "miss-pass";
    } else {
      const gzRes = await gzipBuffer(rawBuf);
      if (gzRes && gzRes instanceof ArrayBuffer) {
        gzBuf = gzRes;
        gzTag = "miss-cs";
      } else {
        gzErr = gzRes && gzRes.__err ? gzRes.__err : "no-cs";
        gzTag = "miss-platform-gz";
      }
    }

    const toStore = gzBuf || rawBuf;
    if (edgeCache && cacheReq) {
      try {
        const storeHeaders = new Headers({
          "content-type": "application/octet-stream",
          "x-feemc-orig-ct": origCt,
          "cache-control": cacheControl,
          "access-control-allow-origin": "*",
        });
        const p = edgeCache.put(cacheReq, new Response(toStore.slice(0), { status: 200, headers: storeHeaders })).catch(() => {});
        if (typeof context.waitUntil === "function") context.waitUntil(p);
      } catch (e) {}
    }

    if (acceptsGzip && gzBuf) {
      return buildBinaryResponse(gzBuf, 200, origCt, cacheControl, true, "MISS", gzTag, isHead);
    }
    if (acceptsGzip && !gzBuf) {
      // EdgeOne platform auto-gzips/brotlis text/plain & application/json at native C++ speed!
      const fallbackCt = isPrbm ? "text/plain" : origCt;
      return buildBinaryResponse(rawBuf, 200, fallbackCt, cacheControl, false, "MISS", gzTag, isHead, gzErr);
    }
    const plainBuf = rawIsGz ? (await gunzipBuffer(rawBuf)) || rawBuf : rawBuf;
    return buildBinaryResponse(plainBuf, 200, origCt, cacheControl, false, "MISS", "miss-plain", isHead);
  }

  // 5. Buffered path for lowres .png tiles & small static assets (eliminates cached.body stream stalls)
  if (useEdgeCache && upstream.ok && (isPng || isImmutableAsset)) {
    const origCt = upstream.headers.get("content-type") || (isPng ? "image/png" : "application/octet-stream");
    const buf = await upstream.arrayBuffer();
    if (edgeCache && cacheReq) {
      try {
        const storeHeaders = new Headers({
          "content-type": origCt,
          "x-feemc-orig-ct": origCt,
          "cache-control": cacheControl,
          "access-control-allow-origin": "*",
        });
        const p = edgeCache.put(cacheReq, new Response(buf.slice(0), { status: 200, headers: storeHeaders })).catch(() => {});
        if (typeof context.waitUntil === "function") context.waitUntil(p);
      } catch (e) {}
    }
    return buildBinaryResponse(buf, 200, origCt, cacheControl, false, "MISS", "miss-raw", isHead);
  }

  // 6. Streaming pass-through for live/*.json and textures.json fallback
  const resHeaders = new Headers(upstream.headers);
  resHeaders.delete("content-encoding");
  resHeaders.delete("content-length");
  resHeaders.delete("transfer-encoding");
  resHeaders.delete("x-frame-options");
  resHeaders.set("access-control-allow-origin", "*");
  resHeaders.set("x-feemc-edge-cache", "BYPASS");

  if (isTextures) {
    resHeaders.set("x-estimated-bytes", ESTIMATED_TEXTURES_RAW_BYTES);
    resHeaders.set("cache-control", "public, max-age=86400, s-maxage=86400");
  } else if (isLive) {
    resHeaders.set("cache-control", "public, max-age=5");
  } else {
    resHeaders.set("cache-control", cacheControl);
  }

  return new Response(isHead ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  });
}

export default onRequest;
