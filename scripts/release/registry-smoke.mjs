import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:https";

const failures = [];

for (const dir of readdirSync("node_modules/@blazetrails")) {
  const manifest = JSON.parse(readFileSync(`node_modules/@blazetrails/${dir}/package.json`));
  if (!(manifest.exports?.["."] ?? manifest.main)) continue;
  const script = `import(${JSON.stringify(manifest.name)}).then(() => process.exit(0))`;
  try {
    execFileSync(process.execPath, ["-e", script], { stdio: "pipe", timeout: 60_000 });
  } catch (error) {
    const output = String(error.stderr).trim() || error.message;
    const missing = /Cannot find package '([^']+)'/.exec(output)?.[1];
    if (missing && manifest.peerDependenciesMeta?.[missing]?.optional) continue;
    failures.push(`${manifest.name} does not load: ${output}`);
  }
}

const pushes = [];
const server = createServer(
  { key: readFileSync("key.pem"), cert: readFileSync("cert.pem") },
  async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    pushes.push({ encoding: request.headers["content-encoding"], body: Buffer.concat(chunks) });
    response.writeHead(201).end();
  },
);
await new Promise((resolve) => server.listen(0, "localhost", resolve));
try {
  const { WebPush } = await import("@blazetrails/web-push");
  const vapid = WebPush.generateKey();
  const message = "registry smoke";
  await WebPush.payloadSend({
    message,
    endpoint: `https://localhost:${server.address().port}/push`,
    p256dh: WebPush.generateKey().publicKey,
    auth: Buffer.alloc(16, 1).toString("base64url"),
    vapid: {
      subject: "mailto:release@example.com",
      publicKey: vapid.publicKey,
      privateKey: vapid.privateKey,
    },
  });
  const [push] = pushes;
  if (push?.encoding !== "aes128gcm" || push.body.length === 0 || push.body.includes(message)) {
    throw new Error("the push service did not receive an encrypted payload");
  }
} catch (error) {
  failures.push(`@blazetrails/web-push cannot send a payload: ${error.stack}`);
} finally {
  server.close();
  server.closeAllConnections();
}

for (const failure of failures) console.error(failure);
process.exit(failures.length === 0 ? 0 : 1);
