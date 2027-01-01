import { createServer, type IncomingMessage } from "node:http";
import { runtime, runtimeVersion } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { expect, it } from "vitest";
import { Http } from "../../../lib/adapters/http.js";
import { Flipper } from "../../../lib/flipper.js";
import { stubRequest } from "../../support/webmock.js";

it("redacts credentials in debug_output, names its host and escapes a key by code point", async () => {
  let request!: IncomingMessage;
  const server = createServer((req, res) => (request = req) && res.end('{"gates":[]}'));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const debugOutput = new StringIO();
  const adapter = new Http({
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/`,
    headers: { "flipper-cloud-token": 'super"secret\\token' },
    basicAuthUsername: "user",
    basicAuthPassword: "pass",
    debugOutput,
  });
  await adapter.get(new Flipper.Feature("a/b 😀", adapter));
  await new Promise((resolve) => server.close(resolve));
  expect(request.url).toBe("/api/features/a%2Fb%20%F0%9F%98%80");
  expect(request.headers).toMatchObject({
    "flipper-cloud-token": 'super"secret\\token',
    authorization: `Basic ${btoa("user:pass")}`,
    "client-language": "typescript",
    "client-language-version": runtimeVersion(),
    "client-engine": runtime(),
  });
  const output = debugOutput.string();
  expect(output).toContain("Flipper-Cloud-Token: [REDACTED]\\r\\n");
  expect(output).toContain("Authorization: [REDACTED]\\r\\n");
  expect(output).not.toMatch(/secret|dXNlcjpwYXNz/);
});

it("reads an empty features object as no features", async () => {
  stubRequest("GET", /^http:\/\/app\.com\/flipper\/features/, { body: '{"features": {}}' });
  const adapter = new Http({ url: "http://app.com/flipper" });
  expect(await adapter.getAll()).toEqual({});
  expect(await adapter.getMulti([new Flipper.Feature("search", adapter)])).toEqual({
    search: adapter.defaultConfig(),
  });
});
