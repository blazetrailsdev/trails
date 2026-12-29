import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { Request, URLSearchParams } = globalThis;
const root = join(import.meta.dirname, "..");
const task = await mkdtemp(join(tmpdir(), "trails-netlify-"));
for (const dir of ["dist", "netlify"])
  await cp(join(root, dir), join(task, dir), { recursive: true });
process.chdir(task);
process.env.SECRET_KEY_BASE ??= "x".repeat(128);

let log = "";
const write = process.stdout.write.bind(process.stdout);
process.stdout.write = (chunk, ...args) => {
  log += chunk;
  return write(chunk, ...args);
};

const { default: handler } = await import(join(task, "netlify/functions/trails.mjs"));

async function request(path, expected, init = {}) {
  const url = `https://check.netlify.app${path}`;
  const proxied = {
    "client-ip": "192.0.2.1",
    "x-forwarded-for": "::ffff:192.0.2.1",
    forwarded: "for=203.0.113.9",
  };
  const response = await handler(
    new Request(url, { ...init, headers: { ...proxied, ...init.headers } }),
    { ip: "192.0.2.1" },
  );
  const body = await response.text();
  const name = `${init.method ?? "GET"} ${path}`;
  if (response.status !== expected) {
    throw new Error(`${name} answered ${response.status}, not ${expected}: ${body}`);
  }
  console.log(`netlify/functions/trails.mjs served ${name} ${expected}`);
  return { body, response };
}

const { body, response } = await request("/posts", 200);
const token = /name="authenticity_token" value="([^"]+)"/.exec(body)?.[1];
if (!body.includes("<h1>Posts</h1>") || token === undefined) throw new Error(body);

const title = `checked ${Date.now()}`;
const form = { "post[title]": title };
const headers = {
  cookie: response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; "),
};
await request("/posts", 422, { method: "POST", headers, body: new URLSearchParams(form) });
const signed = new URLSearchParams({ ...form, authenticity_token: token });
await request("/posts", 303, { method: "POST", headers, body: signed });
const { body: list } = await request("/posts", 200);
if (!list.includes(`<li>${title}</li>`)) throw new Error(`${title} is not listed: ${list}`);
if (!log.includes('Started GET "/posts" for 192.0.2.1 at') || log.includes("203.0.113.9")) {
  throw new Error("the client's Forwarded header set the remote IP");
}
process.exit();
