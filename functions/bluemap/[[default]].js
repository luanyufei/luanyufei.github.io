const ORIGIN = "http://n3-10.yxsjcloud.com:20124";

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  // Ensure trailing slash on /bluemap so relative assets in BlueMap's index.html resolve under /bluemap/
  if (url.pathname === "/bluemap") {
    return Response.redirect(url.origin + "/bluemap/" + url.search, 301);
  }

  const subPath = url.pathname.replace(/^\/bluemap/, "") || "/";
  const targetUrl = ORIGIN + subPath + url.search;

  const reqHeaders = new Headers();
  const accept = request.headers.get("accept");
  if (accept) reqHeaders.set("accept", accept);
  const acceptEncoding = request.headers.get("accept-encoding");
  if (acceptEncoding) reqHeaders.set("accept-encoding", acceptEncoding);
  const ifModifiedSince = request.headers.get("if-modified-since");
  if (ifModifiedSince) reqHeaders.set("if-modified-since", ifModifiedSince);
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) reqHeaders.set("if-none-match", ifNoneMatch);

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
  resHeaders.set("access-control-allow-origin", "*");
  resHeaders.delete("x-frame-options");

  // 1-hour cache for static map tiles & assets; short cache for live player/marker JSON
  if (/\/live\/(players|markers)\.json$/i.test(subPath)) {
    resHeaders.set("cache-control", "public, max-age=5");
  } else if (subPath === "/" || /\.html$/i.test(subPath)) {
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
