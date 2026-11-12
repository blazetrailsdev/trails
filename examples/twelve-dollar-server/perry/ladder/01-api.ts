// The twelve-dollar API, end to end, over HTTP: health, feed, show, create, like.
//
// This is rung 09's counterpart for an API-only application. It opens no view
// and compiles no template, so the `views-manifest.ts` stopgap that rung 09
// needs does not apply here; the only static-entry machinery is
// `.trails/entry.generated.js`, which carries all 15 of the app's own
// constants.
//
// `/health`, `/feed` and `GET /posts/:id` are unauthenticated. `POST /posts`
// and `POST /posts/:id/like` are not, so those two carry a bearer token minted
// below with the same HS256 secret the app reads from `JWT_SECRET`.
//
// Every step prints one `[01]` line, and the final `[01] api=ok` line is
// printed only when all of them held. The check script recreates
// `storage/perry.sqlite3` with the three tables before each run.
import { createHmac } from "node:crypto";
import { Handler } from "@blazetrails/rackup";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/rackup/dist/handler/node.js";
import "../../.trails/entry.generated.js";

const app = Trails.application;
const trailsApp = (env: Record<string, unknown>) => app.call(env);
const server = await Handler.Node.run(trailsApp, { Port: 3188, Host: "127.0.0.1" });
const address = server.address();
const port = address && typeof address === "object" ? address.port : 3188;
const base = `http://127.0.0.1:${port}`;

function b64url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function mintToken(secret: string, sub: string, username: string): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ sub, username, exp: Math.floor(Date.now() / 1000) + 3600 }),
  );
  const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const token = mintToken(process.env.JWT_SECRET ?? "", "1", "gambitboy");

async function request(
  method: string,
  path: string,
  options: { form?: Record<string, string>; auth?: boolean } = {},
) {
  const headers: Record<string, string> = {};
  if (options.auth) headers.authorization = `Bearer ${token}`;
  let body: string | undefined;
  if (options.form) {
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(options.form).toString();
  }
  const res = await fetch(`${base}${path}`, { method, headers, body });
  const text = await res.text();
  let json: Record<string, unknown> | null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = null;
  }
  return { status: res.status, text, json };
}

let ok = true;
function step(name: string, pass: boolean, detail: string): void {
  if (!pass) ok = false;
  console.log(`[01] ${name} ${pass ? "ok" : "FAIL"} ${detail}`);
}

const health = await request("GET", "/health");
const healthBody = health.json as { status?: string; db?: string } | null;
step(
  "health",
  health.status === 200 && healthBody?.status === "ok" && healthBody?.db === "ok",
  `status=${health.status} body=${health.text.slice(0, 60)}`,
);

const feed = await request("GET", "/feed");
const feedPosts = (feed.json as { posts?: unknown[] } | null)?.posts;
step(
  "feed",
  feed.status === 200 && Array.isArray(feedPosts) && feedPosts.length === 2,
  `status=${feed.status} posts=${Array.isArray(feedPosts) ? feedPosts.length : "none"}`,
);

const shown = await request("GET", "/posts/250000");
const shownPost = (shown.json as { post?: Record<string, unknown> } | null)?.post;
step(
  "show",
  shown.status === 200 &&
    shownPost?.body === "the first post" &&
    shownPost?.author === "gambitboy" &&
    Number(shownPost?.like_count) === 1,
  `status=${shown.status} author=${String(shownPost?.author)} likes=${String(shownPost?.like_count)}`,
);

const created = await request("POST", "/posts", {
  form: { body: "  a post from the rung  " },
  auth: true,
});
const createdPost = (created.json as { post?: Record<string, unknown> } | null)?.post;
step(
  "create",
  created.status === 201 && createdPost?.body === "a post from the rung",
  `status=${created.status} body=${JSON.stringify(createdPost?.body)}`,
);

const unauthorized = await request("POST", "/posts", { form: { body: "no token" } });
step("unauthorized", unauthorized.status === 401, `status=${unauthorized.status}`);

const liked = await request("POST", "/posts/250001/like", { auth: true });
const likedBody = liked.json as { liked?: boolean; already_liked?: boolean } | null;
step(
  "like",
  liked.status === 201 && likedBody?.liked === true && likedBody?.already_liked === false,
  `status=${liked.status} body=${liked.text.slice(0, 60)}`,
);

const twice = await request("POST", "/posts/250001/like", { auth: true });
const twiceBody = twice.json as { already_liked?: boolean } | null;
step(
  "like-twice",
  twice.status === 200 && twiceBody?.already_liked === true,
  `status=${twice.status} already=${String(twiceBody?.already_liked)}`,
);

const missing = await request("GET", "/posts/999999");
step("missing", missing.status === 404, `status=${missing.status}`);

console.log(`[01] api=${ok ? "ok" : "FAIL"}`);
await Handler.Node.shutdown();
