import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { join } from "node:path";

const { AbortSignal, fetch, URLSearchParams } = globalThis;
const root = join(import.meta.dirname, "..");
const wrangler = createRequire(import.meta.url).resolve("wrangler");
const database = process.env.DATABASE_URL ?? "postgres://trails:trails@localhost:5432/trails";
const port = await new Promise((resolve) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const child = spawn(
  process.execPath,
  [join(wrangler, "../cli.js"), "dev", "--ip", "127.0.0.1", "--port", String(port)],
  {
    cwd: root,
    env: {
      ...process.env,
      CI: "1",
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: database,
      WRANGLER_SEND_METRICS: "false",
    },
  },
);
let output = "";
const ready = new Promise((resolve, reject) => {
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      output += chunk;
      if (output.includes("Ready on")) resolve();
    });
  }
  child.on("close", (code) => reject(new Error(`wrangler dev exited with ${code}`)));
  setTimeout(() => reject(new Error("wrangler dev was not ready in 60s")), 60_000).unref();
});

async function request(path, expected, init = {}) {
  const url = `http://127.0.0.1:${port}${path}`;
  const signal = AbortSignal.timeout(60_000);
  const response = await fetch(url, { redirect: "manual", signal, ...init });
  const body = await response.text();
  const name = `${init.method ?? "GET"} ${path}`;
  if (response.status !== expected) {
    throw new Error(`${name} answered ${response.status}, not ${expected}: ${body}`);
  }
  console.log(`dist/worker.js served ${name} ${expected}`);
  return { body, response };
}

try {
  await ready;
  const { body, response } = await request("/posts", 200);
  const token = /name="authenticity_token" value="([^"]+)"/.exec(body)?.[1];
  if (!body.includes("<h1>Posts</h1>") || token === undefined) throw new Error(body);

  const title = `checked ${Date.now()}`;
  const form = { "post[title]": `<b>${title}</b><script></script>` };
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
  if (!list.includes(`<li><b>${title}</b></li>`))
    throw new Error(`${title} is not listed: ${list}`);
} catch (error) {
  console.error(error, output);
  process.exitCode = 1;
} finally {
  child.kill();
}
