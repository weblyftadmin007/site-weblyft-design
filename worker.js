const PORTAL_PATHS = new Set(['/portal', '/portal/', '/portal.html']);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.hostname === "www.weblyftgo.online") {
      url.hostname = "weblyftgo.online";
      return Response.redirect(url.toString(), 301);
    }

    const response = await env.ASSETS.fetch(request);

    // The client portal is private client data. These headers are set here rather
    // than in _headers because _headers rules are additive: a portal rule would
    // be appended to the global one ("SAMEORIGIN, DENY") and browsers discard a
    // duplicated X-Frame-Options entirely, which is worse than the default.
    // Setting them on the response replaces the value instead.
    if (!PORTAL_PATHS.has(url.pathname)) {
      return response;
    }

    const headers = new Headers(response.headers);
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Referrer-Policy', 'no-referrer');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    headers.set('Cache-Control', 'no-store');

    // A 304 or 204 must not carry a body.
    const body = response.status === 304 || response.status === 204 ? null : response.body;

    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: headers,
    });
  },
};
