const ORIGIN = "http://n3-10.yxsjcloud.com:20124";

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  if (url.pathname === "/bluemap") {
    return Response.redirect(url.origin + "/bluemap/index.html" + url.search, 301);
  }

  let subPath = url.pathname.replace(/^\/bluemap/, "") || "/index.html";
  if (subPath === "/") subPath = "/index.html";
  const targetUrl = ORIGIN + subPath + url.search;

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
  // fetch() in EdgeOne auto-decompresses gzip responses; strip stale encoding/length headers so browsers don't fail with ERR_CONTENT_DECODING_FAILED
  resHeaders.delete("content-encoding");
  resHeaders.delete("content-length");
  resHeaders.delete("transfer-encoding");
  resHeaders.delete("x-frame-options");
  resHeaders.set("access-control-allow-origin", "*");

  if (/\/live\/(players|markers)\.json$/i.test(subPath)) {
    resHeaders.set("cache-control", "public, max-age=5");
  } else if (subPath === "/index.html" || /\.html$/i.test(subPath)) {
    resHeaders.set("cache-control", "public, max-age=300");
  } else {
    resHeaders.set("cache-control", "public, max-age=3600");
  }

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  });
}

export default onRequest;
