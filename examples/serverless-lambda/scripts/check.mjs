// Serves one request from the build's output in a directory that holds nothing else, as /var/task does.
import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const task = await mkdtemp(join(tmpdir(), "trails-lambda-"));
await cp(join(root, "dist"), task, { recursive: true });
await cp(join(root, "db/spike.sqlite3"), join(task, "spike.sqlite3"));
process.chdir(task);
process.env.SQLITE_PATH = join(task, "spike.sqlite3");
process.env.TRAILS_ENV ??= "production";

const { handler } = await import(join(task, "handler.mjs"));
const { statusCode, body } = await handler({ rawPath: "/posts", headers: { host: "local" } });
if (statusCode !== 200 || !body.includes("<h1>Posts</h1>")) {
  console.error(statusCode, body);
  process.exit(1);
}
console.log("dist/handler.mjs served GET /posts 200");
process.exit();
