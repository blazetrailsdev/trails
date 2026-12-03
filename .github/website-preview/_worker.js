/* global Request, Response */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.endsWith(".html")) return env.ASSETS.fetch(request);
    url.pathname = url.pathname.replace(/(?<=\/)index\.html$|\.html$/, "");
    const response = await env.ASSETS.fetch(new Request(url, request));
    if (response.status >= 300 && response.status < 400) return response;
    return new Response(response.body, response);
  },
};
